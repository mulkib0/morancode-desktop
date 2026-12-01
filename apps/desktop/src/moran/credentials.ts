/**
 * @license
 * Copyright 2026 MoRan (dorm-edu)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * moran CLI와 같이 쓰는 `<MORAN_HOME>/credentials.json` 읽기·쓰기.
 * 원본: morancode `packages/cli/src/moran/credentials.ts`. 파일 꼴과 권한(폴더 0700, 파일 0600)은 원본과 같다.
 * `@morancode/core`의 `Storage` 대신 `resolveMoranHome`을 쓰고, CLI 전용인 `MORAN_CLI_TOKEN` 덮어쓰기는 뺐다.
 */

import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { resolveMoranHome } from './config.ts'

/** 원본과 같은 꼴. 토큰은 이 파일 밖으로 나가지 않는다(렌더러·로그·명령줄 금지). */
export interface MoranCredentials {
  readonly version: 1
  readonly token: string
  /** 토큰을 발급한 원점(`https://www.moran.school`). */
  readonly publicUrl: string
  readonly username?: string
  readonly role?: 'student' | 'teacher'
  readonly name?: string
  /** `/session`이 준 학교 이름. */
  readonly organization?: string
  readonly savedAt: string
}

/** 원본과 같은 파일 이름. */
export const MORAN_CREDENTIALS_FILENAME = 'credentials.json'

/**
 * @param moranHome - MoRan 홈 폴더.
 * @returns `credentials.json` 경로.
 */
export function moranCredentialsPath(moranHome: string = resolveMoranHome()): string {
  return join(moranHome, MORAN_CREDENTIALS_FILENAME)
}

function isMoranCredentials(value: unknown): value is MoranCredentials {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && typeof record.token === 'string' && record.token.trim().length > 0
    && typeof record.publicUrl === 'string'
}

/**
 * 파일이 없거나, 읽을 수 없거나, 꼴이 맞지 않으면 undefined. 원본과 같이 던지지 않는다.
 * @param filePath - `credentials.json` 경로.
 * @returns 저장된 로그인.
 */
export function readMoranCredentials(filePath: string = moranCredentialsPath()): MoranCredentials | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
    return isMoranCredentials(parsed) ? parsed : undefined
  } catch (_unreadable: unknown) {
    // 없는 파일과 깨진 파일은 둘 다 "로그인 없음"이다.
    return undefined
  }
}

/**
 * 원본과 같이 폴더를 0700으로 만들고 파일을 0600으로 쓴다. 이미 있던 파일도 0600으로 좁힌다.
 * @param credentials - `version`·`savedAt`을 뺀 값.
 * @param filePath - `credentials.json` 경로.
 * @param now - 저장 시각.
 * @returns 실제로 쓴 값.
 */
export function writeMoranCredentials(
  credentials: Omit<MoranCredentials, 'version' | 'savedAt'>,
  filePath: string = moranCredentialsPath(),
  now: Date = new Date(),
): MoranCredentials {
  const record: MoranCredentials = { version: 1, ...credentials, savedAt: now.toISOString() }
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 })
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  // writeFileSync는 새로 만들 때만 mode를 적용한다.
  if (process.platform !== 'win32') chmodSync(filePath, 0o600)
  return record
}

/**
 * 로그인을 지운다. 없는 파일은 그대로 둔다.
 * @param filePath - `credentials.json` 경로.
 */
export function clearMoranCredentials(filePath: string = moranCredentialsPath()): void {
  rmSync(filePath, { force: true })
}
