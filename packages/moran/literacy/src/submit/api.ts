/**
 * 선생님께 내기(시안 `#w11`) Remote `literacySubmit`의 요청 · 응답 타입과 실패 코드. 이 모듈은 타입만 둔다.
 * @module @morancode/literacy/submit/api
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TeacherView } from '../bundle/model.ts'
import type { ClassSubmission } from '../classroom/model.ts'

/** 학생이 빼거나 넣을 수 있는 제출 묶음 칸. 대화 전체(`transcript`)는 보는 범위가 정하므로 여기에 없다. */
export type SubmissionPart = 'predictions' | 'questionComparisons' | 'verifications' | 'criteriaChecks' | 'reflection'

/**
 * 낼 수 없는 까닭.
 * - `test`: 선생님의 '학생으로 시험' 대화.
 * - `not-class`: 반 대화로 묶이지 않은 로컬 수업 대화.
 * - `classroom-disabled`: 서버 스위치가 꺼져 있다.
 * - `signed-out`: 로그인이 없거나 바뀌었다.
 * - `classroom-unavailable`: 반 서비스 제공자가 올라 있지 않다.
 * - `transcript-unavailable`: 보는 범위가 대화 전체인데 세션 기록을 읽을 서비스(`sessionQuery`)가 없다.
 */
export type SubmitBlockReason = 'test' | 'not-class' | 'classroom-disabled' | 'signed-out' | 'classroom-unavailable' | 'transcript-unavailable'

/** 낼 것 수. 수업 대화 projection `literacyLesson`의 카드에서 센다. */
export interface SubmissionCounts {
  /** 예측 카드 수. */
  readonly predictions: number
  /** 질문 비교(질문 다듬기 카드) 수. */
  readonly questionComparisons: number
  /** 검증 기록 수. */
  readonly verifications: number
  /** 검증 기록의 주장 수(모두 더한 것). */
  readonly claims: number
  /** 기준 확인 수. */
  readonly criteriaChecks: number
  /** 배운 점(돌아보기 카드)이 있는지. */
  readonly reflection: boolean
}

/** 앞서 낸 제출. */
export interface PreviousSubmission {
  /** 낸 때(ISO). */
  readonly submittedAt: string
  /** 선생님이 피드백을 돌려줬는지. 돌려줬으면 다시 낼 수 없다. */
  readonly reviewed: boolean
}

/** `submissionPlan` 응답: '선생님께 내기' 창이 그리는 값. */
export interface SubmissionPlan {
  /** 대화. */
  readonly sessionId: SessionId
  /** 낼 수 없는 까닭. 낼 수 있으면 `null`. */
  readonly blocked: SubmitBlockReason | null
  /** 서버 대화의 보는 범위. 묶이지 않은 대화면 `null`. */
  readonly watch: TeacherView | null
  /** 대화 전체가 들어가는지(보는 범위가 `conversation`일 때만). 학생이 뺄 수 없다. */
  readonly transcript: boolean
  /** 낼 것 수. */
  readonly counts: SubmissionCounts
  /** 앞서 낸 제출. 처음이거나 읽지 못했으면 `null`. */
  readonly previous: PreviousSubmission | null
}

/** `submissionPlan` 요청. */
export interface SubmissionPlanRequest {
  /** 수업 대화. */
  readonly sessionId: SessionId
}

/** `submitLesson` 요청. */
export interface SubmitLessonRequest {
  /** 수업 대화. */
  readonly sessionId: SessionId
  /** 넣을 칸. 빠진 칸은 빈 값으로 낸다. */
  readonly parts: readonly SubmissionPart[]
}

/** `submitLesson` 응답. */
export interface SubmitLessonResult {
  /** 서버가 받은 제출 요약. */
  readonly submission: ClassSubmission
  /** 크기 한도 때문에 앞에서부터 뺀 대화 메시지 수. */
  readonly omittedMessages: number
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** 이 대화는 낼 수 없다(`reason`). */
    'literacy/submit-blocked': { readonly sessionId: string; readonly reason: SubmitBlockReason }
    /** 대화 전체를 빼도 묶음이 서버 한도(`limit` 바이트)를 넘는다. */
    'literacy/submission-too-large': { readonly sessionId: string; readonly bytes: number; readonly limit: number }
  }
}
