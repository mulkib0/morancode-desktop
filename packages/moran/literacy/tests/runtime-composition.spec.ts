/**
 * 실제 Loader 조립: cordis.yml 행 `moran-literacy`가 올린 수업 대화 런타임으로 L1 수업 세션을 열고, 대본 모델로 한 턴을
 * 돌려 프리셋 도구 목록 · 샌드박스 상한 · 모델 잠금 · 프리셋 잠금 · 주입된 지침이 모두 세션 사건에 남는지 본다.
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import { afterEach, expect, it, vi } from 'vitest'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { bootRuntime, eventsOf, L1_ID, predictFirst, say, type RuntimeHarness } from './runtime-harness.ts'

// Keep workspace imports in Vitest's source graph even when the config has a package scope.
vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let harness: RuntimeHarness | undefined
afterEach(async () => {
  await harness?.dispose()
  harness = undefined
})

it('opens an L1 lesson session whose locks, preset tools, and injected lesson text are all session events', async () => {
  const booted = harness = await bootRuntime({ script: [textResponse('먼저 네 예측을 들려줘.')] })
  const { ctx, runtime, adapter } = booted
  const opened = await runtime.startLessonSession({ lessonId: brandString<LessonId>(L1_ID), mode: 'student' })
  const agent = ctx.agents.get(opened.sessionId)
  if (agent === undefined) throw new Error('no lesson agent')

  // 묶기와 잠금: lesson-bound가 먼저, 그다음 프리셋 · 모델 · 상한 잠금(첫 턴 전).
  const types = agent.session.snapshotEvents().map(event => event.type)
  const bound = types.indexOf('literacy/lesson-bound')
  expect(bound).toBeGreaterThanOrEqual(0)
  expect(types.indexOf('agent-preset/lock')).toBeGreaterThan(bound)
  expect(types.indexOf('model/lock')).toBeGreaterThan(bound)
  expect(types.indexOf('sandbox/ceiling')).toBeGreaterThan(bound)
  expect(types).not.toContain('turn/start')
  const [binding] = eventsOf(agent, 'literacy/lesson-bound')
  expect(binding?.data).toMatchObject({
    lessonId: L1_ID, version: '1.0', mode: 'student', excluded: false,
    rules: ['답을 바로 주지 않는다.', '먼저 학생의 예측을 묻는다.', '막히면 힌트를 한 단계씩 준다.', '답에 쓴 근거는 자료 쪽수로 밝힌다.'],
    stages: ['예측하기', '시도하기', '설명하기', '돌아보기'],
    materials: ['자료/활동지.md'],
    locks: { agentPreset: opened.agentPreset, model: { provider: 'moran', model: 'deep' }, ceiling: 'workspace-write', tools: ['read-files', 'write-files', 'preview'] },
  })
  for (const material of binding?.data.materials ?? []) expect(existsSync(join(opened.cwd, material))).toBe(true)
  expect(binding?.data.activities.map(activity => activity.id)).toEqual(['01-예측-먼저', '02-질문-다듬기', '03-AI-답-검증', '04-돌아보기'])
  expect(eventsOf(agent, 'agent-preset/lock')[0]?.data).toEqual({ agentPreset: opened.agentPreset })
  expect(eventsOf(agent, 'model/lock')[0]?.data).toEqual({ route: { provider: 'moran', model: 'deep' } })
  expect(eventsOf(agent, 'sandbox/ceiling')[0]?.data).toEqual({ mode: 'workspace-write' })
  expect(ctx.agentPresets.lockedOf(agent.session)).toBe(opened.agentPreset)
  expect(agent.model.locked()).toEqual({ provider: 'moran', model: 'deep' })
  expect(ctx.sandboxPolicy.ceilingOf(agent.session)).toBe('workspace-write')

  // 한 턴(예측을 먼저 남긴 뒤): 모델 요청은 잠긴 모델로, 도구는 프리셋 것만(전역 global_probe는 가려짐).
  await predictFirst(runtime, opened.sessionId)
  await say(ctx, agent, '인공 뉴런이 뭐야?')
  const request = adapter.requests[0]
  expect(request?.model).toBe('deep')
  const toolNames = (request?.tools ?? []).map(tool => tool.name).sort()
  expect(toolNames).not.toContain('global_probe')
  expect(toolNames).toEqual(expect.arrayContaining(['read', 'write', 'edit']))
  expect(toolNames).not.toContain('bash')
  expect(toolNames).not.toContain('web_search')

  // 모델이 본 말은 모두 기록: 지침은 system/message, 단계 · 활동은 runtime context user/message.
  const system = eventsOf(agent, 'system/message').map(event => JSON.stringify(event.data.message.content)).join('\n')
  expect(system).toContain('먼저 학생의 예측을 묻는다.')
  expect(system).toContain('Do not give the final answer right away.')
  expect(system).not.toContain('coding agent')
  const contexts = eventsOf(agent, 'user/message').filter(event => event.data.source.kind === 'runtime-context')
  const contextText = contexts.map(event => JSON.stringify(event.data.content)).join('\n')
  expect(contextText).toContain('Lesson progress: stage 1 of 4')
  expect(contextText).toContain('Current activity 1 of 4')
  expect(contextText).toContain('둘 다 신호를 넘긴다')
  const header = agent.session.requestHeader()
  expect(header?.tools?.map(tool => tool.name)).not.toContain('global_probe')
})
