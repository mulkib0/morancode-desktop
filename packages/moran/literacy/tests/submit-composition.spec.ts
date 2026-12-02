/**
 * 실제 Loader 조립: cordis.yml 행 `moran-literacy`가 올린 런타임 · 다리 · 내기(`literacySubmit`)와 로컬 반 제공자(서버 대역)로
 * 선생님 배포 → 학생 반 수업 대화 → 카드 → 선생님께 내기 → 선생님 피드백 → 다시 내기 거부(409)까지 돈다.
 * 세션 기록 읽기(`sessionQuery`)는 열린 세션의 사건을 돌려주는 대역이다.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, expect, it, vi } from 'vitest'
import { ClassLinkStore } from '../src/bridge/store.ts'
import { textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { LocalClassroom } from '../../literacy-local/src/index.ts'
import { lessonSummaryOf } from '../src/bridge/summary.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { parseLesson } from '../src/bundle/parse.ts'
import { readLessonFiles } from '../src/bundle/read.ts'
import { lessonFolderPath, readVersionFolder } from '../src/classroom/folders.ts'
import type { LiteracyClassroom } from '../src/classroom/service.ts'
import { SUBMISSION_PARTS } from '../src/submit/bundle.ts'
import { bootRuntime, L1_ID, say, type RuntimeHarness } from './runtime-harness.ts'

// Keep workspace imports in Vitest's source graph even when the config has a package scope.
vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let harness: RuntimeHarness | undefined
const others: Context[] = []
afterEach(async () => {
  for (const ctx of others.splice(0)) await ctx.fiber.dispose()
  await harness?.dispose()
  harness = undefined
})

const LESSON = brandString<LessonId>(L1_ID)
const TEACHER = { id: 'teacher-1', name: '김하늘 선생님', role: 'teacher' as const }
const STUDENT = { id: 'student-1', name: '이도윤', role: 'student' as const }

async function service<K extends 'literacyClassBridge' | 'literacyClassroom' | 'literacySubmit'>(ctx: Context, name: K): Promise<Context[K]> {
  return await new Promise((done) => { ctx.inject([name], (child) => { done(child[name]) }) })
}

async function world() {
  const booted = harness = await bootRuntime({
    script: [textResponse('먼저 네 예측을 들려줘.'), textResponse('근거를 찾아볼까?')],
  })
  const shared = join(booted.root, 'class-root')
  const teacherCtx = new Context()
  others.push(teacherCtx)
  await teacherCtx.plugin(LocalClassroom, { root: shared, actor: TEACHER, studentPollMs: 20 })
  const teacher = await service(teacherCtx, 'literacyClassroom')
  const studentFiber = booted.ctx.plugin(LocalClassroom, { root: shared, actor: STUDENT, studentPollMs: 20 })
  await studentFiber
  const student = await service(booted.ctx, 'literacyClassroom')
  const bridge = await service(booted.ctx, 'literacyClassBridge')
  const submit = await service(booted.ctx, 'literacySubmit')
  return { booted, teacher, student, studentFiber, bridge, submit }
}

async function deployL1(teacher: LiteracyClassroom, booted: RuntimeHarness) {
  const parsed = parseLesson(await readLessonFiles(join(booted.teacherRoot, L1_ID)))
  const { summary } = lessonSummaryOf(parsed.bundle!)
  const lesson = await teacher.createLesson(summary.title)
  const files = await readVersionFolder(lessonFolderPath(booted.teacherRoot, LESSON))
  const version = await teacher.publishVersion(lesson.id, { changes: '', summary, files })
  const classroomId = (await teacher.profile()).classrooms![0]!.id
  const deployment = await teacher.deploy({ versionId: version.id, classroomIds: [classroomId], opensAt: null })
  const remote = booted.ctx.get('literacyClassroomRemote')!
  await remote.addLesson(deployment.id)
  await remote.installVersion(version.id, 'student', LESSON)
  return deployment.id
}

/** 열린 세션의 사건을 돌려주는 `sessionQuery` 대역. */
function provideSessionQuery(ctx: Context): void {
  ctx.provide('sessionQuery', {
    readSession: async (sessionId: SessionId) => ({ events: ctx.agents.get(sessionId)!.session.snapshotEvents() }),
  } as SessionQueryEngine)
}

it('submits a class lesson with its transcript, counts cards from the projection, and refuses resubmission after feedback', async () => {
  const { booted, teacher, student, bridge, submit } = await world()
  const { ctx, runtime } = booted
  const deploymentId = await deployL1(teacher, booted)
  const opened = await bridge.startClassLesson({ deploymentId, lessonId: LESSON, clientSessionId: 'desk-1' })
  const sessionId = opened.sessionId
  const agent = ctx.agents.get(sessionId)!

  await runtime.recordActivity({ sessionId, activity: 1, action: 'start' })
  await runtime.submitCard({ sessionId, activity: 1, card: { kind: 'prediction', text: '신호를 받아 전달한다' } })
  await say(ctx, agent, '인공 뉴런이 뭐야?')
  await runtime.recordActivity({ sessionId, activity: 3, action: 'start' })
  await runtime.submitCard({
    sessionId, activity: 3, card: {
      kind: 'verification',
      claims: [
        { text: '뉴런은 860억 개다', verdict: 'check-source', source: null, reason: '교과서에 없다' },
        { text: '가지 돌기가 신호를 받는다', verdict: 'supported', source: { material: '자료/활동지.md', page: 2 }, reason: '그림에 있다' },
      ],
      rewrite: '가지 돌기가 신호를 받는다.',
    },
  })
  await runtime.recordActivity({ sessionId, activity: 4, action: 'start' })
  await runtime.submitCard({ sessionId, activity: 4, card: { kind: 'reflection', answers: [{ prompt: '돌아보기', text: '출처를 확인했다' }] } })

  // 대화 전체가 필요한데 세션 기록 서비스가 없으면 낼 수 없다.
  const without = await submit.submissionPlan({ sessionId })
  expect(without).toMatchObject({ blocked: 'transcript-unavailable', watch: 'conversation', transcript: true, previous: null })
  provideSessionQuery(ctx)

  const plan = await submit.submissionPlan({ sessionId })
  expect(plan).toEqual({
    sessionId, blocked: null, watch: 'conversation', transcript: true, previous: null,
    counts: { predictions: 1, questionComparisons: 0, verifications: 1, claims: 2, criteriaChecks: 0, reflection: true },
  })
  const result = await submit.submitLesson({ sessionId, parts: SUBMISSION_PARTS })
  expect(result.omittedMessages).toBe(0)
  expect(result.submission).toMatchObject({ deploymentId, student: { id: STUDENT.id }, feedback: null })

  const detail = await teacher.submission(result.submission.id)
  expect(detail.bundle.transcript.map(entry => [entry.role, entry.text])).toEqual([
    ['activity', '예측 먼저'],
    ['student', '인공 뉴런이 뭐야?'],
    ['assistant', '먼저 네 예측을 들려줘.'],
    ['activity', 'AI 답 검증'],
    ['activity', '돌아보기'],
  ])
  expect(detail.bundle.predictions).toEqual([{ activityId: '01-예측-먼저', text: '신호를 받아 전달한다' }])
  expect(detail.bundle.verifications).toEqual([{
    activityId: '03-AI-답-검증',
    claims: [
      { text: '뉴런은 860억 개다', verdict: 'unverifiable', evidence: '', reason: '교과서에 없다' },
      { text: '가지 돌기가 신호를 받는다', verdict: 'supported', evidence: '자료/활동지.md p.2', reason: '그림에 있다' },
    ],
    rewritten: '가지 돌기가 신호를 받는다.',
  }])
  expect(detail.bundle.reflection).toBe('출처를 확인했다')

  // 다시 내면 바꾼다. 학생이 뺀 칸은 빈 값이다. 앞 제출을 읽지 못하면 처음 내는 것처럼 보인다.
  const again = await submit.submitLesson({ sessionId, parts: ['reflection'] })
  expect(again.submission.id).toBe(result.submission.id)
  expect((await teacher.submission(result.submission.id)).bundle).toMatchObject({ predictions: [], verifications: [], reflection: '출처를 확인했다' })
  expect((await submit.submissionPlan({ sessionId })).previous).toMatchObject({ reviewed: false })
  vi.spyOn(student, 'mySubmissions').mockRejectedValueOnce(new Error('offline'))
  expect((await submit.submissionPlan({ sessionId })).previous).toBeNull()

  // 서버 한도를 넘으면 대화 전체를 앞에서부터 빼고, 그래도 넘으면 거부한다.
  const profile = await student.profile()
  const limited = (maxSubmissionBytes: number) => vi.spyOn(student, 'profile').mockResolvedValueOnce({ ...profile, limits: { ...profile.limits, maxSubmissionBytes } })
  const { transcript } = (await teacher.submission(result.submission.id)).bundle
  const bare = { transcript, predictions: [], questionComparisons: [], verifications: [], criteriaChecks: [], reflection: '' }
  limited(Buffer.byteLength(JSON.stringify({ bundle: bare })) - 1)
  const trimmed = await submit.submitLesson({ sessionId, parts: [] })
  expect(trimmed.omittedMessages).toBe(1)
  expect((await teacher.submission(result.submission.id)).bundle.transcript).toEqual(transcript.slice(1))
  limited(10)
  const tooLarge = await submit.submitLesson({ sessionId, parts: SUBMISSION_PARTS }).then(() => undefined, (error: unknown) => error)
  expect(remoteErrorOf(tooLarge)).toMatchObject({ code: 'literacy/submission-too-large', details: { sessionId, limit: 10 } })

  // 보는 범위가 대화 전체가 아니면 대화 전체를 넣지 않는다(묶기 기록의 보는 범위를 따른다). 기록 파일은 돌고 있는 중계 고리가
  // 중계마다 다시 쓰므로 파일을 고치면 고리와 경합한다. 기록 읽기 경계에서 이 대화의 보는 범위만 바꿔 돌려준다.
  const bound = await new ClassLinkStore(join(booted.studentRoot, '.class-sessions')).read(sessionId)
  const narrowed = vi.spyOn(ClassLinkStore.prototype, 'read').mockResolvedValue(bound === undefined ? undefined : { ...bound, watch: 'milestones' })
  expect(await submit.submissionPlan({ sessionId })).toMatchObject({ blocked: null, watch: 'milestones', transcript: false })
  await submit.submitLesson({ sessionId, parts: SUBMISSION_PARTS })
  expect((await teacher.submission(result.submission.id)).bundle.transcript).toEqual([])
  narrowed.mockRestore()

  // 선생님이 피드백을 돌려준 뒤에는 409 submission_reviewed.
  await teacher.review(result.submission.id, { levels: {}, comment: '근거를 잘 찾았어요.' })
  expect((await submit.submissionPlan({ sessionId })).previous).toMatchObject({ reviewed: true })
  const refused = await submit.submitLesson({ sessionId, parts: SUBMISSION_PARTS }).then(() => undefined, (error: unknown) => error)
  expect(remoteErrorOf(refused)).toMatchObject({ code: 'literacy/classroom', details: { code: 'submission_reviewed', status: 409 } })
})

it('blocks test conversations, unbound lesson conversations, and conversations without a class service', async () => {
  const { booted, studentFiber, submit } = await world()
  const { runtime } = booted
  const test = await runtime.startLessonSession({ lessonId: LESSON, mode: 'test' })
  expect(await submit.submissionPlan({ sessionId: test.sessionId })).toMatchObject({ blocked: 'test', watch: null, transcript: false, previous: null })
  const refused = await submit.submitLesson({ sessionId: test.sessionId, parts: SUBMISSION_PARTS })
    .then(() => undefined, (error: unknown) => error)
  expect(remoteErrorOf(refused)).toMatchObject({ code: 'literacy/submit-blocked', details: { reason: 'test' } })

  const local = await runtime.startLessonSession({ lessonId: LESSON, mode: 'student' })
  expect(await submit.submissionPlan({ sessionId: local.sessionId })).toMatchObject({ blocked: 'not-class' })

  // 묶인 대화인데 반 서비스 제공자가 없으면 그 까닭을 돌려준다.
  await studentFiber.dispose()
  const linkOf = {
    format: 1, sessionId: local.sessionId, lessonId: LESSON, classSessionId: 'class-1', deploymentId: 'deployment-1', versionId: 'version-1',
    versionLabel: '1.0', watch: 'submissions', controlCursor: null, activityOverride: null, pending: [],
  }
  await mkdir(join(booted.studentRoot, '.class-sessions'), { recursive: true })
  await writeFile(join(booted.studentRoot, '.class-sessions', `${encodeURIComponent(local.sessionId)}.json`), JSON.stringify(linkOf))
  expect(await submit.submissionPlan({ sessionId: local.sessionId }))
    .toMatchObject({ blocked: 'classroom-unavailable', watch: 'submissions', transcript: false })
})
