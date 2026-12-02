/**
 * 실제 Loader 조립: 선생님 실행과 학생 실행이 각자 cordis.yml(행 `moran-literacy` + `moran-literacy-local`)로 올라 같은 루트를 쓴다.
 * 선생님이 수업 폴더를 올려 반에 배포하면, 학생이 받은 수업을 추가 · 내려받고 대화를 시작한 뒤 중계로 선생님 힌트를 받는다.
 */

import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Include from '@deepseek-ai/cordis-plugin-include'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import type { LessonId } from '@morancode/literacy'
import { afterEach, expect, it, vi } from 'vitest'
import { FIXTURE_ROOT, L1_ID } from '../../literacy/tests/support.ts'
import { lessonSummary } from './contract.ts'

// Keep workspace imports in Vitest's source graph even when the config has a package scope.
vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

const contexts: Context[] = []
let root: string | undefined

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

const literacyPlugin = pathToFileURL(resolve(import.meta.dirname, '../../literacy/src/index.ts')).href
const localPlugin = pathToFileURL(resolve(import.meta.dirname, '../src/index.ts')).href

async function boot(dir: string, role: 'teacher' | 'student', shared: string): Promise<Context> {
  await writeFile(join(dir, 'package.json'), JSON.stringify({ type: 'module' }))
  const configPath = join(dir, 'cordis.yml')
  await writeFile(configPath, [
    '- id: moran-literacy',
    `  name: '${literacyPlugin}'`,
    '  config:',
    `    moranHome: '${dir}'`,
    `    lessonsRoot: '${FIXTURE_ROOT}'`,
    `    studentLessonsRoot: '${join(dir, 'lessons')}'`,
    `    roleOverride: ${role}`,
    '- id: moran-literacy-local',
    `  name: '${localPlugin}'`,
    '  config:',
    `    root: '${shared}'`,
    '    studentPollMs: 50',
  ].join('\n') + '\n')
  const ctx = new Context()
  contexts.push(ctx)
  ctx.baseUrl = pathToFileURL(dir).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  ctx.loader.internal = undefined
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  for (const entry of ctx.loader.entries()) await entry.fiber?.await()
  return ctx
}

it('runs teacher deploy → student inbox → session → hint over sync without a server', async () => {
  const base = root = await mkdtemp(join(tmpdir(), 'literacy-local-composition-'))
  const shared = join(base, 'shared')
  const teacherDir = join(base, 'teacher')
  const studentDir = join(base, 'student')
  for (const dir of [teacherDir, studentDir]) await mkdir(dir, { recursive: true })
  const teacherCtx = await boot(teacherDir, 'teacher', shared)
  const studentCtx = await boot(studentDir, 'student', shared)
  const teacher = teacherCtx.get('literacyClassroomRemote')!
  const student = studentCtx.get('literacyClassroomRemote')!

  expect(await teacher.status()).toMatchObject({ kind: 'ready', provider: 'local', profile: { user: { role: 'teacher' } } })
  const studentStatus = await student.status()
  if (studentStatus.kind !== 'ready') throw new Error('student classroom is not ready')
  const studentId = studentStatus.profile.user.id

  const lesson = await teacher.createLesson('AI 답 믿어도 될까')
  const version = await teacher.publishLessonFolder(lesson.id, L1_ID as LessonId, { changes: '', summary: lessonSummary('conversation') })
  expect(version).toMatchObject({ label: '1.0', status: 'ready' })
  const classroomId = (await teacherCtx.get('literacyClassroom')!.profile()).classrooms![0]!.id
  const deployment = await teacher.deploy({ versionId: version.id, classroomIds: [classroomId], opensAt: null })

  const inbox = await student.inbox()
  expect(inbox.items.map(item => [item.deploymentId, item.lessonTitle, item.teacherName, item.isNew])).toEqual([[deployment.id, 'AI 답 믿어도 될까', '선생님', true]])
  await student.addLesson(deployment.id)
  const installed = await student.installVersion(version.id, 'student', 'AI-답-믿어도-될까' as LessonId)
  expect(installed.files).toBeGreaterThan(3)
  await access(join(studentDir, 'lessons', 'AI-답-믿어도-될까', 'lesson.yml'))
  const session = await student.startSession({ deploymentId: deployment.id, clientSessionId: 'desktop-session-1' })

  const classroom = studentCtx.get('literacyClassroom')!
  const first = await classroom.sync(session.id, { controlCursor: null, events: [{ clientEventId: 'e1', at: new Date().toISOString(), type: 'stage', stage: 1, activityId: null }] })
  expect(first).toMatchObject({ accepted: 1, controls: [], nextPollMs: 50 })
  await teacher.sendControl(deployment.id, { type: 'hint', studentId, text: '근거를 하나 더 찾아 봐요' })
  const second = await classroom.sync(session.id, { controlCursor: first.controlCursor, events: [] })
  expect(second.controls).toMatchObject([{ type: 'hint', text: '근거를 하나 더 찾아 봐요', scope: { kind: 'student', studentId } }])
  expect((await teacher.live(deployment.id, {})).students).toMatchObject([{ studentId, stage: 1 }])

  const entry = [...studentCtx.loader.entries()].find(item => item.id.endsWith('moran-literacy-local'))!
  await entry.update({ disabled: true })
  expect(studentCtx.get('literacyClassroom')).toBeUndefined()
  expect(await student.status()).toEqual({ kind: 'unavailable' })
})
