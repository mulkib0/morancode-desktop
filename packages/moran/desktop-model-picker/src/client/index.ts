/**
 * MoRan composer model picker (41번 '다섯 모두'). Replaces the disabled
 * ui-model-selection row: declares `conversation.input.model` with the same
 * `.label` and `.options` child seats, registers the `/model` command, reads
 * `session/modelCatalog` once per Host generation (again on every
 * `llm/models-updated` and related Host signal), and submits `session/selectModel`.
 * The current model comes from each Session's `modelSelection` projection and
 * falls back to the catalog default until the Session records one.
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
import { PickerCatalog } from './catalog.ts'
import type { ModelPickerInjected, SelectOutcome } from './contract.ts'
import { ModelCommandIcon } from './Glyphs.tsx'
import { ModelPicker } from './ModelPicker.tsx'
import { buildView, projectedSelection } from './rows.ts'
import { CATALOG_SIGNALS, MODEL_SEAT_CHILDREN } from './seat.ts'
import { de, en, es, fr, ja, ko, pt, ru, zh } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'moran-model-picker'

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
      select: selection => select(sessionId, selection),
    }),
  }, ModelPicker))

  ctx.inject(['commandUi'], (scope: ClientContext) => {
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
          const state = catalog.getSnapshot()
          const recorded = projectedSelection(sessions.binding(session.sessionId)?.session.projections.faceOf('modelSelection').getSnapshot())
          const current = recorded ?? state.value?.default ?? null
          const view = buildView(state.value, current)
          const rows: SelectOption[] = view.rows.map(row => ({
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
          return rows
        },
        onSelect: async (option, session) => {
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
