/**
 * 대화 기록 요약: Chat 대상의 노드(`user` · `assistant-step` · `tool-call`)에서 학생 말 · AI 답 · 끝난 도구 호출을 뽑는다.
 * 원천은 세션 사건(`user/message` · `assistant/message` · `tool/call` · `tool/result`)을 접은 Chat 노드이고, 해석은 Chat의 것을 그대로 쓴다.
 */

import type { ChatNode, ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { LessonTranscript, TranscriptMessage, TranscriptToolCall } from './model.ts'

/**
 * Chat 스냅숏에서 대화 기록 요약을 뽑는다. 아직 흐르는 AI 답과 끝나지 않은 도구 호출은 뺀다.
 * @param chat - 지금 대화의 Chat 스냅숏.
 * @returns 말과 도구 호출, 시간 순.
 */
export function transcriptOf(chat: ChatSnapshot): LessonTranscript {
  const messages: TranscriptMessage[] = []
  const tools: TranscriptToolCall[] = []
  for (const key of chat.order) {
    const node = chat.nodes.get(key) as ChatNode | undefined
    if (node === undefined || node.visibility === 'hidden') continue
    if (node.kind === 'user') {
      const text = node.data.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim()
      if (text !== '') messages.push({ role: 'user', text, time: node.data.time })
    } else if (node.kind === 'assistant-step' && node.data.status !== 'running') {
      const text = node.data.blocks.flatMap(block => block.kind === 'text' ? [block.text] : []).join('\n').trim()
      if (text !== '') messages.push({ role: 'assistant', text, time: node.data.time })
    } else if (node.kind === 'tool-call' && !('phase' in node.data.root)) {
      // 'phase'가 없는 뿌리는 결과가 온 호출(ToolResultNode)이다.
      const root = node.data.root
      const result = root.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
      tools.push({ name: root.name, args: root.call === null ? '{}' : root.call.argsRaw, result, time: root.callTime ?? root.time })
    }
  }
  // Chat 순서는 도구 묶음을 앞 단계 자리에 둘 수 있어, 도구 호출은 부른 시각으로 다시 줄 세운다(같으면 Chat 순서).
  return { messages, tools: tools.toSorted((a, b) => a.time - b.time) }
}

/**
 * 대화 흐름이 시작됐는지: 첫 말 전에는 지금 활동 카드가 본문 맨 위(`conversation.start.body`)에, 그 뒤에는 흐름 끝
 * (`conversation.chat.end`)에 놓인다. 학생 말뿐 아니라 명령(`/plan …`) · 남긴 카드 한 줄처럼 흐름에 보이는 노드가 하나라도
 * 있으면 시작된 것으로 본다. 그래야 카드가 늘 흐름의 마지막 행 아래에 온다.
 * @param chat - Chat 스냅숏.
 * @returns 숨지 않은 노드가 하나라도 있으면 `true`.
 */
export function startedOf(chat: ChatSnapshot): boolean {
  return chat.order.some((key) => {
    const node = chat.nodes.get(key) as ChatNode | undefined
    return node !== undefined && node.visibility !== 'hidden'
  })
}
