/**
 * Client 기여를 붙이는 곳: 사전, Remote `literacy` 마운트, `main` 화면 `literacy`, 레일 줄 `sidebar.panellist`(id `literacy`, 순서 20).
 * Remote를 먼저 올리고 그것을 부르는 UI를 그 뒤에 붙이며, 내릴 때는 UI를 먼저 거둔다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@morancode/literacy/remote'
import { createHubSource, hubRole, hubTraining } from './hub-source.ts'
import { LiteracyPage, type LiteracyHubActions, type LiteracyPageInjected } from './LiteracyPage.tsx'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type LiteracyKey } from './locales.ts'
import { LiteracyPanelIcon, type LiteracyPanelIconInjected } from './PanelIcon.tsx'
import { mountDeploy } from './deploy/mount.ts'
import { createDialogControl, type CreateDialogControl } from './studio/CreateLessonDialog.tsx'
import { mountStudio } from './studio/mount.ts'
import { mountLesson } from './lesson/mount.ts'
import { mountTestCheck } from './studio-tests/mount.ts'
import { mountGrowth } from './growth/mount.ts'
import { mountSubmit } from './submit/mount.ts'
import { mountReview } from './review/mount.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** AI 리터러시 화면과 레일 칸 문구. */
    'literacy': LiteracyKey
  }
}

/** 레일 줄과 `main` 화면이 같이 쓰는 id. */
export const PANEL_ID = 'literacy' as MainPanelId

/** 레일 줄 순서: 플러그인(0) · 예약된 작업(10) 다음. */
export const PANEL_ORDER = 20

/** Remote를 올리기 전에 있어야 하는 서비스. */
export const inject = ['remote', 'slots', 'locale', 'layout']

/**
 * 허브 동작. 칸이 없는 동작의 단추는 잠겨 있다. 나눈 수업 · 수업 추가를 맡는 작업이 여기에 칸을 채운다.
 * @param dialog - '수업 플러그인 만들기' 창(U1-studio).
 * @returns 허브 동작.
 */
function hubActions(dialog: CreateDialogControl): LiteracyHubActions {
  return { createLesson: (template) => { dialog.open(template) } }
}

/**
 * Remote 기여를 올리고, 그것을 부르는 화면과 레일 줄을 붙인다.
 * @param ctx - Client 플러그인 수명.
 * @param contribution - 생성된 Remote `literacy` 정의.
 * @returns 화면 · 레일 줄과 Remote를 차례로 거두는 해제 함수.
 */
export async function mountLiteracy(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: dictionaries')
  const unmountRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.literacy', ...inject.slice(1)], registerUi)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmountRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}

function registerUi(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  const source = createHubSource({
    account: () => ctx.remote.literacy.account(),
    listLessons: () => ctx.remote.literacy.listLessons(),
  })
  // 반 배포 · 받기(U4-deploy-receive): 허브를 읽은 뒤 계정 역할로 반 데이터를 읽는다. 연수 코드 계정은 서버가 거절하므로 읽지 않는다.
  const refresh = (): void => {
    void source.refresh().then(() => {
      const hub = source.snapshot.getSnapshot()
      return hubTraining(hub) ? undefined : classes.source.refresh(hubRole(hub))
    })
  }
  const classes = mountDeploy(ctx, { refresh })
  // 수업 만들기 창 · 오른쪽 판 수업 편집 · 대화 머리 칩(U1-studio).
  const dialog = createDialogControl()
  const studio = mountStudio(ctx, { snapshot: source.snapshot, refresh, dialog })
  // 학생으로 시험 · 답 짚기 · 시험 문장 · 수업 점검(U3-test-check). 점검 탭의 '반에 배포'는 U4 배포 창을 연다.
  mountTestCheck(ctx, { studio, deploy: classes.opener })
  // 학생 수업 대화 화면(U2-student-cards): 활동 카드 · 단계 표시줄 · 대화 머리 칩 · 입력창 잠금.
  const lesson = mountLesson(ctx)
  // 돌아보기 카드 · 선생님께 내기 · 학생 성장 지도(U5-submit-growth). 낸 뒤 성장 지도를 다시 읽는다.
  const growth = mountGrowth(ctx, source.snapshot)
  mountSubmit(ctx, { lesson, submitted: growth.refresh })
  // 제출물 검토 · 수업 돌아보기 · 바뀐 점 · 나누기 · 나눈 수업 고쳐 쓰기(U6-review).
  const review = mountReview(ctx, { studio, hub: source.snapshot, refreshHub: refresh, dialog })
  const injected: LiteracyPageInjected = {
    hooks: { hub: source.snapshot, classes: classes.source.snapshot, growth: growth.snapshot, review: review.inbox },
    onRetry: refresh,
    actions: {
      ...hubActions(dialog),
      openLesson: studio.openLesson,
      ...classes.teacher,
      ...classes.student,
      addLesson: classes.student.enterCode,
      ...review.actions,
    },
    classText: classes.text,
    reviewText: () => review.text,
  }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => injected }, LiteracyPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: PANEL_ORDER,
    locale: NS,
    label: () => t('panel'),
    inject: (): LiteracyPanelIconInjected => ({ hooks: { classes: classes.source.snapshot } }),
  }, LiteracyPanelIcon))
  // 화면을 열 때마다 다시 읽어 다른 창 · 편집기에서 고친 수업 파일을 따라간다.
  let active = false
  const follow = (): void => {
    const now = ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL_ID
    if (now && !active) refresh()
    active = now
  }
  ctx.effect(() => ctx.layout.panelInfo.subscribe(follow), 'moran-literacy: refresh on open')
  follow()
}
