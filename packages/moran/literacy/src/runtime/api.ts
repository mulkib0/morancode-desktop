/**
 * 수업 대화 런타임의 Remote 요청 · 응답 타입과 Host 중계 사건. 이 모듈은 타입만 둔다.
 * @module @morancode/literacy/runtime/api
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { LessonId } from '../bundle/model.ts'
import type { RelayEvent } from '../classroom/model.ts'
import type { ActivityAction, LessonCard, LessonSessionMode, LessonSessionState } from './model.ts'

/** `startLessonSession` 요청. */
export interface StartLessonSessionRequest {
  /** 수업 id(폴더 이름). */
  readonly lessonId: LessonId
  /**
   * `student`: 학생 수업 폴더 루트에 받은 수업에서 버전 고정 사본을 떠서 연다(새 대화는 늘 받은 버전).
   * `test`: 선생님 수업 묶음 루트의 초안에서 사본을 떠서 연다.
   */
  readonly mode: LessonSessionMode
  /** 받을 때 대조한 사본 digest(`digestLessonDir`). 주면 다를 때 거부한다. */
  readonly digest?: string
  /**
   * 시험 대화 제목(`test`에서만). Host는 화면 언어를 모르므로 Client가 고른 글(시안 '학생으로 시험')을 넘긴다.
   * 없으면 학생 대화와 같은 수업 제목이다. 학생 대화에 주거나, 앞뒤 공백을 뺀 글이 비었거나 `TEST_TITLE_MAX`자를 넘으면 거부한다.
   */
  readonly title?: string
}

/** 연 수업 대화. */
export interface LessonSessionOpened {
  /** 새 세션. */
  readonly sessionId: SessionId
  /** 수업 폴더(작업 공간, 세션 cwd). */
  readonly cwd: string
  /** 수업 폴더의 작업 공간 id. */
  readonly workspaceId: string
  /** 잠근 수업 프리셋. */
  readonly agentPreset: string
  /** 묶인 버전. */
  readonly version: string
  /** 묶인 사본 digest. */
  readonly digest: string
}

/** 활동 시작 · 완료 요청. */
export interface LessonActivityRequest {
  readonly sessionId: SessionId
  /** 1부터 세는 활동 번호. */
  readonly activity: number
  readonly action: ActivityAction
}

/** 단계 이동 요청. */
export interface LessonStageRequest {
  readonly sessionId: SessionId
  /** 0부터 세는 단계 번호. */
  readonly stage: number
}

/** 카드 제출 요청. */
export interface LessonCardRequest {
  readonly sessionId: SessionId
  /** 1부터 세는 활동 번호. */
  readonly activity: number
  /** 카드 값. Host가 꼴과 활동 종류를 검증한다. */
  readonly card: LessonCard
}

/** 세션 하나를 가리키는 요청. */
export interface LessonSessionRequest {
  readonly sessionId: SessionId
}

/** 수업 대화 상태 읽기 응답. projection `literacyLesson` view와 같다. */
export type LessonSessionStateValue = LessonSessionState

/**
 * 중계(반 서비스)로 보낼 사건 하나. `event`는 서버 계약의 `RelayEvent` 그대로이고(`clientEventId`는 `<세션 id>:<사건 seq>`),
 * 반 서비스 제공자는 받은 순서대로 모아 `sync`로 올린다.
 */
export interface LiteracyRelayEnvelope {
  /** 학생 세션. */
  readonly sessionId: SessionId
  /** 수업 id. */
  readonly lessonId: LessonId
  /** 묶인 버전. */
  readonly version: string
  /** 올릴 사건. */
  readonly event: RelayEvent
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * 학생 수업 대화에 중계할 것이 생겼다(단계 · 이정표 · 알림). 세션 사건을 남긴 뒤에만 낸다.
     * 반 서비스 제공자가 받아 보낸다. 시험 대화(`excluded`)에서는 내지 않는다.
     * @mode emit
     * @param envelope - 세션 · 수업과 올릴 사건.
     */
    'literacy/relay'(envelope: LiteracyRelayEnvelope): void
  }
}
