/**
 * MoRan 연수 코드 교환 클라이언트. 계약: moran `docs/morancode-training-code-2026-12-11.md`의 '서버 › HTTP'.
 *
 *   POST <origin>/api/cli/training/redeem  { code, client_name }
 *     200 → { access_token, token_type, expires_at, moran: { username, role, name }, training: { label, expires_at } }
 *     오류 → { error: { message, type, code } }: 400 invalid_code, 410 code_closed, 409 code_full, 429 rate_limited
 *
 * 인증이 없는 요청이다. 받은 토큰은 이 모듈이 돌려주는 값으로만 다니고 로그·오류 글에 넣지 않는다.
 * 서버 글(`error.message`)은 읽지 않는다: 화면 문구는 셸이 코드로 고른다(`messages.ts`의 `trainingErrors`).
 */

import type { MoranTrainingErrorCode } from '../welcome-api.ts'
import { defaultClientName } from './device-flow.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** 교환에 성공해 받은 자격. 데스크톱이 쓰는 칸만 골랐다. */
export interface MoranTrainingGrant {
  /** CLI 토큰. `credentials.json`에만 쓴다. */
  readonly token: string
  /** 자격이 끝나는 때(ISO 8601). */
  readonly expiresAt: string
  /** 서버가 정한 아이디(`training-<8hex>`). 계정 폴더 키가 된다. */
  readonly username: string
  /** 서버 역할. 계약상 늘 `teacher`이고, 다른 값이면 `teacher`로 둔다. */
  readonly role: 'teacher' | 'student'
  /** 표시 이름. 계약상 null이다. */
  readonly name: string | null
  /** 연수 이름(`12월 WOW 직무연수`). 서버가 주지 않으면 null. */
  readonly label: string | null
}

/** 교환 실패. `message`는 진단용 영어이고 화면 문구는 `code`로 고른다. */
export class MoranTrainingError extends Error {
  readonly code: Exclude<MoranTrainingErrorCode, 'storage'>
  readonly status: number | undefined

  /**
   * @param code - 실패 종류.
   * @param message - 진단용 설명(토큰·코드를 넣지 않는다).
   * @param status - HTTP 상태.
   */
  constructor(code: Exclude<MoranTrainingErrorCode, 'storage'>, message: string, status?: number) {
    super(message)
    this.name = 'MoranTrainingError'
    this.code = code
    this.status = status
  }
}

/** 서버가 본문 `error.code`로 주는 실패. */
const SERVER_CODES: ReadonlySet<string> = new Set(['invalid_code', 'code_closed', 'code_full', 'rate_limited'])

/** 본문에 코드가 없을 때 상태로 고른 실패. */
const STATUS_CODES: Readonly<Record<number, Exclude<MoranTrainingErrorCode, 'storage'>>> = {
  400: 'invalid_code', 409: 'code_full', 410: 'code_closed', 429: 'rate_limited',
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return record(await res.json()) ?? {}
  } catch (_notJson: unknown) {
    // 본문이 JSON이 아니면 상태만 본다.
    return {}
  }
}

/**
 * 실패 응답의 코드를 고른다. 본문 `error.code`(문자열 `error`도 받는다)가 계약 코드면 그것, 아니면 상태로 고른다.
 * @param status - HTTP 상태.
 * @param body - 응답 JSON.
 * @returns 실패 코드.
 */
export function trainingErrorCodeOf(status: number, body: Record<string, unknown>): Exclude<MoranTrainingErrorCode, 'storage'> {
  const raw = body.error
  const code = typeof raw === 'string' ? raw : record(raw)?.code
  if (typeof code === 'string' && SERVER_CODES.has(code)) return code as Exclude<MoranTrainingErrorCode, 'storage'>
  return STATUS_CODES[status] ?? 'server'
}

/**
 * 성공 응답을 읽는다.
 * @param body - 응답 JSON.
 * @returns 자격. 토큰·아이디·끝나는 때가 없거나 끝나는 때를 읽을 수 없으면 undefined.
 */
function grantOf(body: Record<string, unknown>): MoranTrainingGrant | undefined {
  const moran = record(body.moran)
  const training = record(body.training)
  const token = text(body.access_token)
  const username = text(moran?.username)
  const expiresRaw = text(body.expires_at) ?? text(training?.expires_at)
  const expires = expiresRaw === null ? Number.NaN : Date.parse(expiresRaw)
  if (token === null || username === null || !Number.isFinite(expires)) return undefined
  return {
    token,
    expiresAt: new Date(expires).toISOString(),
    username,
    role: moran?.role === 'student' ? 'student' : 'teacher',
    name: text(moran?.name),
    label: text(training?.label),
  }
}

/** 교환 입력. */
export interface RedeemTrainingCodeOptions {
  /** 서버 원점. */
  readonly publicUrl: string
  /** 정규화한 코드(`normalizeTrainingCode`). */
  readonly code: string
  /** MoRan 기기 목록에 보일 이름. 없으면 기기 로그인과 같은 이름. */
  readonly clientName?: string
  readonly fetchImpl?: FetchLike
  readonly signal?: AbortSignal
}

/**
 * 연수 코드를 내고 자격을 받는다.
 * @param options - 원점·코드·fetch·취소 신호.
 * @returns 받은 자격.
 * @throws {MoranTrainingError} 서버가 거절했거나(`invalid_code`·`code_closed`·`code_full`·`rate_limited`), 닿지 못했거나(`network`),
 *   그 밖의 응답(`server`). 취소하면 `network`이고 호출한 쪽이 신호로 가른다.
 */
export async function redeemTrainingCode(options: RedeemTrainingCodeOptions): Promise<MoranTrainingGrant> {
  const fetchImpl = options.fetchImpl ?? fetch
  let res: Response
  try {
    res = await fetchImpl(`${options.publicUrl}/api/cli/training/redeem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: options.code, client_name: options.clientName ?? defaultClientName() }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    })
  } catch (error) {
    throw new MoranTrainingError('network', `Could not reach ${options.publicUrl}: ${error instanceof Error ? error.message : String(error)}`)
  }
  const body = await readJson(res)
  if (!res.ok) {
    const code = trainingErrorCodeOf(res.status, body)
    throw new MoranTrainingError(code, `MoRan training code service returned ${String(res.status)} (${code}).`, res.status)
  }
  const grant = grantOf(body)
  if (grant === undefined) throw new MoranTrainingError('server', 'MoRan training code service returned an incomplete grant.', res.status)
  return grant
}
