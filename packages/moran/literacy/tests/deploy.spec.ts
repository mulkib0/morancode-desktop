/**
 * 반 배포 · 받기 Host 흐름(`src/deploy/`): 설정, 관문, 기록 파일, 선생님 배포(관문 · 버전 찍기 · 서버 수업 기록), 학생 받기
 * (폴더 고르기 · 내려받기 · 다리로 대화 열기 · 버전이 다르면 다시 받기). 반 서비스는 로컬 제공자(`@morancode/literacy-local`)를
 * 선생님 · 학생 두 실행이 같은 루트로 쓰고, 다리는 대역이다.
 */

import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError, remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LocalClassroom } from '../../literacy-local/src/index.ts'
import type { ClassBridge } from '../src/bridge/bridge.ts'
import type { ClassBridgeSpec } from '../src/bridge/config.ts'
import { lessonSummaryOf } from '../src/bridge/summary.ts'
import { CLASS_LINK_FORMAT, ClassLinkStore } from '../src/bridge/store.ts'
import type { LessonBundle, LessonId } from '../src/bundle/model.ts'
import { parseLesson } from '../src/bundle/parse.ts'
import { readLessonFiles } from '../src/bundle/read.ts'
import { readVersionFolder } from '../src/classroom/folders.ts'
import type { ClassLessonId, ClassSessionId, ClassVersionId, DeploymentId } from '../src/classroom/model.ts'
import type { LiteracyClassroom } from '../src/classroom/service.ts'
import { DEFAULT_PERIODS, resolveDeploySpec, type DeploySpec } from '../src/deploy/config.ts'
import { bundleGate, DeployGates, summaryGate } from '../src/deploy/gates.ts'
import { DeploymentLinks, LessonLinks } from '../src/deploy/links.ts'
import { openReceivedLesson, studentInbox, type StudentReceiveHost } from '../src/deploy/student.ts'
import { CHANGES_MAX, deployLesson, prepareDeploy, teacherClasses, type TeacherDeployHost } from '../src/deploy/teacher.ts'
import { digestLessonDir } from '../src/runtime/layout.ts'
import { FIXTURE_ROOT, L1_ID } from './support.ts'

const L1 = brandString<LessonId>(L1_ID)
const TEACHER = { id: 'teacher-1', name: '김하늘 선생님', role: 'teacher' as const }
const STUDENT = { id: 'student-1', name: '이도윤', role: 'student' as const }

let root: string
const contexts: Context[] = []
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'literacy-deploy-'))
  await cp(FIXTURE_ROOT, join(root, 'teacher'), { recursive: true })
})
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await rm(root, { recursive: true, force: true })
})

function spec(config: Parameters<typeof resolveDeploySpec>[0] = {}): DeploySpec {
  return resolveDeploySpec(config, { lessonsRoot: join(root, 'teacher'), studentLessonsRoot: join(root, 'student'), credentialsPath: join(root, 'credentials.json') })
}

async function classroomOf(actor: typeof TEACHER | typeof STUDENT): Promise<LiteracyClassroom> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalClassroom, { root: join(root, 'class'), actor })
  return await new Promise((done) => { ctx.inject(['literacyClassroom'], (child) => { done(child.literacyClassroom) }) })
}

async function teacherHost(gates = new DeployGates()): Promise<TeacherDeployHost> {
  const resolved = spec()
  gates.register(bundleGate)
  gates.register(summaryGate)
  const classroom = await classroomOf(TEACHER)
  return { spec: resolved, gates, links: new LessonLinks(resolved.lessonLinksDir), classroom: () => classroom }
}

function fakeBridge(start: ClassBridge['startClassLesson']): ClassBridge {
  return { spec: { linksDir: join(root, 'student', '.class-sessions') } as ClassBridgeSpec, startClassLesson: start } as ClassBridge
}

async function studentHost(bridge: ClassBridge | undefined, warn = vi.fn()): Promise<StudentReceiveHost> {
  const resolved = spec()
  const classroom = await classroomOf(STUDENT)
  return { spec: resolved, links: new DeploymentLinks(resolved.deploymentLinksDir), classroom: () => classroom, bridge: () => bridge, sessionKey: () => 'desk-1', warn }
}

async function codeOf(error: Promise<unknown>): Promise<string | undefined> {
  return remoteErrorOf(await error.then(() => undefined, (failure: unknown) => failure))?.code
}

async function bundleOf(dir: string): Promise<LessonBundle> {
  return parseLesson(await readLessonFiles(dir)).bundle as LessonBundle
}

it('resolves the period table and rejects malformed periods and time zones at load', () => {
  expect(spec().schedule).toEqual({ timeZone: 'Asia/Seoul', periods: [...DEFAULT_PERIODS] })
  expect(spec()).toMatchObject({ lessonLinksDir: join(root, 'teacher', '.class-lessons'), deploymentLinksDir: join(root, 'student', '.class-deployments') })
  expect(spec({ periods: ['08:40', '09:30'], timeZone: 'UTC' }).schedule).toEqual({ timeZone: 'UTC', periods: ['08:40', '09:30'] })
  expect(spec({ periods: [] }).schedule.periods).toEqual([...DEFAULT_PERIODS])
  expect(() => spec({ periods: ['9:00'] })).toThrow(/periods\[0\] must be HH:MM/)
  expect(() => spec({ periods: ['10:00', '09:00'] })).toThrow(/ascending/)
  expect(() => spec({ timeZone: 'Mars/Olympus' })).toThrow(/not a known time zone/)
})

it('runs gates in order, counts a throwing gate as an error, and refuses duplicate ids', async () => {
  const gates = new DeployGates()
  const input = { lessonId: L1, dir: join(root, 'teacher', L1_ID), bundle: null, diagnostics: [] }
  expect(await gates.run(input)).toEqual({ errors: 0, warnings: 0, reasons: [] })
  const off = gates.register({ id: 'check', check: () => [{ severity: 'warning', title: { en: 'Check', ko: '점검' }, detail: null }] })
  gates.register({ id: 'broken', check: () => { throw new Error('boom') } })
  expect(() => gates.register({ id: 'check', check: () => [] })).toThrow(/already registered/)
  expect(await gates.run(input)).toEqual({
    errors: 1,
    warnings: 1,
    reasons: [
      { gate: 'check', severity: 'warning', title: { en: 'Check', ko: '점검' }, detail: null },
      { gate: 'broken', severity: 'error', title: { en: 'Check failed to run', ko: '점검을 돌리지 못했어요' }, detail: 'Error: boom' },
    ],
  })
  off()
  off()
  expect((await gates.run(input)).reasons.map(reason => reason.gate)).toEqual(['broken'])
})

it('turns bundle diagnostics and summary limits into findings', async () => {
  const bundle = await bundleOf(join(FIXTURE_ROOT, L1_ID))
  const diagnostics = [
    { severity: 'error' as const, code: 'field-missing' as const, file: 'lesson.yml', line: 3, message: 'x' },
    { severity: 'warning' as const, code: 'field-missing' as const, file: 'scope.yml', message: 'y' },
  ]
  expect(await bundleGate.check({ lessonId: L1, dir: '', bundle: null, diagnostics })).toEqual([
    { severity: 'error', title: { en: 'Lesson files', ko: '수업 파일 검증' }, detail: 'lesson.yml:3 field-missing' },
    { severity: 'warning', title: { en: 'Lesson files', ko: '수업 파일 검증' }, detail: 'scope.yml field-missing' },
  ])
  expect(await summaryGate.check({ lessonId: L1, dir: '', bundle: null, diagnostics })).toEqual([])
  expect(await summaryGate.check({ lessonId: L1, dir: '', bundle, diagnostics: [] })).toEqual([])
  const long: LessonBundle = {
    ...bundle,
    manifest: { ...bundle.manifest, name: '가'.repeat(201) },
    activities: bundle.activities.map((activity, index) => index === 0 ? { ...activity, file: 'activities/01 예측.md' } : activity),
  }
  expect((await summaryGate.check({ lessonId: L1, dir: '', bundle: long, diagnostics: [] })).map(finding => [finding.severity, finding.detail])).toEqual([
    ['warning', 'title text-too-long'],
    ['error', 'activities[0].id id-invalid'],
  ])
})

it('keeps link files per lesson and per deployment and ignores unreadable ones', async () => {
  const lessons = new LessonLinks(join(root, 'links-a'))
  expect(await lessons.read(L1)).toBeUndefined()
  expect(await lessons.all()).toEqual(new Map())
  await lessons.write(L1, brandString<ClassLessonId>('lesson-1'))
  expect(await lessons.read(L1)).toBe('lesson-1')
  await writeFile(join(root, 'links-a', 'broken.json'), '{')
  await writeFile(join(root, 'links-a', 'other.json'), '{"format":2}')
  await mkdir(join(root, 'links-a', 'folder.json'))
  await writeFile(join(root, 'links-a', 'note.txt'), 'x')
  expect(await lessons.all()).toEqual(new Map([['lesson-1', L1]]))
  const deployments = new DeploymentLinks(join(root, 'links-b'))
  await deployments.write(brandString<DeploymentId>('dep/1'), L1)
  expect(await deployments.all()).toEqual(new Map([['dep/1', L1]]))
})

it('prepares and deploys a lesson, then publishes the next version with its label stamped into lesson.yml', async () => {
  const host = await teacherHost()
  const first = await prepareDeploy(host, L1)
  expect(first).toMatchObject({ lessonId: L1, name: 'AI 답, 믿어도 될까?', version: '1.0', firstDeploy: true, block: { errors: 0, warnings: 0, reasons: [] } })
  expect(first.classrooms).toHaveLength(1)
  expect(first.schedule).toEqual(spec().schedule)
  const classroomId = first.classrooms[0]!.id
  const opensAt = '2026-12-03T00:55:00.000Z'
  const deployment = await deployLesson(host, { lessonId: L1, classroomIds: [classroomId], opensAt, changes: '' })
  expect(deployment).toMatchObject({ versionLabel: '1.0', opensAt, classrooms: [{ id: classroomId }], lessonTitle: 'AI 답, 믿어도 될까?' })
  expect(deployment.code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/)
  const classLessonId = await host.links.read(L1)
  expect(classLessonId).toBe(deployment.lessonId)

  const second = await prepareDeploy(host, L1)
  expect(second).toMatchObject({ version: '1.1', firstDeploy: false })
  const again = await deployLesson(host, { lessonId: L1, classroomIds: [], opensAt: null, changes: '활동 2 고침' })
  expect(again).toMatchObject({ lessonId: classLessonId, versionLabel: '1.1', classrooms: [], opensAt: null })
  expect(await readFile(join(root, 'teacher', L1_ID, 'lesson.yml'), 'utf8')).toMatch(/^version: "?1\.1"?$/m)
  const downloaded = await host.classroom().downloadVersion(again.versionId)
  expect(downloaded.version.changes).toBe('활동 2 고침')
  const manifest = downloaded.files.find(file => file.path === 'lesson.yml')
  expect(manifest?.kind === 'text' ? manifest.content : '').toMatch(/^version: "?1\.1"?$/m)

  const classes = await teacherClasses(host)
  expect(classes.classrooms.map(classroom => classroom.id)).toEqual([classroomId])
  expect(classes.lessons).toMatchObject([{ folder: L1, lesson: { id: classLessonId } }])
  await host.classroom().createLesson('서버에만 있는 수업')
  expect((await teacherClasses(host)).lessons.map(item => item.folder).sort()).toEqual([L1, null].sort())
})

it('blocks a deployment while any gate reports findings, and validates request fields before reading anything', async () => {
  const gates = new DeployGates()
  const host = await teacherHost(gates)
  const off = gates.register({ id: 'check', check: () => [{ severity: 'warning', title: { en: 'Activity 2 uses web search', ko: '활동 2가 웹 검색을 써요' }, detail: 'activities/02' }] })
  expect((await prepareDeploy(host, L1)).block).toMatchObject({ errors: 0, warnings: 1, reasons: [{ gate: 'check' }] })
  expect(await codeOf(deployLesson(host, { lessonId: L1, classroomIds: [], opensAt: null, changes: '' }))).toBe('literacy/deploy-blocked')
  off()
  expect(await codeOf(deployLesson(host, { lessonId: L1, classroomIds: [], opensAt: 'tomorrow', changes: '' }))).toBe('literacy/deploy-request-invalid')
  expect(await codeOf(deployLesson(host, { lessonId: L1, classroomIds: [], opensAt: null, changes: 'x'.repeat(CHANGES_MAX + 1) }))).toBe('literacy/deploy-request-invalid')
  expect(await host.classroom().listLessons()).toEqual([])

  await writeFile(join(root, 'teacher', L1_ID, 'lesson.yml'), 'name: [')
  const broken = await prepareDeploy(host, L1)
  expect(broken.block.errors).toBeGreaterThan(0)
  expect(broken.block.reasons.every(reason => reason.gate === 'bundle')).toBe(true)
})

it('shows no classes to an account without teacher classes', async () => {
  const host = await teacherHost()
  const real = host.classroom()
  const student: TeacherDeployHost = {
    ...host,
    classroom: () => ({
      profile: async () => ({ ...await real.profile(), classrooms: null }),
      listLessons: () => real.listLessons(),
    }) as LiteracyClassroom,
  }
  expect((await prepareDeploy(student, L1)).classrooms).toEqual([])
  expect((await teacherClasses(student)).classrooms).toEqual([])
})

it('creates a new server lesson when the recorded one is gone, and refuses a version the server named differently', async () => {
  const host = await teacherHost()
  await host.links.write(L1, brandString<ClassLessonId>('gone'))
  expect((await prepareDeploy(host, L1)).firstDeploy).toBe(true)
  await deployLesson(host, { lessonId: L1, classroomIds: [], opensAt: null, changes: '' })
  expect(await host.links.read(L1)).not.toBe('gone')

  const real = host.classroom()
  const renamed: TeacherDeployHost = {
    ...host,
    classroom: () => ({
      listLessons: () => real.listLessons(),
      publishVersion: async (id, request) => ({ ...await real.publishVersion(id, request), label: '9.9' }),
    }) as LiteracyClassroom,
  }
  expect(await codeOf(deployLesson(renamed, { lessonId: L1, classroomIds: [], opensAt: null, changes: '' }))).toBe('literacy/deploy-version-mismatch')
  expect(await readFile(join(root, 'teacher', L1_ID, 'lesson.yml'), 'utf8')).toMatch(/^version: "?1\.0"?$/m)
})

/** 선생님이 L1을 바로 여는 반 배포로 올린다. */
async function deployL1(opensAt: string | null = null): Promise<{ host: TeacherDeployHost; deploymentId: DeploymentId }> {
  const host = await teacherHost()
  const plan = await prepareDeploy(host, L1)
  const deployment = await deployLesson(host, { lessonId: L1, classroomIds: [plan.classrooms[0]!.id], opensAt, changes: '' })
  return { host, deploymentId: deployment.id }
}

it('receives a deployed lesson into a folder named after it and opens the class lesson through the bridge', async () => {
  const { deploymentId } = await deployL1()
  const start = vi.fn<ClassBridge['startClassLesson']>(async () => ({ sessionId: brandString<SessionId>('session-1') }) as Awaited<ReturnType<ClassBridge['startClassLesson']>>)
  const host = await studentHost(fakeBridge(start))
  const inbox = await studentInbox(host)
  expect(inbox.schedule).toEqual(spec().schedule)
  expect(inbox.items).toMatchObject([{ deploymentId, lessonTitle: 'AI 답, 믿어도 될까?', isNew: true, folder: null, started: false }])

  expect(await openReceivedLesson(host, deploymentId)).toEqual({ sessionId: 'session-1', lessonId: L1_ID })
  const dir = join(root, 'student', L1_ID)
  expect(start).toHaveBeenCalledWith({ deploymentId, lessonId: L1_ID, clientSessionId: 'desk-1', digest: await digestLessonDir(dir) })
  expect(await readFile(join(dir, 'lesson.yml'), 'utf8')).toContain('AI 답, 믿어도 될까?')

  // 다리가 남긴 묶기 기록으로 시작한 배포를 안다. 읽을 수 없는 기록은 알리고 건너뛴다.
  const store = new ClassLinkStore(join(root, 'student', '.class-sessions'))
  await store.write({
    format: CLASS_LINK_FORMAT, sessionId: brandString<SessionId>('session-1'), lessonId: L1, classSessionId: brandString<ClassSessionId>('c-1'), deploymentId,
    versionId: brandString<ClassVersionId>('v'), versionLabel: '1.0', watch: 'conversation', controlCursor: null, activityOverride: null, pending: [],
  })
  await writeFile(join(root, 'student', '.class-sessions', 'bad.json'), '{')
  await writeFile(join(root, 'student', '.class-sessions', 'readme.txt'), 'x')
  // 인코딩이 다른 이름은 그 세션의 기록 경로가 아니라 없는 기록이다.
  await writeFile(join(root, 'student', '.class-sessions', 'x%41.json'), '{}')
  const warn = vi.fn()
  const after = await studentInbox({ ...host, warn })
  expect(after.items).toMatchObject([{ deploymentId, isNew: false, folder: L1_ID, started: true }])
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('bad.json'))

  // 같은 배포는 같은 폴더를 다시 쓴다.
  await openReceivedLesson(host, deploymentId)
  expect(start).toHaveBeenCalledTimes(2)
  expect(await new DeploymentLinks(spec().deploymentLinksDir).all()).toEqual(new Map([[deploymentId, L1]]))
})

it('picks a free folder name, falls back for titles without letters, and reports a missing bridge', async () => {
  const teacher = await classroomOf(TEACHER)
  const classroomId = (await teacher.profile()).classrooms![0]!.id
  const publish = async (title: string): Promise<DeploymentId> => {
    const lesson = await teacher.createLesson(title)
    const summary = lessonSummaryOf(await bundleOf(join(FIXTURE_ROOT, L1_ID))).summary
    const version = await teacher.publishVersion(lesson.id, { changes: '', summary, files: await readVersionFolder(join(FIXTURE_ROOT, L1_ID)) })
    return (await teacher.deploy({ versionId: version.id, classroomIds: [classroomId], opensAt: null })).id
  }
  const named = await publish('AI 답, 믿어도 될까?')
  const blank = await publish('???')
  await mkdir(join(root, 'student', L1_ID), { recursive: true })
  const start = vi.fn<ClassBridge['startClassLesson']>(async () => ({ sessionId: brandString<SessionId>('s') }) as Awaited<ReturnType<ClassBridge['startClassLesson']>>)
  const host = await studentHost(fakeBridge(start))
  expect((await openReceivedLesson(host, named)).lessonId).toBe(`${L1_ID}-2`)
  expect((await openReceivedLesson(host, blank)).lessonId).toBe('lesson')

  const none = await studentHost(undefined)
  expect(await codeOf(openReceivedLesson(none, named))).toBe('literacy/receive-unavailable')
  expect((await studentInbox(none)).items.every(item => !item.started)).toBe(true)
})

it('downloads the bound version and retries with the same session key when the bridge reports a version mismatch', async () => {
  const { host: teacher, deploymentId } = await deployL1()
  const first = (await teacher.classroom().listLessons())[0]!.versions[0]!.id
  const mismatch = new RemoteError('literacy/class-version-mismatch', 'mismatch', { lessonId: L1_ID, installed: '1.1', expected: '1.0', versionId: first })
  const start = vi.fn<ClassBridge['startClassLesson']>()
    .mockRejectedValueOnce(mismatch)
    .mockResolvedValueOnce({ sessionId: brandString<SessionId>('s-2') } as Awaited<ReturnType<ClassBridge['startClassLesson']>>)
  const host = await studentHost(fakeBridge(start))
  const download = vi.spyOn(host.classroom(), 'downloadVersion')
  expect(await openReceivedLesson(host, deploymentId)).toEqual({ sessionId: 's-2', lessonId: L1_ID })
  expect(download.mock.calls.map(call => call[0])).toEqual([first, first])
  expect(start.mock.calls.map(call => call[0].clientSessionId)).toEqual(['desk-1', 'desk-1'])

  const failing = vi.fn<ClassBridge['startClassLesson']>().mockRejectedValue(new Error('runtime down'))
  await expect(openReceivedLesson(await studentHost(fakeBridge(failing)), deploymentId)).rejects.toThrow('runtime down')
  const other = vi.fn<ClassBridge['startClassLesson']>().mockRejectedValue(new RemoteError('literacy/class-session-unbound', 'x', { sessionId: 's' }))
  expect(await codeOf(openReceivedLesson(await studentHost(fakeBridge(other)), deploymentId))).toBe('literacy/class-session-unbound')
})
