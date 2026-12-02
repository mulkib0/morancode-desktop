/**
 * 수업 대화 제목: `lesson.yml`의 차시 이름으로 대화를 열 때 고정하고, 제목 생성 모델 요청이 나가지 않는다.
 * 제목 서비스와 앱 기본 제목 생성 제공자(첫 말 LLM)를 실물로 올린 조립에서 본다.
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonId, LessonManifest } from '../src/bundle/model.ts'
import { lessonTitleOf, TEST_TITLE_MAX, testTitleOf } from '../src/runtime/title.ts'
import { bootRuntime, eventsOf, L1_ID, L2_ID, predictFirst, say, type RuntimeHarness } from './runtime-harness.ts'

vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

const L1 = brandString<LessonId>(L1_ID)
const L2 = brandString<LessonId>(L2_ID)

let harness: RuntimeHarness | undefined
afterEach(async () => {
  await harness?.dispose()
  harness = undefined
})

const MANIFEST: LessonManifest = {
  name: 'AI 답, 믿어도 될까?', grade: '2학년', subject: '정보', sessions: 2, domains: ['d1'], version: '1.0', author: '김하늘', template: 'verify-answer',
}

describe('lessonTitleOf', () => {
  it('names the period from parts, falls back to the lesson name, and clamps the period', () => {
    const parted = { ...MANIFEST, parts: ['예측과 검증'] }
    expect(lessonTitleOf(parted, 1)).toBe('1차시 · 예측과 검증')
    expect(lessonTitleOf(parted, 2)).toBe('2차시 · AI 답, 믿어도 될까?')
    expect(lessonTitleOf(parted, 5)).toBe('2차시 · AI 답, 믿어도 될까?')
    expect(lessonTitleOf(parted, 0)).toBe('1차시 · 예측과 검증')
    expect(lessonTitleOf(MANIFEST, 1)).toBe('1차시 · AI 답, 믿어도 될까?')
  })

  it('leaves the period number off a one-period lesson', () => {
    expect(lessonTitleOf({ ...MANIFEST, sessions: 1 }, 1)).toBe('AI 답, 믿어도 될까?')
    expect(lessonTitleOf({ ...MANIFEST, sessions: 1, parts: ['예측과 검증'] }, 3)).toBe('예측과 검증')
  })
})

describe('testTitleOf', () => {
  it('trims a test title and refuses it on a student session, empty, or too long', () => {
    expect(testTitleOf('test', undefined)).toEqual({ title: undefined })
    expect(testTitleOf('student', undefined)).toEqual({ title: undefined })
    expect(testTitleOf('test', '  학생으로 시험 ')).toEqual({ title: '학생으로 시험' })
    expect(testTitleOf('test', '가'.repeat(TEST_TITLE_MAX))).toEqual({ title: '가'.repeat(TEST_TITLE_MAX) })
    expect(testTitleOf('test', '가'.repeat(TEST_TITLE_MAX + 1))).toEqual({ issues: [`title: longer than ${String(TEST_TITLE_MAX)} characters`] })
    expect(testTitleOf('test', '  ')).toEqual({ issues: ['title: empty'] })
    expect(testTitleOf('student', '학생으로 시험')).toEqual({ issues: ['title: only a test session takes a title'] })
  })
})

describe('lesson session titles', () => {
  it('pins the period title at open, counting earlier student conversations of the lesson', async () => {
    const h = harness = await bootRuntime({ title: true, installed: [L1_ID, L2_ID] })
    const titleOf = (sessionId: SessionId) => h.ctx.sessionTitle.get(h.ctx.agents.get(sessionId)!.session)
    const first = await h.runtime.startLessonSession({ lessonId: L1, mode: 'student' })
    expect(titleOf(first.sessionId)).toMatchObject({ title: '1차시 · 예측과 검증', source: { kind: 'user' } })
    const second = await h.runtime.startLessonSession({ lessonId: L1, mode: 'student' })
    expect(titleOf(second.sessionId)?.title).toBe('2차시 · AI 답, 믿어도 될까?')
    const other = await h.runtime.startLessonSession({ lessonId: L2, mode: 'student' })
    expect(titleOf(other.sessionId)?.title).toBe('1차시 · AI에게 맡겨 웹 도구 만들기')
    await h.runtime.startLessonSession({ lessonId: L1, mode: 'test' })
    const test = await h.runtime.startLessonSession({ lessonId: L1, mode: 'test' })
    expect(titleOf(test.sessionId)?.title).toBe('1차시 · 예측과 검증')
    // 학생으로 시험: Client가 화면 언어로 고른 제목을 넘긴다.
    const named = await h.runtime.startLessonSession({ lessonId: L1, mode: 'test', title: ' 학생으로 시험 ' })
    expect(titleOf(named.sessionId)).toMatchObject({ title: '학생으로 시험', source: { kind: 'user' } })
    await expect(h.runtime.startLessonSession({ lessonId: L1, mode: 'student', title: '학생으로 시험' }))
      .rejects.toMatchObject({ code: 'literacy/value-invalid', details: { issues: ['title: only a test session takes a title'] } })
  })

  it('sends no title model request with the student\'s words, while an ordinary session in the same composition does', async () => {
    const h = harness = await bootRuntime({ title: true, script: [textResponse('먼저 예측을 봤어요.'), textResponse('일반 대화'), textResponse('인사 제목')] })
    const opened = await h.runtime.startLessonSession({ lessonId: L1, mode: 'student' })
    const agent = h.ctx.agents.get(opened.sessionId)!
    await predictFirst(h.runtime, opened.sessionId)
    await say(h.ctx, agent, '인공 뉴런이 어떻게 작동하는지 알려 줘')
    await new Promise<void>((done) => { setImmediate(done) })
    expect(h.adapter.requests).toHaveLength(1)
    expect(eventsOf(agent, 'session/title-llm-request')).toEqual([])
    expect(eventsOf(agent, 'session/title').map(event => event.data.title)).toEqual(['1차시 · 예측과 검증'])

    // 같은 조립의 보통 대화는 첫 말로 제목 생성 요청을 보낸다: 제공자가 살아 있는데도 수업 대화에서는 나가지 않은 것이다.
    const plain = await h.ctx.agents.create({ sessionId: SessionId('plain-1'), agentOptions: { provider: 'moran', model: 'basic' }, meta: { cwd: h.root } })
    await say(h.ctx, plain.agent, '안녕')
    await vi.waitFor(() => { expect(eventsOf(plain.agent, 'session/title-llm-request')).toHaveLength(1) })
    expect(h.adapter.requests).toHaveLength(3)
    await plain.dispose()
  })
})
