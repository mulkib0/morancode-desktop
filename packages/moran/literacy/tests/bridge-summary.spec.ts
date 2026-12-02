/** 수업 묶음 → 서버 수업 요약(`lessonSummaryOf`): 고정물 L1의 요약과, 서버 길이 규칙을 넘는 값의 진단. */

import { expect, it } from 'vitest'
import { activityIdOf, cutText, lessonSummaryOf } from '../src/bridge/summary.ts'
import type { LessonActivity, LessonBundle } from '../src/bundle/model.ts'
import { parseLesson } from '../src/bundle/parse.ts'
import { fixtureFiles } from './support.ts'

async function l1(): Promise<LessonBundle> {
  const { bundle } = parseLesson(await fixtureFiles())
  if (bundle === undefined) throw new Error('L1 fixture does not parse')
  return bundle
}

it('summarizes the L1 fixture within the server rules', async () => {
  const bundle = await l1()
  const { summary, diagnostics } = lessonSummaryOf(bundle)
  expect(diagnostics).toEqual([])
  expect(summary).toMatchObject({
    title: bundle.manifest.name,
    grade: bundle.manifest.grade,
    subject: bundle.manifest.subject,
    periods: bundle.manifest.sessions,
    domains: bundle.manifest.domains,
    watch: 'conversation',
    alerts: { risk: true, answerOnly: { enabled: true, threshold: 3 }, idle: { enabled: true, minutes: 10 }, help: { enabled: true } },
    aiDoes: ['read-files', 'write-files', 'preview'],
    aiDoesNot: ['web-search', 'run-commands', 'answer-directly'],
    model: 'deep',
    tools: ['read-files', 'write-files', 'preview'],
    sandbox: 'workspace-write',
  })
  expect(summary.activities.map(activity => activity.id)).toEqual(['01-예측-먼저', '02-질문-다듬기', '03-AI-답-검증', '04-돌아보기'])
  expect(summary.activities[0]).toMatchObject({ title: bundle.activities[0]?.name, kind: 'predict-first' })
  expect(summary.stages).toEqual(bundle.stages.map((title, index) => ({ id: `s${index + 1}`, title })))
  expect(summary.rubric.map(criterion => criterion.id)).toEqual(bundle.rubric.map((_, index) => `c${index + 1}`))
  const [first] = bundle.rubric
  expect(summary.rubric[0]).toEqual({
    id: 'c1', title: first?.criterion, domain: first?.domain, fromRecord: first?.fromRecord,
    levels: { basic: first?.levels[0], mid: first?.levels[1], advanced: first?.levels[2] },
  })
})

it('cuts long text, drops list overflow, clamps numbers, and reports each with its field', async () => {
  const bundle = await l1()
  const activity = bundle.activities[0] as LessonActivity
  const long = 'ㄱ'.repeat(201)
  const many: LessonActivity[] = Array.from({ length: 51 }, (_, index) => ({ ...activity, file: `activities/${String(index + 1).padStart(2, '0')}-활동.md`, order: index + 1 }))
  const { summary, diagnostics } = lessonSummaryOf({
    ...bundle,
    manifest: { ...bundle.manifest, name: long, grade: ' ', subject: '', sessions: 41 },
    activities: [{ ...activity, file: 'activities/01 예측 먼저.md', name: long }, ...many.slice(1)],
    stages: [long, ...bundle.stages.slice(1)],
    scope: { ...bundle.scope, model: long, alerts: { repeatedAnswer: 0, idleMinutes: 181, helpRequest: false } },
    rubric: Array.from({ length: 51 }, () => ({ ...bundle.rubric[0]!, criterion: long, levels: [long, 'b', 'c'] as const })),
  })
  expect(summary).toMatchObject({ title: 'ㄱ'.repeat(200), grade: null, subject: null, periods: 40, model: 'ㄱ'.repeat(200) })
  expect(summary.alerts).toEqual({
    risk: true, answerOnly: { enabled: true, threshold: 1 }, idle: { enabled: true, minutes: 180 }, help: { enabled: false },
  })
  expect(summary.activities).toHaveLength(50)
  expect(summary.activities[0]?.id).toBe('01 예측 먼저')
  expect(summary.rubric).toHaveLength(50)
  expect(diagnostics.slice(0, 6)).toEqual([
    { code: 'text-too-long', field: 'title', limit: 200, actual: 201 },
    { code: 'number-out-of-range', field: 'periods', min: 1, max: 40, actual: 41 },
    { code: 'list-too-long', field: 'activities', limit: 50, actual: 51 },
    { code: 'id-invalid', field: 'activities[0].id', value: '01 예측 먼저' },
    { code: 'text-too-long', field: 'activities[0].title', limit: 200, actual: 201 },
    { code: 'text-too-long', field: 'stages[0].title', limit: 200, actual: 201 },
  ])
  expect(diagnostics).toContainEqual({ code: 'number-out-of-range', field: 'alerts.answerOnly.threshold', min: 1, max: 50, actual: 0 })
  expect(diagnostics).toContainEqual({ code: 'number-out-of-range', field: 'alerts.idle.minutes', min: 1, max: 180, actual: 181 })
  expect(diagnostics).toContainEqual({ code: 'list-too-long', field: 'rubric', limit: 50, actual: 51 })
  expect(diagnostics).toContainEqual({ code: 'text-too-long', field: 'rubric[0].levels.basic', limit: 200, actual: 201 })
  expect(diagnostics).toContainEqual({ code: 'text-too-long', field: 'model', limit: 200, actual: 201 })
})

it('marks disabled alerts with the smallest server value and leaves answers to the student when holdAnswers is off', async () => {
  const bundle = await l1()
  const { summary } = lessonSummaryOf({
    ...bundle,
    scope: { ...bundle.scope, holdAnswers: false, tools: { ...bundle.scope.tools, 'web-search': true }, alerts: { repeatedAnswer: null, idleMinutes: null, helpRequest: true } },
  })
  expect(summary.alerts).toMatchObject({ answerOnly: { enabled: false, threshold: 1 }, idle: { enabled: false, minutes: 1 } })
  expect(summary.aiDoesNot).toEqual(['run-commands'])
  expect(summary.tools).toEqual(['read-files', 'write-files', 'preview', 'web-search'])
})

it('derives activity ids like the runtime and cuts text without splitting a surrogate pair', () => {
  expect(activityIdOf('activities/03-AI-답-검증.md')).toBe('03-AI-답-검증')
  expect(cutText('abc', 5)).toBe('abc')
  expect(cutText('abcdef', 3)).toBe('abc')
  expect(cutText('ab😀', 3)).toBe('ab')
})
