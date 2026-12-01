/**
 * DeepSeek 계정 구독을 대신하는 자리. MoRan 레이어가 Host의 `deepseek-account` 행을 끄면 `account/watch`가
 * 알 수 없는 끝점이 되어 셸이 1초마다 다시 접속한다. main.ts는 구독 대신 이 함수를 부른다.
 * 로그인·로그아웃은 Host 앞의 `src/moran/startup.ts`와 `src/moran/account-actions.ts`가 맡는다.
 */

import type { DesktopAccountBackend } from '../account-backend.ts'

/**
 * `DesktopAccountBackend.watch`와 같은 인자를 받고 아무것도 구독하지 않는다.
 * @param _args - 쓰지 않는 구독 인자(upstream 호출 줄을 그대로 두려고 받는다).
 * @returns 할 일이 없는 해제 함수.
 */
export function moranSkipAccountWatch(..._args: Parameters<DesktopAccountBackend['watch']>): () => void {
  return () => {}
}
