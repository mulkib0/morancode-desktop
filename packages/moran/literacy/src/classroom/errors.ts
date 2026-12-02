/**
 * 반 서비스 실패. 서버 계약의 `error.code`를 그대로 코드로 쓰고, 데스크톱 쪽에서만 생기는 실패(제공자 없음, 로그인 없음,
 * 연결 실패, 응답 꼴 틀림, 자료 해시 불일치)를 더한다. 글은 {@link CLASSROOM_ERROR_COPY}의 한국어 문구다.
 * @module @morancode/literacy/classroom/errors
 */

import { HarnessError } from '@deepseek-ai/dsh-error'
import { CLASSROOM_ERROR_COPY } from './locales.ts'
import type { ClassroomErrorCode, ClassroomServerErrorCode } from './model.ts'

/** 서버 계약 실패 코드 목록. 서버 응답의 `error.code`를 이 목록으로 대조한다. */
export const CLASSROOM_SERVER_ERROR_CODES: readonly ClassroomServerErrorCode[] = [
  'literacy_disabled', 'invalid_token', 'invalid_request', 'role_forbidden', 'classroom_inactive', 'classroom_forbidden',
  'not_found', 'code_not_found', 'file_type_blocked', 'invalid_path', 'lesson_manifest_missing', 'too_large', 'too_many_files',
  'upload_missing', 'integrity', 'version_expired', 'version_not_ready', 'lesson_locked', 'lesson_not_added', 'deployment_closed',
  'watch_scope', 'submission_reviewed', 'remix_forbidden', 'rate_limited', 'server_error', 'backend_unavailable',
]

/** {@link LiteracyClassroomError} 선택값. */
export interface ClassroomErrorOptions {
  /** 서버 HTTP 상태. 서버 응답이 아니면 생략. */
  readonly status?: number
  /** 문제가 된 수업 파일 경로(파일 규칙 실패일 때). */
  readonly path?: string
}

/**
 * 반 서비스 실패. 코드로 가르고 글을 해석하지 않는다. 글 · 필드에는 토큰 · presigned 주소 · 서버 원문을 넣지 않는다.
 */
export class LiteracyClassroomError extends HarnessError {
  declare readonly code: ClassroomErrorCode
  /** 서버 HTTP 상태. 서버 응답이 아니면 `null`. */
  readonly status: number | null
  /** 문제가 된 수업 파일 경로. 없으면 `null`. */
  readonly path: string | null

  /**
   * @param code - 실패 종류.
   * @param options - 상태 · 파일 경로.
   */
  constructor(code: ClassroomErrorCode, options: ClassroomErrorOptions = {}) {
    super(CLASSROOM_ERROR_COPY[code].ko, code)
    this.name = 'LiteracyClassroomError'
    this.status = options.status ?? null
    this.path = options.path ?? null
  }
}

/**
 * 반 서비스 실패인지 가른다. 다른 번들 사본의 같은 클래스도 받도록 이름 · 코드로 본다.
 * @param value - 잡은 값.
 * @returns 반 서비스 실패면 그 값, 아니면 `undefined`.
 */
export function classroomErrorOf(value: unknown): LiteracyClassroomError | undefined {
  if (!(value instanceof Error) || value.name !== 'LiteracyClassroomError') return undefined
  const error = value as LiteracyClassroomError
  return Object.hasOwn(CLASSROOM_ERROR_COPY, error.code) ? error : undefined
}
