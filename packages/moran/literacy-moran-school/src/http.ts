/**
 * moran.school 반 API 요청 한 번과 자료 저장소(R2 presigned 주소) 주고받기.
 *
 * - API 요청은 계정 서비스 `moranAccount`의 `fetch`로만 보낸다. 토큰은 그 서비스가 `authorization` 헤더에만 싣고,
 *   이 모듈은 토큰을 보지 않는다. 응답이 설정한 원점에서 오지 않으면(`Response.url`) `origin_mismatch`다.
 * - 실패는 서버 `error.code`를 그대로 코드로 쓰고(모르는 코드는 HTTP 상태로 고른다), 서버 글 · 주소는 오류에 싣지 않는다.
 * - presigned 주소는 서명을 품은 비밀이라 오류 · 로그에 넣지 않고, 계정 토큰을 붙이지 않는 별도 `fetch`로 보낸다.
 * @module @morancode/literacy-moran-school/http
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@morancode/desktop-models'
import { LiteracyClassroomError } from '@morancode/literacy'
import { CLASSROOM_SERVER_ERROR_CODES, measureBytes } from '@morancode/literacy/classroom'
import type { ClassroomErrorCode, ClassroomServerErrorCode } from '@morancode/literacy'
import type { z } from 'zod'

/** 계약 경로 앞부분. */
export const LITERACY_API_PREFIX = '/api/cli/literacy/'

/** 계정 서비스 실패 코드 → 반 서비스 코드. */
const ACCOUNT_ERRORS: Readonly<Record<string, ClassroomErrorCode>> = {
  MORAN_SIGNED_OUT: 'signed_out',
  MORAN_ACCOUNT_CHANGED: 'account_changed',
  MORAN_NETWORK: 'network',
}

/** 한 요청. */
export interface ApiRequest {
  /** HTTP 메서드. */
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  /** 계약 경로(`lessons/…`). 경로 조각은 호출자가 `encodeURIComponent`로 감싼다. */
  readonly path: string
  /** 검색어. 값이 `undefined` · `null`인 칸은 뺀다. */
  readonly query?: Readonly<Record<string, string | number | null | undefined>>
  /** JSON 본문. */
  readonly body?: object
}

/** moran.school 반 API 클라이언트. */
export class MoranSchoolHttp {
  /**
   * @param ctx - 제공자 컨텍스트(`moranAccount`를 읽는다).
   * @param origin - 응답이 와야 하는 원점.
   * @param transfer - 자료 저장소용 HTTP. 계정 토큰을 붙이지 않는다.
   */
  constructor(private readonly ctx: Context, private readonly origin: string, private readonly transfer: typeof fetch) {}

  /**
   * API를 부르고 응답을 스키마로 읽는다.
   * @param request - 요청.
   * @param schema - 성공 본문 스키마.
   * @returns 바꾼 값.
   * @throws {LiteracyClassroomError} 로그인 없음 · 연결 실패 · 원점 불일치 · 서버 실패 · 응답 꼴 틀림.
   */
  async json<T>(request: ApiRequest, schema: z.ZodType<T>): Promise<T> {
    const response = await this.send(request)
    const parsed = schema.safeParse(await response.json().catch((_notJson: unknown) => undefined))
    if (!parsed.success) throw new LiteracyClassroomError('invalid_response', { status: response.status })
    return parsed.data
  }

  /**
   * 본문 없는 성공(204)을 기대하는 API를 부른다.
   * @param request - 요청.
   * @throws {LiteracyClassroomError} {@link json}과 같다.
   */
  async empty(request: ApiRequest): Promise<void> {
    await this.send(request)
  }

  /**
   * presigned 주소에 자료를 올린다. 서명에 든 헤더(Content-Type · Content-Length)를 그대로 붙인다.
   * @param url - 올릴 주소.
   * @param headers - 서버가 준 헤더.
   * @param data - 바이트.
   * @throws {LiteracyClassroomError} `transfer_failed` 닿지 못했거나 2xx가 아닐 때.
   */
  async upload(url: string, headers: Readonly<Record<string, string>>, data: Uint8Array): Promise<void> {
    const response = await this.transfer(url, { method: 'PUT', headers, body: new Uint8Array(data) }).catch((_network: unknown) => undefined)
    if (!response?.ok) throw new LiteracyClassroomError('transfer_failed', response === undefined ? {} : { status: response.status })
  }

  /**
   * presigned 주소에서 자료를 받고 신고된 크기 · sha256과 대조한다.
   * @param url - 받을 주소.
   * @param expected - 신고된 크기 · 해시와 경로.
   * @returns 대조를 마친 바이트.
   * @throws {LiteracyClassroomError} `transfer_failed` 받지 못함, `download_integrity` 크기 · 해시 불일치.
   */
  async download(url: string, expected: { readonly path: string; readonly bytes: number; readonly sha256: string }): Promise<Uint8Array> {
    const response = await this.transfer(url, { method: 'GET' }).catch((_network: unknown) => undefined)
    if (!response?.ok) throw new LiteracyClassroomError('transfer_failed', { path: expected.path, ...response === undefined ? {} : { status: response.status } })
    const data = new Uint8Array(await response.arrayBuffer())
    verifyBytes(data, expected)
    return data
  }

  private async send(request: ApiRequest): Promise<Response> {
    const account = this.ctx.get('moranAccount')
    if (account === undefined) throw new LiteracyClassroomError('signed_out')
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined && value !== null) search.set(key, String(value))
    }
    const path = `${LITERACY_API_PREFIX}${request.path}${search.size === 0 ? '' : `?${search}`}`
    const init: RequestInit = request.body === undefined
      ? { method: request.method }
      : { method: request.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(request.body) }
    let response: Response
    try {
      response = await account.fetch(path, init)
    } catch (error) {
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? ACCOUNT_ERRORS[error.code] : undefined
      if (code === undefined) throw error
      throw new LiteracyClassroomError(code)
    }
    if (URL.parse(response.url)?.origin !== this.origin) throw new LiteracyClassroomError('origin_mismatch')
    if (!response.ok) throw new LiteracyClassroomError(await serverCode(response), { status: response.status })
    return response
  }
}

/**
 * 받은 바이트를 신고된 크기 · sha256과 대조한다.
 * @param data - 바이트.
 * @param expected - 신고.
 * @throws {LiteracyClassroomError} `download_integrity` 다를 때. `path`에 그 경로를 싣는다.
 */
export function verifyBytes(data: Uint8Array, expected: { readonly path: string; readonly bytes: number; readonly sha256: string }): void {
  const measured = measureBytes(data)
  if (measured.bytes !== expected.bytes || measured.sha256 !== expected.sha256.toLowerCase()) {
    throw new LiteracyClassroomError('download_integrity', { path: expected.path })
  }
}

/** 실패 응답의 코드: 계약 코드면 그것, 아니면 HTTP 상태로 고른다. 서버 글은 읽지 않는다. */
async function serverCode(response: Response): Promise<ClassroomErrorCode> {
  const body: unknown = await response.json().catch((_notJson: unknown) => undefined)
  const code = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'object' && body.error !== null
    && 'code' in body.error ? body.error.code : undefined
  if (typeof code === 'string' && (CLASSROOM_SERVER_ERROR_CODES as readonly string[]).includes(code)) return code as ClassroomServerErrorCode
  if (response.status === 401) return 'invalid_token'
  if (response.status === 404) return 'not_found'
  if (response.status === 429) return 'rate_limited'
  return response.status >= 500 ? 'server_error' : 'invalid_response'
}
