/**
 * 시작 때 계정 판정과 계정별 Harness 홈. 네트워크를 쓰지 않고 `credentials.json`만 본다.
 * 토큰이 서버에서 끊겼는지는 여기서 알 수 없고, Host가 뜬 뒤 모델 호출이 401을 받을 때 드러난다.
 */

import { join } from 'node:path'
import type { MoranCredentials } from './credentials.ts'
import { moranAccountKey } from './device-flow.ts'

/** 앱을 열 수 있는 역할. 그 밖의 값(파일에 적힌 다른 글자 포함)은 `role-denied`다. */
export const MORAN_ALLOWED_ROLES: readonly NonNullable<MoranCredentials['role']>[] = ['teacher', 'student']

/** 렌더러가 받는 계정 정보. 토큰과 원점은 넣지 않는다. */
export interface MoranAccountInfo {
  readonly name: string | null
  readonly role: 'teacher' | 'student'
  readonly username: string
  readonly organization: string | null
  /** 학생이 든 반의 이름. 반이 없거나 CLI가 파일을 다시 써 빠졌으면 null이다. */
  readonly classroom: string | null
}

/** 앱을 열 수 있는 계정. */
export interface MoranActiveAccount {
  readonly publicUrl: string
  readonly info: MoranAccountInfo
}

/** 시작 판정. `ready`와 `local`이면 바로 Host로, `sign-in`이면 환영 창으로 간다. */
export type MoranStartupDecision =
  | { readonly kind: 'ready'; readonly account: MoranActiveAccount }
  /** 로그인 없이 시작하기를 골라 둔 실행(`local-start.ts`). 계정이 없다. */
  | { readonly kind: 'local' }
  | { readonly kind: 'sign-in'; readonly reason: 'missing' | 'no-username' | 'no-role' | 'role-denied' }

/**
 * 쓸 수 있는 계정이 있으면 계정이 먼저다. 없을 때만 로그인 없이 시작하기 표시를 본다.
 * @param credentials - 읽은 `credentials.json`(없으면 undefined).
 * @param localStart - 로그인 없이 시작하기 표시가 있는지(`readMoranLocalStart`).
 * @returns 계정이 없거나 아이디가 없거나 `role`이 없거나 허용되지 않으면, 표시가 있을 때 로컬 모드이고 없을 때 로그인이 필요하다.
 */
export function decideMoranStartup(credentials: MoranCredentials | undefined, localStart = false): MoranStartupDecision {
  const signIn = (reason: 'missing' | 'no-username' | 'no-role' | 'role-denied'): MoranStartupDecision =>
    localStart ? { kind: 'local' } : { kind: 'sign-in', reason }
  if (credentials === undefined) return signIn('missing')
  const username = credentials.username?.trim()
  if (!username) return signIn('no-username')
  // role이 없는 옛 파일은 판정할 수 없어 다시 로그인하게 한다.
  if (credentials.role === undefined) return signIn('no-role')
  if (!MORAN_ALLOWED_ROLES.includes(credentials.role)) return signIn('role-denied')
  return {
    kind: 'ready',
    account: {
      publicUrl: credentials.publicUrl,
      info: {
        name: credentials.name ?? null,
        role: credentials.role,
        username,
        organization: credentials.organization ?? null,
        classroom: credentials.classroom?.name ?? null,
      },
    },
  }
}

/**
 * CLI 계정 런타임 폴더(`<MORAN_HOME>/accounts/<key>`) 아래 데스크톱 전용 Harness 홈.
 * @param moranHome - MoRan 홈 폴더.
 * @param account - 앱을 여는 계정.
 * @returns `DSH_HOME`으로 쓸 절대 경로.
 */
export function moranDshHome(moranHome: string, account: MoranActiveAccount): string {
  return join(moranHome, 'accounts', moranAccountKey(account.publicUrl, account.info.username), 'dsh')
}
