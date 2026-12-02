/**
 * 선생님 힌트 → 학생 '선생님 힌트' 카드 조립의 Host 쪽: 실물 런타임(`runtime-harness.ts`)에서 수업 대화를 열고, 반 서비스가 받은
 * 힌트 지시를 런타임 `applyControl`로 남기면 카드가 읽는 세션 사건 `literacy/hint { text }`가 남고 모델 요청에도 들어간다.
 * 그 사건 꼴을 카드 노드로 바꾸는 쪽은 `live.client.spec.tsx`('literacy/hint 사건만 카드 노드가 되고…')가 같은 꼴로 본다.
 * 중계 sync(B1)가 지시를 런타임에 옮기는 고리는 B1 시험이 맡는다.
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { bootRuntime, eventsOf, L1_ID, predictFirst, say, type RuntimeHarness } from './runtime-harness.ts'

vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let harness: RuntimeHarness | undefined

afterEach(async () => {
  await harness?.dispose()
  harness = undefined
})

describe('선생님 힌트 카드 조립', () => {
  it('받은 힌트 지시가 카드가 읽는 세션 사건 literacy/hint { text }로 남고 모델 요청에도 들어간다', async () => {
    harness = await bootRuntime({ script: [textResponse('58쪽 그림부터 볼까?')] })
    const opened = await harness.runtime.startLessonSession({ lessonId: brandString<LessonId>(L1_ID), mode: 'student' })
    const agent = harness.ctx.agents.get(opened.sessionId)
    if (agent === undefined) throw new Error('no agent')
    const text = '58쪽 그림에서 ‘가지 돌기’가 하는 일을 먼저 찾아보자. 찾으면 손 들어.'
    const state = await harness.runtime.applyControl(opened.sessionId, { type: 'hint', text })
    expect(state.hints.map(hint => hint.value.text)).toEqual([text])

    const events = eventsOf(agent, 'literacy/hint')
    expect(events.map(event => event.data)).toEqual([{ text }])

    // 원칙 2: 힌트는 모델이 보는 말이고 세션 기록에서 다시 만들 수 있다.
    await predictFirst(harness.runtime, opened.sessionId)
    await say(harness.ctx, agent, '모르겠어')
    const request = JSON.stringify(harness.adapter.requests.at(-1))
    expect(request).toContain('가지 돌기')
  })
})
