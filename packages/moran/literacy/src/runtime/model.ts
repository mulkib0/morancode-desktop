/**
 * 수업 대화 런타임이 세션 로그에 남기는 사건과, 그 사건을 접은 projection `literacyLesson`의 타입.
 * 이 모듈은 타입만 둔다. Client는 `@morancode/literacy/types`로 이 타입을 읽는다.
 *
 * 모델이 보는지(사건마다 정한 값, README "수업 대화 런타임" 절):
 * - `literacy/lesson-bound`: 본다. 지침 줄 · '답을 바로 주지 않기'는 수업 프리셋의 persona(`system/message`)로,
 *   단계 · 활동의 'AI에게' 말은 runtime context(`user/message`, source `runtime-context`)로 들어간다.
 * - `literacy/activity` · `literacy/stage` · `literacy/hint` · `literacy/class-control`: 본다(runtime context).
 * - `literacy/card`: 카드 종류마다 다르다. {@link MODEL_VISIBLE_CARD_KINDS}만 runtime context에 들어간다.
 * - `literacy/alert`: 보지 않는다(선생님 중계용).
 * @module @morancode/literacy/runtime/model
 */

import type { SessionProjectionSummaryExcluded } from '@deepseek-ai/dsh-session-projection/types'
import type { ActivityKind, DomainId, LessonId, LessonScope, LessonToolId, PermissionCeiling, TeacherView } from '../bundle/model.ts'

/** 수업 대화를 여는 방식. `test`는 선생님의 '학생으로 시험'이고 중계 · 제출 · 성장 기록에서 빠진다(세션 로그는 남는다). */
export type LessonSessionMode = 'student' | 'test'

/** 수업 대화에 묶인 활동 하나의 사본. */
export interface BoundActivity {
  /** 1부터 세는 활동 번호. */
  readonly order: number
  /** 수업 안 활동 id: 활동 파일 이름에서 `.md`를 뺀 것(`01-예측-먼저`). 반 서비스 중계가 쓴다. */
  readonly id: string
  /** 활동 이름. */
  readonly name: string
  /** 한 줄 설명. */
  readonly description: string
  /** 활동 종류. */
  readonly kind: ActivityKind
  /** 기르는 영역. */
  readonly domains: readonly DomainId[]
  /** 이 활동의 단계 번호(0부터, `stages`의 자리). */
  readonly stage: number
  /** 학생 카드 안내(Markdown). 모델은 보지 않는다. */
  readonly card: string
  /** 이 활동 동안 모델에 주는 말(Markdown). */
  readonly prompt: string
}

/** 수업 대화에 건 잠금. 각 잠금 사건(`agent-preset/lock` · `model/lock` · `sandbox/ceiling`)의 근거다. */
export interface LessonLocks {
  /** 잠근 수업 프리셋 id. */
  readonly agentPreset: string
  /** 잠근 모델 경로. */
  readonly model: { readonly provider: string; readonly model: string }
  /** 샌드박스 권한 상한. */
  readonly ceiling: PermissionCeiling
  /** 프리셋에 넣은 도구 묶음(`scope.yml`에서 켠 것), `LESSON_TOOL_IDS` 순서. */
  readonly tools: readonly LessonToolId[]
}

/** `literacy/lesson-bound` 사건의 값: 이 대화가 묶인 수업 버전과 그 내용 사본. */
export interface LessonBinding {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 수업 버전(`lesson.yml`의 `version`). */
  readonly version: string
  /** 수업 사본 폴더의 내용 digest(sha256 소문자 hex, `digestLessonDir`). */
  readonly digest: string
  /** 여는 방식. */
  readonly mode: LessonSessionMode
  /** 중계 · 제출 · 성장 기록에서 빠지는지. `mode === 'test'`일 때 `true`. */
  readonly excluded: boolean
  /** 수업 이름. */
  readonly name: string
  /** 학년. */
  readonly grade: string
  /** 교과. */
  readonly subject: string
  /** `AGENTS.md`의 지침 줄. */
  readonly rules: readonly string[]
  /** 단계 이름, 순서대로. */
  readonly stages: readonly string[]
  /** 활동, 번호 순. */
  readonly activities: readonly BoundActivity[]
  /** `자료/` 아래 파일의 묶음 상대 경로(예 `자료/활동지.md`), 이름 순. 작업 폴더에도 같은 경로로 있다. */
  readonly materials: readonly string[]
  /** `scope.yml` 허용 범위 사본. */
  readonly scope: LessonScope
  /** 건 잠금. */
  readonly locks: LessonLocks
}

/** 활동 하나의 진행 동작. */
export type ActivityAction = 'start' | 'complete'

/** 질문 다듬기에서 더한 조건. */
export type QuestionCondition = 'target' | 'length' | 'evidence' | 'format'

/** 검증 판정: 근거 있음 · 틀림 · 출처 확인. */
export type ClaimVerdict = 'supported' | 'wrong' | 'check-source'

/** 맡길 일의 주인: 나 · 함께 · AI. */
export type TaskOwner = 'me' | 'together' | 'ai'

/** 예측 먼저(w7): AI에게 묻기 전에 남긴 예측. */
export interface PredictionCard {
  readonly kind: 'prediction'
  /** 예측 글. */
  readonly text: string
}

/** 견주기(w7): AI 답과 내 예측을 견준 결과. */
export interface ComparisonCard {
  readonly kind: 'comparison'
  /** 내 예측에 없던 것. */
  readonly unexpected: readonly string[]
  /** 확인이 필요한 것. */
  readonly toCheck: readonly string[]
}

/** 질문 다듬기(w7). */
export interface QuestionRefineCard {
  readonly kind: 'question-refine'
  /** 처음 질문(질문 A). */
  readonly questionA: string
  /** 고친 질문(질문 B). */
  readonly questionB: string
  /** 더한 조건. */
  readonly conditions: readonly QuestionCondition[]
  /** 무엇이 달라졌나. */
  readonly difference: string
}

/** 검증한 주장 하나(w8). */
export interface VerifiedClaim {
  /** 주장 문장. */
  readonly text: string
  /** 판정. */
  readonly verdict: ClaimVerdict
  /** 근거 자료(묶음 상대 경로)와 쪽. 없으면 `null`. */
  readonly source: { readonly material: string; readonly page: number | null } | null
  /** 판정 이유. */
  readonly reason: string
}

/** AI 답 검증(w8). */
export interface VerificationCard {
  readonly kind: 'verification'
  /** 주장별 판정. */
  readonly claims: readonly VerifiedClaim[]
  /** 고쳐 쓴 답. */
  readonly rewrite: string
}

/** 맡길 일 나누기(w9). */
export interface WorkDivisionCard {
  readonly kind: 'work-division'
  /** 일마다 주인과 이유. */
  readonly tasks: readonly { readonly task: string; readonly owner: TaskOwner; readonly reason: string }[]
}

/** 완료 기준과 계획(w9). */
export interface CriteriaPlanCard {
  readonly kind: 'criteria-plan'
  /** 완료 기준. */
  readonly criteria: readonly string[]
  /** 계획 줄. */
  readonly plan: readonly string[]
  /** 학생이 계획을 승인했는지. */
  readonly approved: boolean
}

/** 기준으로 확인(w9). */
export interface CriteriaCheckCard {
  readonly kind: 'criteria-check'
  /** 기준마다 맞음 · 틀림. */
  readonly results: readonly { readonly criterion: string; readonly met: boolean }[]
}

/** 돌아보기(w11). */
export interface ReflectionCard {
  readonly kind: 'reflection'
  /** 물음과 답. */
  readonly answers: readonly { readonly prompt: string; readonly text: string }[]
}

/** 학생이 카드에 쓴 값. `kind`로 가른다. */
export type LessonCard =
  | PredictionCard
  | ComparisonCard
  | QuestionRefineCard
  | VerificationCard
  | WorkDivisionCard
  | CriteriaPlanCard
  | CriteriaCheckCard
  | ReflectionCard

/** 카드 종류 이름. */
export type LessonCardKind = LessonCard['kind']

/** 알림 종류: 위험 신호(끌 수 없음) · 답만 거듭 요구 · 오래 멈춤 · 도움 요청. */
export type LessonAlertKind = 'risk' | 'repeated-answer' | 'idle' | 'help'

/** `literacy/alert` 사건의 값. */
export interface LessonAlert {
  /** 종류. */
  readonly kind: LessonAlertKind
  /** 그때의 활동 번호. 시작한 활동이 없으면 `null`. */
  readonly activity: number | null
  /** 알림을 낸 감지기 id. */
  readonly detector: string
  /** 선생님에게 보일 짧은 근거(감지한 말 조각, 횟수, 분). 학생 글 전체는 담지 않는다. */
  readonly detail: string
}

/** 반 전체 적용(w10, 서버 계약 `ClassControlAction`에서 힌트를 뺀 것). 수업 끝까지 이어진다. */
export type LessonClassControl =
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  /** `controlId`: 반 서비스 지시로 왔으면 그 지시 id(같은 지시를 두 번 적용하지 않는 근거). */
  | { readonly kind: 'goto-activity'; readonly activity: number; readonly controlId?: string }
  | { readonly kind: 'tool-on'; readonly tool: string }
  | { readonly kind: 'tool-off'; readonly tool: string }
  | { readonly kind: 'clear' }

/** 이정표 한 줄(시안 `TL`). 글은 Client가 종류로 고른다. */
export type LessonMilestone =
  | { readonly kind: 'prediction'; readonly time: number; readonly activity: number; readonly text: string }
  | { readonly kind: 'comparison'; readonly time: number; readonly activity: number; readonly unexpected: number; readonly toCheck: number }
  | { readonly kind: 'question-refine'; readonly time: number; readonly activity: number; readonly conditions: readonly QuestionCondition[] }
  | {
    readonly kind: 'verification'
    readonly time: number
    readonly activity: number
    readonly counts: Readonly<Record<ClaimVerdict, number>>
  }
  | { readonly kind: 'work-division'; readonly time: number; readonly activity: number; readonly tasks: number }
  | { readonly kind: 'criteria-plan'; readonly time: number; readonly activity: number; readonly criteria: number }
  | { readonly kind: 'criteria-check'; readonly time: number; readonly activity: number; readonly met: number; readonly total: number }
  | { readonly kind: 'reflection'; readonly time: number; readonly activity: number; readonly text: string }

/** 입력창 잠금 이유: 예측 먼저(시안 `PRED_LOCK`) · 반 전체 AI 멈춤. */
export type ComposerLock = 'predict-first' | 'class-paused'

/** 활동 하나의 진행 상태. */
export type ActivityStatus = 'pending' | 'active' | 'done'

/** 시각을 단 알림 · 힌트 기록. */
export interface Timed<T> {
  /** 사건 시각(Unix ms). */
  readonly time: number
  /** 값. */
  readonly value: T
}

/** projection `literacyLesson`의 상태(= Client view). 수업 대화가 아니면 `null`. */
export interface LessonSessionState {
  /** 묶인 수업. */
  readonly binding: LessonBinding
  /** 지금 단계 번호(0부터). */
  readonly stage: number
  /** 지금 활동 번호. 아직 시작한 활동이 없으면 `null`. */
  readonly activity: number | null
  /** 활동별 진행 상태, 활동 번호 순. */
  readonly activities: readonly ActivityStatus[]
  /** 활동 번호 · 카드 종류마다 마지막으로 남긴 카드. */
  readonly cards: readonly { readonly activity: number; readonly time: number; readonly card: LessonCard }[]
  /** 이정표, 시간 순. */
  readonly milestones: readonly LessonMilestone[]
  /** 알림, 시간 순. */
  readonly alerts: readonly Timed<LessonAlert>[]
  /** 선생님 힌트, 시간 순. */
  readonly hints: readonly Timed<{ readonly text: string; readonly activity: number | null }>[]
  /** 반 전체 적용 상태. */
  readonly classControl: {
    /** AI가 멈춰 있는지. */
    readonly paused: boolean
    /** 선생님이 잠깐 켠 도구 이름(서버 계약 `toolGrants`). 런타임이 에이전트 범위 도구 가림에 더한다. */
    readonly toolGrants: readonly string[]
  }
  /** 입력창 잠금 이유. 잠기지 않았으면 `null`. */
  readonly composerLock: ComposerLock | null
  /** 선생님이 보는 범위(대화 머리 표시). */
  readonly teacherView: TeacherView
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * 이 세션이 수업 버전 하나에 묶였다. 세션을 만든 직후, 첫 턴과 잠금 사건보다 먼저 한 번 남는다.
     * 지침 · 단계 · 활동 사본과 잠금 근거(허용 범위)를 담는다. 버전은 대화가 끝날 때까지 바뀌지 않는다.
     */
    'literacy/lesson-bound': LessonBinding
    /** 학생이 활동을 시작하거나 마쳤다. 시작하면 그 활동의 단계로 옮긴다. */
    'literacy/activity': { readonly activity: number; readonly action: ActivityAction }
    /** 생각 단계를 옮겼다. */
    'literacy/stage': { readonly stage: number }
    /** 학생이 활동 카드에 값을 남겼다. 같은 활동 · 종류의 앞 카드를 바꾼다. */
    'literacy/card': { readonly activity: number; readonly card: LessonCard }
    /** 알림을 감지했다. 모델은 보지 않는다. */
    'literacy/alert': LessonAlert
    /**
     * 감지기가 학생 말에서 '답만 달라'를 한 번 찾았다. 알림 문턱을 세는 근거이고, 모델 · 선생님은 보지 않는다(중계하지 않는다).
     * 문턱에 닿으면 따로 `literacy/alert`(`repeated-answer`)가 남는다.
     */
    'literacy/answer-demand': { readonly activity: number | null; readonly detector: string }
    /** 선생님 힌트가 왔다. 다음 단계부터 모델이 본다. `controlId`는 반 서비스 지시로 왔을 때 그 지시 id다. */
    'literacy/hint': { readonly text: string; readonly controlId?: string }
    /** 반 전체 적용이 왔다. */
    'literacy/class-control': LessonClassControl
  }
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** 수업 대화 상태. 수업 대화가 아니면 `null`. 세션 요약에는 싣지 않는다. */
    literacyLesson: SessionProjectionSummaryExcluded<LessonSessionState> | null
  }
}
