/**
 * moran.school 계정의 역할 · 학교를 읽는 얇은 어댑터. 이 패키지에서 계정을 읽는 곳은 여기 하나다.
 *
 * 지금은 `<MORAN_HOME>/credentials.json`을 `@morancode/desktop-models`의 `readMoranCredentials`와 같은 규칙
 * (`version: 1`, 비지 않은 `token`)으로 읽고, 그 파일에 Desktop이 함께 적는 `role` · `name` · `username` ·
 * `organization`과 연수 코드 표시(`kind: 'training'`)를 꺼낸다. desktop-models에 Host 계정 서비스가 생기면 `readLiteracyAccount`의 몸만 그 서비스 호출로 바꾼다.
 * 토큰은 읽기만 하고 돌려주지 않는다.
 * @module @morancode/literacy/account
 */

import { readFile } from 'node:fs/promises'
import type { LiteracyAccount, LiteracyRole } from './model.ts'

/** 로그인하지 않은 실행의 계정. */
const SIGNED_OUT = { role: null, name: null, username: null, organization: null } as const

/**
 * 계정을 읽는다. 호출마다 파일을 다시 읽어 다시 로그인을 따라간다.
 * @param credentialsPath - `credentials.json` 경로.
 * @param roleOverride - 계정 역할 대신 쓸 역할(개발 · 시험용).
 * @returns 계정 사실. 파일이 없거나 꼴이 맞지 않으면 모든 칸이 `null`인 계정.
 */
export async function readLiteracyAccount(credentialsPath: string, roleOverride?: LiteracyRole): Promise<LiteracyAccount> {
  const facts = await readCredentialFacts(credentialsPath)
  if (roleOverride !== undefined) return { ...facts, role: roleOverride, roleSource: 'override' }
  return { ...facts, roleSource: facts.role === null ? 'none' : 'account' }
}

async function readCredentialFacts(path: string): Promise<Omit<LiteracyAccount, 'roleSource'>> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'))
  } catch (_unreadable: unknown) {
    // 파일이 없거나 JSON이 아니면 로그인하지 않은 실행과 같다. Desktop 셸이 로그인을 따로 안내한다.
    return SIGNED_OUT
  }
  if (typeof parsed !== 'object' || parsed === null) return SIGNED_OUT
  const record = parsed as Record<string, unknown>
  if (record.version !== 1 || typeof record.token !== 'string' || record.token.trim() === '') return SIGNED_OUT
  const role = record.role === 'teacher' || record.role === 'student' ? record.role : null
  return {
    role, name: textOf(record.name), username: textOf(record.username), organization: textOf(record.organization),
    ...(record.kind === 'training' ? { training: true } : {}),
  }
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}
