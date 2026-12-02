/**
 * 시험 대화에서 전달받은 세션 사건으로 학생 말과 AI 답을 모으는 일. 세션 기록을 거꾸로 읽지 않는다.
 * @module @morancode/literacy/check/ask
 */

import type { MessageId } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'

/** 시험 대화에서 본 AI 답 하나. */
export interface AnsweredTurn {
  /** 답이 끝난 턴. */
  readonly turn: number
  /** 답 앞의 학생 말. 없으면 빈 글. */
  readonly say: string
  /** 답 글. */
  readonly answer: string
}

/** 시험 대화 하나에서 전달받은 말을 모은 것. */
export interface AnswerLog {
  /** 마지막 학생 말. */
  say: string
  /** 글이 있는 AI 답, 메시지 id로. 넣은 순서를 지킨다. */
  readonly answers: Map<MessageId, AnsweredTurn>
}

/** 시험 대화 하나에서 기억하는 AI 답 수. 넘으면 오래된 것부터 잊는다. */
export const ANSWER_LOG_MAX = 100

function textOf(blocks: readonly { readonly type: string; readonly text?: string }[]): string {
  return blocks.flatMap(block => block.type === 'text' && block.text !== undefined ? [block.text] : []).join('\n').trim()
}

/**
 * 막 남은 세션 사건 하나를 모은다. 학생 말(`user/message`, 출처 `user`)과 글이 있는 AI 답만 본다.
 * @param log - 그 대화의 모음.
 * @param event - 전달받은 사건.
 */
export function recordAnswer(log: AnswerLog, event: SessionEvent): void {
  if (event.type === 'user/message' && event.data.source.kind === 'user') log.say = textOf(event.data.content)
  if (event.type !== 'assistant/message') return
  const answer = textOf(event.data.message.content)
  if (answer === '') return
  log.answers.set(event.data.message.id, { turn: event.data.turn, say: log.say, answer })
  if (log.answers.size > ANSWER_LOG_MAX) log.answers.delete(log.answers.keys().next().value as MessageId)
}
