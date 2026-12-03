/**
 * MoRan composer model picker (41번 '다섯 모두'). Replaces the disabled
 * ui-model-selection row: declares `conversation.input.model` with the same
 * `.label` and `.options` child seats, registers the `/model` command, reads
 * `session/modelCatalog` once per Host generation (again on every
 * `llm/models-updated` and related Host signal), and submits `session/selectModel`.
 * The current model comes from each Session's `modelSelection` projection and
 * falls back to the catalog default until the Session records one; the
 * empty-query command menu shows it, with its tier dot, on the `/model` row.
 *
 * Providers added in Settings → Models (llm-pi-ai) arrive in the same catalog and
 * show as provider groups. The picker opens that section through
 * `provider-settings.ts`: on demand from its add-provider controls, and once per
 * page when the Desktop run started without a MoRan sign-in and has no model.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-api-session-controller/types'
// Type-only: the ctx.remote merge and the Session API faces.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: pulls the ctx.commandUi merge and the popup contract.
import type { SelectOption } from '@deepseek-ai/dsh-client-ui-commands/client'
// Type-only: pulls the ui-conversation SlotMap merge (the input.model seat).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the `.label` and `.options` SlotMap merges ui-model-selection declares.
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import { PickerCatalog, type Observable } from './catalog.ts'
import type { ModelPickerInjected, SelectOutcome } from './contract.ts'
import { ModelCommandIcon } from './Glyphs.tsx'
import { ModelPicker } from './ModelPicker.tsx'
import {
  guideFirstRun, MODELS_SECTION, OPEN_SETTINGS_EVENT, PROVIDER_STEP_ID, ProviderSettingsDoor, ProviderSettingsStep, readLocalMode,
  type ProviderSettingsStepInjected,
} from './provider-settings.ts'
import { buildView, projectedLock, projectedSelection } from './rows.ts'
import { CATALOG_SIGNALS, MODEL_SEAT_CHILDREN } from './seat.ts'
import { de, en, es, fr, ja, ko, pt, ru, zh } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'moran-model-picker'

/** `/model` option id of the add-provider row shown while the catalog has no model. */
const ADD_PROVIDER_OPTION = 'provider/add'

/**
 * Order of the picker's `settings.onboarding` step: after every upstream step,
 * so a step that never completes cannot hold one back.
 */
const PROVIDER_STEP_ORDER = 100

/** Required services. */
export const inject = ['slots', 'locale', 'remote', 'remote.session', 'sessions']

/**
 * Register the composer model seat and the `/model` command.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-model-picker: dictionaries')
  const t = ctx.locale.bind(NS)
  const sessions = ctx.sessions

  const catalog = new PickerCatalog(async () => {
    const result = await ctx.remote.session.modelCatalog()
    return result.ok ? { ok: true, value: result.value } : { ok: false, error: { code: result.error.code, message: result.error.message } }
  })
  void catalog.load()
  ctx.on('connection/reset', () => { void catalog.reset() })
  for (const signal of CATALOG_SIGNALS) ctx.remote.$on(signal, () => { void catalog.refresh() })

  const door = new ProviderSettingsDoor(() => ctx.bail(OPEN_SETTINGS_EVENT, MODELS_SECTION) === true)
  const providerSettings: Observable<boolean> = {
    subscribe: listener => ctx.slots.subscribe('settings.section', listener),
    getSnapshot: () => ctx.slots.entries('settings.section').some(entry => entry.options.id === MODELS_SECTION),
  }
  ctx.slots.inject('settings.onboarding', () => ctx.slots.register({
    name: 'settings.onboarding',
    id: PROVIDER_STEP_ID,
    order: PROVIDER_STEP_ORDER,
    inject: (): ProviderSettingsStepInjected => ({ door }),
  }, ProviderSettingsStep))
  // A Desktop run opened without a MoRan sign-in starts with no model: lead once to Settings → Models.
  let stopGuide: (() => void) | undefined
  let disposed = false
  ctx.effect(() => () => {
    disposed = true
    stopGuide?.()
  }, 'moran-model-picker: first-run guide')
  void readLocalMode(window).then((local) => {
    if (local && !disposed) stopGuide = guideFirstRun({ catalog, providerSettings, door })
  })

  const available = (sessionId: SessionId): boolean => sessions.subagentAddress(sessionId) === undefined
  const select = async (sessionId: SessionId, selection: ModelSelection): Promise<SelectOutcome> => {
    if (!available(sessionId)) return undefined
    const result = await ctx.remote.session.selectModel({
      sessionId,
      provider: selection.provider,
      model: selection.model,
      ...selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort },
    })
    return result.ok ? { ok: true } : { ok: false, error: { code: result.error.code, message: result.error.message } }
  }

  ctx.slots.inject('conversation.input.model', () => ctx.slots.register({
    name: 'conversation.input.model',
    locale: NS,
    children: MODEL_SEAT_CHILDREN,
    inject: (sessionId): ModelPickerInjected => ({
      available: available(sessionId),
      catalog,
      selection: sessions.binding(sessionId)?.session.projections.faceOf('modelSelection'),
      reload: () => { void catalog.refresh() },
      providerSettings,
      addProvider: () => door.open(),
      select: selection => select(sessionId, selection),
    }),
  }, ModelPicker))

  /** 한 대화의 카탈로그 상태·선택 투영과 그로 만든 줄 목록. 고른 모델이 없으면 카탈로그 기본값을 지금 값으로 본다. */
  const viewOf = (sessionId: SessionId) => {
    const state = catalog.getSnapshot()
    const projection = sessions.binding(sessionId)?.session.projections.faceOf('modelSelection').getSnapshot()
    return { state, projection, view: buildView(state.value, projectedSelection(projection) ?? state.value?.default ?? null) }
  }

  ctx.inject(['commandUi'], (scope: ClientContext) => {
    // 명령 메뉴의 /model 줄은 알약처럼 지금 모델 이름과 단계 색 점을 보인다.
    scope.effect(() => scope.commandUi.showCurrent({
      name: 'model',
      current: (session) => {
        const selected = available(session.sessionId) ? viewOf(session.sessionId).view.selected : undefined
        if (selected === undefined) return undefined
        return { label: selected.model.name, ...selected.mark === undefined ? {} : { dot: `var(--moran-tier-${String(selected.mark.tier)})` } }
      },
    }), 'moran-model-picker: /model current value')
    scope.effect(() => scope.commandUi.register({
      name: 'model',
      label: () => t('label'),
      description: () => t('command.description'),
      icon: ModelCommandIcon,
      available: session => available(session.sessionId),
      ui: {
        kind: 'popupSelect',
        searchMode: 'fuzzy-label',
        searchLabels: () => ({
          placeholder: t('search.placeholder'),
          empty: t('empty'),
          noResults: t('search.empty'),
        }),
        options: async (session) => {
          await catalog.load()
          const { state, projection, view } = viewOf(session.sessionId)
          // 선생님이 모델을 정한 대화에는 그 모델만 남긴다(Host가 다른 모델을 거부한다).
          const lock = projectedLock(projection)
          const offered = lock === undefined
            ? view.rows
            : view.rows.filter(row => row.selection.provider === lock.provider && row.selection.model === lock.model)
          const rows: SelectOption[] = offered.map(row => ({
            id: row.key,
            label: row.model.name,
            ...row.model.description === undefined ? {} : { detail: row.model.description },
            group: { name: row.provider.id, label: row.provider.name },
            ...row === view.selected ? { active: true } : {},
          }))
          for (const failure of view.failures) {
            rows.push({ id: `failure/${failure.id}`, label: failure.name, detail: t('option.loadError', { message: failure.message }) })
          }
          if (state.status === 'error' && state.error !== null && view.rows.length === 0) {
            throw new Error(t('error.load'))
          }
          if (rows.length === 0 && lock === undefined && providerSettings.getSnapshot()) rows.push({ id: ADD_PROVIDER_OPTION, label: t('provider.add') })
          return rows
        },
        onSelect: async (option, session) => {
          if (option.id === ADD_PROVIDER_OPTION) {
            if (!door.open()) throw new Error(t('provider.hint'))
            return
          }
          const view = buildView(catalog.getSnapshot().value, null)
          const row = view.rows.find(candidate => candidate.key === option.id)
          if (row === undefined) throw new Error(t('error.load'))
          const outcome = await select(session.sessionId, row.selection)
          if (outcome !== undefined && !outcome.ok) {
            throw new Error(outcome.error.code === 'session/writer-held'
              ? t('error.sessionInUse')
              : t('error.select', { message: `${outcome.error.code}: ${outcome.error.message}` }))
          }
        },
      },
    }), 'moran-model-picker: /model command')
  })
}
