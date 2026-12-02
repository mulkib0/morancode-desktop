/**
 * 학생 수업 대화 화면의 Client 기여를 붙인다: 사전 `literacyLesson`, 활동 카드 등록부, 첫 말 전 본문 맨 위 수업 칸(`conversation.start.body`),
 * 첫 말 뒤 대화 흐름 끝 수업 칸(`conversation.chat.end`), 입력창 위 수업 칸(`conversation.input.dock`, 잠금 · 거부 줄),
 * 남긴 카드 한 줄(Chat 노드 `literacy-card`), 대화 머리 칩, 머리 아래 단계 표시줄(`conversation.session.header.below`), 오른쪽 판 수업 탭.
 * 각 기여는 자기가 쓰는 서비스가 있을 때만 붙는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import type {} from '@morancode/literacy/remote'
import type { DomainId } from '@morancode/literacy/types'
import { NS as HUB_NS } from '../locales.ts'
import { createLessonActions } from './actions.ts'
import { PredictFirstCard, RefineQuestionCard } from './cards-w7.tsx'
import { VerifyAnswerCard } from './cards-w8.tsx'
import { CriteriaCheckCard, CriteriaPlanCardView, DivideWorkCard } from './cards-w9.tsx'
import { DidPane, RecordPane, VerifyPane, type LessonPaneInjected } from './panes.tsx'
import { LessonDock, LessonFlowEnd, LessonStart, type LessonDockInjected } from './LessonDock.tsx'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type LessonKey } from './locales.ts'
import {
  createLessonDrafts, createLessonViewRegistry, type LessonActivityView, type LessonDrafts, type LessonTab, type LessonViewRegistry,
} from './registry.ts'
import { REFUSAL_REASONS } from './model.ts'
import { LESSON_CARD_NODE, lessonCardDefinition, LessonCardLine, LessonSeeChip, LessonStageHeader } from './thread.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 학생 수업 대화 화면 문구. */
    'literacyLesson': LessonKey
  }
}

/** 이 패키지가 등록하는 활동 카드. */
export const DEFAULT_LESSON_VIEWS: readonly LessonActivityView[] = [
  { id: 'predict-first', kinds: ['predict-first'], component: PredictFirstCard },
  { id: 'refine-question', kinds: ['refine-question'], component: RefineQuestionCard },
  { id: 'verify-answer', kinds: ['verify-answer'], component: VerifyAnswerCard },
  { id: 'divide-work', kinds: ['divide-work'], component: DivideWorkCard },
  { id: 'criteria-and-plan', kinds: ['criteria-and-plan'], component: CriteriaPlanCardView },
  { id: 'review-agent-work', kinds: ['review-agent-work'], component: CriteriaCheckCard },
]

/** 오른쪽 판 수업 탭 구현 id(본문 slot key). */
export const LESSON_TAB_IDS: Readonly<Record<LessonTab, string>> = {
  verify: '@morancode/literacy/lesson-verify',
  record: '@morancode/literacy/lesson-record',
  did: '@morancode/literacy/lesson-did',
}

/** 오른쪽 판 수업 탭 종류 이름. */
export const LESSON_TAB_KINDS: Readonly<Record<LessonTab, string>> = {
  verify: 'literacyVerify',
  record: 'literacyRecord',
  did: 'literacyDid',
}

/**
 * Client 대화 목록 서비스인지 본다. 이 Client 프로그램은 Host 타입(`@morancode/literacy/types`)을 같이 읽어
 * `Context.sessions`가 Host의 `SessionStore`로 합쳐지므로, Client 서비스의 `binding`을 이 검사로 고른다.
 * @param value - `sessions` 서비스.
 * @returns Client `ISessions`이면 `true`.
 */
export function isClientSessions(value: unknown): value is ISessions {
  return typeof value === 'object' && value !== null && typeof (value as { binding?: unknown }).binding === 'function'
}

/** 다른 작업이 수업 대화 화면에 더하는 것. */
export interface LessonContributions {
  /** 활동 카드 등록부. 같은 활동 종류를 다시 등록하면 나중 것이 이긴다. */
  readonly views: LessonViewRegistry
}

/**
 * 수업 대화 화면 기여를 붙인다.
 * @param ctx - Client 플러그인 수명.
 * @returns 다른 작업이 카드를 더하는 등록부.
 */
export function mountLesson(ctx: Context): LessonContributions {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: lesson dictionaries')
  const views = createLessonViewRegistry()
  for (const view of DEFAULT_LESSON_VIEWS) ctx.effect(() => views.register(view), `moran-literacy: lesson view ${view.id}`)
  const hub = ctx.locale.bind(HUB_NS)
  const t = ctx.locale.bind(NS)
  // 대화마다 한 벌. 카드(입력창 위)와 오른쪽 판이 같은 초안을 본다.
  const drafts = new Map<SessionId, LessonDrafts>()
  ctx.effect(() => () => { drafts.clear() }, 'moran-literacy: lesson drafts')
  const draftsFor = (sessionId: SessionId): LessonDrafts => {
    const known = drafts.get(sessionId)
    if (known !== undefined) return known
    const created = createLessonDrafts()
    drafts.set(sessionId, created)
    return created
  }
  const openFile = (sessionId: SessionId, path: string): void => {
    ctx.get('sidebarRight')?.openResource(sessionFileAddress(sessionId, path))
  }
  const domainLabel = (domain: DomainId): string => hub(`domain.${domain}`)

  ctx.inject(['remote.literacyLesson', 'conversation', 'uiConversation', 'sessions'], (scope) => {
    scope.uiConversation.events.register(lessonCardDefinition)
    scope.slots.inject('conversation.chat.node', () => scope.slots.register({ name: 'conversation.chat.node', key: LESSON_CARD_NODE, locale: NS }, LessonCardLine))
    scope.slots.inject('conversation.session.header.actions', () => scope.slots.register({
      name: 'conversation.session.header.actions',
      id: 'moran-literacy.lesson-see',
      // 수업 제작 칩(-5) 다음, 백그라운드 작업(20) 앞.
      order: -4,
      locale: NS,
    }, LessonSeeChip))
    scope.slots.inject('conversation.session.header.below', () => scope.slots.register({
      name: 'conversation.session.header.below',
      id: 'moran-literacy.lesson-stages',
      locale: NS,
    }, LessonStageHeader))
    const openTab = (sessionId: SessionId, tab: LessonTab): void => {
      ctx.get('sidebarRight')?.openTabIn(sessionId, LESSON_TAB_KINDS[tab])
    }
    const draft = (sessionId: SessionId, text: string): void => {
      const sessions: unknown = scope.get('sessions')
      const binding = isClientSessions(sessions) ? sessions.binding(sessionId) : undefined
      if (binding !== undefined) scope.conversation.input.requestDraftInitialization(binding, { prompt: text, whenDraftExists: 'replace' })
    }
    // 대화마다 한 번 만든 값을 다시 준다: 칸이 다시 그려져도 잠금 효과와 동작이 같은 값을 본다.
    for (const reason of Object.keys(REFUSAL_REASONS)) {
      scope.effect(() => scope.conversation.refusals.claim(reason), `moran-literacy: refusal ${reason}`)
    }
    const injected = new Map<SessionId, LessonDockInjected>()
    scope.effect(() => () => { injected.clear() }, 'moran-literacy: lesson dock values')
    const dockValues = (sessionId: SessionId): LessonDockInjected => {
      const known = injected.get(sessionId)
      if (known !== undefined) return known
      const value: LessonDockInjected = {
        hooks: { lessonViews: views.views },
        actionsFor: state => createLessonActions({
          remote: scope.remote.literacyLesson,
          sessionId,
          state,
          openTab: (tab) => { openTab(sessionId, tab) },
          openFile: (path) => { openFile(sessionId, path) },
          draft: (text) => { draft(sessionId, text) },
        }),
        setLock: (reason) => { scope.conversation.blocks.set(sessionId, reason === undefined ? undefined : { reason }) },
        claimStart: () => scope.conversation.starts.claim(sessionId),
        setPlaceholder: (text) => { scope.conversation.placeholders.set(sessionId, text) },
        domainLabel,
        drafts: draftsFor(sessionId),
      }
      injected.set(sessionId, value)
      return value
    }
    scope.slots.inject('conversation.input.dock', () => scope.slots.register({
      name: 'conversation.input.dock',
      id: 'moran-literacy.lesson',
      // 할 일(0) · 목표(10) 띠보다 위.
      order: -10,
      locale: NS,
      inject: dockValues,
    }, LessonDock))
    scope.slots.inject('conversation.chat.end', () => scope.slots.register({
      name: 'conversation.chat.end',
      id: 'moran-literacy.lesson',
      locale: NS,
      inject: dockValues,
    }, LessonFlowEnd))
    scope.slots.inject('conversation.start.body', () => scope.slots.register({
      name: 'conversation.start.body',
      id: 'moran-literacy.lesson',
      locale: NS,
      inject: dockValues,
    }, LessonStart))
  })

  ctx.inject(['sidebarRightTabs'], (scope) => {
    const pane: LessonPaneInjected = { draftsFor, openFile }
    const bodies = { verify: VerifyPane, record: RecordPane, did: DidPane } as const
    for (const tab of ['verify', 'record', 'did'] as const) {
      scope.effect(() => scope.sidebarRightTabs.register({
        id: LESSON_TAB_IDS[tab],
        kind: LESSON_TAB_KINDS[tab],
        priority: 'builtin',
        title: () => t(`tab.${tab}`),
      }), `moran-literacy: lesson tab ${tab}`)
      scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
        name: 'sidebar.right.pane.tab',
        key: LESSON_TAB_IDS[tab],
        locale: NS,
        inject: () => pane,
      }, bodies[tab]))
    }
  })

  return { views }
}
