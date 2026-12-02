/**
 * 실제 Loader 조립: cordis.yml 행 `moran-literacy`가 올린 배포 · 받기 서비스(`literacyDeploy`) · 다리 · 수업 대화 런타임과
 * 로컬 반 제공자(`@morancode/literacy-local`, 서버 대역)로 선생님 배포 → 학생 받은 수업 → '수업 추가' → 반 수업 대화가 열린다.
 * 선생님 실행은 같은 반 루트를 쓰는 둘째 컨텍스트(로컬 제공자 + 배포 서비스)다.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, expect, it, vi } from 'vitest'
import { LocalClassroom } from '../../literacy-local/src/index.ts'
import type { LessonId } from '../src/bundle/model.ts'
import { resolveDeploySpec } from '../src/deploy/config.ts'
import { LiteracyDeploy } from '../src/deploy/service.ts'
import { bootRuntime, eventsOf, L1_ID, type RuntimeHarness } from './runtime-harness.ts'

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

async function service<K extends 'literacyDeploy' | 'literacyClassroom'>(ctx: Context, name: K): Promise<Context[K]> {
  return await new Promise((done) => { ctx.inject([name], (child) => { done(child[name]) }) })
}

/** 학생 실행(Loader 조립 + 로컬 제공자)과 선생님 실행(로컬 제공자 + 배포 서비스)을 같은 반 루트로 올린다. */
async function world() {
  const booted = harness = await bootRuntime({ installed: [] })
  const shared = join(booted.root, 'class-root')
  await booted.ctx.plugin(LocalClassroom, { root: shared, actor: STUDENT, studentPollMs: 20 })
  const teacherCtx = new Context()
  others.push(teacherCtx)
  await teacherCtx.plugin(LocalClassroom, { root: shared, actor: TEACHER })
  const spec = resolveDeploySpec({}, { lessonsRoot: booted.teacherRoot, studentLessonsRoot: join(booted.root, 'teacher-student'), credentialsPath: join(booted.root, 'none.json') })
  await teacherCtx.plugin(LiteracyDeploy, spec)
  return { booted, teacher: await service(teacherCtx, 'literacyDeploy'), student: await service(booted.ctx, 'literacyDeploy') }
}

it('deploys a lesson to a class and opens the student class lesson conversation after adding it', async () => {
  const { booted, teacher, student } = await world()

  // 선생님: 배포 창 값 → 관문이 남으면 막힘 → 풀고 배포.
  const off = teacher.registerGate({ id: 'check', check: () => [{ severity: 'warning', title: { en: 'Check', ko: '점검' }, detail: null }] })
  const blocked = await teacher.prepareDeploy(LESSON)
  expect(blocked).toMatchObject({ name: 'AI 답, 믿어도 될까?', version: '1.0', firstDeploy: true, block: { warnings: 1, reasons: [{ gate: 'check' }] } })
  expect(remoteErrorOf(await teacher.deployLesson({ lessonId: LESSON, classroomIds: [], opensAt: null, changes: '' }).catch((error: unknown) => error))?.code)
    .toBe('literacy/deploy-blocked')
  off()
  const plan = await teacher.prepareDeploy(LESSON)
  expect(plan.block).toEqual({ errors: 0, warnings: 0, reasons: [] })
  const deployment = await teacher.deployLesson({ lessonId: LESSON, classroomIds: [plan.classrooms[0]!.id], opensAt: null, changes: '' })
  expect(deployment.code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/)
  expect((await teacher.teacherClasses()).lessons).toMatchObject([{ folder: L1_ID, lesson: { deployments: [{ id: deployment.id }] } }])

  // 학생: 받은 수업 → 수업 추가 → 학생 수업 폴더 + 반 수업 대화.
  const inbox = await student.studentInbox()
  expect(inbox.items).toMatchObject([{ deploymentId: deployment.id, teacherName: '김하늘 선생님', isNew: true, folder: null, started: false, summary: { watch: 'conversation', model: 'deep' } }])
  const opened = await student.openReceivedLesson(deployment.id)
  expect(opened.lessonId).toBe(L1_ID)
  expect(await readFile(join(booted.studentRoot, L1_ID, 'lesson.yml'), 'utf8')).toContain('AI 답, 믿어도 될까?')
  const agent = booted.ctx.agents.get(opened.sessionId)!
  expect(eventsOf(agent, 'literacy/lesson-bound').map(event => [event.data.lessonId, event.data.version, event.data.mode])).toEqual([[L1_ID, '1.0', 'student']])
  expect(booted.runtime.stateOf(agent.session)).toMatchObject({ activity: null, binding: { name: 'AI 답, 믿어도 될까?' } })
  expect(await booted.ctx.literacyClassBridge.classSyncStatus({ sessionId: opened.sessionId })).not.toBeNull()
  expect((await student.studentInbox()).items).toMatchObject([{ isNew: false, folder: L1_ID, started: true }])
  // 읽을 수 없는 묶기 기록은 로그에 남기고 건너뛴다.
  await writeFile(join(booted.studentRoot, '.class-sessions', 'broken.json'), '{')
  expect((await student.studentInbox()).items).toMatchObject([{ started: true }])

  // 열리기 전 배포는 추가만 되고 대화는 열리지 않는다.
  const later = await teacher.deployLesson({ lessonId: LESSON, classroomIds: [plan.classrooms[0]!.id], opensAt: '2099-01-01T00:00:00.000Z', changes: '여는 때 시험' })
  const locked = remoteErrorOf(await student.openReceivedLesson(later.id).catch((error: unknown) => error))
  expect(locked).toMatchObject({ code: 'literacy/classroom', details: { code: 'lesson_locked' } })
}, 60_000)
