/**
 * 중계로 올릴 사건 모으기: 보는 범위가 `conversation`일 때의 대화 메시지(서버 계약 §6.2 `message`)와, 한 번에 보낼 묶음 고르기.
 * 순수 함수다.
 * @module @morancode/literacy/bridge/collect
 */

import type { SessionEvent, SessionEventMap } from '@deepseek-ai/dsh-session'
import type { ClassMessageRole, RelayEvent } from '../classroom/model.ts'
import type { BoundActivity, LessonSessionState } from '../runtime/model.ts'
import { cutText } from './summary.ts'

/** 서버가 받는 메시지 글 길이(UTF-16). 넘으면 자른다. */
export const MESSAGE_TEXT_MAX = 8_000
/** 서버가 한 번에 받는 사건 수(계약 §6.2). */
export const SYNC_EVENTS_MAX = 100
/** 서버가 받는 중계 본문 바이트(계약 §6.2). 사건 목록 밖 칸(커서)을 위해 1KB를 남긴다. */
export const SYNC_BODY_BYTES_MAX = 512 * 1024 - 1024

/**
 * 막 남긴 세션 사건 하나를 대화 메시지 사건으로 바꾼다. 학생 말(`user/message`, 학생이 쓴 것만), AI 답(`assistant/message`의 글),
 * 선생님 힌트(`literacy/hint`), 활동 시작(`literacy/activity` 시작, 활동 이름)만 메시지가 된다.
 * @param state - 사건을 접은 뒤의 수업 상태.
 * @param event - 막 남긴 사건.
 * @param sessionId - 세션 id. `clientEventId`는 `<세션 id>:<사건 seq>:m`이다. 활동 시작은 런타임의 단계 사건(`<세션 id>:<사건 seq>`)과
 *   같은 세션 사건에서 나오므로, 뒤에 `:m`을 붙여 서버가 둘을 같은 사건으로 보지 않게 한다.
 * @returns 메시지 사건. 메시지가 아니거나 글이 비었으면 `undefined`.
 */
export function messageOf(state: LessonSessionState, event: SessionEvent, sessionId: string): RelayEvent | undefined {
  const body = messageBodyOf(state, event)
  if (body === undefined || body.text.trim() === '') return undefined
  return {
    clientEventId: `${sessionId}:${event.seq}:m`,
    at: new Date(event.time).toISOString(),
    type: 'message',
    role: body.role,
    text: cutText(body.text, MESSAGE_TEXT_MAX),
  }
}

function messageBodyOf(state: LessonSessionState, event: SessionEvent): { role: ClassMessageRole; text: string } | undefined {
  switch (event.type) {
    case 'user/message':
      return event.data.source.kind === 'user' ? { role: 'student', text: textOf(event.data.content) } : undefined
    case 'assistant/message':
      return { role: 'assistant', text: textOf(event.data.message.content) }
    case 'literacy/hint':
      return { role: 'teacher_hint', text: event.data.text }
    case 'literacy/activity':
      // 런타임이 남기기 전에 활동 번호를 확인한다.
      return event.data.action === 'start' ? { role: 'activity', text: (state.binding.activities[event.data.activity - 1] as BoundActivity).name } : undefined
    default:
      return undefined
  }
}

function textOf(blocks: SessionEventMap['user/message']['content']): string {
  return blocks.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
}

/**
 * 한 번에 보낼 앞쪽 사건을 고른다: {@link SYNC_EVENTS_MAX}개, JSON {@link SYNC_BODY_BYTES_MAX}바이트 안.
 * 첫 사건은 크기와 상관없이 늘 넣는다(메시지 글을 잘라 한 사건은 한도보다 훨씬 작다).
 * @param pending - 아직 받지 않은 사건, 모은 순서.
 * @returns 앞에서부터 고른 사건.
 */
export function takeBatch(pending: readonly RelayEvent[]): RelayEvent[] {
  const batch: RelayEvent[] = []
  let bytes = 2
  for (const event of pending.slice(0, SYNC_EVENTS_MAX)) {
    const size = Buffer.byteLength(JSON.stringify(event)) + 1
    if (batch.length > 0 && bytes + size > SYNC_BODY_BYTES_MAX) break
    batch.push(event)
    bytes += size
  }
  return batch
}
