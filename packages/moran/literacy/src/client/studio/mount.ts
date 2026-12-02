/**
 * 수업 만들기와 수업 편집의 Client 기여를 붙인다: 만들기 창(`shell.overlay`), 오른쪽 판 탭 `literacyStudio`,
 * 대화 머리 칩 '수업 제작', `check_lesson` 도구 줄, 플러그인 화면의 공식 항목 'AI 리터러시'.
 * 각 기여는 자기가 쓰는 서비스가 있을 때만 붙는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@morancode/literacy/remote'
import type { LessonCreateRequest, LessonId } from '@morancode/literacy/types'
import type { HubSnapshot } from '../hub-source.ts'
import { NS } from '../locales.ts'
import { AuthoringChip, StudioOpener, type AuthoringChipInjected } from './AuthoringChip.tsx'
import { CHECK_LESSON_TOOL, CheckLessonRow } from './CheckLessonRow.tsx'
import { CreateLessonDialog, type CreateDialogControl, type CreateLessonDialogInjected, type CreateOutcome } from './CreateLessonDialog.tsx'
import { LITERACY_PACKAGE, PluginItem, type PluginItemInjected } from './PluginItem.tsx'
import { createStudioTabRegistry, type StudioActions, type StudioTabRegistry } from './registry.ts'
import type { StudioTiming } from './source.ts'
import { StudioPane, type StudioPaneInjected } from './StudioPane.tsx'
import { DEFAULT_STUDIO_TABS } from './tabs.ts'

/** 오른쪽 판 탭 구현 id(본문 · 제목 slot key). */
export const STUDIO_TAB_ID = '@morancode/literacy/studio'

/** 오른쪽 판 탭 종류. */
export const STUDIO_KIND = 'literacyStudio'

/** 판의 저장 · 새로 읽기 시간. */
export const STUDIO_TIMING: StudioTiming = { saveDelay: 600, reloadDelay: 150, now: () => Date.now() }

/** 다른 작업이 판에 더하는 것. */
export interface StudioContributions {
  /** 판 탭 목록. `register`로 탭을 더한다. */
  readonly tabs: StudioTabRegistry
  /** 판의 단계 단추 동작. `set`으로 채운다(예: '학생으로 시험'). */
  readonly actions: SnapshotStore<StudioActions>
  /** 만든 수업 하나의 수업 제작 대화를 새로 열어 그 대화로 간다. 열 서비스가 아직 없으면 아무것도 하지 않는다. */
  readonly openLesson: (id: LessonId) => void
  /**
   * 막 만든 대화에 판을 연다. 첫 말 전 빈 대화에는 오른쪽 판이 서지 않으므로, 대화 머리가 설 때 한 번 연다.
   * @param sessionId - 막 연 대화.
   */
  readonly openWhenShown: (sessionId: SessionId) => void
}

/** `mountStudio`가 받는 허브 값. */
export interface StudioHub {
  /** 허브 스냅숏. */
  readonly snapshot: HostObservable<HubSnapshot>
  /** 허브를 다시 읽는다. */
  readonly refresh: () => void
  /** 만들기 창. */
  readonly dialog: CreateDialogControl
}

/**
 * 만들기 창이 실패 코드를 사전 키로 바꾼다.
 * @param code - Remote 실패 코드.
 * @returns 실패 결과.
 */
export function createFailure(code: string): CreateOutcome {
  if (code === 'literacy/lesson-name-invalid') return { ok: false, error: 'create.error.name' }
  if (code === 'literacy/lesson-exists') return { ok: false, error: 'create.error.exists' }
  return { ok: false, error: 'create.error.failed' }
}

/**
 * 수업 만들기 · 편집 기여를 붙인다.
 * @param ctx - `remote.literacy`가 주입된 Client 컨텍스트.
 * @param hub - 허브 스냅숏과 만들기 창.
 * @returns 다른 작업이 판에 탭과 동작을 더하는 곳.
 */
export function mountStudio(ctx: Context, hub: StudioHub): StudioContributions {
  const t = ctx.locale.bind(NS)
  const tabs = createStudioTabRegistry()
  for (const tab of DEFAULT_STUDIO_TABS) ctx.effect(() => tabs.register(tab), `moran-literacy: studio tab ${tab.id}`)
  const actions = createSnapshotStore<StudioActions>({}, { flush: 'sync' })
  // 만들기 창이나 허브가 막 연 수업 제작 대화. 첫 말 뒤 대화 머리가 서면 칩이 판을 한 번 연다.
  const pendingOpen = new Set<SessionId>()
  const openWhenShown = (sessionId: SessionId): void => { pendingOpen.add(sessionId) }
  let openAuthoring: ((id: LessonId) => Promise<void>) | null = null

  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({ name: 'tool.call.toolview', key: CHECK_LESSON_TOOL, locale: NS }, CheckLessonRow))
  // 공식 항목 중 맨 앞(웹 검색 20보다 앞).
  ctx.slots.inject('plugins.item', () => ctx.slots.register({
    name: 'plugins.item',
    id: LITERACY_PACKAGE,
    order: 10,
    label: () => t('panel'),
    locale: NS,
    inject: (): PluginItemInjected => ({ hooks: { hub: hub.snapshot }, refreshHub: hub.refresh }),
  }, PluginItem))

  ctx.inject(['remote.literacyAuthoring', 'uiWorkspace'], (scope) => {
    const create = async (request: Omit<LessonCreateRequest, 'author'>): Promise<CreateOutcome> => {
      // 계정에 이름이 있으면 Host가 그 이름을 쓰고, 없으면 화면 언어의 '선생님'을 만든이로 쓴다.
      const created = await scope.remote.literacyAuthoring.createLesson({ ...request, author: t('create.author') })
      if (!created.ok) return createFailure(created.error.code)
      // 수업 제작 프리셋은 목록에서 숨겨져 있어 Host가 작업 공간과 대화를 만들고 프리셋을 잠근다.
      const opened = await scope.remote.literacyAuthoring.openAuthoringSession(created.value.id)
      hub.refresh()
      if (!opened.ok) {
        // 폴더는 만들었다. 대화를 열지 못했으니 허브 목록에는 보이고, 창은 실패를 알린다.
        ctx.logger('moran-literacy').warn('authoring session failed', opened.error.code)
        return createFailure(opened.error.code)
      }
      openWhenShown(opened.value.sessionId)
      scope.uiWorkspace.openSession(opened.value.sessionId)
      return { ok: true }
    }
    scope.effect(() => {
      openAuthoring = async (id) => {
        const opened = await scope.remote.literacyAuthoring.openAuthoringSession(id)
        if (opened.ok) {
          openWhenShown(opened.value.sessionId)
          scope.uiWorkspace.openSession(opened.value.sessionId)
        } else ctx.logger('moran-literacy').warn('authoring session failed', opened.error.code)
      }
      return () => { openAuthoring = null }
    }, 'moran-literacy: open lesson')
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'moran-literacy.create-lesson',
      locale: NS,
      inject: (): CreateLessonDialogInjected => ({
        hooks: { dialog: hub.dialog.state },
        onClose: () => { hub.dialog.close() },
        onCreate: create,
      }),
    }, CreateLessonDialog))
  })

  ctx.inject(['remote.literacyAuthoring', 'sidebarRightTabs', 'sidebarRight'], (scope) => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: STUDIO_TAB_ID,
      kind: STUDIO_KIND,
      priority: 'builtin',
      title: () => t('studio.title'),
    }), 'moran-literacy: studio tab type')
    const injected: StudioPaneInjected = {
      hooks: { studioTabs: tabs.tabs, hub: hub.snapshot, studioActions: actions, studioFocus: tabs.focus },
      refreshHub: hub.refresh,
      remote: scope.remote.literacyAuthoring,
      timing: STUDIO_TIMING,
    }
    scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: STUDIO_TAB_ID,
      locale: NS,
      inject: () => injected,
    }, StudioPane))
    const chip: AuthoringChipInjected = {
      hooks: { hub: hub.snapshot },
      openStudio: (sessionId: SessionId) => { scope.sidebarRight.openTabIn(sessionId, STUDIO_KIND) },
      takePendingOpen: sessionId => pendingOpen.delete(sessionId),
    }
    scope.slots.inject('conversation.session.header.actions', () => scope.slots.register({
      name: 'conversation.session.header.actions',
      id: 'moran-literacy.studio-open',
      order: -6,
      inject: () => chip,
    }, StudioOpener))
    scope.slots.inject('conversation.session.header.actions', () => scope.slots.register({
      name: 'conversation.session.header.actions',
      id: 'moran-literacy.authoring',
      // 프리셋 이름(-10) 다음, 백그라운드 작업(20) 앞.
      order: -5,
      locale: NS,
      inject: () => chip,
    }, AuthoringChip))
  })

  return { tabs, actions, openLesson: (id) => { if (openAuthoring !== null) void openAuthoring(id) }, openWhenShown }
}
