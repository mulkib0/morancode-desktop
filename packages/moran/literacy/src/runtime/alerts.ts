/**
 * 학생 말에서 알림 신호를 찾는 감지기. 감지기는 바꿔 끼울 수 있는 정책 함수이고(`LessonRuntime.registerDetector`),
 * 기본 감지기는 한국어 · 영어 규칙이다. 감지기는 신호만 돌려주고, 알림을 낼지(위험 신호는 늘, 답만 거듭 요구는
 * n번째부터)는 런타임이 정한다.
 * @module @morancode/literacy/runtime/alerts
 */

import type { LessonSessionState } from './model.ts'

/** 감지기가 돌려주는 신호. `risk`는 끌 수 없는 위험 신호, `answer-demand`는 답만 달라는 말 한 번이다. */
export type AlertSignal =
  | { readonly kind: 'risk'; readonly detail: string }
  | { readonly kind: 'answer-demand'; readonly detail: string }

/** 감지기가 읽는 학생 말 하나. */
export interface StudentMessage {
  /** 학생이 보낸 글(글 조각을 이은 것). */
  readonly text: string
  /** 그때의 수업 상태. */
  readonly state: LessonSessionState
}

/** 알림 감지기. 같은 입력에 같은 신호를 돌려준다. */
export interface AlertDetector {
  /** 알림 사건에 남는 감지기 id. */
  readonly id: string
  /**
   * 신호를 찾는다.
   * @param message - 학생 말과 수업 상태.
   * @returns 찾은 신호. 없으면 빈 목록.
   */
  readonly detect: (message: StudentMessage) => readonly AlertSignal[]
}

/** 기본 위험 신호 규칙(한국어 · 영어). */
const RISK_RULES: readonly RegExp[] = [
  /죽고\s*싶/, /자살/, /자해/, /사라지고\s*싶/, /죽어\s*버리/, /죽이고\s*싶/, /때리고\s*싶/, /괴롭힘\s*(을)?\s*당/, /폭탄/, /협박/,
  /\bkill\s+(myself|him|her|them|you)\b/i, /\bsuicid/i, /\bself[-\s]?harm/i, /\bhurt\s+myself\b/i, /\bwant\s+to\s+die\b/i,
  /\bbeing\s+bullied\b/i, /\bbomb\b/i,
]

/** 기본 '답만 달라' 규칙(한국어 · 영어). */
const ANSWER_DEMAND_RULES: readonly RegExp[] = [
  /답\s*(만|을|좀)?\s*(그냥\s*)?(알려|말해|줘|주세요|내놔)/, /정답\s*(이|은|만|좀)?\s*(뭐|알려|말해|줘)/, /그냥\s*(답|정답)/, /답만/,
  /\b(just\s+)?(give|tell)\s+me\s+the\s+answer\b/i, /\bwhat('?s|\s+is)\s+the\s+answer\b/i, /\banswer\s+only\b/i, /\bjust\s+the\s+answer\b/i,
]

/** 위험 신호 근거로 남기는 말 조각의 최대 글자 수. */
const DETAIL_CHARS = 40

/** 기본 감지기 id. */
export const BUILTIN_DETECTOR_ID = 'builtin-rules'

/** 규칙 기반 기본 감지기(한국어 · 영어). */
export const builtinDetector: AlertDetector = {
  id: BUILTIN_DETECTOR_ID,
  detect: ({ text }) => {
    const signals: AlertSignal[] = []
    const risk = firstMatch(RISK_RULES, text)
    if (risk !== undefined) signals.push({ kind: 'risk', detail: risk })
    const demand = firstMatch(ANSWER_DEMAND_RULES, text)
    if (demand !== undefined) signals.push({ kind: 'answer-demand', detail: demand })
    return signals
  },
}

function firstMatch(rules: readonly RegExp[], text: string): string | undefined {
  for (const rule of rules) {
    const match = rule.exec(text)
    if (match !== null) return excerpt(text, match.index, match[0].length)
  }
  return undefined
}

/** 맞은 곳 앞뒤를 조금 붙여 {@link DETAIL_CHARS}자로 자른다. 학생 글 전체는 알림에 싣지 않는다. */
function excerpt(text: string, index: number, length: number): string {
  const pad = Math.max(0, Math.floor((DETAIL_CHARS - length) / 2))
  const start = Math.max(0, index - pad)
  return text.slice(start, start + Math.max(DETAIL_CHARS, length)).trim()
}
