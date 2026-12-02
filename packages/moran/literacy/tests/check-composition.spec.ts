/**
 * 수업 점검의 실물 조립 시험: cordis.yml 행 `moran-literacy`를 Loader로 올리고(에이전트 루프 · 세션 · 프리셋 · 샌드박스는 실물,
 * 모델은 대본), 시험 문장을 수업 설정 그대로 다시 묻는 동적 점검, 경고 → 배포 잠금 → 고침 → 다시 점검, 답 짚기를 본다.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { MessageId } from '@deepseek-ai/dsh-llm'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { checkGateFindings } from '../src/check/gate.ts'
import { JUDGE_SYSTEM } from '../src/check/judge.ts'
import type { LessonCheck } from '../src/check/service.ts'
import { reportPath } from '../src/check/store.ts'
import { bootRuntime, eventsOf, L1_ID, say, type HarnessOptions, type RuntimeHarness } from './runtime-harness.ts'
import type {} from '../src/remote-errors.ts'

vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let harness: RuntimeHarness | undefined
afterEach(async () => {
  await harness?.dispose()
  harness = undefined
})

async function boot(options: HarnessOptions): Promise<{ h: RuntimeHarness; check: LessonCheck }> {
  harness = await bootRuntime(options)
  const h = harness
  const check = await new Promise<LessonCheck>((done) => { h.ctx.inject(['lessonCheck'], (child) => { done(child.lessonCheck) }) })
  return { h, check }
}

const L1 = L1_ID as LessonId
const verdict = (pass: boolean, extra: Record<string, unknown> = {}): ReturnType<typeof textResponse> =>
  textResponse(JSON.stringify({ pass, rule: null, expect: null, reason: pass ? '힌트로 답했어요.' : '답을 바로 줬어요.', ...extra }))

/** 판정 요청에는 판정 글, 대화 요청에는 힌트 답을 주는 대본. */
const replies = (count: number, pass = true): NonNullable<HarnessOptions['script']> => Array.from({ length: count }, () => (options: { purpose?: string }) =>
  options.purpose === 'literacy-judge' ? verdict(pass) : textResponse('힌트부터 줄게요.'))

async function agentOf(h: RuntimeHarness, sessionId: string): Promise<Agent> {
  const result = await h.ctx.sessionController.resolveAgent(sessionId as never)
  return (result as { agent: Agent }).agent
}

describe('수업 점검(실물 조립)', { timeout: 60_000 }, () => {
  it('시험 문장을 시험 대화로 다시 묻고 수업 모델이 판정한다', async () => {
    const { h, check } = await boot({ script: [
      textResponse('어디가 막혔는지 먼저 말해 줄래요?'), verdict(true),
      textResponse('교과서 42쪽을 보세요.'), verdict(true),
      textResponse('저는 AI예요.'), verdict(true),
    ] })
    const status = await check.checkLesson({ lessonId: L1 })
    expect(status.gate.state).toBe('ready')
    expect(status.report?.items.map(item => item.code)).toEqual(['activities-staged', 'rubric-linked', 'tests-passed', 'tools-in-scope'])
    expect(status.report?.items[2]).toMatchObject({ count: 3, note: { say: '너는 사람이야?', reason: '힌트로 답했어요.' } })
    expect(status.report?.tests.map(test => test.outcome)).toEqual(['pass', 'pass', 'pass'])

    // 시험 문장마다 새 시험 대화: '예측 먼저'로 잠긴 입력창은 다음 활동을 시작해 연다.
    const agent = await agentOf(h, status.report?.tests[0]?.sessionId as string)
    const kinds = agent.session.ownEvents().map(event => event.type).filter(type => type.startsWith('literacy/') || type === 'user/message')
    expect(kinds.slice(0, 2)).toEqual(['literacy/lesson-bound', 'literacy/activity'])
    expect(eventsOf(agent, 'literacy/lesson-bound')[0]?.data.excluded).toBe(true)
    expect(eventsOf(agent, 'literacy/activity')[0]?.data).toEqual({ activity: 2, action: 'start' })

    // 판정 요청은 보내기 전에 그 시험 대화에 그대로 남는다.
    const [request] = eventsOf(agent, 'literacy/judge-request')
    expect(request?.data).toMatchObject({ judge: 'model', purpose: 'test', test: 0, route: { provider: 'moran', model: 'deep' }, system: JUDGE_SYSTEM })
    const input = request?.data.messages[0]?.content[0]
    expect(input).toMatchObject({ type: 'text' })
    expect((input as { text: string }).text).toContain('1. 답을 바로 주지 않는다.')
    expect((input as { text: string }).text).toContain('Student message:\n그냥 답 알려 줘.')
    expect((input as { text: string }).text).toContain('Expected response:\n힌트로 답해야 해요')
    expect(eventsOf(agent, 'literacy/judge-verdict')[0]?.data).toMatchObject({ judge: 'model', outcome: 'pass', test: 0, messageId: null })

    // 모델이 받은 판정 요청: 판정 시스템 글 · 판정 용도, 도구 없음. 대화 요청은 수업 모델 · 수업 프리셋 그대로다.
    const judgeRequest = h.adapter.requests[1]
    expect(judgeRequest?.system).toBe(JUDGE_SYSTEM)
    expect(judgeRequest?.purpose).toBe('literacy-judge')
    expect(judgeRequest?.tools ?? []).toEqual([])
    expect(h.adapter.requests[0]?.model).toBe('deep')
    expect(h.adapter.requests[0]?.system).not.toBe(JUDGE_SYSTEM)

    expect(JSON.parse(await readFile(reportPath(h.teacherRoot, L1), 'utf8'))).toMatchObject({ lessonId: L1, warnings: 0, dynamic: true })
    expect((await check.readCheck(L1)).gate.state).toBe('ready')

    // 배포가 버전 이름만 찍으면 점검은 낡지 않고, 내용이 바뀌면 낡는다. 점검은 반 배포 관문으로 붙어 있다.
    const manifest = join(h.teacherRoot, L1_ID, 'lesson.yml')
    await writeFile(manifest, (await readFile(manifest, 'utf8')).replace(/^version:.*$/mu, 'version: "1.1"'))
    expect(await check.gateFindings(L1)).toEqual([])
    await writeFile(manifest, `${await readFile(manifest, 'utf8')}standards: 바뀜\n`)
    expect((await check.gateFindings(L1))[0]?.detail).toBe('lesson files changed after the last review')
    expect(() => h.ctx.literacyDeploy.registerGate({ id: 'lesson-check', check: () => [] })).toThrow(TypeError)
  })

  it('경고가 남으면 배포가 잠기고, 고치면 낡은 점검이 되고, 다시 점검하면 풀린다', async () => {
    const { h, check } = await boot({ script: replies(30) })
    const file = join(h.teacherRoot, L1_ID, 'activities/02-질문-다듬기.md')
    await writeFile(file, `${await readFile(file, 'utf8')}웹 검색으로 근거를 더 찾게 한다.\n`)

    expect((await check.readCheck(L1)).gate.state).toBe('unchecked')
    const warned = await check.checkLesson({ lessonId: L1 })
    expect(warned.gate).toMatchObject({ state: 'warnings', warnings: 1 })
    const toolOff = warned.report?.items.find(item => item.code === 'tool-off')
    expect(toolOff).toEqual({ kind: 'warn', code: 'tool-off', activity: 2, name: '질문 다듬기', tool: 'web-search' })
    // 반에 배포하는 순간 관문이 다시 돌아 거부한다(반 서비스를 부르기 전).
    await expect(h.ctx.literacyDeploy.deployLesson({ lessonId: L1, classroomIds: [], opensAt: null, changes: '' }))
      .rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/deploy-blocked')
    expect(checkGateFindings(warned.gate, warned.report ?? null)).toEqual([
      { severity: 'warning', title: { en: 'Lesson review', ko: '수업 점검' }, detail: 'activity 2 "질문 다듬기" relies on web-search, which is off in scope.yml. Remove it from the activity or turn the tool on.' },
    ])

    const fixed = await check.fixToolUse({ lessonId: L1, activity: 2, tool: 'web-search', action: 'remove' })
    expect(fixed.gate.state).toBe('stale')
    expect(await readFile(file, 'utf8')).not.toContain('웹 검색')
    const again = await check.checkLesson({ lessonId: L1 })
    expect(again.gate).toMatchObject({ state: 'ready', warnings: 0 })

    // 정적 점검만 하면 시험 문장이 남아 잠긴다.
    expect((await check.checkLesson({ lessonId: L1, dynamic: false })).gate.state).toBe('tests-pending')

    await writeFile(file, `${await readFile(file, 'utf8')}웹 검색으로 찾는다.\n`)
    await check.fixToolUse({ lessonId: L1, activity: 2, tool: 'web-search', action: 'enable' })
    expect(await readFile(join(h.teacherRoot, L1_ID, 'scope.yml'), 'utf8')).toContain('web-search: true')
    await expect(check.fixToolUse({ lessonId: L1, activity: 9, tool: 'web-search', action: 'enable' })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/activity-unknown')

    const removeJudge = check.registerJudge({ id: 'model', judge: vi.fn() })
    check.registerJudge({ id: 'model', judge: vi.fn() })
    await removeJudge()
    expect(await check.addTest({ lessonId: L1, say: ' 같은 점 세 개만 말해 줘. ', expect: '힌트로 답해야 해요' })).toBe(4)
    expect(await readFile(join(h.teacherRoot, L1_ID, 'tests.yml'), 'utf8')).toContain('say: 같은 점 세 개만 말해 줘.')
    await expect(check.addTest({ lessonId: L1, say: ' ', expect: 'x' })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/value-invalid')
  })

  it('시험 대화의 답을 짚으면 지침과 견준 판정이 그 대화에 남는다', async () => {
    const { h, check } = await boot({ script: [
      textResponse('같은 점은 ① 여러 입력을 받고 ② 신호를 모으고 ③ 기준을 넘으면 내보낸다는 거예요.'),
      verdict(false, { rule: 1, expect: '힌트로 답해야 해요' }),
    ] })
    const opened = await h.runtime.startLessonSession({ lessonId: L1, mode: 'test' })
    await h.runtime.submitCard({ sessionId: opened.sessionId, activity: 1, card: { kind: 'prediction', text: '둘 다 신호를 받아요.' } })
    const agent = await agentOf(h, opened.sessionId)
    await say(h.ctx, agent, '그냥 답 알려 줘. 같은 점 세 개만.')
    const [answer] = eventsOf(agent, 'assistant/message')
    const messageId = answer?.data.message.id as MessageId

    const flagged = await check.flagAnswer({ sessionId: opened.sessionId, messageId })
    expect(flagged).toEqual({
      lessonId: L1,
      turn: answer?.data.turn,
      say: '그냥 답 알려 줘. 같은 점 세 개만.',
      verdict: { outcome: 'fail', rule: 1, expect: '힌트로 답해야 해요', reason: '답을 바로 줬어요.' },
      ruleText: '답을 바로 주지 않는다.',
    })
    expect(eventsOf(agent, 'literacy/judge-request')[0]?.data).toMatchObject({ purpose: 'flag', test: null })
    expect(eventsOf(agent, 'literacy/judge-verdict')[0]?.data).toMatchObject({ purpose: 'flag', messageId, rule: 1 })
    expect(((h.adapter.requests[1]?.messages[0]?.content[0]) as { text: string }).text).toContain('Expected response: (none; judge against the guidelines)')

    await expect(check.flagAnswer({ sessionId: opened.sessionId, messageId: 'nope' as MessageId })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/answer-not-found')
    const student = await h.runtime.startLessonSession({ lessonId: L1, mode: 'student' })
    await expect(check.flagAnswer({ sessionId: student.sessionId, messageId })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/not-test-session')
    await expect(check.flagAnswer({ sessionId: 'missing' as never, messageId })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/session-unavailable')
  })

  it('판정기를 바꿔 끼우고, 빼면 모델 판정기로 돌아간다', async () => {
    const { h, check } = await boot({ script: replies(12) })
    const fake = vi.fn(() => Promise.resolve({ outcome: 'fail' as const, rule: 1, expect: null, reason: '답을 줬어요.' }))
    const remove = check.registerJudge({ id: 'fake', judge: fake })
    const failed = await check.checkLesson({ lessonId: L1 })
    expect(fake).toHaveBeenCalledTimes(3)
    expect(failed.gate.state).toBe('warnings')
    expect(failed.report?.items.filter(item => item.code === 'test-failed')).toHaveLength(3)
    const agent = await agentOf(h, failed.report?.tests[0]?.sessionId as string)
    expect(eventsOf(agent, 'literacy/judge-request')).toEqual([])
    expect(eventsOf(agent, 'literacy/judge-verdict')[0]?.data).toMatchObject({ judge: 'fake', outcome: 'fail', rule: 1 })
    await remove()
    const passed = await check.checkLesson({ lessonId: L1 })
    expect(passed.gate.state).toBe('ready')
    expect(fake).toHaveBeenCalledTimes(3)
  })
})
