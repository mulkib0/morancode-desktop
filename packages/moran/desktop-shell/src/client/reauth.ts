/**
 * 모델 호출이 401로 거절되면(`@morancode/desktop-models`의 `ACCOUNT_TOKEN_INVALID`) 셸에 다시 로그인을 맡긴다.
 * 셸이 확인 대화상자를 띄우고, 확인하면 이 컴퓨터의 로그인 정보를 지운 뒤 환영 창으로 다시 시작한다.
 * 세션에 새로 붙는 `turn/end`만 본다: 기록을 다시 읽거나 넘길 때 보이는 옛 실패는 알리지 않는다(ui-chat의 할당량 알림과 같은 규칙).
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the Session source registry merge (ctx.uiSession).
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { MoranDesktopApi } from './account.ts'

/** desktop-models가 401·로그인 없음·계정 바뀜에 붙이는 실패 코드. */
export const TOKEN_REJECTED_CODE = 'ACCOUNT_TOKEN_INVALID'

type SessionBinding = Parameters<Parameters<ClientContext['uiSession']['provide']>[0]['resolve']>[0]

/**
 * 열린 세션마다 새 턴 실패를 보고, 토큰 거절이면 셸의 다시 로그인 동작을 한 번 부른다.
 * @param ctx - 셸 플러그인 Context. 세션 구독은 이 fiber와 함께 풀린다.
 * @param bridge - `window.moran`.
 * @param signedOut - 로그인 없이 연 실행이면 true. 그때는 지울 로그인이 없어 셸을 부르지 않는다.
 */
export function watchTokenRejection(ctx: ClientContext, bridge: Pick<MoranDesktopApi, 'reauthenticate'>, signedOut: () => boolean): void {
  const watched = new WeakSet<SessionBinding>()
  const disposers = new Set<() => unknown>()
  let asking = false
  const ask = (): void => {
    // 셸도 대화상자를 하나만 띄우지만, 같은 실패가 여러 세션에서 와도 부르기를 한 번으로 줄인다.
    if (asking || signedOut()) return
    asking = true
    bridge.reauthenticate().catch((error: unknown) => {
      console.error('moran-shell: reauthenticate bridge failed', error)
    }).finally(() => { asking = false })
  }
  ctx.effect(() => () => {
    for (const dispose of disposers) void dispose()
    disposers.clear()
  }, 'moran-shell: token rejection watchers')
  ctx.uiSession.provide({
    resolve: (binding) => {
      if (watched.has(binding)) return {}
      watched.add(binding)
      const dispose = binding.ctx.effect(() => binding.eventSource.subscribe(() => {
        const { change } = binding.eventSource.getSnapshot()
        if (change.kind !== 'append') return
        if (change.entries.some(({ event }) => event.type === 'turn/end' && event.data.reason.kind === 'error'
          && event.data.reason.error.code === TOKEN_REJECTED_CODE)) ask()
      }), 'moran-shell: token rejection')
      disposers.add(dispose)
      return {}
    },
  })
}
