/**
 * 돌아보기 · 선생님께 내기의 Client 기여: 사전 `literacySubmit`, 돌아보기 활동 카드(활동 카드 등록부의 `reflect`),
 * 입력창 위 내기 칸(`conversation.input.dock`), '선생님께 내기' 창과 토스트(`shell.overlay`).
 * 내기 칸 · 창 · 토스트는 Remote `literacySubmit`이 올라 있을 때만 붙는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@morancode/literacy/remote'
import type { DomainId } from '@morancode/literacy/types'
import { NS as HUB_NS } from '../locales.ts'
import { NS as LESSON_NS } from '../lesson/locales.ts'
import type { LessonContributions } from '../lesson/mount.ts'
import { createLiveToast, LiveToast } from '../live/LiveToast.tsx'
import { createSubmitControl } from './control.ts'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type SubmitKey } from './locales.ts'
import { ReflectCard } from './ReflectCard.tsx'
import { SubmitDialog, type SubmitDialogInjected } from './SubmitDialog.tsx'
import { SubmitPanel, type SubmitPanelInjected } from './SubmitPanel.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 돌아보기 · 선생님께 내기 문구. */
    'literacySubmit': SubmitKey
  }
}

/** 내기 칸 id. 수업 칸(`moran-literacy.lesson`, 순서 -10) 바로 아래. */
export const SUBMIT_PANEL_ID = 'moran-literacy.submit'

/** 돌아보기 카드 등록. */
export const REFLECT_VIEW = { id: 'reflect', kinds: ['reflect'], component: ReflectCard } as const

/**
 * 기여를 붙인다.
 * @param ctx - Client 플러그인 수명.
 * @param deps - 활동 카드 등록부와, 낸 뒤 성장 지도를 다시 읽는 함수.
 */
export function mountSubmit(ctx: Context, deps: { readonly lesson: LessonContributions; readonly submitted: () => Promise<void> }): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: submit dictionaries')
  ctx.effect(() => deps.lesson.views.register(REFLECT_VIEW), 'moran-literacy: reflect card')
  ctx.inject(['remote.literacySubmit'], (scope) => {
    const t = scope.locale.bind(NS)
    const hub = scope.locale.bind(HUB_NS)
    const lessonT = scope.locale.bind(LESSON_NS)
    const toast = createLiveToast()
    const control = createSubmitControl(scope.remote.literacySubmit, {
      t,
      resolve: copy => scope.locale.resolveText(copy),
      toast: toast.show,
      submitted: deps.submitted,
    })
    const domainLabel = (domain: DomainId): string => hub(`domain.${domain}`)
    const panels = new Map<SessionId, SubmitPanelInjected>()
    scope.effect(() => () => { panels.clear() }, 'moran-literacy: submit panel values')
    const panelValues = (sessionId: SessionId): SubmitPanelInjected => {
      const known = panels.get(sessionId)
      if (known !== undefined) return known
      const value: SubmitPanelInjected = { hooks: { plans: control.plans }, sessionId, control, lessonT, domainLabel }
      panels.set(sessionId, value)
      return value
    }
    const dialog: SubmitDialogInjected = { hooks: { dialog: control.dialog, plans: control.plans }, control }
    scope.slots.inject('conversation.input.dock', () => scope.slots.register({
      name: 'conversation.input.dock',
      id: SUBMIT_PANEL_ID,
      order: -9,
      locale: NS,
      inject: panelValues,
    }, SubmitPanel))
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'moran-literacy.submit', locale: NS, inject: () => dialog }, SubmitDialog))
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'moran-literacy.submit-toast',
      locale: NS,
      inject: () => ({ hooks: toast.hooks, dismiss: toast.dismiss }),
    }, LiveToast))
  })
}
