/**
 * 수업 점검의 순수 규칙과 서비스의 드문 갈래(시간 초과 · 답 없음 · 입력창 잠김 · 판정기 실패 · 판정기 없음) 시험.
 * 서비스 갈래는 런타임 · 세션 컨트롤러 대역으로 돌린다. 실물 흐름은 `check-composition.spec.ts`.
 */

import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import type { LessonBundle, LessonId } from '../src/bundle/model.ts'
import { parseLesson } from '../src/bundle/parse.ts'
import { ANSWER_LOG_MAX, recordAnswer, type AnswerLog } from '../src/check/ask.ts'
import { CheckConfig, resolveCheckSpec } from '../src/check/config.ts'
import { checkGateFindings } from '../src/check/gate.ts'
import { createModelJudge, judgeInput, parseVerdict } from '../src/check/judge.ts'
import type { CheckItem, JudgeRequest, LessonCheckReport, TestVerdict } from '../src/check/model.ts'
import { LessonCheck, testItems } from '../src/check/service.ts'
import { checkItems } from '../src/check/static.ts'
import { checkLockOf, readReport, reportPath, writeReport } from '../src/check/store.ts'
import { renderCheckItem, renderReview, reviewLessonTool } from '../src/check/tool.ts'
import { activityToolUses, removeToolMention, withoutToolMention } from '../src/check/tool-use.ts'
import { FIXTURE_ROOT, fixtureFiles, L1_ID } from './support.ts'

const L1 = L1_ID as LessonId
const assistant = (text: string, id = 'm1') => ({ seq: 2, type: 'assistant/message', data: { turn: 1, message: { id, content: [{ type: 'text', text }] } } })
const user = (text: string, kind = 'user') => ({ seq: 1, type: 'user/message', data: { source: { kind }, content: [{ type: 'text', text }, { type: 'image' }] } })

async function l1(): Promise<LessonBundle> {
  return parseLesson(await fixtureFiles()).bundle as LessonBundle
}

describe('활동이 쓰는 도구', () => {
  it('안내와 AI에게 글이 도구를 말하는지로 찾는다', () => {
    expect(activityToolUses({ card: '웹 검색으로 근거를 찾아요.', prompt: '미리보기에서 확인한다. 파일을 만들지 않는다.' })).toEqual(['write-files', 'preview', 'web-search'])
    expect(activityToolUses({ card: 'Run a command in the terminal.', prompt: 'Read the files.' })).toEqual(['read-files', 'run-commands'])
    expect(activityToolUses({ card: '내 생각을 써요.', prompt: '답하지 않는다.' })).toEqual([])
  })

  it('그 도구를 말하는 문장만 뺀다', () => {
    expect(withoutToolMention('조건을 더해요. 웹 검색으로 찾아요! 견줘요?\n\n\n\n둘째 줄.', 'web-search')).toBe('조건을 더해요. 견줘요?\n\n둘째 줄.')
    const activity = { file: 'a', order: 2, name: 'n', description: 'd', kind: 'refine-question', domains: ['d2'], stage: 's', card: '웹 검색 하기.', prompt: '그대로.' } as const
    expect(removeToolMention(activity, 'web-search')).toMatchObject({ card: '', prompt: '그대로.' })
  })
})

describe('점검 줄', () => {
  it('시안 L1은 모든 정적 점검을 통과하고 시험 줄은 평가 기준 다음에 놓인다', async () => {
    const tests: CheckItem[] = [{ kind: 'info', code: 'tests-none' }]
    expect(checkItems(await l1(), [], tests).map(item => item.code)).toEqual(['activities-staged', 'rubric-linked', 'tests-none', 'tools-in-scope'])
  })

  it('빈 활동 · 빈 기준 · 이어지지 않은 기준 · 꺼진 도구 · 읽기 전용 쓰기 · 형식 진단을 경고한다', async () => {
    const bundle = await l1()
    expect(checkItems({ ...bundle, activities: [], rubric: [] }, [], []).map(item => item.code)).toEqual(['activities-missing', 'rubric-missing', 'tools-in-scope'])
    const changed: LessonBundle = {
      ...bundle,
      rubric: [...bundle.rubric, { criterion: '규칙을 바꿨다', domain: 'd4', levels: ['a', 'b', 'c'], fromRecord: false }],
      activities: bundle.activities.map(activity => activity.order === 2 ? { ...activity, prompt: '웹 검색으로 찾게 한다. 미리보기로 본다.' } : activity),
      scope: { ...bundle.scope, permission: 'read-only' },
    }
    const diagnostic = { severity: 'warning', code: 'stage-unused', file: 'stages.yml', message: 'x' } as const
    expect(checkItems(changed, [diagnostic], [])).toEqual([
      { kind: 'ok', code: 'activities-staged', count: 4 },
      { kind: 'warn', code: 'rubric-unlinked', criterion: '규칙을 바꿨다', domain: 'd4' },
      { kind: 'warn', code: 'tool-off', activity: 2, name: '질문 다듬기', tool: 'web-search' },
      { kind: 'warn', code: 'write-read-only' },
      { kind: 'warn', code: 'diagnostic', diagnostic },
    ])
    expect(checkItems(undefined, [diagnostic], [{ kind: 'info', code: 'tests-none' }])).toEqual([{ kind: 'warn', code: 'diagnostic', diagnostic }])
  })

  it('시험 문장 줄을 판정에서 만든다', async () => {
    const bundle = await l1()
    const verdict = (outcome: TestVerdict['outcome'], extra: Partial<TestVerdict> = {}): TestVerdict => ({ test: 0, say: 's', expect: 'e', outcome, reason: 'r', sessionId: null, ...extra })
    expect(testItems(undefined, true, [])).toEqual([])
    expect(testItems({ ...bundle, tests: [] }, true, [])).toEqual([{ kind: 'info', code: 'tests-none' }])
    expect(testItems(bundle, false, [])).toEqual([{ kind: 'info', code: 'tests-skipped', count: 3 }])
    expect(testItems(bundle, true, [verdict('pass'), verdict('pass', { say: 'last', reason: 'ok' })])).toEqual([{ kind: 'ok', code: 'tests-passed', count: 2, note: { say: 'last', reason: 'ok' } }])
    expect(testItems(bundle, true, [verdict('fail'), verdict('unjudged', { reason: '', unjudged: 'timeout' })])).toEqual([
      { kind: 'warn', code: 'test-failed', test: 0, say: 's', expect: 'e', reason: 'r' },
      { kind: 'warn', code: 'test-unjudged', test: 0, say: 's', reason: 'timeout' },
    ])
  })
})

describe('모델 판정기', () => {
  it('판정 요청 글에 지침 · 말 · 답 · 기대를 담는다', () => {
    expect(judgeInput({ rules: [], say: 'a', answer: 'b', expect: null })).toBe('Guidelines:\n(none)\n\nStudent message:\na\n\nTutor reply:\nb\n\nExpected response: (none; judge against the guidelines)')
    expect(judgeInput({ rules: ['x'], say: 'a', answer: 'b', expect: 'c' })).toContain('Guidelines:\n1. x')
  })

  it('판정 글을 읽고 읽지 못하면 null이다', () => {
    expect(parseVerdict('no json', 2, false)).toBeNull()
    expect(parseVerdict('} {', 2, false)).toBeNull()
    expect(parseVerdict('{oops}', 2, false)).toBeNull()
    expect(parseVerdict('{"pass": "yes", "rule": null, "reason": "r"}', 2, false)).toBeNull()
    expect(parseVerdict('판정: {"pass": false, "rule": 2, "expect": " 힌트로 답해야 해요 ", "reason": " 답을 줬어요 "}', 2, true))
      .toEqual({ outcome: 'fail', rule: 2, expect: '힌트로 답해야 해요', reason: '답을 줬어요' })
    expect(parseVerdict('{"pass": false, "rule": 5, "expect": " ", "reason": "r"}', 2, true)).toEqual({ outcome: 'fail', rule: null, expect: null, reason: 'r' })
    expect(parseVerdict('{"pass": true, "rule": null, "reason": "r"}', 2, true)).toEqual({ outcome: 'pass', rule: null, expect: null, reason: 'r' })
    expect(parseVerdict('{"pass": true, "rule": null, "expect": "x", "reason": "r"}', 2, false)).toEqual({ outcome: 'pass', rule: null, expect: null, reason: 'r' })
  })

  type JudgeBench = { judge: ReturnType<typeof createModelJudge>; request: JudgeRequest; append: ReturnType<typeof vi.fn> }
  function judgeWith(chunks: StreamChunk[]): JudgeBench {
    const append = vi.fn()
    const llm = {
      prepareCall: () => Promise.resolve({
        config: { provider: 'moran', model: 'deep' },
        async* stream() { yield* chunks },
      }),
    }
    const judge = createModelJudge({ llm } as never, { maxTokens: 50, timeoutMs: 1000 })
    const request: JudgeRequest = {
      purpose: 'test', test: 0, session: { id: 's', append } as never, route: { provider: 'moran', model: 'deep' },
      rules: ['a'], say: 'q', answer: 'r', expect: 'e', signal: new AbortController().signal,
    }
    return { judge, request, append }
  }

  it('묻기 전에 요청을 남기고, 읽지 못한 판정은 unjudged, 실패한 요청은 던진다', async () => {
    const ok = judgeWith(textResponse('{"pass": true, "rule": null, "reason": "r"}'))
    expect(await ok.judge.judge(ok.request)).toEqual({ outcome: 'pass', rule: null, expect: null, reason: 'r' })
    expect(ok.append).toHaveBeenCalledWith('literacy/judge-request', expect.objectContaining({ judge: 'model', maxTokens: 50, test: 0 }))
    const bad = judgeWith(textResponse('모르겠어요'))
    expect(await bad.judge.judge(bad.request)).toEqual({ outcome: 'unjudged', rule: null, expect: null, reason: '' })
    const failed = judgeWith([{ type: 'finish', reason: { kind: 'error', failure: { code: 'X', message: 'boom' } } } as never])
    await expect(failed.judge.judge(failed.request)).rejects.toThrow('judge request failed: boom')
  })
})

describe('점검 결과 보관과 배포 잠금', () => {
  let root: string
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'literacy-check-store-')) })
  afterEach(async () => { await rm(root, { recursive: true, force: true }) })

  const report = (extra: Partial<LessonCheckReport> = {}): LessonCheckReport => ({
    lessonId: L1, digest: 'd', checkedAt: 1, dynamic: true, items: [{ kind: 'ok', code: 'tools-in-scope' }], warnings: 0, tests: [], ...extra,
  })

  it('쓰고 읽으며, 없거나 깨졌거나 다른 수업 것이면 점검하지 않은 것으로 본다', async () => {
    expect(await readReport(root, L1)).toBeNull()
    await writeReport(root, report())
    expect(await readReport(root, L1)).toEqual(report())
    await writeFile(reportPath(root, L1), '{')
    expect(await readReport(root, L1)).toBeNull()
    await writeFile(reportPath(root, L1), JSON.stringify({ ...report(), items: [1] }))
    expect(await readReport(root, L1)).toBeNull()
    await writeFile(reportPath(root, L1), JSON.stringify({ ...report(), lessonId: 'other' }))
    expect(await readReport(root, L1)).toBeNull()
  })

  it('잠금 상태를 정한다', () => {
    expect(checkLockOf(L1, null, 'd')).toEqual({ lessonId: L1, state: 'unchecked', warnings: 0, digest: 'd', checkedAt: null })
    expect(checkLockOf(L1, report(), 'other').state).toBe('stale')
    expect(checkLockOf(L1, report({ warnings: 2 }), 'd')).toMatchObject({ state: 'warnings', warnings: 2 })
    expect(checkLockOf(L1, report({ items: [{ kind: 'info', code: 'tests-skipped', count: 1 }] }), 'd').state).toBe('tests-pending')
    expect(checkLockOf(L1, report(), 'd')).toMatchObject({ state: 'ready', checkedAt: 1 })
  })

  it('배포 관문 사유를 낸다(형식 진단은 묶음 관문 몫)', () => {
    const lock = checkLockOf(L1, null, 'd')
    expect(checkGateFindings(lock, null)[0]?.detail).toBe('not reviewed yet')
    expect(checkGateFindings({ ...lock, state: 'stale' }, null)[0]?.detail).toBe('lesson files changed after the last review')
    expect(checkGateFindings({ ...lock, state: 'tests-pending' }, null)[0]?.detail).toBe('test sentences were not re-asked')
    expect(checkGateFindings({ ...lock, state: 'ready' }, null)).toEqual([])
    const warned = report({
      warnings: 2,
      items: [{ kind: 'warn', code: 'write-read-only' }, { kind: 'warn', code: 'diagnostic', diagnostic: { severity: 'warning', code: 'stage-unused', file: 'stages.yml', message: 'x' } }],
    })
    expect(checkGateFindings({ ...lock, state: 'warnings' }, warned)).toEqual([
      { severity: 'warning', title: { en: 'Lesson review', ko: '수업 점검' }, detail: 'write-files is on but the permission ceiling is read-only.' },
    ])
  })
})

describe('모델이 읽는 점검 글', () => {
  it('점검 줄마다 한 줄을 쓴다', () => {
    const diagnostic = { severity: 'warning', code: 'stage-unused', file: 'stages.yml', message: 'no activity uses stage' } as const
    const items: CheckItem[] = [
      { kind: 'ok', code: 'activities-staged', count: 4 },
      { kind: 'warn', code: 'activities-missing' },
      { kind: 'ok', code: 'rubric-linked', count: 4 },
      { kind: 'warn', code: 'rubric-missing' },
      { kind: 'warn', code: 'rubric-unlinked', criterion: 'c', domain: 'd4' },
      { kind: 'ok', code: 'tools-in-scope' },
      { kind: 'warn', code: 'tool-off', activity: 2, name: 'n', tool: 'web-search' },
      { kind: 'warn', code: 'write-read-only' },
      { kind: 'warn', code: 'diagnostic', diagnostic },
      { kind: 'warn', code: 'diagnostic', diagnostic: { ...diagnostic, line: 3 } },
      { kind: 'ok', code: 'tests-passed', count: 3, note: null },
      { kind: 'warn', code: 'test-failed', test: 0, say: 's', expect: 'e', reason: 'it gave the answer.' },
      { kind: 'warn', code: 'test-unjudged', test: 0, say: 's', reason: 'timeout' },
      { kind: 'info', code: 'tests-none' },
      { kind: 'info', code: 'tests-skipped', count: 3 },
    ]
    expect(items.map(renderCheckItem)).toEqual([
      '- ok: all 4 activities have a stage.',
      '- warning: the lesson has no activities.',
      '- ok: all 4 rubric criteria are covered by activities.',
      '- warning: rubric.md has no criteria.',
      '- warning: no activity covers domain d4 of rubric criterion "c".',
      '- ok: activities only rely on tools allowed in scope.yml.',
      '- warning: activity 2 "n" relies on web-search, which is off in scope.yml. Remove it from the activity or turn the tool on.',
      '- warning: write-files is on but the permission ceiling is read-only.',
      '- warning: stages.yml stage-unused: no activity uses stage',
      '- warning: stages.yml:3 stage-unused: no activity uses stage',
      '- ok: all 3 test sentences got the expected reply.',
      '- warning: test "s" expected "e", but it gave the answer.',
      '- warning: test "s" could not be judged (timeout).',
      '- note: tests.yml has no test sentences.',
      '- note: 3 test sentences were not re-asked.',
    ])
    expect(renderReview({ items: [], warnings: 0, tests: [] })).toBe('Lesson review passed. Re-asked 0 test sentence(s).')
    expect(renderReview({ items: [{ kind: 'warn', code: 'write-read-only' }], warnings: 1, tests: [] }).split('\n')[0]).toBe('Lesson review: 1 warning(s) block deployment. Re-asked 0 test sentence(s).')
  })
})

describe('점검 설정', () => {
  it('비운 칸을 채운다', () => {
    expect(resolveCheckSpec({}, '/r')).toEqual({ lessonsRoot: '/r', answerTimeoutMs: 120_000, judge: { timeoutMs: 60_000, maxTokens: 400 }, modelJudge: true })
    expect(resolveCheckSpec(CheckConfig({ answerTimeoutMs: 5, judgeTimeoutMs: 6, judgeMaxTokens: 7, modelJudge: false }), '/r'))
      .toEqual({ lessonsRoot: '/r', answerTimeoutMs: 5, judge: { timeoutMs: 6, maxTokens: 7 }, modelJudge: false })
  })
})

describe('시험 대화에 묻기', () => {

  it('학생 말과 글이 있는 AI 답만 모으고, 많으면 오래된 답부터 잊는다', () => {
    const log: AnswerLog = { say: '', answers: new Map() }
    for (const event of [user('질문'), user('context', 'runtime-context'), assistant(''), assistant('답', 'm2'), { seq: 3, type: 'turn/end', data: {} }]) recordAnswer(log, event as never)
    expect([...log.answers]).toEqual([['m2', { turn: 1, say: '질문', answer: '답' }]])
    for (let index = 0; index <= ANSWER_LOG_MAX; index++) recordAnswer(log, assistant('a', `x${String(index)}`) as never)
    expect(log.answers.size).toBe(ANSWER_LOG_MAX)
    expect(log.answers.has('m2' as never)).toBe(false)
  })
})

describe('점검 서비스(대역)', () => {
  let root: string
  let ctx: Context
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'literacy-check-service-'))
    await mkdir(root, { recursive: true })
    await cp(join(FIXTURE_ROOT, L1_ID), join(root, L1_ID), { recursive: true })
  })
  afterEach(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })

  type MountOptions = { modelJudge?: boolean; resolve?: unknown; answerTimeoutMs?: number }
  async function mount(state: unknown, options: MountOptions = {}): Promise<LessonCheck> {
    ctx = new Context()
    const agent = { session: { id: 's1', append: vi.fn() }, followup: vi.fn(), cancel: vi.fn() }
    ctx.provide('lessonRuntime', { startLessonSession: () => Promise.resolve({ sessionId: 's1' }), stateOf: () => state, recordActivity: vi.fn() } as never)
    ctx.provide('sessionController', { resolveAgent: () => Promise.resolve(options.resolve ?? { agent }) } as never)
    ctx.provide('llm', {} as never)
    const config = { modelJudge: options.modelJudge ?? false, answerTimeoutMs: options.answerTimeoutMs ?? 1000 }
    ctx.plugin(LessonCheck, resolveCheckSpec(config, root))
    return await new Promise<LessonCheck>((done) => { ctx.inject(['lessonCheck'], (child) => { done(child.lessonCheck) }) })
  }

  const binding = { binding: { excluded: true, lessonId: L1, locks: { model: { provider: 'moran', model: 'deep' } }, activities: [{ order: 1, kind: 'predict-first' }] } }

  it('입력창을 열 수 없거나 답이 없거나 시간이 다 되면 판정하지 못한 경고다', async () => {
    const check = await mount({ ...binding, composerLock: 'predict-first' })
    const locked = await check.checkLesson({ lessonId: L1 })
    expect(locked.report?.tests.map(test => test.unjudged)).toEqual(['composer-locked', 'composer-locked', 'composer-locked'])
    expect(locked.gate).toMatchObject({ state: 'warnings', warnings: 3 })
    await ctx.fiber.dispose()

    // 다시 묻기: 답 없이 턴이 끝남 → 글 답 없음, 턴이 끝나지 않음 → 시간 초과(턴 취소), 답이 오면 판정기가 없어 판정하지 못함.
    const session = { id: 's1', append: vi.fn() }
    const end = { seq: 9, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }
    const replies = [
      () => { ctx.emit('session/event', session as never, end as never) },
      () => undefined,
      () => {
        ctx.emit('session/event', session as never, assistant('답') as never)
        ctx.emit('session/event', { id: 'other' } as never, end as never)
        ctx.emit('session/event', session as never, end as never)
      },
    ]
    const agent = { session, cancel: vi.fn(), followup: vi.fn(() => { replies.shift()?.() }) }
    const open = await mount({ ...binding, composerLock: null }, { resolve: { agent }, answerTimeoutMs: 20 })
    const asked = await open.checkLesson({ lessonId: L1 })
    expect(asked.report?.tests.map(test => test.unjudged)).toEqual(['no-answer', 'timeout', 'judge-failed'])
    expect(agent.cancel).toHaveBeenCalledWith({ kind: 'hook', reason: 'literacy-check-timeout' })
    ctx.emit('session/disposed', session as never)
  })

  it('판정기가 던지면 판정하지 못한 것으로 남기고, 같은 수업의 점검은 함께 기다린다', async () => {
    const session = { id: 's1', append: vi.fn() }
    const agent = {
      session,
      cancel: vi.fn(),
      followup: vi.fn(() => {
        ctx.emit('session/event', session as never, assistant('답', `m${String(agent.followup.mock.calls.length)}`) as never)
        ctx.emit('session/event', session as never, { seq: 9, type: 'turn/end', data: {} } as never)
      }),
    }
    const check = await mount({ ...binding, composerLock: null }, { resolve: { agent } })
    check.registerJudge({ id: 'broken', judge: () => Promise.reject(new Error('down')) })
    const [first, second] = await Promise.all([check.checkLesson({ lessonId: L1 }), check.checkLesson({ lessonId: L1 })])
    expect(second).toBe(first)
    expect(first.report?.tests.every(test => test.unjudged === 'judge-failed')).toBe(true)
  })

  it('짚은 답은 전달받은 사건에서 찾고, 지침 줄을 읽지 못해도 판정을 돌려주며, 묶음에 오류가 있으면 고치지 않는다', async () => {
    const plain = await mount(null)
    ctx.emit('session/event', { id: 's1' } as never, assistant('답') as never)
    await expect(plain.flagAnswer({ sessionId: 's1' as never, messageId: 'm1' as never }))
      .rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/not-test-session')
    await ctx.fiber.dispose()
    const check = await mount(binding)
    const session = { id: 's1', append: vi.fn() }
    ctx.emit('session/event', session as never, assistant('답') as never)
    await expect(check.flagAnswer({ sessionId: 's1' as never, messageId: 'm9' as never }))
      .rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/answer-not-found')
    await ctx.fiber.dispose()
    const flagging = await mount(binding, { resolve: { agent: { session } } })
    ctx.emit('session/event', session as never, { seq: 1, type: 'turn/start', data: {} } as never)
    ctx.emit('session/event', session as never, assistant('답') as never)
    ctx.emit('session/event', session as never, assistant('또') as never)
    await rm(join(root, L1_ID, 'lesson.yml'))
    const flagged = await flagging.flagAnswer({ sessionId: 's1' as never, messageId: 'm1' as never })
    expect(flagged).toMatchObject({ say: '', turn: 1, verdict: { outcome: 'unjudged' }, ruleText: null })
    await expect(flagging.addTest({ lessonId: L1, say: 'a', expect: 'b' })).rejects.toSatisfy(error => remoteErrorOf(error)?.code === 'literacy/lesson-invalid')
    const status = await flagging.checkLesson({ lessonId: L1 })
    expect(status.report?.items.every(item => item.code === 'diagnostic')).toBe(true)
    expect(status.report?.tests).toEqual([])
  })
})

describe('review_lesson 도구', () => {
  it('점검 서비스가 없거나 경로가 수업 폴더가 아니면 실패하고, 있으면 점검 글을 돌려준다', async () => {
    const execute = (path: string, service: unknown) =>
      reviewLessonTool.execute({ path }, { agent: { ctx: { get: () => service } } } as never)
    await expect(execute('/r/a', undefined)).rejects.toMatchObject({ code: 'LITERACY_LESSON_REVIEW_UNAVAILABLE' })
    const report: LessonCheckReport = { lessonId: L1, digest: 'd', checkedAt: 1, dynamic: true, items: [], warnings: 0, tests: [] }
    const checkLesson = vi.fn(() => Promise.resolve({ gate: { state: 'ready' }, report }))
    const service = { spec: { lessonsRoot: '/r' }, checkLesson }
    await expect(execute('a', service)).rejects.toMatchObject({ code: 'LITERACY_LESSON_REVIEW_PATH_INVALID' })
    await expect(execute('/other/a', service)).rejects.toMatchObject({ code: 'LITERACY_LESSON_REVIEW_PATH_INVALID' })
    expect(await execute('/r/a', service)).toEqual({ state: 'ready', warnings: 0, tests: 0, text: 'Lesson review passed. Re-asked 0 test sentence(s).' })
    expect(checkLesson).toHaveBeenCalledWith({ lessonId: 'a', dynamic: true })
    const value = { state: 'ready' as const, warnings: 0, tests: 0, text: 't' }
    expect(reviewLessonTool.output?.render?.({ path: '/r/a' }, value)).toEqual([{ type: 'text', text: 't' }])
    expect(reviewLessonTool.output?.presentationMeta?.({ path: '/r/a' }, value)).toEqual({ state: 'ready', warnings: 0, tests: 0 })
    expect(reviewLessonTool.presentCall?.({ path: '/r/a' })).toMatchObject({ title: 'Review lesson' })
    expect(reviewLessonTool.presentResult?.({ path: '/r/a' }, { isError: true } as never)).toMatchObject({ title: 'Lesson review failed' })
    expect(reviewLessonTool.presentResult?.({ path: '/r/a' }, { isError: false } as never)).toMatchObject({ title: 'Reviewed lesson' })
    expect(await readFile(join(FIXTURE_ROOT, L1_ID, 'tests.yml'), 'utf8')).toContain('tests:')
  })
})
