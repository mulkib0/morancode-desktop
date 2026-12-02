/**
 * 학생 수업 대화 카드(U2)가 부르는 순서 그대로 런타임을 돌려, 학생 입력이 세션 사건으로 남고
 * 모델이 보는 카드(예측 · 맡길 일 · 완료 기준)만 모델 요청에 들어가는지 본다. 실물 코어 + Loader 행(`runtime-harness.ts`).
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { bootRuntime, eventsOf, L1_ID, L2_ID, say, type RuntimeHarness } from './runtime-harness.ts'

vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let harness: RuntimeHarness | undefined
afterEach(async () => {
  await harness?.dispose()
  harness = undefined
})

async function open(h: RuntimeHarness, id: string): Promise<{ agent: Agent; sessionId: SessionId }> {
  const opened = await h.runtime.startLessonSession({ lessonId: brandString<LessonId>(id), mode: 'student' })
  const agent = h.ctx.agents.get(opened.sessionId)
  if (agent === undefined) throw new Error('no agent')
  return { agent, sessionId: opened.sessionId }
}

/** 카드의 '다음 활동': 지금 활동을 마치고 다음 활동을 시작한다(`actions.ts`와 같은 순서). */
async function advance(h: RuntimeHarness, sessionId: SessionId, activity: number): Promise<void> {
  await h.runtime.recordActivity({ sessionId, activity, action: 'complete' })
  await h.runtime.recordActivity({ sessionId, activity: activity + 1, action: 'start' })
}

describe('student lesson cards', () => {
  it('logs the prediction, opens the composer, and shows the prediction to the model while evaluation cards stay out', async () => {
    const h = harness = await bootRuntime({ script: [textResponse('같은 점은 신호를 넘긴다는 거예요. 다른 점은 숫자로 계산한다는 거예요.'), textResponse('답')] })
    const { agent, sessionId } = await open(h, L1_ID)
    let state = await h.runtime.recordActivity({ sessionId, activity: 1, action: 'start' })
    expect(state.composerLock).toBe('predict-first')
    state = await h.runtime.submitCard({ sessionId, activity: 1, card: { kind: 'prediction', text: '둘 다 신호를 받아서 넘긴다' } })
    expect(state.composerLock).toBeNull()
    expect(eventsOf(agent, 'literacy/card').map(event => event.data)).toEqual([{ activity: 1, card: { kind: 'prediction', text: '둘 다 신호를 받아서 넘긴다' } }])

    await say(h.ctx, agent, '인공 뉴런은 사람 뉴런과 무엇이 같아?')
    expect(JSON.stringify(h.adapter.requests[0]?.messages)).toContain('둘 다 신호를 받아서 넘긴다')

    await h.runtime.submitCard({ sessionId, activity: 1, card: { kind: 'comparison', unexpected: ['숫자로 계산한다'], toCheck: [] } })
    await advance(h, sessionId, 1)
    await h.runtime.submitCard({
      sessionId,
      activity: 2,
      card: { kind: 'question-refine', questionA: 'A', questionB: 'B 세 문장으로', conditions: ['length'], difference: '짧아졌다' },
    })
    await advance(h, sessionId, 2)
    state = await h.runtime.submitCard({
      sessionId,
      activity: 3,
      card: {
        kind: 'verification',
        claims: [{ text: '인공 뉴런은 숫자를 더한다', verdict: 'supported', source: { material: '자료/활동지.md', page: 2 }, reason: '활동지 2쪽' }],
        rewrite: '인공 뉴런은 숫자를 더한다.',
      },
    })
    expect(state).toMatchObject({ activity: 3, stage: 2 })
    expect(state.milestones.map(milestone => milestone.kind)).toEqual(['prediction', 'comparison', 'question-refine', 'verification'])
    expect(eventsOf(agent, 'literacy/card').map(event => event.data.card.kind)).toEqual(['prediction', 'comparison', 'question-refine', 'verification'])
    const context = h.runtime.contextText(agent)
    expect(context).not.toContain('짧아졌다')
    expect(context).not.toContain('활동지 2쪽')
  })

  it('shows the work division and the done criteria to the model, and keeps the criteria check out', async () => {
    const h = harness = await bootRuntime({ installed: [L2_ID] })
    const { agent, sessionId } = await open(h, L2_ID)
    await h.runtime.recordActivity({ sessionId, activity: 1, action: 'start' })
    await h.runtime.submitCard({
      sessionId,
      activity: 1,
      card: { kind: 'work-division', tasks: [{ task: '화면 코드 쓰기', owner: 'ai', reason: '확인은 내가 한다' }] },
    })
    expect(h.runtime.contextText(agent)).toContain('화면 코드 쓰기')
    await advance(h, sessionId, 1)
    await h.runtime.submitCard({ sessionId, activity: 2, card: { kind: 'criteria-plan', criteria: ['칸을 비워도 깨지지 않는다'], plan: [], approved: false } })
    expect(h.runtime.contextText(agent)).toContain('칸을 비워도 깨지지 않는다')
    await h.runtime.submitCard({ sessionId, activity: 2, card: { kind: 'criteria-plan', criteria: ['칸을 비워도 깨지지 않는다'], plan: ['index.html 만들기'], approved: true } })
    await advance(h, sessionId, 2)
    const state = await h.runtime.submitCard({ sessionId, activity: 3, card: { kind: 'criteria-check', results: [{ criterion: '칸을 비워도 깨지지 않는다', met: false }] } })
    expect(state.milestones.at(-1)).toMatchObject({ kind: 'criteria-check', met: 0, total: 1 })
    expect(state.binding.materials).toEqual(['자료/평균-설명.md'])
    expect(eventsOf(agent, 'literacy/card')).toHaveLength(4)
  })
})
