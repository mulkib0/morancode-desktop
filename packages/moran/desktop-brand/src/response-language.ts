/**
 * 모델이 사용자에게 보이는 글을 사용자의 언어로 쓰게 하는 시스템 프롬프트 섹션.
 *
 * upstream 시스템 프롬프트와 도구 설명, 스킬 문서는 모두 영어이고 답하는 언어를 정하는 글이 없다.
 * 그래서 한국어로 물어도 도구를 부르기 전후의 진행 글이 영어로 나온다. 전역 섹션으로 올리므로
 * 프리셋·자식 에이전트 범위에도 실리고, 완전 프롬프트(`complete`) persona에서는 upstream 규칙대로 빠진다.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-system-prompt'

/** 섹션 이름. */
export const RESPONSE_LANGUAGE_SECTION = 'moran:response-language'

/** 정체성 줄(-1000)과 persona(0) 사이. `dsh-system-prompt`의 이름 붙은 자리에는 없는 MoRan 몫이다. */
const RESPONSE_LANGUAGE_ORDER = -500

/** 섹션 본문. 변수 참조가 없는 고정 글이다. */
export const RESPONSE_LANGUAGE_TEXT = [
  'Write everything the user reads in the language the user writes in: replies, progress notes before and after tool calls, questions, plans, todo items, and summaries.',
  'Tool output, skills, and documentation in another language do not change this.',
  'When the user\'s language is unclear, use Korean.',
  'Keep code, identifiers, commands, file paths, and quoted text as they are.',
].join(' ')

/**
 * 응답 언어 섹션을 전역에 올린다.
 * @param ctx - `systemPrompt`가 있는 컨텍스트. 이 fiber가 끝나면 섹션도 풀린다.
 */
export function applyResponseLanguage(ctx: Context): void {
  ctx.effect(() => ctx.systemPrompt.section({
    name: RESPONSE_LANGUAGE_SECTION,
    order: RESPONSE_LANGUAGE_ORDER,
    text: RESPONSE_LANGUAGE_TEXT,
    interpolate: false,
  }), 'moran-brand.responseLanguage')
}
