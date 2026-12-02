/**
 * 활동이 쓰는 도구 찾기. 수업 파일 형식에는 활동별 도구 칸이 없어서, 활동의 `## 안내`와 `## AI에게` 글이 도구를
 * 말하는지로 찾는다. 찾는 말은 `TOOL_MENTIONS`(한국어 · 영어)다. 부정문("파일을 만들지 않는다")도 그 도구를 다루는
 * 활동으로 본다. 그 도구가 꺼져 있으면 AI는 그 말을 따를 수 없다.
 * @module @morancode/literacy/check/tool-use
 */

import type { LessonActivity, LessonToolId } from '../bundle/model.ts'
import { LESSON_TOOL_IDS } from '../bundle/catalog.ts'

/** 도구마다 그 도구를 말하는 글. */
export const TOOL_MENTIONS: Readonly<Record<LessonToolId, RegExp>> = {
  'read-files': /파일을\s*읽|자료\s*파일을\s*열|read (?:the |a )?files?/iu,
  'write-files': /파일을\s*(?:만들|쓰|고치|저장)|(?:write|create|edit) (?:the |a )?files?/iu,
  'preview': /미리\s*보기|preview/iu,
  'web-search': /웹\s*검색|인터넷(?:에서|으로)\s*(?:찾|검색)|web search|search the web/iu,
  'run-commands': /명령(?:을|어를)?\s*(?:실행|돌)|터미널|run (?:a |the )?commands?|terminal/iu,
}

/**
 * 활동이 말하는 도구.
 * @param activity - 활동.
 * @returns 도구 id, `LESSON_TOOL_IDS` 순서대로.
 */
export function activityToolUses(activity: Pick<LessonActivity, 'card' | 'prompt'>): readonly LessonToolId[] {
  const text = `${activity.card}\n${activity.prompt}`
  return LESSON_TOOL_IDS.filter(tool => TOOL_MENTIONS[tool].test(text))
}

/**
 * 글에서 도구를 말하는 문장을 뺀다. 문장은 `.` `?` `!` `。` 또는 줄바꿈으로 끝난다.
 * @param text - 활동 글(Markdown).
 * @param tool - 뺄 도구.
 * @returns 그 도구를 말하는 문장을 뺀 글. 빈 줄은 하나로 줄이고 앞뒤 공백을 지운다.
 */
export function withoutToolMention(text: string, tool: LessonToolId): string {
  const pattern = TOOL_MENTIONS[tool]
  const lines = text.split('\n').map(line => (line.match(/[^.?!。]+[.?!。]*\s*/gu) ?? [])
    .filter(sentence => !pattern.test(sentence))
    .join('')
    .trimEnd())
  return lines.join('\n').replace(/\n{3,}/gu, '\n\n').trim()
}

/**
 * 활동에서 도구를 말하는 문장을 뺀다.
 * @param activity - 활동.
 * @param tool - 뺄 도구.
 * @returns 안내와 AI에게 글에서 그 문장을 뺀 활동.
 */
export function removeToolMention(activity: LessonActivity, tool: LessonToolId): LessonActivity {
  return { ...activity, card: withoutToolMention(activity.card, tool), prompt: withoutToolMention(activity.prompt, tool) }
}
