/**
 * 반 수업 대화 다리의 Remote 요청 · 응답 타입(Remote 네임스페이스 `literacyClassBridge`). 이 모듈은 타입과 Remote 실패 코드 선언만 둔다.
 * @module @morancode/literacy/bridge/api
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { LessonId } from '../bundle/model.ts'
import type { ClassLessonSummary, ClassroomErrorCode, ClassSession, ClassVersionId, DeploymentId } from '../classroom/model.ts'
import type { LessonSessionOpened } from '../runtime/api.ts'

/** `startClassLesson` 요청: 반에 배포된 수업으로 학생 대화를 연다. */
export interface StartClassLessonRequest {
  /** 받은 수업의 배포. '수업 추가'를 마쳤고 열려 있어야 한다. */
  readonly deploymentId: DeploymentId
  /** 학생 수업 폴더 루트에 받아 둔 수업 폴더 이름(`installVersion`이 쓴 곳). */
  readonly lessonId: LessonId
  /**
   * 서버 대화 멱등 키. 새 대화를 열 때마다 새로 만들고(`crypto.randomUUID()`), 같은 대화를 다시 시도할 때(예: 버전이 달라
   * 새 버전을 받은 뒤)는 같은 값을 넘긴다. 서버는 같은 키에 같은 대화를 돌려준다.
   */
  readonly clientSessionId: string
  /** 받을 때 대조한 사본 digest(`digestLessonDir`). 주면 다를 때 거부한다. */
  readonly digest?: string
}

/** 연 반 수업 대화: 로컬 수업 대화와 묶인 서버 대화. */
export interface ClassLessonOpened extends LessonSessionOpened {
  /** 묶인 서버 대화(버전 · 보는 범위 포함). */
  readonly classSession: ClassSession
}

/** 로컬 세션 하나를 가리키는 요청. */
export interface ClassSessionRequest {
  /** 로컬 수업 세션. */
  readonly sessionId: SessionId
}

/** 중계를 멈추게 한 실패 코드. 반 서비스 코드이거나, 그 밖의 실패면 `unexpected`. */
export type ClassSyncFailure = ClassroomErrorCode | 'unexpected'

/**
 * 묶인 대화의 중계 상태. `pending`은 아직 서버가 받지 않은 사건 수다.
 * - `idle`: 묶였지만 대화가 열려 있지 않다(대화를 열면 이어 보낸다).
 * - `syncing`: 응답이 정한 주기로 보내고 받는 중.
 * - `retrying`: 연결 · 서버 실패로 물러나 기다리는 중. `retryAt`에 다시 한다.
 * - `stopped`: 계정 · 반 · 요청 실패로 멈췄다. 로그인 · 반을 고친 뒤 `resumeClassSync`나 대화를 다시 열면 이어진다.
 */
export type ClassSyncStatus =
  | { readonly kind: 'idle'; readonly pending: number }
  | { readonly kind: 'syncing'; readonly pending: number; readonly lastSyncAt: string | null }
  | { readonly kind: 'retrying'; readonly pending: number; readonly failure: ClassSyncFailure; readonly attempt: number; readonly retryAt: string }
  | { readonly kind: 'stopped'; readonly pending: number; readonly failure: ClassSyncFailure }

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** 서버 대화가 묶인 버전과 학생 루트에 받아 둔 수업 버전이 다르다. `versionId`를 내려받은 뒤 같은 `clientSessionId`로 다시 부른다. */
    'literacy/class-version-mismatch': {
      readonly lessonId: string
      readonly installed: string
      readonly expected: string
      readonly versionId: ClassVersionId
    }
    /** 반 대화로 묶이지 않은 세션이다(로컬 수업 · 학생으로 시험 대화). */
    'literacy/class-session-unbound': { readonly sessionId: string }
  }
}

/** 요약 진단. `field`는 요약 안 칸 경로(`activities[2].title`)다. */
export type SummaryDiagnostic =
  /** 글이 `limit`자를 넘어 잘랐다. */
  | { readonly code: 'text-too-long'; readonly field: string; readonly limit: number; readonly actual: number }
  /** 목록이 `limit`개를 넘어 뒤를 버렸다. */
  | { readonly code: 'list-too-long'; readonly field: string; readonly limit: number; readonly actual: number }
  /** 숫자가 서버 범위 밖이라 가장 가까운 끝으로 맞췄다. */
  | { readonly code: 'number-out-of-range'; readonly field: string; readonly min: number; readonly max: number; readonly actual: number }
  /** id가 서버 꼴이 아니다. 중계 사건과 맞아야 해 고치지 않았다. 활동 파일 이름을 바꿔야 한다. */
  | { readonly code: 'id-invalid'; readonly field: string; readonly value: string }

/** 요약과 진단. */
export interface LessonSummaryResult {
  /** 서버 규칙 안으로 줄인 요약(`id-invalid`만은 그대로). */
  readonly summary: ClassLessonSummary
  /** 넘친 칸마다 하나, 칸 순서대로. 비어 있으면 서버가 그대로 받는다. */
  readonly diagnostics: readonly SummaryDiagnostic[]
}
