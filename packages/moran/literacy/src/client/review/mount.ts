/**
 * 검토하고 수업 고치기(시안 `#w12`)의 Client 기여: 사전 `literacyReview`, 검토 화면 `main` `literacy-review`, 나눈 수업 화면
 * `main` `literacy-shared`, 수업 나누기 창(`shell.overlay`), 스튜디오 '바뀐 점' 탭(순서 80), 만들기 창 '다른 선생님 수업 고쳐 쓰기' 틀.
 * 두 화면은 레일 줄이 없고 허브에서 들어온다(`ReviewContributions.actions`).
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@morancode/literacy/remote'
import type { DeploymentId, DomainId, LessonId, ShareId } from '@morancode/literacy/types'
import { hubTraining, type HubSnapshot } from '../hub-source.ts'
import { NS as HUB_NS } from '../locales.ts'
import { createChangesTab } from '../studio-changes/ChangesPane.tsx'
import { createChangesSources } from '../studio-changes/source.ts'
import type { CreateDialogControl } from '../studio/CreateLessonDialog.tsx'
import type { StudioContributions } from '../studio/mount.ts'
import { STUDIO_TAB_IDS } from '../studio/tabs.ts'
import { createShareDialogControl, ShareDialog, type ShareDialogInjected } from '../share/ShareDialog.tsx'
import { SharedPage, type SharedPageInjected } from '../share/SharedPage.tsx'
import { createSharedSource } from '../share/source.ts'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type ReviewKey } from './locales.ts'
import type { ReviewT } from './model.ts'
import { ReviewPage, type ReviewPageInjected } from './ReviewPage.tsx'
import { createReviewSource, type ReviewInboxRemote, type ReviewInboxSnapshot, type ReviewView } from './source.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 검토 · 돌아보기 · 바뀐 점 · 나누기 · 나눈 수업 문구. */
    'literacyReview': ReviewKey
  }
}

/** 검토 화면 `main` 키. */
export const REVIEW_PANEL_ID = 'literacy-review' as MainPanelId

/** 나눈 수업 화면 `main` 키. */
export const SHARED_PANEL_ID = 'literacy-shared' as MainPanelId

/** 스튜디오 '바뀐 점' 탭 id. 순서는 '시험'(60) · '점검'(70) 다음 80. */
export const CHANGES_TAB_ID = 'changes'

/** 허브가 부르는 동작. 반 서비스 Remote가 붙기 전에 부르면 아무것도 하지 않는다. */
export interface ReviewHubActions {
  /**
   * 검토 화면을 연다.
   * @param deploymentId - 배포. 없으면 첫 배포.
   * @param view - 보기. 없으면 제출물.
   */
  readonly openReview: (deploymentId?: DeploymentId, view?: ReviewView) => void
  /** 나눈 수업 화면을 연다(우리 학교). */
  readonly openShared: () => void
  /**
   * 수업 나누기 창을 연다.
   * @param lessonId - 수업 폴더.
   * @param name - 수업 이름.
   */
  readonly shareLesson: (lessonId: LessonId, name: string) => void
}

/** `mountReview`가 받는 것. */
export interface ReviewOptions {
  /** 스튜디오 판(`mountStudio`의 반환값). */
  readonly studio: StudioContributions
  /** 허브 스냅숏(선생님 계정이면 검토 데이터를 읽는다). */
  readonly hub: HostObservable<HubSnapshot>
  /** 허브를 다시 읽는다. */
  readonly refreshHub: () => void
  /** 수업 플러그인 만들기 창('다른 선생님 수업 고쳐 쓰기' 틀이 나눈 수업 화면을 연다). */
  readonly dialog: CreateDialogControl
}

/** `mountReview`가 돌려주는 것. */
export interface ReviewContributions {
  /** 허브 '검토할 것'이 읽는 배포 · 제출. */
  readonly inbox: HostObservable<ReviewInboxSnapshot>
  /** 허브 동작. */
  readonly actions: ReviewHubActions
  /** 허브 조각의 번역 함수. */
  readonly text: ReviewT
}

/**
 * 기여를 붙인다.
 * @param ctx - `remote.literacy`가 주입된 Client 컨텍스트.
 * @param options - 스튜디오 판 · 허브 · 만들기 창.
 * @returns 허브가 읽는 값과 동작.
 */
export function mountReview(ctx: Context, options: ReviewOptions): ReviewContributions {
  const { studio, hub, refreshHub } = options
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: review dictionaries')
  const t = ctx.locale.bind(NS)
  const hubT = ctx.locale.bind(HUB_NS)
  const domainLabel = (domain: DomainId): string => hubT(`domain.${domain}`)
  const warn = (code: string): void => { ctx.logger('moran-literacy').warn('review read failed', code) }
  let remote: ReviewInboxRemote | undefined
  const source = createReviewSource(() => remote, warn)
  const shareDialog = createShareDialogControl()
  let ready: { readonly openReview: () => void; readonly openShared: () => void } | undefined

  // 허브를 다시 읽을 때마다(선생님이면) 검토 데이터도 다시 읽는다. 연수 코드 계정은 서버가 거절하므로 읽지 않는다.
  const follow = (): void => {
    const now = hub.getSnapshot()
    if (now.kind === 'ready' && now.account.role !== 'student' && !hubTraining(now)) void source.refresh(source.inbox.getSnapshot().kind === 'ready')
  }
  ctx.effect(() => hub.subscribe(follow), 'moran-literacy: review follows hub')

  const actions: ReviewHubActions = {
    openReview(deploymentId, view = 'submissions') {
      source.focus.set({ deploymentId: deploymentId ?? null, view, submissionId: null })
      ready?.openReview()
    },
    openShared() { ready?.openShared() },
    shareLesson(lessonId, name) { shareDialog.open(lessonId, name) },
  }
  ctx.effect(() => options.dialog.setRemix(() => { actions.openShared() }), 'moran-literacy: remix template')

  ctx.inject(['remote.literacyReview', 'remote.literacyClassroom', 'remote.literacyAuthoring', 'uiWorkspace', 'layout'], (scope) => {
    const review = scope.remote.literacyReview
    const classroom = scope.remote.literacyClassroom
    remote = review
    scope.effect(() => () => { remote = undefined }, 'moran-literacy: review remote')
    follow()

    // 수업 폴더로 수업 제작 대화를 열고, 첫 말 뒤 판을 그 탭에 연다.
    const openAuthoring = async (folder: LessonId, tab: string): Promise<boolean> => {
      const opened = await scope.remote.literacyAuthoring.openAuthoringSession(folder)
      if (!opened.ok) {
        warn(opened.error.code)
        return false
      }
      scope.uiWorkspace.openSession(opened.value.sessionId)
      studio.tabs.select(tab)
      studio.openWhenShown(opened.value.sessionId)
      return true
    }

    const shared = createSharedSource(classroom)
    ready = {
      openReview() {
        if (source.inbox.getSnapshot().kind !== 'ready') void source.refresh()
        scope.layout.selectPanel(REVIEW_PANEL_ID)
      },
      openShared() {
        void shared.open('school')
        scope.layout.selectPanel(SHARED_PANEL_ID)
      },
    }
    scope.effect(() => () => { ready = undefined }, 'moran-literacy: review navigator')

    const reviewInjected: ReviewPageInjected = {
      hooks: { inbox: source.inbox, focus: source.focus },
      setFocus: (focus) => { source.focus.set(focus) },
      refresh: (quiet) => { void source.refresh(quiet) },
      submissionReview: id => review.submissionReview(id),
      returnReview: (id, request) => classroom.review(id, request),
      reflection: id => classroom.reflection(id),
      domainLabel,
      fixLesson: (folder) => { void openAuthoring(folder, CHANGES_TAB_ID) },
    }
    scope.slots.inject('main', () => scope.slots.register({ name: 'main', key: REVIEW_PANEL_ID, locale: NS, inject: () => reviewInjected }, ReviewPage))

    const sharedInjected: SharedPageInjected = {
      hooks: { shared: shared.snapshot },
      source: shared,
      domainLabel,
      async remix(shareId: ShareId) {
        const result = await review.remixShare(shareId)
        if (!result.ok) {
          warn(result.error.code)
          return false
        }
        refreshHub()
        // 복사한 수업 파일을 바로 볼 수 있게 첫 말 뒤 판을 '수업' 탭에 연다.
        return await openAuthoring(result.value.lessonId, STUDIO_TAB_IDS.lesson)
      },
      async withdraw(shareId: ShareId) {
        const result = await classroom.withdrawShare(shareId)
        if (result.ok) shared.remove(shareId)
        return result.ok
      },
    }
    scope.slots.inject('main', () => scope.slots.register({ name: 'main', key: SHARED_PANEL_ID, locale: NS, inject: () => sharedInjected }, SharedPage))

    const dialogInjected: ShareDialogInjected = {
      hooks: { dialog: shareDialog.state },
      onClose: () => { shareDialog.close() },
      lessonShares: id => review.lessonShares(id),
      shareLesson: request => review.shareLesson(request),
      withdrawShare: id => classroom.withdrawShare(id),
    }
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'moran-literacy.share',
      locale: NS,
      inject: () => dialogInjected,
    }, ShareDialog))

    const changes = createChangesTab({ sourceFor: createChangesSources(review, refreshHub), actions: studio.actions, t: () => t })
    scope.effect(() => studio.tabs.register({
      id: CHANGES_TAB_ID,
      order: 80,
      icon: 'list',
      label: () => t('changes.tab'),
      Body: changes.Body,
      status: changes.Status,
    }), 'moran-literacy: studio tab changes')
  })

  return { inbox: source.inbox, actions, text: t }
}
