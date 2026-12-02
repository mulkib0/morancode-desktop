/**
 * 검토 · 고치기 · 나누기 Host(`src/review/`): 채움 규칙, diff, 바뀐 점 · 고쳐서 다시 배포(관문 · 버전 찍기 · 배포 옮기기), 제출 목록과
 * 평가 기준 처음 값, 나누기 · 고쳐 쓰기 가져오기. 반 서비스는 로컬 제공자(`@morancode/literacy-local`)를 선생님 · 학생 실행이 같은 루트로 쓴다.
 * 서비스 `LiteracyReview`는 반 배포 서비스(`LiteracyDeploy`)와 함께 올린다.
 */

import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { LocalClassroom } from '../../literacy-local/src/index.ts'
import type { LessonId } from '../src/bundle/model.ts'
import type {
  ClassActivitySummary, ClassRubricCriterion, ClassSubmissionDetail, ShareCursor, ShareList, SubmissionBundle,
  VersionContentFile,
} from '../src/classroom/model.ts'
import type { ClassSessionId, ClassUserId, DeploymentId, ShareId, SubmissionId } from '../src/classroom/ids.ts'
import type { LiteracyClassroom } from '../src/classroom/service.ts'
import { resolveDeploySpec } from '../src/deploy/config.ts'
import { LessonLinks } from '../src/deploy/links.ts'
import { LiteracyDeploy } from '../src/deploy/service.ts'
import { latestReady, restamp, type ReviewHost } from '../src/review/changes.ts'
import { diffText, diffVersionFiles } from '../src/review/diff.ts'
import { fillCriteria, levelOfRatio } from '../src/review/fill.ts'
import { LiteracyReview } from '../src/review/service.ts'
import { lessonShares, remixShare } from '../src/review/share.ts'
import { FIXTURE_ROOT, L1_ID } from './support.ts'

const L1 = brandString<LessonId>(L1_ID)
const TEACHER = { id: 'teacher-1', name: '김하늘 선생님', role: 'teacher' as const }
const OTHER = { id: 'teacher-2', name: '박바다 선생님', role: 'teacher' as const }
const STUDENT = { id: 'student-1', name: '이도윤', role: 'student' as const }
const SECOND = { id: 'student-2', name: '서은우', role: 'student' as const }
const ACTIVITY = '01-예측-먼저.md'

let root: string
const contexts: Context[] = []
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'literacy-review-'))
  await cp(FIXTURE_ROOT, join(root, 'teacher'), { recursive: true })
})
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await rm(root, { recursive: true, force: true })
})

type Actor = typeof TEACHER | typeof OTHER | typeof STUDENT | typeof SECOND

async function inject<K extends 'literacyClassroom' | 'literacyDeploy' | 'literacyReview'>(ctx: Context, name: K): Promise<Context[K]> {
  return await new Promise((done) => { ctx.inject([name], (child) => { done(child[name]) }) })
}

/** 반 서비스 + 반 배포 + 검토 서비스를 올린 한 실행. */
async function teacherRun(actor: Actor = TEACHER, lessons = 'teacher') {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalClassroom, { root: join(root, 'class'), actor })
  const spec = resolveDeploySpec({}, { lessonsRoot: join(root, lessons), studentLessonsRoot: join(root, 'student'), credentialsPath: join(root, 'none.json') })
  await ctx.plugin(LiteracyDeploy, spec)
  await ctx.plugin(LiteracyReview)
  return { ctx, classroom: await inject(ctx, 'literacyClassroom'), deploy: await inject(ctx, 'literacyDeploy'), review: await inject(ctx, 'literacyReview') }
}

async function studentClassroom(actor: Actor = STUDENT): Promise<LiteracyClassroom> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalClassroom, { root: join(root, 'class'), actor })
  return await inject(ctx, 'literacyClassroom')
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  return remoteErrorOf(await promise.then(() => undefined, (failure: unknown) => failure))?.code
}

async function detailsOf(promise: Promise<unknown>): Promise<unknown> {
  return remoteErrorOf(await promise.then(() => undefined, (failure: unknown) => failure))?.details
}

async function deployL1(run: Awaited<ReturnType<typeof teacherRun>>) {
  const profile = await run.classroom.profile()
  const classroomIds = (profile.classrooms ?? []).map(item => item.id)
  return await run.deploy.deployLesson({ lessonId: L1, classroomIds, opensAt: null, changes: '' })
}

const BUNDLE: SubmissionBundle = {
  transcript: [],
  predictions: [{ activityId: '01-예측-먼저', text: '뉴런은 많다' }],
  questionComparisons: [],
  verifications: [],
  criteriaChecks: [],
  reflection: '근거를 찾자',
}

it('diffs text by lines with two lines of context and blobs by sha256', () => {
  expect(diffText('a\nb\nc\nd\ne\nf\n', 'a\nb\nc\nX\ne\nf\n')).toEqual({
    added: 1,
    removed: 1,
    hunks: [[
      { kind: 'context', text: 'b' }, { kind: 'context', text: 'c' }, { kind: 'del', text: 'd' }, { kind: 'add', text: 'X' },
      { kind: 'context', text: 'e' }, { kind: 'context', text: 'f' },
    ]],
  })
  // 끝 줄바꿈 없음 표시는 줄로 세지 않는다.
  expect(diffText('a', 'b')).toEqual({ added: 1, removed: 1, hunks: [[{ kind: 'del', text: 'a' }, { kind: 'add', text: 'b' }]] })
  const data = new TextEncoder().encode('png')
  const before: VersionContentFile[] = [
    { path: 'a.md', kind: 'text', bytes: 2, sha256: 'x', content: 'a\n' },
    { path: 'gone.md', kind: 'text', bytes: 2, sha256: 'x', content: 'g\n' },
    { path: 'img.png', kind: 'blob', bytes: 3, sha256: 'old', contentType: 'image/png', data },
    { path: 'same.png', kind: 'blob', bytes: 3, sha256: createHash('sha256').update(data).digest('hex'), contentType: 'image/png', data },
  ]
  const changes = diffVersionFiles(before, [
    { path: 'a.md', kind: 'text', content: 'a\n' },
    { path: 'img.png', kind: 'blob', contentType: 'image/png', data },
    { path: 'new.md', kind: 'text', content: 'n\n' },
    { path: 'gone.png', kind: 'blob', contentType: 'image/png', data },
    { path: 'same.png', kind: 'blob', contentType: 'image/png', data },
  ])
  expect(changes.map(({ path, status, kind, added, removed }) => [path, status, kind, added, removed])).toEqual([
    ['gone.md', 'removed', 'text', 0, 1],
    ['gone.png', 'added', 'blob', 0, 0],
    ['img.png', 'changed', 'blob', 0, 0],
    ['new.md', 'added', 'text', 1, 0],
  ])
})

it('restamps the version line only when the published manifest has one', () => {
  expect(restamp('name: x\nversion: 1.1\n', 'name: x\nversion: 1.0\n')).toBe('name: x\nversion: 1.0\n')
  expect(restamp('name: x\nversion: 1.1\n', 'name: x\n')).toBe('name: x\nversion: 1.1\n')
  expect(latestReady(undefined)).toBeUndefined()
})

it('fills rubric levels from feedback, the server suggestion, then the bundle records', () => {
  const criterion = (id: string, domain: 'd1' | 'd2', fromRecord: boolean): ClassRubricCriterion => ({
    id, title: id, domain, fromRecord, levels: { basic: '기초', mid: '중간', advanced: '심화' },
  })
  const activities: ClassActivitySummary[] = [
    { id: 'p', title: '예측', kind: 'predict-first', domains: ['d1'] },
    { id: 'v', title: '검증', kind: 'verify', domains: ['d1'] },
    { id: 'q', title: '질문', kind: 'question-refine', domains: ['d2'] },
  ]
  const detail: ClassSubmissionDetail = {
    id: brandString<SubmissionId>('submission-1'),
    sessionId: brandString<ClassSessionId>('session-1'),
    deploymentId: brandString<DeploymentId>('deployment-1'),
    lessonTitle: 'L',
    versionLabel: '1.0',
    student: { id: brandString<ClassUserId>('student-1'), name: '이도윤' },
    submittedAt: '2026-12-02T00:00:00Z',
    domains: ['d1'],
    rubric: [criterion('a', 'd1', true), criterion('b', 'd1', true), criterion('c', 'd2', false), criterion('d', 'd2', true), criterion('e', 'd2', true)],
    suggestedLevels: { a: 'advanced' },
    feedback: null,
    bundle: {
      ...BUNDLE,
      predictions: [{ activityId: 'p', text: 'x' }],
      questionComparisons: [{ activityId: 'p', questionA: 'a', questionB: 'b', conditions: [], note: '' }],
      verifications: [{ activityId: 'p', claims: [], rewritten: '' }],
      criteriaChecks: [{ activityId: 'q', criteria: [] }],
    },
  }
  const filled = fillCriteria(detail, activities)
  expect(filled.map(item => [item.criterion.id, item.level, item.filled])).toEqual([
    ['a', 'advanced', 'record'],
    ['b', 'mid', 'record'],
    ['c', null, null],
    ['d', 'advanced', 'record'],
    ['e', 'advanced', 'record'],
  ])
  expect(filled[0]?.evidence).toEqual([{ activityId: 'p', title: '예측', done: true }, { activityId: 'v', title: '검증', done: false }])
  expect(filled[2]?.evidence).toEqual([])
  // 요약을 찾지 못하면 서버 제안만 쓰고, 그것도 없으면 고르지 않는다.
  expect(fillCriteria(detail, []).map(item => item.level)).toEqual(['advanced', null, null, null, null])
  // 돌려준 피드백이 앞선다.
  const returned: ClassSubmissionDetail = { ...detail, feedback: { levels: { c: 'basic' }, comment: '좋아요', returnedAt: '2026-12-02T00:00:00Z' } }
  expect(fillCriteria(returned, activities).map(item => [item.level, item.filled])[2]).toEqual(['basic', 'feedback'])
  expect([levelOfRatio(0, 2), levelOfRatio(1, 2), levelOfRatio(2, 2)]).toEqual(['basic', 'mid', 'advanced'])
})

it('shows changes against the current version and redeploys every open deployment', async () => {
  const run = await teacherRun()
  const dir = join(root, 'teacher', L1_ID)

  // 올리기 전: 모든 파일이 새 파일이고 다시 배포할 수 없다.
  const before = await run.review.lessonChanges(L1)
  expect(before).toMatchObject({ lessonId: L1, from: null, to: '1.0', deployments: [], block: { reasons: [] } })
  expect(before.files.every(file => file.status === 'added')).toBe(true)
  expect(await codeOf(run.review.redeployLesson({ lessonId: L1, changes: '고침' }))).toBe('literacy/redeploy-unavailable')
  expect(await detailsOf(run.review.redeployLesson({ lessonId: L1, changes: '고침' }))).toMatchObject({ reason: 'not-published' })
  expect(await codeOf(run.review.redeployLesson({ lessonId: L1, changes: '  ' }))).toBe('literacy/deploy-request-invalid')
  expect(await codeOf(run.review.redeployLesson({ lessonId: L1, changes: 'x'.repeat(501) }))).toBe('literacy/deploy-request-invalid')

  const deployment = await deployL1(run)
  expect((await run.review.lessonChanges(L1)).files).toEqual([])

  // 활동 하나를 고치면 그 파일만 바뀐다. 찍힌 버전 줄은 바뀐 점이 아니다.
  const path = join(dir, 'activities', ACTIVITY)
  await writeFile(path, `${await readFile(path, 'utf8')}근거 조건은 꼭 넣는다.\n`)
  const changed = await run.review.lessonChanges(L1)
  expect(changed).toMatchObject({ from: '1.0', to: '1.1', deployments: [{ id: deployment.id }] })
  expect(changed.files).toEqual([expect.objectContaining({ path: `activities/${ACTIVITY}`, status: 'changed', added: 1, removed: 0 })])

  // 관문이 남으면 막는다.
  const off = run.deploy.registerGate({ id: 'check', check: () => [{ severity: 'warning', title: { en: 'Check', ko: '점검' }, detail: null }] })
  expect(await codeOf(run.review.redeployLesson({ lessonId: L1, changes: '근거 조건' }))).toBe('literacy/deploy-blocked')
  off()

  const result = await run.review.redeployLesson({ lessonId: L1, changes: ' 근거 조건을 꼭 넣어요 ' })
  expect(result.version).toMatchObject({ label: '1.1', changes: '근거 조건을 꼭 넣어요' })
  expect(result.deployments.map(item => [item.id, item.versionLabel])).toEqual([[deployment.id, '1.1']])
  expect(await readFile(join(dir, 'lesson.yml'), 'utf8')).toMatch(/^version: "?1\.1"?$/m)
  expect(await run.review.lessonChanges(L1)).toMatchObject({ from: '1.1', to: '1.2', files: [] })

  // 수업 폴더에 이미 다음 이름이 찍혀 있으면 그대로 올린다.
  const manifest = join(dir, 'lesson.yml')
  await writeFile(manifest, (await readFile(manifest, 'utf8')).replace(/^version:.*$/m, 'version: "1.2"'))
  expect((await run.review.redeployLesson({ lessonId: L1, changes: '한 줄 더' })).version.label).toBe('1.2')
  expect(await readFile(manifest, 'utf8')).toMatch(/^version: "1\.2"$/m)

  // 닫힌 배포만 남으면 다시 배포할 것이 없다.
  await run.classroom.updateDeployment(deployment.id, { closed: true })
  expect(await detailsOf(run.review.redeployLesson({ lessonId: L1, changes: '또' }))).toMatchObject({ reason: 'no-deployment' })
})

it('lists deployments with submissions and fills the rubric of one submission', async () => {
  const run = await teacherRun()
  expect(await run.review.reviewInbox()).toEqual({ deployments: [], unreviewed: 0 })
  const deployment = await deployL1(run)
  // 열려 있고 제출이 없는 배포는 보이고, 닫혔고 제출이 없는 배포는 빠진다.
  const closed = await deployL1(run)
  await run.classroom.updateDeployment(closed.id, { closed: true })
  const empty = await run.review.reviewInbox()
  expect(empty.deployments.map(item => [item.deployment.id, item.folder, item.submissions.length])).toEqual([[deployment.id, L1, 0]])

  const student = await studentClassroom()
  await student.addLesson(deployment.id)
  const session = await student.startSession({ deploymentId: deployment.id, clientSessionId: 'desk-1' })
  await student.submit(session.id, BUNDLE)
  const second = await studentClassroom(SECOND)
  await second.addLesson(deployment.id)
  const late = await second.startSession({ deploymentId: deployment.id, clientSessionId: 'desk-2' })
  await new Promise(done => setTimeout(done, 5))
  await second.submit(late.id, { ...BUNDLE, predictions: [] })
  // 제출이 있는 배포는 닫혀도 남는다. 제출은 낸 때 최근 순.
  await run.classroom.updateDeployment(deployment.id, { closed: true })
  const inbox = await run.review.reviewInbox()
  expect(inbox.unreviewed).toBe(2)
  expect(inbox.deployments[0]?.submissions.map(item => item.student.name)).toEqual(['서은우', '이도윤'])
  const submission = inbox.deployments[0]?.submissions[1]
  expect(submission).toMatchObject({ student: { name: '이도윤' }, feedback: null })

  const review = await run.review.submissionReview(submission?.id as NonNullable<typeof submission>['id'])
  expect(review.submission.bundle.predictions).toHaveLength(1)
  expect(review.criteria.map(item => [item.criterion.title, item.filled])).toEqual([
    ['묻기 전에 예측을 썼다', 'record'],
    ['질문을 고쳐 답을 바꿨다', null],
    ['주장마다 근거를 찾았다', 'record'],
    ['배운 점을 썼다', null],
  ])
  expect(review.criteria[0]?.evidence.find(item => item.activityId === '01-예측-먼저')?.done).toBe(true)

  const levels = Object.fromEntries(review.criteria.map(item => [item.criterion.id, 'mid' as const]))
  await run.classroom.review(review.submission.id, { levels, comment: '좋아요' })
  expect((await run.review.reviewInbox()).unreviewed).toBe(1)
  expect((await run.review.submissionReview(review.submission.id)).criteria.every(item => item.filled === 'feedback')).toBe(true)

  // 수업이 지워진 뒤처럼 요약을 찾지 못하면 근거 없이 서버 제안만 쓴다.
  const bare: ReviewHost = {
    lessonsRoot: join(root, 'teacher'),
    links: new LessonLinks(join(root, 'nowhere')),
    classroom: () => Object.assign(Object.create(run.classroom) as LiteracyClassroom, { listLessons: async () => [] }),
    prepare: lessonId => run.deploy.prepareDeploy(lessonId),
    publish: (lessonId, changes) => run.deploy.publishLesson(lessonId, changes),
  }
  const { reviewInbox, submissionReview } = await import('../src/review/submissions.ts')
  expect((await submissionReview(bare, review.submission.id)).criteria.every(item => item.evidence.length === 0)).toBe(true)
  // 배포는 만든 때 최근 순.
  await new Promise(done => setTimeout(done, 5))
  const newer = await deployL1(run)
  expect((await run.review.reviewInbox()).deployments.map(item => item.deployment.id)).toEqual([newer.id, deployment.id])
  // 이 컴퓨터에 수업 폴더 기록이 없으면 폴더는 null.
  expect((await reviewInbox({ ...bare, classroom: () => run.classroom })).deployments[0]?.folder).toBeNull()
})

it('shares the latest version, lists my shares across pages, and remixes a share into a new folder', async () => {
  const run = await teacherRun()
  expect(await run.review.lessonShares(L1)).toEqual({ lessonId: L1, version: null, shares: [] })
  expect(await codeOf(run.review.shareLesson({ lessonId: L1, audience: 'school', allowRemix: true }))).toBe('literacy/share-unavailable')
  await deployL1(run)
  const share = await run.review.shareLesson({ lessonId: L1, audience: 'school', allowRemix: true })
  expect(share).toMatchObject({ versionLabel: '1.0', audience: 'school', allowRemix: true, author: { mine: true } })
  expect(await run.review.lessonShares(L1)).toMatchObject({ version: { label: '1.0' }, shares: [{ id: share.id }] })

  // 다른 선생님: 고쳐 쓰기 가져오기 → 자기 수업 묶음 루트의 새 폴더. 같은 이름이 있으면 -2.
  const other = await teacherRun(OTHER, 'other')
  await cp(FIXTURE_ROOT, join(root, 'other'), { recursive: true })
  const remixed = await other.review.remixShare(share.id)
  expect(remixed).toMatchObject({ lessonId: `${L1_ID}-2`, title: 'AI 답, 믿어도 될까?' })
  expect(await readFile(join(root, 'other', `${L1_ID}-2`, 'lesson.yml'), 'utf8')).toMatch(/AI 답, 믿어도 될까\?/)
  const lessons = await other.classroom.listLessons()
  expect(lessons.find(lesson => lesson.id === remixed.classLessonId)?.forkedFrom).toMatchObject({ authorName: '김하늘 선생님' })
  // 기록을 남겨 다음 배포가 가져온 서버 수업에 버전을 더한다.
  expect(await other.review.lessonShares(remixed.lessonId)).toMatchObject({ version: { label: '1.0' }, shares: [] })

  // 나눔을 거두면 내 나눔 목록에서 빠진다.
  await run.classroom.withdrawShare(share.id)
  expect((await run.review.lessonShares(L1)).shares).toEqual([])
})

it('reads every page of shares and names a remixed folder when the title has no usable characters', async () => {
  const run = await teacherRun()
  await deployL1(run)
  const share = await run.review.shareLesson({ lessonId: L1, audience: 'all', allowRemix: true })
  const pages: ShareList[] = [
    { shares: [{ ...share, author: { ...share.author, mine: false } }], cursor: brandString<ShareCursor>('next') },
    { shares: [share], cursor: null },
  ]
  const seen: unknown[] = []
  const host = (lessonsRoot: string): ReviewHost => ({
    lessonsRoot,
    links: new LessonLinks(join(lessonsRoot, '.class-lessons')),
    classroom: () => Object.assign(Object.create(run.classroom) as LiteracyClassroom, {
      listShares: async (query: unknown) => {
        seen.push(query)
        return pages[seen.length - 1]
      },
      downloadVersion: async (id: Parameters<LiteracyClassroom['downloadVersion']>[0]) => ({ ...await run.classroom.downloadVersion(id), lessonTitle: '???' }),
    }),
    prepare: lessonId => run.deploy.prepareDeploy(lessonId),
    publish: (lessonId, changes) => run.deploy.publishLesson(lessonId, changes),
  })
  const state = await lessonShares(host(join(root, 'teacher')), L1)
  expect(seen).toEqual([{}, { cursor: 'next' }])
  expect(state.shares.map(item => item.id)).toEqual([share.id])

  const remixed = await remixShare(host(join(root, 'fresh')), share.id)
  expect(remixed.lessonId).toBe('lesson')
})

it('reports a missing classroom provider as a classroom failure', async () => {
  const ctx = new Context()
  contexts.push(ctx)
  const spec = resolveDeploySpec({}, { lessonsRoot: join(root, 'teacher'), studentLessonsRoot: join(root, 'student'), credentialsPath: join(root, 'none.json') })
  await ctx.plugin(LiteracyDeploy, spec)
  await ctx.plugin(LiteracyReview)
  const review = await inject(ctx, 'literacyReview')
  const calls = [
    () => review.reviewInbox(), () => review.lessonChanges(L1), () => review.remixShare(brandString<ShareId>('share-1')),
    () => review.submissionReview(brandString<SubmissionId>('submission-1')),
  ]
  for (const call of calls) expect(await codeOf(call())).toBe('literacy/classroom')
  // 기록이 없는 수업은 반 서비스를 부르기 전에 갈린다.
  expect(await review.lessonShares(L1)).toEqual({ lessonId: L1, version: null, shares: [] })
  expect(await codeOf(review.shareLesson({ lessonId: L1, audience: 'all', allowRemix: false }))).toBe('literacy/share-unavailable')
  expect(await codeOf(review.redeployLesson({ lessonId: L1, changes: 'x' }))).toBe('literacy/redeploy-unavailable')
})
