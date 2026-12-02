/**
 * moran.school 반 제공자의 설정과 기본값 단계 `resolveMoranSchoolSpec`. 기본 원점은 Desktop 로그인(`getMoranPublicUrl`)과
 * 같은 규칙이다: `MORAN_PUBLIC_URL`이 http(s) 주소면 그 원점, 아니면 운영 원점.
 * @module @morancode/literacy-moran-school/config
 */

import z from '@deepseek-ai/schemastery'

/** 운영 moran.school 원점. Desktop `MORAN_DEFAULT_PUBLIC_URL`과 같다. */
export const MORAN_SCHOOL_ORIGIN = 'https://www.moran.school'

/** cordis.yml 행 `moran-literacy-classroom`의 `config`. */
export interface Config {
  /** 반 서버 원점. 비우면 `MORAN_PUBLIC_URL` > 운영 원점. 로그인한 계정의 원점과 같아야 한다. */
  origin?: string
}

/** `Config`의 schemastery 검증기. */
export const Config: z<Config> = z.object({
  origin: z.string().description('moran.school origin. Defaults to MORAN_PUBLIC_URL, then the production origin.'),
})

/** 기본값을 푼 설정. */
export interface MoranSchoolSpec {
  /** 반 서버 원점(`https://www.moran.school`). */
  readonly origin: string
}

/**
 * 비운 칸의 기본값을 정한다.
 * @param config - 검증한 설정.
 * @param env - 환경 변수(`MORAN_PUBLIC_URL`).
 * @returns 푼 설정.
 * @throws `TypeError` 설정한 `origin`이 http(s) 주소가 아닐 때(불러올 때 드러난다). 환경 변수가 잘못되면 Desktop 로그인과 같이 운영 원점을 쓴다.
 */
export function resolveMoranSchoolSpec(config: Config, env: Readonly<Record<string, string | undefined>>): MoranSchoolSpec {
  if (config.origin !== undefined) {
    const origin = httpOrigin(config.origin)
    if (origin === null) throw new TypeError(`moran-literacy-classroom: config.origin must be an http(s) URL, got ${JSON.stringify(config.origin)}`)
    return { origin }
  }
  return { origin: httpOrigin(env.MORAN_PUBLIC_URL?.trim() ?? '') ?? MORAN_SCHOOL_ORIGIN }
}

function httpOrigin(value: string): string | null {
  const url = URL.parse(value)
  return url !== null && (url.protocol === 'http:' || url.protocol === 'https:') ? url.origin : null
}
