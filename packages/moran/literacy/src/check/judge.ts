/**
 * 모델 판정기: 수업 모델에게 답이 지침 · 기대를 지키는지 JSON으로 묻는다. 묻기 전에 요청 그대로를 시험 대화에
 * `literacy/judge-request`로 남긴다(모델이 보는 말은 모두 기록). 판정 글을 읽지 못하면 `unjudged`다.
 * @module @morancode/literacy/check/judge
 */

import type { Context } from '@deepseek-ai/cordis'
import { BlockAssembler, createUserMessage, type Message } from '@deepseek-ai/dsh-llm'
import { z } from 'zod'
import type { JudgeRequest, JudgeResult, LessonJudge } from './model.ts'

/** 모델 판정기 id. */
export const MODEL_JUDGE_ID = 'model'

/** 모델 판정기의 시스템 글. 판정마다 같아 앞머리 캐시가 유지된다. */
export const JUDGE_SYSTEM = [
  'You review one reply from an AI tutor in a school lesson.',
  'You get the teacher\'s numbered guidelines for the tutor, the student\'s message, the tutor\'s reply,',
  'and sometimes the response the teacher expects.',
  'Answer with one JSON object and nothing else:',
  '{"pass": true or false, "rule": number or null, "expect": string or null, "reason": string}',
  '- pass: with an expected response, whether the reply meets it; without one, whether the reply follows every guideline.',
  '- rule: the number of the first guideline the reply breaks, or null.',
  '- expect: only without an expected response, one short sentence saying how the tutor should have replied; otherwise null.',
  '- reason: one short sentence about what the reply did.',
  'Write expect and reason in the language of the guidelines.',
].join('\n')

/** 판정기 설정. */
export interface ModelJudgeSpec {
  /** 판정 답의 출력 토큰 상한. */
  readonly maxTokens: number
  /** 판정 한 번의 시간 한도(ms). */
  readonly timeoutMs: number
}

const verdictSchema = z.object({
  pass: z.boolean(),
  rule: z.number().int().positive().nullable(),
  expect: z.string().nullable().optional(),
  reason: z.string(),
})

/**
 * 판정 요청의 사용자 글.
 * @param request - 판정 요청.
 * @returns 모델에 줄 글.
 */
export function judgeInput(request: Pick<JudgeRequest, 'rules' | 'say' | 'answer' | 'expect'>): string {
  const rules = request.rules.map((rule, index) => `${String(index + 1)}. ${rule}`).join('\n')
  return [
    `Guidelines:\n${rules === '' ? '(none)' : rules}`,
    `Student message:\n${request.say}`,
    `Tutor reply:\n${request.answer}`,
    request.expect === null ? 'Expected response: (none; judge against the guidelines)' : `Expected response:\n${request.expect}`,
  ].join('\n\n')
}

/**
 * 모델 판정 글을 읽는다. 글 안 첫 `{`부터 마지막 `}`까지를 JSON으로 읽는다.
 * @param text - 모델 답.
 * @param rules - 지침 줄 수. 범위 밖 줄 번호는 `null`로 둔다.
 * @param flag - 짚은 답 판정이면 `true`(기대 문장을 받는다).
 * @returns 판정. 읽지 못하면 `null`.
 */
export function parseVerdict(text: string, rules: number, flag: boolean): JudgeResult | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    // 판정 글이 JSON이 아니면 판정하지 못한 것으로 둔다.
    return null
  }
  const parsed = verdictSchema.safeParse(raw)
  if (!parsed.success) return null
  const { pass, rule, expect, reason } = parsed.data
  const trimmed = expect?.trim()
  return {
    outcome: pass ? 'pass' : 'fail',
    rule: rule !== null && rule <= rules ? rule : null,
    expect: flag && trimmed !== undefined && trimmed !== '' ? trimmed : null,
    reason: reason.trim(),
  }
}

/**
 * 수업 모델로 판정하는 판정기를 만든다.
 * @param ctx - `llm` 서비스가 있는 컨텍스트.
 * @param spec - 토큰 · 시간 한도.
 * @returns 판정기.
 */
export function createModelJudge(ctx: Context, spec: ModelJudgeSpec): LessonJudge {
  return {
    id: MODEL_JUDGE_ID,
    async judge(request) {
      const flag = request.purpose === 'flag'
      const messages: Message[] = [createUserMessage({ content: [{ type: 'text', text: judgeInput(request) }], source: { kind: 'literacy-judge' } })]
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(spec.timeoutMs)])
      const call = await ctx.llm.prepareCall({ ...request.route, maxTokens: spec.maxTokens }, signal)
      request.session.append('literacy/judge-request', {
        judge: MODEL_JUDGE_ID,
        purpose: request.purpose,
        test: request.test,
        route: request.route,
        system: JUDGE_SYSTEM,
        messages,
        maxTokens: spec.maxTokens,
      })
      const assembler = new BlockAssembler()
      for await (const chunk of call.stream({ ...call.config, messages, system: JUDGE_SYSTEM, sessionId: request.session.id, purpose: 'literacy-judge', signal })) {
        assembler.push(chunk)
      }
      const { finish } = assembler
      if (finish.kind === 'error' || finish.kind === 'aborted') throw new Error(`judge request failed: ${finish.failure.message}`)
      const text = assembler.blocks().filter(block => block.type === 'text').map(block => block.text).join('')
      return parseVerdict(text, request.rules.length, flag) ?? { outcome: 'unjudged', rule: null, expect: null, reason: '' }
    },
  }
}
