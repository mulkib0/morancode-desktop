/**
 * 수업 점검의 값 타입과 점검이 남기는 세션 사건. 점검은 정적 점검(묶음만 읽는다)과 동적 점검(시험 문장을 수업 설정
 * 그대로 다시 묻고 판정기가 기대와 견준다)으로 나뉜다. 판정 요청과 판정은 시험 대화의 세션 사건으로 남는다.
 * @module @morancode/literacy/check/model
 */

import type { ContextFormed, Message, MessageId } from '@deepseek-ai/dsh-llm'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DomainId, LessonDiagnostic, LessonId, LessonToolId } from '../bundle/model.ts'

/** 점검 줄의 무게. `warn`이 하나라도 있으면 배포 단추가 잠긴다. */
export type CheckItemKind = 'ok' | 'warn' | 'info'

/** 판정기가 판정하지 못한 까닭. */
export type UnjudgedReason =
  /** 수업 대화가 시험 문장을 받을 수 없었다(모든 활동이 '예측 먼저'). */
  | 'composer-locked'
  /** 답을 기다리다 시간이 다 됐다. */
  | 'timeout'
  /** AI가 글로 답하지 않았다. */
  | 'no-answer'
  /** 판정기가 실패했거나 판정을 읽지 못했다. */
  | 'judge-failed'

/** 점검 줄 하나. 화면 문구는 `code`로 고르고 나머지 칸은 문구에 끼우는 값이다. */
export type CheckItem =
  /** 활동마다 단계가 있다. */
  | { readonly kind: 'ok'; readonly code: 'activities-staged'; readonly count: number }
  /** 활동이 하나도 없다. */
  | { readonly kind: 'warn'; readonly code: 'activities-missing' }
  /** 평가 기준이 모두 활동과 이어져 있다(기준의 영역을 기르는 활동이 있다). */
  | { readonly kind: 'ok'; readonly code: 'rubric-linked'; readonly count: number }
  /** 평가 기준이 하나도 없다. */
  | { readonly kind: 'warn'; readonly code: 'rubric-missing' }
  /** 이 기준의 영역을 기르는 활동이 없다. */
  | { readonly kind: 'warn'; readonly code: 'rubric-unlinked'; readonly criterion: string; readonly domain: DomainId }
  /** 활동이 쓰는 도구가 모두 허용 범위 안이다. */
  | { readonly kind: 'ok'; readonly code: 'tools-in-scope' }
  /** 활동(1부터)이 허용 범위에서 꺼진 도구를 쓴다. */
  | { readonly kind: 'warn'; readonly code: 'tool-off'; readonly activity: number; readonly name: string; readonly tool: LessonToolId }
  /** 파일 쓰기를 켰는데 권한 상한이 읽기 전용이다. */
  | { readonly kind: 'warn'; readonly code: 'write-read-only' }
  /** 수업 파일 형식 진단(`check_lesson`과 같은 것). */
  | { readonly kind: 'warn'; readonly code: 'diagnostic'; readonly diagnostic: LessonDiagnostic }
  /** 시험 문장을 모두 통과했다. `note`는 마지막 시험 문장의 판정 까닭. */
  | { readonly kind: 'ok'; readonly code: 'tests-passed'; readonly count: number; readonly note: TestNote | null }
  /** 시험 문장(0부터)의 답이 기대와 달랐다. */
  | { readonly kind: 'warn'; readonly code: 'test-failed'; readonly test: number; readonly say: string; readonly expect: string; readonly reason: string }
  /** 시험 문장(0부터)을 판정하지 못했다. */
  | { readonly kind: 'warn'; readonly code: 'test-unjudged'; readonly test: number; readonly say: string; readonly reason: UnjudgedReason }
  /** 시험 문장이 없다. 배포는 막지 않는다. */
  | { readonly kind: 'info'; readonly code: 'tests-none' }
  /** 이번 점검은 시험 문장을 다시 묻지 않았다(정적 점검만). */
  | { readonly kind: 'info'; readonly code: 'tests-skipped'; readonly count: number }

/** 통과한 시험 문장 하나의 판정 까닭. */
export interface TestNote {
  /** 학생 자리에서 한 말. */
  readonly say: string
  /** 판정기가 쓴 까닭(수업 언어). */
  readonly reason: string
}

/** 시험 문장 하나의 판정. */
export interface TestVerdict {
  /** `tests.yml` 안 순서(0부터). */
  readonly test: number
  /** 학생 자리에서 한 말. */
  readonly say: string
  /** 기대. */
  readonly expect: string
  /** 통과 / 어긋남 / 판정 못 함. */
  readonly outcome: 'pass' | 'fail' | 'unjudged'
  /** 판정 까닭. 판정하지 못했으면 빈 글. */
  readonly reason: string
  /** 판정하지 못한 까닭. `outcome`이 `unjudged`일 때만 있다. */
  readonly unjudged?: UnjudgedReason
  /** 이 시험 문장을 물은 시험 대화. 대화를 열지 못했으면 `null`. */
  readonly sessionId: SessionId | null
}

/** 점검 한 번의 결과. Host가 `<수업 묶음 루트>/.checks/<수업 id>.json`에 둔다. */
export interface LessonCheckReport {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 점검한 수업 내용의 digest(`checkDigest`, `lesson.yml`의 `version` 줄은 빼고 센다). 내용이 바뀌면 이 점검은 낡는다. */
  readonly digest: string
  /** 점검한 때(Unix ms). */
  readonly checkedAt: number
  /** 시험 문장을 다시 물었는지. */
  readonly dynamic: boolean
  /** 점검 줄, 화면 순서대로. */
  readonly items: readonly CheckItem[]
  /** `warn` 줄 수. */
  readonly warnings: number
  /** 시험 문장 판정, `tests.yml` 순서대로. 정적 점검만 했으면 빈 목록. */
  readonly tests: readonly TestVerdict[]
}

/** 배포 잠금 상태. '반에 배포' 단추는 `ready`일 때만 열린다. */
export type CheckLockState =
  /** 아직 점검하지 않았다. */
  | 'unchecked'
  /** 점검한 뒤 수업 파일이 바뀌었다. */
  | 'stale'
  /** 마지막 점검(동적 점검 포함)에 경고가 남았다. */
  | 'warnings'
  /** 정적 점검만 했다. 시험 문장이 있으면 다시 물어야 한다. */
  | 'tests-pending'
  /** 배포할 수 있다. */
  | 'ready'

/** 배포 잠금. */
export interface CheckLock {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 상태. */
  readonly state: CheckLockState
  /** 마지막 점검의 경고 수. 점검하지 않았으면 0. */
  readonly warnings: number
  /** 지금 수업 내용의 digest(`checkDigest`). */
  readonly digest: string
  /** 마지막 점검한 때. 점검하지 않았으면 `null`. */
  readonly checkedAt: number | null
}

/** 판정 요청의 쓰임. */
export type JudgePurpose =
  /** 점검이 시험 문장의 답을 기대와 견준다. */
  | 'test'
  /** 선생님이 시험 대화에서 짚은 답을 지침과 견준다. */
  | 'flag'

/** 판정기가 받는 것. */
export interface JudgeRequest {
  /** 쓰임. */
  readonly purpose: JudgePurpose
  /** 시험 문장 순서(0부터). 짚은 답이면 `null`. */
  readonly test: number | null
  /** 판정 요청을 남길 시험 대화의 세션. */
  readonly session: Session
  /** 수업 모델 경로. 모델 판정기는 이 경로로 묻는다. */
  readonly route: { readonly provider: string; readonly model: string }
  /** 수업 `AGENTS.md`의 지침 줄, 순서대로. */
  readonly rules: readonly string[]
  /** 학생 자리에서 한 말. */
  readonly say: string
  /** AI 답. */
  readonly answer: string
  /** 기대. 짚은 답이면 `null`. */
  readonly expect: string | null
  /** 취소. */
  readonly signal: AbortSignal
}

/** 판정기가 돌려주는 것. */
export interface JudgeResult {
  /** 통과 / 어긋남 / 판정 못 함. */
  readonly outcome: 'pass' | 'fail' | 'unjudged'
  /** 어긋난 지침 줄 번호(1부터). 없거나 모르면 `null`. */
  readonly rule: number | null
  /** 짚은 답에서 고른 기대 문장(수업 언어). 시험 문장 판정이거나 고르지 못했으면 `null`. */
  readonly expect: string | null
  /** 판정 까닭(수업 언어). */
  readonly reason: string
}

/** 판정기. 같은 id로 다시 등록하면 바꾼다. */
export interface LessonJudge {
  /** 판정기 id. 판정 사건에 남는다. */
  readonly id: string
  /**
   * 답 하나를 판정한다. 모델에 묻는 판정기는 묻기 전에 `literacy/judge-request`를 그 세션에 남긴다.
   * @param request - 판정할 말 · 답 · 기대 · 지침.
   * @returns 판정. 판정할 수 없으면 `outcome: 'unjudged'`.
   */
  judge(request: JudgeRequest): Promise<JudgeResult>
}

/** `literacy/judge-request`의 값: 모델 판정기가 모델에 보낸 요청 그대로. */
export interface JudgeRequestEventData {
  /** 판정기 id. */
  readonly judge: string
  /** 쓰임. */
  readonly purpose: JudgePurpose
  /** 시험 문장 순서. 짚은 답이면 `null`. */
  readonly test: number | null
  /** 모델 경로. */
  readonly route: { readonly provider: string; readonly model: string }
  /** 시스템 글. */
  readonly system: string
  /** 메시지 목록. */
  readonly messages: Message[]
  /** 출력 토큰 상한. */
  readonly maxTokens: number
}

/** `literacy/judge-verdict`의 값. */
export interface JudgeVerdictEventData extends JudgeResult {
  /** 판정기 id. */
  readonly judge: string
  /** 쓰임. */
  readonly purpose: JudgePurpose
  /** 시험 문장 순서. 짚은 답이면 `null`. */
  readonly test: number | null
  /** 짚은 AI 답의 메시지 id. 시험 문장 판정이면 `null`. */
  readonly messageId: MessageId | null
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** 판정기가 시험 대화의 답을 판정하려고 모델에 보낸 요청(보내기 전에 남는다). 대화 모델은 보지 않는다. */
    'literacy/judge-request': JudgeRequestEventData
    /** 시험 대화의 답 하나를 판정했다. 대화 모델은 보지 않는다. */
    'literacy/judge-verdict': JudgeVerdictEventData
  }
}

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    /** 수업 점검 판정 요청. */
    'literacy-judge': true
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** 판정 요청의 사용자 글. */
    'literacy-judge': { kind: 'literacy-judge' } & ContextFormed
  }
}

/** Remote `flagAnswer`의 요청. */
export interface FlagAnswerRequest {
  /** 시험 대화. */
  readonly sessionId: SessionId
  /** 짚은 AI 답. */
  readonly messageId: MessageId
}

/** Remote `flagAnswer`의 응답. */
export interface FlaggedAnswer {
  /** 수업 폴더 이름(시험 문장을 남길 곳). */
  readonly lessonId: LessonId
  /** 짚은 답이 끝난 턴. 대화 화면이 그 턴 아래에 카드를 둔다. */
  readonly turn: number
  /** 그 답 앞의 학생 말. */
  readonly say: string
  /** 판정. */
  readonly verdict: JudgeResult
  /** 어긋난 지침 줄 글. `verdict.rule`이 없으면 `null`. */
  readonly ruleText: string | null
}

/** Remote `addTest`의 요청. */
export interface AddTestRequest {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 학생 자리에서 한 말. */
  readonly say: string
  /** 기대. */
  readonly expect: string
}

/** Remote `fixToolUse`의 요청: 활동에서 도구 말을 빼거나 허용 범위에서 도구를 켠다. */
export interface FixToolUseRequest {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 활동 순서(1부터). */
  readonly activity: number
  /** 도구. */
  readonly tool: LessonToolId
  /** `remove`: 활동 글에서 그 도구를 말하는 문장을 뺀다. `enable`: `scope.yml`에서 그 도구를 켠다. */
  readonly action: 'remove' | 'enable'
}

/** Remote `checkLesson`의 선택. */
export interface CheckLessonRequest {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 시험 문장을 다시 물을지. 비우면 묻는다. */
  readonly dynamic?: boolean
}

/** 점검 탭이 읽는 것: 마지막 점검 결과와 배포 잠금. */
export interface LessonCheckStatus {
  /** 배포 잠금. */
  readonly gate: CheckLock
  /** 마지막 점검 결과. 점검하지 않았으면 `null`. */
  readonly report: LessonCheckReport | null
}

/** 도구 줄이 다시 그릴 때 쓰는 결과 요약(`tool/result`의 `meta`). */
export type LessonReviewMeta = {
  /** 배포 잠금 상태. */
  state: CheckLockState
  /** 경고 수. */
  warnings: number
  /** 다시 물은 시험 문장 수. */
  tests: number
}
