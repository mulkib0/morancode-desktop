/**
 * AI 답 검증(w8) 초안: '검증하기'로 AI 답을 주장으로 나눈 뒤, 남기기 전까지 카드와 오른쪽 판 검증 탭이 같이 고치는 값.
 * 남길 때 `VerificationCard`로 바뀌어 `literacy/card` 사건에 기록된다.
 */

import type { ClaimVerdict, VerificationCard } from '@morancode/literacy/types'
import { splitClaims } from './model.ts'

/** 주장 하나의 초안. */
export interface ClaimDraft {
  /** 주장 문장. */
  readonly text: string
  /** 판정. 아직 안 했으면 `null`. */
  readonly verdict: ClaimVerdict | null
  /** 근거 자료(묶음 상대 경로). 자료에 없으면 `null`. */
  readonly material: string | null
  /** 근거 쪽. 없으면 `null`. */
  readonly page: number | null
  /** 판정 이유. */
  readonly reason: string
}

/** 검증 초안. */
export interface VerifyDraft {
  /** 나눈 AI 답의 시각. 새 답이 오면 초안을 새로 만든다. */
  readonly answerTime: number
  /** 주장, 답의 순서. */
  readonly claims: readonly ClaimDraft[]
  /** 고른 주장 자리. */
  readonly selected: number
  /** 고쳐 쓴 답. */
  readonly rewrite: string
}

/**
 * AI 답을 나눠 새 초안을 만든다. 고쳐 쓴 답은 주장을 번호와 함께 이은 글에서 시작한다.
 * @param answer - AI 답 글.
 * @param time - 답 시각.
 * @returns 초안.
 */
export function startVerify(answer: string, time: number): VerifyDraft {
  const claims = splitClaims(answer).map(text => ({ text, verdict: null, material: null, page: null, reason: '' }))
  const rewrite = claims.map((claim, index) => `${String.fromCodePoint(0x2460 + index)} ${claim.text}`).join(' ')
  return { answerTime: time, claims, selected: 0, rewrite }
}

/**
 * 주장 하나를 고친다.
 * @param draft - 초안.
 * @param index - 주장 자리.
 * @param patch - 바꿀 칸.
 * @returns 새 초안.
 */
export function patchClaim(draft: VerifyDraft, index: number, patch: Partial<ClaimDraft>): VerifyDraft {
  return { ...draft, claims: draft.claims.map((claim, at) => at === index ? { ...claim, ...patch } : claim) }
}

/**
 * 판정마다 센다.
 * @param claims - 주장 초안.
 * @returns 판정별 수.
 */
export function verdictCounts(claims: readonly ClaimDraft[]): Record<ClaimVerdict, number> {
  const counts: Record<ClaimVerdict, number> = { 'supported': 0, 'wrong': 0, 'check-source': 0 }
  for (const claim of claims) if (claim.verdict !== null) counts[claim.verdict] += 1
  return counts
}

/**
 * 모든 주장을 판정했고 판정 이유를 썼는지 본다.
 * @param draft - 초안.
 * @returns 남길 수 있으면 `true`.
 */
export function verifyComplete(draft: VerifyDraft): boolean {
  return draft.claims.length > 0 && draft.claims.every(claim => claim.verdict !== null && claim.reason.trim() !== '')
}

/**
 * 초안을 남길 카드로 바꾼다. 부르기 전에 `verifyComplete`로 확인한다.
 * @param draft - 다 채운 초안.
 * @returns 검증 카드.
 */
export function verificationCard(draft: VerifyDraft): VerificationCard {
  return {
    kind: 'verification',
    claims: draft.claims.map(claim => ({
      text: claim.text,
      verdict: claim.verdict as ClaimVerdict,
      source: claim.material === null ? null : { material: claim.material, page: claim.page },
      reason: claim.reason.trim(),
    })),
    rewrite: draft.rewrite.trim(),
  }
}

/** 판정 꼬리표의 CSS 이름. */
export const VERDICT_CLASS: Readonly<Record<ClaimVerdict, 'supported' | 'wrong' | 'checkSource'>> = {
  'supported': 'supported',
  'wrong': 'wrong',
  'check-source': 'checkSource',
}
