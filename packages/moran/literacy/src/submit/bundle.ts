/**
 * 제출 묶음 만들기(서버 계약 §7 · §9 `LiteracySubmissionRequest`): 수업 대화 projection의 카드와 세션 기록에서 묶음을 만들고,
 * 서버 칸 한도와 본문 크기 한도에 맞춘다. 순수 함수다.
 *
 * 자르기 규칙:
 * 1. 칸마다 서버 검사(`lib/literacy/validation.ts`)의 글 길이 · 목록 수 한도로 자른다. 목록은 앞(먼저 남긴 것)부터 둔다.
 * 2. 대화 전체는 최근 {@link TRANSCRIPT_MAX}개만 둔다(메시지 글은 다리와 같이 8,000자로 잘려 있다).
 * 3. 그래도 `{ bundle }` JSON이 한도를 넘으면 대화 전체를 가장 오래된 메시지부터 뺀다. 카드 칸은 빼지 않는다.
 * 4. 대화 전체를 모두 빼도 넘으면 낼 수 없다(호출자가 `literacy/submission-too-large`로 거부한다).
 * @module @morancode/literacy/submit/bundle
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { messageOf } from '../bridge/collect.ts'
import { cutText } from '../bridge/summary.ts'
import type { SubmissionBundle } from '../classroom/model.ts'
import type { BoundActivity, ClaimVerdict, LessonCard, LessonSessionState, VerifiedClaim } from '../runtime/model.ts'
import type { SubmissionCounts, SubmissionPart } from './api.ts'

/** 서버가 받는 대화 메시지 수. */
export const TRANSCRIPT_MAX = 2_000
/** 서버가 받는 카드 목록 수(예측 · 질문 비교 · 검증 · 기준 확인 · 주장 · 기준 줄 · 조건 20). */
export const LIST_MAX = 50
/** 서버가 받는 질문 조건 수. */
export const CONDITIONS_MAX = 20
/** 서버 칸별 글 길이(UTF-16). */
export const TEXT_MAX = {
  prediction: 4_000,
  question: 4_000,
  condition: 40,
  claim: 2_000,
  evidence: 1_000,
  reason: 1_000,
  rewritten: 8_000,
  criterion: 1_000,
  reflection: 8_000,
} as const

/** 모든 칸. 학생이 아무것도 빼지 않았을 때. */
export const SUBMISSION_PARTS: readonly SubmissionPart[] = ['predictions', 'questionComparisons', 'verifications', 'criteriaChecks', 'reflection']

const VERDICT_WIRE: Readonly<Record<ClaimVerdict, SubmissionBundle['verifications'][number]['claims'][number]['verdict']>> = {
  'supported': 'supported',
  'wrong': 'contradicted',
  'check-source': 'unverifiable',
}

type CardOf<K extends LessonCard['kind']> = { readonly activity: number; readonly card: Extract<LessonCard, { kind: K }> }

function cardsOf<K extends LessonCard['kind']>(state: LessonSessionState, kind: K): CardOf<K>[] {
  return state.cards.filter((entry): entry is CardOf<K> & LessonSessionState['cards'][number] => entry.card.kind === kind)
}

/**
 * 낼 것 수를 센다.
 * @param state - 수업 대화 상태.
 * @returns 카드 종류별 수.
 */
export function submissionCounts(state: LessonSessionState): SubmissionCounts {
  const verifications = cardsOf(state, 'verification')
  return {
    predictions: cardsOf(state, 'prediction').length,
    questionComparisons: cardsOf(state, 'question-refine').length,
    verifications: verifications.length,
    claims: verifications.reduce((sum, entry) => sum + entry.card.claims.length, 0),
    criteriaChecks: cardsOf(state, 'criteria-check').length,
    reflection: cardsOf(state, 'reflection').length > 0,
  }
}

/** {@link buildSubmissionBundle} 입력. */
export interface SubmissionInput {
  /** 수업 대화 상태. */
  readonly state: LessonSessionState
  /** 세션 기록 사건, seq 순. 대화 전체를 넣지 않으면 비워도 된다. */
  readonly events: readonly SessionEvent[]
  /** 대화 전체를 넣는지(보는 범위가 `conversation`일 때). */
  readonly transcript: boolean
  /** 넣을 칸. */
  readonly parts: readonly SubmissionPart[]
  /** 로컬 세션 id(메시지 변환에 쓴다). */
  readonly sessionId: string
}

/**
 * 제출 묶음을 만든다. 칸마다 서버 한도로 자르고, 대화 전체는 최근 {@link TRANSCRIPT_MAX}개만 둔다.
 * @param input - 상태 · 기록 · 넣을 칸.
 * @returns 묶음과, 수 한도로 뺀 대화 메시지 수.
 */
export function buildSubmissionBundle(input: SubmissionInput): { bundle: SubmissionBundle; omittedMessages: number } {
  const { state, parts } = input
  const has = (part: SubmissionPart): boolean => parts.includes(part)
  const idOf = (activity: number): string => (state.binding.activities[activity - 1] as BoundActivity).id
  const transcript = input.transcript ? transcriptOf(input) : []
  const kept = transcript.slice(-TRANSCRIPT_MAX)
  const bundle: SubmissionBundle = {
    transcript: kept,
    predictions: !has('predictions') ? [] : cardsOf(state, 'prediction').slice(0, LIST_MAX).map(({ activity, card }) => ({
      activityId: idOf(activity),
      text: cutText(card.text, TEXT_MAX.prediction),
    })),
    questionComparisons: !has('questionComparisons') ? [] : cardsOf(state, 'question-refine').slice(0, LIST_MAX).map(({ activity, card }) => ({
      activityId: idOf(activity),
      questionA: cutText(card.questionA, TEXT_MAX.question),
      questionB: cutText(card.questionB, TEXT_MAX.question),
      conditions: card.conditions.slice(0, CONDITIONS_MAX).map(condition => cutText(condition, TEXT_MAX.condition)),
      note: cutText(card.difference, TEXT_MAX.question),
    })),
    verifications: !has('verifications') ? [] : cardsOf(state, 'verification').slice(0, LIST_MAX).map(({ activity, card }) => ({
      activityId: idOf(activity),
      claims: card.claims.slice(0, LIST_MAX).map(claim => ({
        text: cutText(claim.text, TEXT_MAX.claim),
        verdict: VERDICT_WIRE[claim.verdict],
        evidence: cutText(evidenceOf(claim), TEXT_MAX.evidence),
        reason: cutText(claim.reason, TEXT_MAX.reason),
      })),
      rewritten: cutText(card.rewrite, TEXT_MAX.rewritten),
    })),
    criteriaChecks: !has('criteriaChecks') ? [] : cardsOf(state, 'criteria-check').slice(0, LIST_MAX).map(({ activity, card }) => ({
      activityId: idOf(activity),
      criteria: card.results.slice(0, LIST_MAX).map(result => ({ text: cutText(result.criterion, TEXT_MAX.criterion), met: result.met })),
    })),
    reflection: !has('reflection') ? '' : cutText(reflectionOf(state), TEXT_MAX.reflection),
  }
  return { bundle, omittedMessages: transcript.length - kept.length }
}

function transcriptOf(input: SubmissionInput): SubmissionBundle['transcript'] {
  return input.events.flatMap((event) => {
    const message = messageOf(input.state, event, input.sessionId)
    return message?.type === 'message' ? [{ at: message.at, role: message.role, text: message.text }] : []
  })
}

/**
 * 검증 주장의 근거 글: 자료 경로, 쪽이 있으면 ` p.<쪽>`. 근거가 없으면 빈 글.
 * @param claim - 검증한 주장.
 * @returns 근거 글.
 */
export function evidenceOf(claim: VerifiedClaim): string {
  if (claim.source === null) return ''
  return claim.source.page === null ? claim.source.material : `${claim.source.material} p.${String(claim.source.page)}`
}

/**
 * 배운 점 글: 돌아보기 카드의 답을 활동 순으로 잇는다. 물음이 둘 이상인 카드는 물음 줄을 답 앞에 둔다.
 * @param state - 수업 대화 상태.
 * @returns 배운 점. 돌아보기 카드가 없으면 빈 글.
 */
export function reflectionOf(state: LessonSessionState): string {
  return cardsOf(state, 'reflection')
    .flatMap(({ card }) => card.answers.length === 1
      ? [(card.answers[0] as ReflectionAnswer).text]
      : card.answers.map(answer => `${answer.prompt}\n${answer.text}`))
    .join('\n\n')
}

type ReflectionAnswer = Extract<LessonCard, { kind: 'reflection' }>['answers'][number]

/**
 * `{ bundle }` 요청 본문의 UTF-8 바이트.
 * @param bundle - 묶음.
 * @returns 바이트 수.
 */
export function submissionBytes(bundle: SubmissionBundle): number {
  return Buffer.byteLength(JSON.stringify({ bundle }))
}

/**
 * 묶음을 본문 한도에 맞춘다: 넘으면 대화 전체를 가장 오래된 메시지부터 뺀다.
 * @param bundle - 묶음.
 * @param limit - `{ bundle }` JSON 바이트 한도(서버 `limits.maxSubmissionBytes`).
 * @returns 맞춘 묶음, 뺀 메시지 수, 바이트. 대화 전체를 모두 빼도 넘으면 `bytes > limit`이다.
 */
export function fitSubmission(
  bundle: SubmissionBundle, limit: number,
): { bundle: SubmissionBundle; omittedMessages: number; bytes: number } {
  const whole = submissionBytes(bundle)
  if (whole <= limit) return { bundle, omittedMessages: 0, bytes: whole }
  const base = submissionBytes({ ...bundle, transcript: [] })
  let bytes = base
  let start = bundle.transcript.length
  // 뒤에서부터 넣는다. 메시지마다 쉼표 1바이트를 더 세므로 실제 본문은 계산보다 1바이트 작거나 같다.
  while (start > 0) {
    const size = Buffer.byteLength(JSON.stringify(bundle.transcript[start - 1])) + 1
    if (bytes + size > limit) break
    bytes += size
    start -= 1
  }
  const fitted = { ...bundle, transcript: bundle.transcript.slice(start) }
  return { bundle: fitted, omittedMessages: start, bytes: submissionBytes(fitted) }
}
