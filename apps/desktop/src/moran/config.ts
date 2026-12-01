/**
 * @license
 * Copyright 2026 MoRan (dorm-edu)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * MoRan 서버 주소, MoRan 홈 폴더, 업데이트 알림 주소를 정하는 한곳.
 * 원본: morancode `packages/cli/src/moran/config.ts`(`getMoranPublicUrl`),
 * `packages/core/src/config/storage.ts`(`Storage.getGlobalQwenDir`, `resolvePath`).
 * 원본과 같은 환경 변수(`MORAN_PUBLIC_URL`, `MORAN_HOME`, `QWEN_HOME`)를 같은 순서로 읽어
 * CLI와 같은 `credentials.json`과 계정 폴더를 가리킨다. MoRanBox 공간 분기(`MORANBOX_WORKSPACE_ID`)는 데스크톱에 없어 뺐다.
 */

import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

/** MoRan 제어면의 기본 원점. `MORAN_PUBLIC_URL`로 바꾼다. */
export const MORAN_DEFAULT_PUBLIC_URL = 'https://www.moran.school'

/** 앱이 OS에 등록하는 외부 스킴. 내부 문서 스킴 `dsh-app://`와 별개다. */
export const MORANCODE_SCHEME = 'morancode'

/**
 * 다운로드 페이지(설치 파일을 받는 곳).
 * 미정: 설계 문서에 주소가 없어 오케스트레이터가 임시로 정한 값이다(01-구현규칙.md "정한 길").
 */
export const MORAN_DOWNLOAD_PAGE_URL = 'https://dl.moran.school/releases/desktop/latest/'

/** 최신 버전 번호 한 줄(예: `1.0.102`)을 담은 파일. 미정인 다운로드 주소 아래에 둔다. */
export const MORAN_LATEST_VERSION_URL = `${MORAN_DOWNLOAD_PAGE_URL}VERSION`

/**
 * 업데이트 알림이 읽을 `VERSION` 주소. `MORAN_UPDATE_VERSION_URL`이 절대 http(s) 주소면 그것을 쓴다
 * (격리 실행·모의 서버에서 앱이 바깥 주소로 나가지 않게 하려는 것). 아니면 {@link MORAN_LATEST_VERSION_URL}.
 * @param env - 읽을 환경 변수.
 * @returns 주소.
 */
export function moranLatestVersionUrl(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const raw = env.MORAN_UPDATE_VERSION_URL?.trim()
  if (raw) {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href
    } catch (_invalidUrl: unknown) {
      // 잘못된 값은 기본 주소로 돌린다.
    }
  }
  return MORAN_LATEST_VERSION_URL
}

/**
 * MoRan 공개 원점을 정한다. `MORAN_PUBLIC_URL`이 절대 http(s) 주소가 아니면 운영 원점을 쓴다.
 * 오타가 자격 증명을 엉뚱한 호스트로 보내지 않게 하려는 원본 규칙이다.
 * @param env - 읽을 환경 변수.
 * @returns 끝에 `/`가 없는 원점.
 */
export function getMoranPublicUrl(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const raw = env.MORAN_PUBLIC_URL?.trim()
  if (raw) {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.origin
    } catch (_invalidUrl: unknown) {
      // 원본과 같이 잘못된 값은 운영 원점으로 돌린다.
    }
  }
  return MORAN_DEFAULT_PUBLIC_URL
}

/**
 * CLI와 같은 MoRan 홈 폴더(`credentials.json`과 `accounts/`가 있는 곳).
 * `MORAN_HOME` > `QWEN_HOME` > `~/.moran` 순서이고 `~`와 상대 경로를 원본과 같이 푼다.
 * @param env - 읽을 환경 변수.
 * @param home - 사용자 홈. 비어 있으면 임시 폴더 아래 `.moran`을 쓴다.
 * @returns 절대 경로.
 */
export function resolveMoranHome(env: Readonly<Record<string, string | undefined>> = process.env, home: string = homedir()): string {
  const configured = env.MORAN_HOME || env.QWEN_HOME
  if (configured) {
    let resolved = configured
    if (resolved === '~' || resolved.startsWith('~/') || resolved.startsWith('~\\')) {
      const segments = resolved === '~' ? [] : resolved.slice(2).split(/[/\\]+/).filter(Boolean)
      resolved = join(home, ...segments)
    }
    return isAbsolute(resolved) ? resolved : resolve(resolved)
  }
  return join(home || tmpdir(), '.moran')
}
