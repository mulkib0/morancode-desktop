/**
 * 응답 언어 섹션: 실제 AgentLoop로 나간 요청과 조립 결과를 본다.
 */
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import * as Persona from '@deepseek-ai/dsh-persona'
import { SessionId } from '@deepseek-ai/dsh-session'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { describe, expect, it, onTestFinished } from 'vitest'
import * as HostPlugin from '../src/index.ts'
import { RESPONSE_LANGUAGE_SECTION, RESPONSE_LANGUAGE_TEXT } from '../src/response-language.ts'

class RecordingAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'ok' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'ok' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

async function harness() {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx)
  const adapter = new RecordingAdapter()
  ctx.llm.registerAdapter(['p'], adapter)
  const brand = ctx.plugin(HostPlugin)
  await brand
  await mountAgentLoopTestHarness(ctx)
  const create = async (id: string, persona?: Persona.Config) => ctx.agents.create({
    sessionId: SessionId(id),
    agentOptions: { provider: 'p', model: 'm' },
    ...persona === undefined ? {} : { setup: async (agentCtx) => { await agentCtx.plugin(Persona, persona) } },
  })
  return { ctx, adapter, brand, create }
}

async function send(agent: Agent, text: string) {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  await agent.whenIdle()
}

describe('응답 언어 섹션', () => {
  it('모델 요청에 실리고, 정체성 줄과 persona 사이에 놓인다', async () => {
    const { ctx, adapter, create } = await harness()
    const { agent } = await create('teacher', { prefix: 'Persona prose.' })
    await send(agent, '왼쪽 사이드바 항목이 있는 플러그인을 만들어 주세요.')
    expect(JSON.stringify(adapter.requests.at(-1)?.messages)).toContain(RESPONSE_LANGUAGE_TEXT)
    const names = (await ctx.systemPrompt.assemble({ agent, scope: agent })).sections.map(section => section.name)
    expect(names.indexOf(RESPONSE_LANGUAGE_SECTION)).toBeGreaterThan(names.indexOf('harness:identity'))
    expect(names.indexOf(RESPONSE_LANGUAGE_SECTION)).toBeLessThan(names.indexOf('deployment:persona-prefix'))
  })

  it('자식 에이전트 요청에도 실린다', async () => {
    const { adapter, create } = await harness()
    const { agent: parent } = await create('parent')
    const { agent: child } = await parent.ctx.agents.create({
      sessionId: SessionId('child'), agentOptions: { provider: 'p', model: 'm' },
    })
    await send(child, '안녕')
    expect(JSON.stringify(adapter.requests.at(-1)?.messages)).toContain(RESPONSE_LANGUAGE_TEXT)
  })

  it('완전 프롬프트 persona에서는 빠진다', async () => {
    const { ctx, create } = await harness()
    const { agent } = await create('minimal', { prefix: 'Minimal.', complete: true })
    expect(renderPrompt(await ctx.systemPrompt.assemble({ agent, scope: agent }))).toBe('Minimal.')
  })

  it('플러그인을 내리면 풀린다', async () => {
    const { ctx, brand, create } = await harness()
    const { agent } = await create('live')
    await brand.dispose()
    expect(renderPrompt(await ctx.systemPrompt.assemble({ agent, scope: agent }))).not.toContain(RESPONSE_LANGUAGE_TEXT)
  })
})
