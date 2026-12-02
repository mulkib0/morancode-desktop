/** Prompt admission policies and hidden-preset refusal on the Session Remote owner, over the real AgentLoop. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createUserMessage, LlmError } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { RemoteError, type PeerId, type RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import { expect, it, onTestFinished, vi } from 'vitest'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { PromptAdmissionPolicy } from '../src/index.ts'
import type { SessionPromptRequest, SessionRequestId } from '../src/types.ts'
import { createSessionTestController } from './test-remote.ts'

async function setup(replies: ConstructorParameters<typeof MockAdapter>[0] = [textResponse('done')]) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(AgentLoop, { agents: [] })
  const adapter = new MockAdapter(replies)
  ctx.effect(() => ctx.llm.registerAdapter(['mock'], adapter))
  const controller = await createSessionTestController(ctx, { defaultModelSelection: () => ({ provider: 'mock', model: 'mock' }), cwd: '/workspace' })
  const agent = await ctx.agentLoop.create(SessionId('admission'), { provider: 'mock', model: 'mock' })
  const prompt = (id: string, text = 'hello'): Promise<unknown> => controller.prompt({
    sessionId: agent.id, requestId: id as SessionRequestId, content: text === '' ? [] : [{ type: 'text', text }], mode: 'queue',
  } satisfies SessionPromptRequest, new AbortController().signal)
  const userMessages = () => agent.session.snapshotEvents().filter(event => event.type === 'user/message')
  return { ctx, controller, agent, adapter, prompt, userMessages }
}

/** A Context carrying the invocation a Gateway binds while dispatching one call to `service`. */
function remoteCall(ctx: Context, service: string): Context {
  const invocation: RemoteInvocation = {
    request: { namespace: 'session', method: 'create', args: {} },
    service,
    peer: { id: 'admission-peer' as PeerId, ctx, principal: { kind: 'owner' }, interactions: 'answer', signal: new AbortController().signal, dispose: async () => {} },
    signal: new AbortController().signal,
    uplink: <In>(): AsyncIterable<In> => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }) }) }),
  }
  return ctx.extend({ invocation })
}

it('refuses a prompt while a policy refuses its Session, records nothing, and admits it once the policy lifts', async () => {
  const { ctx, controller, agent, adapter, prompt, userMessages } = await setup()
  let locked = true
  const seen: string[] = []
  const policy: PromptAdmissionPolicy = ({ session, source }) => {
    seen.push(`${session.id}:${source.kind}`)
    return locked && session === agent.session ? { reason: 'test/locked', message: 'Look at your teacher.' } : undefined
  }
  const dispose = controller.registerPromptAdmission(policy)
  await expect(prompt('locked')).rejects.toMatchObject({
    code: 'session/prompt-refused', message: 'Look at your teacher.', details: { sessionId: agent.id, reason: 'test/locked' },
  })
  expect(userMessages()).toHaveLength(0)
  expect(seen).toEqual(['admission:user'])
  locked = false
  await expect(prompt('open')).resolves.toEqual({ accepted: true })
  await agent.whenIdle()
  expect(adapter.requests).toHaveLength(1)
  // The idempotent retry of an accepted request is answered from the log, not re-judged.
  locked = true
  await expect(prompt('open')).resolves.toEqual({ accepted: true })
  await dispose()
  await expect(prompt('after-dispose')).resolves.toEqual({ accepted: true })
  await agent.whenIdle()
  expect(userMessages()).toHaveLength(2)
  expect(ctx.agents.get(agent.id)).toBe(agent)
})

it('re-checks at the inbox, so a lock set during admission still refuses the prompt', async () => {
  const { controller, prompt, userMessages } = await setup()
  let calls = 0
  controller.registerPromptAdmission(() => ++calls === 1 ? undefined : { reason: 'test/late', message: 'Locked meanwhile.' })
  await expect(prompt('late')).rejects.toMatchObject({ code: 'session/prompt-refused', details: { reason: 'test/late' } })
  expect(calls).toBe(2)
  expect(userMessages()).toHaveLength(0)
})

it('refuses an empty continuation through the same policies, before and inside maintenance', async () => {
  const fail = (): never => { throw new LlmError('busy', 'SERVER') }
  const { controller, agent, adapter, prompt } = await setup([fail, textResponse('done')])
  agent.followup(createUserMessage({ content: [{ type: 'text', text: 'task' }], source: { kind: 'user' } }))
  await agent.whenIdle()
  const kinds: string[] = []
  let refuseFrom = 1
  controller.registerPromptAdmission(({ source }) => {
    kinds.push(source.kind)
    return kinds.length >= refuseFrom ? { reason: 'test/paused', message: 'Paused.' } : undefined
  })
  await expect(prompt('retry-1', '')).rejects.toMatchObject({ code: 'session/prompt-refused' })
  refuseFrom = 3
  await expect(prompt('retry-2', '')).rejects.toMatchObject({ code: 'session/prompt-refused' })
  expect(kinds).toEqual(['retry', 'retry', 'retry'])
  expect(adapter.requests).toHaveLength(1)
})

it('removes a policy when the registering plugin unloads', async () => {
  const { ctx, prompt } = await setup()
  const fiber = await ctx.plugin({
    inject: ['sessionController'],
    apply(child: Context) {
      child.sessionController.registerPromptAdmission(() => ({ reason: 'test/plugin', message: 'Plugin lock.' }))
    },
  })
  await expect(prompt('plugin-locked')).rejects.toMatchObject({ details: { reason: 'test/plugin' } })
  await fiber.dispose()
  await expect(prompt('plugin-gone')).resolves.toEqual({ accepted: true })
})

it('refuses a hidden preset named by a Remote create, and leaves Host callers and other services to the registry', async () => {
  const { ctx } = await setup()
  const requireListed = vi.fn((agentPreset: string) => {
    if (agentPreset === 'lesson') throw new RemoteError('agent-preset/not-found', `Unknown agent preset: ${agentPreset}`, { agentPreset, available: ['standard'] })
  })
  const remote = remoteCall(ctx, 'sessionController').sessionController
  const cwd = mkdtempSync(join(tmpdir(), 'prompt-admission-'))
  onTestFinished(() => { rmSync(cwd, { recursive: true, force: true }) })
  // Without a preset registry, a named preset is not checked here.
  expect((await remote.create({ cwd, agentPreset: 'lesson' })).sessionId).toBeTypeOf('string')
  // Past the gate, composition reaches the registry's resolve; this stub stops there.
  ctx.provide('agentPresets', { requireListed, resolve: () => Promise.reject(new Error('composed')) } as never)
  await expect(remote.create({ cwd: '/workspace', agentPreset: 'lesson' })).rejects.toMatchObject({ code: 'agent-preset/not-found' })
  expect(requireListed).toHaveBeenCalledWith('lesson')
  requireListed.mockClear()
  await expect(remoteCall(ctx, 'lessonRuntime').sessionController.create({ cwd: '/workspace', agentPreset: 'lesson' })).rejects.toThrow('composed')
  await expect(ctx.sessionController.create({ cwd: '/workspace', agentPreset: 'lesson' })).rejects.toThrow('composed')
  await expect(remote.create({ cwd: '/workspace' })).rejects.toThrow('composed')
  expect(requireListed).not.toHaveBeenCalled()
})
