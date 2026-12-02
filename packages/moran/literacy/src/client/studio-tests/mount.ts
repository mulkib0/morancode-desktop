/**
 * 학생으로 시험 · 답 짚기 · 시험 문장 · 수업 점검의 Client 기여를 붙인다: 스튜디오 판의 '시험'(60) · '점검'(70) 탭,
 * 판 아래 줄 '학생으로 시험' 동작, 시험 대화의 '답 짚기' 단추와 카드, `review_lesson` 도구 줄.
 * 각 기여는 자기가 쓰는 서비스가 있을 때만 붙는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@morancode/literacy/remote'
import type { LessonDraft } from '@morancode/literacy/types'
import { NS } from '../locales.ts'
import { STUDIO_KIND, type StudioContributions } from '../studio/mount.ts'
import type { StudioActions } from '../studio/registry.ts'
import { createCheckSources } from './check-source.ts'
import { createChecksTab, type DeployOpener } from './ChecksPane.tsx'
import { createFlagStores } from './flag.ts'
import { FlagAction, FlagCards, type FlagInjected } from './FlagParts.tsx'
import { REVIEW_LESSON_TOOL, ReviewLessonRow } from './ReviewLessonRow.tsx'
import { TestsPane } from './TestsPane.tsx'

/** 탭 id. */
export const TEST_CHECK_TAB_IDS = { tests: 'tests', checks: 'checks' } as const

/** `mountTestCheck`가 받는 것. */
export interface TestCheckOptions {
  /** 스튜디오 판(`mountStudio`의 반환값). */
  readonly studio: StudioContributions
  /** '반에 배포' 창(U4). 아직 붙지 않았으면 `undefined`를 돌려준다. */
  readonly deploy: () => DeployOpener | undefined
}

/**
 * 판 동작에 '학생으로 시험'을 더한다. 다른 동작(예: U4)은 그대로 둔다.
 * @param actions - 판 동작.
 * @param testAsStudent - 시험 동작. `undefined`면 뺀다.
 * @returns 바뀐 판 동작.
 */
export function withTestAction(actions: StudioActions, testAsStudent: ((draft: LessonDraft) => void) | undefined): StudioActions {
  const { testAsStudent: _previous, ...rest } = actions
  return testAsStudent === undefined ? rest : { ...rest, testAsStudent }
}

/**
 * 기여를 붙인다.
 * @param ctx - `remote.literacy`가 주입된 Client 컨텍스트.
 * @param options - 스튜디오 판과 배포 창.
 */
export function mountTestCheck(ctx: Context, options: TestCheckOptions): void {
  const { studio } = options
  ctx.effect(() => studio.tabs.register({
    id: TEST_CHECK_TAB_IDS.tests,
    order: 60,
    icon: 'play',
    label: t => t('studio.tab.tests'),
    Body: TestsPane,
  }), 'moran-literacy: studio tab tests')

  // 판을 그 대화에 열고 탭을 고른다. 판 서비스가 없으면 아무것도 하지 않는다.
  const openStudio = (sessionId: SessionId, tab: string): void => {
    studio.tabs.select(tab)
    ctx.get('sidebarRight')?.openTabIn(sessionId, STUDIO_KIND)
  }

  ctx.inject(['remote.literacyLesson', 'uiWorkspace'], (scope) => {
    const testAsStudent = (draft: LessonDraft): void => {
      void (async () => {
        const opened = await scope.remote.literacyLesson.startLessonSession({
          lessonId: draft.detail.summary.id, mode: 'test', title: ctx.locale.bind(NS)('studio.next.test'),
        })
        if (!opened.ok) {
          scope.logger('moran-literacy').warn('test session failed', opened.error.code)
          return
        }
        scope.uiWorkspace.openSession(opened.value.sessionId)
        studio.tabs.select(TEST_CHECK_TAB_IDS.tests)
        studio.openWhenShown(opened.value.sessionId)
      })()
    }
    scope.effect(() => {
      studio.actions.set(withTestAction(studio.actions.getSnapshot(), testAsStudent))
      return () => { studio.actions.set(withTestAction(studio.actions.getSnapshot(), undefined)) }
    }, 'moran-literacy: test as student')
  })

  ctx.inject(['remote.literacyCheck'], (scope) => {
    const sourceFor = createCheckSources(scope.remote.literacyCheck)
    const checks = createChecksTab({ sourceFor, deploy: options.deploy, now: () => Date.now() })
    scope.effect(() => studio.tabs.register({
      id: TEST_CHECK_TAB_IDS.checks,
      order: 70,
      icon: 'checkC',
      label: t => t('studio.tab.checks'),
      Body: checks.Body,
      status: checks.Status,
    }), 'moran-literacy: studio tab checks')
    scope.slots.inject('tool.call.toolview', () => scope.slots.register({ name: 'tool.call.toolview', key: REVIEW_LESSON_TOOL, locale: NS }, ReviewLessonRow))

    const storeFor = createFlagStores(scope.remote.literacyCheck)
    const injected = new Map<SessionId, FlagInjected>()
    scope.effect(() => () => { injected.clear() }, 'moran-literacy: flag values')
    const flagValues = (sessionId: SessionId): FlagInjected => {
      const known = injected.get(sessionId)
      if (known !== undefined) return known
      const store = storeFor(sessionId)
      const value: FlagInjected = { hooks: { flags: store.entries }, store, openStudio: (tab) => { openStudio(sessionId, tab) } }
      injected.set(sessionId, value)
      return value
    }
    scope.slots.inject('conversation.chat.assistant-actions', () => scope.slots.register({
      name: 'conversation.chat.assistant-actions',
      id: 'moran-literacy.flag',
      // 좋아요 · 싫어요(10) 다음.
      order: 20,
      locale: NS,
      inject: flagValues,
    }, FlagAction))
    scope.slots.inject('conversation.chat.turnTail', () => scope.slots.register({
      name: 'conversation.chat.turnTail',
      id: 'moran-literacy.flag',
      order: 10,
      locale: NS,
      inject: flagValues,
    }, FlagCards))
  })
}
