/**
 * 반 서비스 계약 테스트 표. 같은 표를 로컬 제공자(`literacy-local/tests/local.spec.ts`)와 moran.school 제공자
 * (`literacy-moran-school/tests/http.spec.ts`)에 돌려 두 제공자가 계약(코드 · 버전 · 커서 · 상태 접기 · 권한)에 같은 답을 내는지 본다.
 */

import { type ClassLessonSummary, type LiteracyClassroom, type TeacherView, type VersionFile } from '@morancode/literacy'
import { classroomErrorOf } from '@morancode/literacy/classroom'
import { expect, it } from 'vitest'

/** 한 시험 세계: 같은 반 상태를 쓰는 네 사람. 만든 뒤 넷 모두 `profile()`을 한 번 불러 명단에 올라 있다(학생 하나 → 학생 둘 차례). */
export interface ClassroomWorld {
  readonly teacher: LiteracyClassroom
  readonly teacher2: LiteracyClassroom
  readonly student: LiteracyClassroom
  readonly student2: LiteracyClassroom
  dispose(): Promise<void>
}

/** 시험용 수업 요약. */
export function lessonSummary(watch: TeacherView, title = 'AI 답 믿어도 될까'): ClassLessonSummary {
  return {
    title,
    grade: '중1',
    subject: '정보',
    periods: 2,
    domains: ['d1', 'd3'],
    activities: [
      { id: '01-예측-먼저', title: '예측 먼저', kind: 'predict', domains: ['d1'] },
      { id: '02-검증', title: '검증하기', kind: 'verify', domains: ['d1', 'd3'] },
    ],
    stages: [{ id: 's1', title: '예측하기' }, { id: 's2', title: '검증하기' }],
    watch,
    alerts: { risk: true, answerOnly: { enabled: true, threshold: 3 }, idle: { enabled: true, minutes: 5 }, help: { enabled: true } },
    aiDoes: ['질문에 답한다'],
    aiDoesNot: ['숙제를 대신 하지 않는다'],
    model: 'basic',
    tools: ['web-search'],
    sandbox: 'read-only',
    rubric: [
      { id: 'c1', title: '근거 찾기', domain: 'd1', levels: { basic: '기초', mid: '중간', advanced: '심화' }, fromRecord: true },
      { id: 'c2', title: '맡기기', domain: 'd2', levels: { basic: '기초', mid: '중간', advanced: '심화' }, fromRecord: false },
    ],
  }
}

/** 시험용 수업 파일: 매니페스트 · 활동 · 한글 이름 PDF. */
export const LESSON_FILES: readonly VersionFile[] = [
  { path: 'lesson.yml', kind: 'text', content: 'name: AI 답 믿어도 될까\n' },
  { path: 'activities/01-예측-먼저.md', kind: 'text', content: '# 예측 먼저\n' },
  { path: '자료/교과서.pdf', kind: 'blob', contentType: 'application/pdf', data: new TextEncoder().encode('%PDF-1.7 시험') },
]

/**
 * 약속이 그 계약 코드(와 상태)로 실패하는지 본다.
 * @param promise - 부른 결과.
 * @param code - 기대 코드.
 * @param status - 기대 HTTP 상태.
 */
export async function expectCode(promise: Promise<unknown>, code: string, status?: number): Promise<void> {
  const error = await promise.then(() => undefined, (failure: unknown) => failure)
  const failure = classroomErrorOf(error)
  if (failure === undefined) throw new Error(`expected ${code}, got ${String(error)}`)
  expect(failure.code).toBe(code)
  if (status !== undefined) expect(failure.status).toBe(status)
}

/** 배포까지 마친 세계. */
async function deployed(world: ClassroomWorld, watch: TeacherView, opensAt: string | null = null) {
  const { teacher } = world
  const profile = await teacher.profile()
  const classroomId = profile.classrooms![0]!.id
  const lesson = await teacher.createLesson('AI 답 믿어도 될까')
  const version = await teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary(watch), files: [...LESSON_FILES] })
  const deployment = await teacher.deploy({ versionId: version.id, classroomIds: [classroomId], opensAt })
  return { classroomId, lesson, version, deployment }
}

/** 수업 대화까지 시작한 세계. */
async function started(world: ClassroomWorld, watch: TeacherView) {
  const base = await deployed(world, watch)
  await world.student.addLesson(base.deployment.id)
  const session = await world.student.startSession({ deploymentId: base.deployment.id, clientSessionId: 'desk-1' })
  return { ...base, session }
}

const at = (minute: number): string => new Date(Date.now() - (10 - minute) * 60_000).toISOString()

/**
 * 계약 표를 등록한다.
 * @param makeWorld - 시험마다 새 세계를 만든다.
 */
export function classroomContract(makeWorld: () => Promise<ClassroomWorld>): void {
  const withWorld = (name: string, body: (world: ClassroomWorld) => Promise<void>): void => {
    it(name, async () => {
      const world = await makeWorld()
      try {
        await body(world)
      } finally {
        await world.dispose()
      }
    })
  }

  withWorld('me: roles, classrooms, and limits', async ({ teacher, student }) => {
    const mine = await teacher.profile()
    expect(mine.user.role).toBe('teacher')
    expect(mine.classroom).toBeNull()
    expect(mine.classrooms).toHaveLength(1)
    expect(mine.limits.maxFiles).toBe(200)
    const theirs = await student.profile()
    expect(theirs.user.role).toBe('student')
    expect(theirs.classrooms).toBeNull()
    expect(theirs.classroom?.id).toBe(mine.classrooms![0]!.id)
    expect(mine.classrooms![0]!.studentCount).toBe(2)
  })

  withWorld('role gates answer role_forbidden', async ({ teacher, student }) => {
    await expectCode(student.listLessons(), 'role_forbidden', 403)
    await expectCode(student.createLesson('x'), 'role_forbidden', 403)
    await expectCode(teacher.inbox(), 'role_forbidden', 403)
    await expectCode(teacher.redeemCode('AAA-AAA'), 'role_forbidden', 403)
  })

  withWorld('versions: 1.0, minor, major, and file checks before upload', async ({ teacher, teacher2 }) => {
    const lesson = await teacher.createLesson('  수업  ')
    expect(lesson).toMatchObject({ title: '수업', versions: [], deployments: [], forkedFrom: null })
    const summary = lessonSummary('conversation')
    const first = await teacher.publishVersion(lesson.id, { changes: '', summary, files: [...LESSON_FILES] })
    expect(first).toMatchObject({ label: '1.0', status: 'ready', lessonId: lesson.id, summary })
    expect(first.totalBytes).toBe(LESSON_FILES.reduce((sum, file) => sum + (file.kind === 'text' ? new TextEncoder().encode(file.content).byteLength : file.data.byteLength), 0))
    expect((await teacher.publishVersion(lesson.id, { changes: '고침', summary, files: [...LESSON_FILES] })).label).toBe('1.1')
    expect((await teacher.publishVersion(lesson.id, { bump: 'major', changes: '', summary, files: [...LESSON_FILES] })).label).toBe('2.0')
    const listed = await teacher.listLessons()
    expect(listed.map(item => item.versions.map(version => version.label))).toEqual([['2.0', '1.1', '1.0']])
    await expectCode(teacher.publishVersion(lesson.id, { changes: '', summary, files: LESSON_FILES.slice(1) }), 'lesson_manifest_missing', undefined)
    await expectCode(teacher.publishVersion(lesson.id, {
      changes: '', summary, files: [...LESSON_FILES, { path: 'run.js', kind: 'blob', contentType: 'text/javascript', data: new Uint8Array([1]) }],
    }), 'file_type_blocked')
    await expectCode(teacher.publishVersion(lesson.id, { changes: '', summary, files: [...LESSON_FILES, { path: '../x.md', kind: 'text', content: '' }] }), 'invalid_path')
    const many = Array.from({ length: 201 }, (_, i): VersionFile => ({ path: `n/${i}.md`, kind: 'text', content: '' }))
    await expectCode(teacher.publishVersion(lesson.id, { changes: '', summary, files: many }), 'too_many_files')
    await expectCode(teacher2.publishVersion(lesson.id, { changes: '', summary, files: [...LESSON_FILES] }), 'not_found', 404)
    expect(await teacher2.listLessons()).toEqual([])
  })

  withWorld('deploy: code, join URL, classroom permission, and download', async (world) => {
    const { teacher, teacher2, student } = world
    const { deployment, version, lesson } = await deployed(world, 'conversation')
    expect(deployment.code).toMatch(/^[A-HJKMNP-Z2-9]{3}-[A-HJKMNP-Z2-9]{3}$/)
    expect(deployment.joinUrl).toContain(`code=${deployment.code}`)
    expect(deployment).toMatchObject({ lessonId: lesson.id, lessonTitle: 'AI 답 믿어도 될까', versionLabel: '1.0', closedAt: null })
    expect((await teacher.listLessons())[0]!.deployments.map(item => item.code)).toEqual([deployment.code])
    await expectCode(teacher.deploy({ versionId: version.id, classroomIds: ['other' as never], opensAt: null }), 'classroom_forbidden', 403)
    await expectCode(teacher2.deploy({ versionId: version.id, classroomIds: [], opensAt: null }), 'not_found', 404)
    const content = await student.downloadVersion(version.id)
    expect(content.lessonTitle).toBe('AI 답 믿어도 될까')
    expect(content.files.map(file => file.path)).toEqual(LESSON_FILES.map(file => file.path))
    const pdf = content.files.find(file => file.kind === 'blob')
    expect(pdf?.kind === 'blob' && new TextDecoder().decode(pdf.data)).toBe('%PDF-1.7 시험')
    expect((await teacher.downloadVersion(version.id)).version.id).toBe(version.id)
    await expectCode(teacher2.downloadVersion(version.id), 'not_found', 404)
  })

  withWorld('inbox: new, add, locked, and session start rules', async (world) => {
    const { student, student2 } = world
    const open = await deployed(world, 'milestones')
    const locked = await deployed(world, 'milestones', '2099-01-01T00:00:00.000Z')
    const inbox = await student.inbox()
    expect(inbox.items.map(item => [item.deploymentId, item.via, item.isNew, item.locked])).toEqual(expect.arrayContaining([
      [locked.deployment.id, 'classroom', true, true],
      [open.deployment.id, 'classroom', true, false],
    ]))
    expect(inbox.items).toHaveLength(2)
    expect(inbox.items[0]!.summary.watch).toBe('milestones')
    await expectCode(student.downloadVersion(locked.version.id), 'lesson_locked', 403)
    await expectCode(student.startSession({ deploymentId: open.deployment.id, clientSessionId: 'k' }), 'lesson_not_added', 409)
    const added = await student.addLesson(open.deployment.id)
    expect(added).toMatchObject({ isNew: false, hasNewVersion: false })
    expect(added.addedAt).not.toBeNull()
    await student.addLesson(locked.deployment.id)
    await expectCode(student.startSession({ deploymentId: locked.deployment.id, clientSessionId: 'k' }), 'lesson_locked', 403)
    const first = await student.startSession({ deploymentId: open.deployment.id, clientSessionId: 'k' })
    expect(first).toMatchObject({ deploymentId: open.deployment.id, versionId: open.version.id, versionLabel: '1.0', watch: 'milestones' })
    expect((await student.startSession({ deploymentId: open.deployment.id, clientSessionId: 'k' })).id).toBe(first.id)
    await expectCode(student.startSession({ deploymentId: locked.deployment.id, clientSessionId: 'k' }), 'invalid_request', 400)
    await expectCode(student2.addLesson('missing' as never), 'not_found', 404)
  })

  withWorld('codes: normalization, not found, and rate limit', async (world) => {
    const { teacher, student } = world
    const { version } = await deployed(world, 'conversation')
    const codeOnly = await teacher.deploy({ versionId: version.id, classroomIds: [], opensAt: null })
    const typed = codeOnly.code.replace('-', '').toLowerCase()
    expect(await student.redeemCode(` ${typed.slice(0, 2)} ${typed.slice(2)} `)).toMatchObject({ deploymentId: codeOnly.id, via: 'code', isNew: true })
    expect((await student.inbox()).items.map(item => item.via).toSorted()).toEqual(['classroom', 'code'])
    await expectCode(student.redeemCode('0O1-IL0'), 'code_not_found', 404)
    for (let i = 0; i < 9; i += 1) await expectCode(student.redeemCode('AAA-AAA'), 'code_not_found')
    await expectCode(student.redeemCode(codeOnly.code), 'rate_limited', 429)
  })

  withWorld('sync: watch filter, idempotent events, hints, and class state fold', async (world) => {
    const { teacher, student } = world
    const { deployment, session, classroomId } = await started(world, 'milestones')
    const first = await student.sync(session.id, {
      controlCursor: null,
      events: [
        { clientEventId: 'e1', at: at(1), type: 'stage', stage: 1, activityId: '01-예측-먼저' },
        { clientEventId: 'e2', at: at(2), type: 'milestone', milestone: { kind: 'prediction_saved', activityId: '01-예측-먼저' } },
        { clientEventId: 'e3', at: at(3), type: 'message', role: 'student', text: '안녕' },
        { clientEventId: 'e1', at: at(1), type: 'stage', stage: 1, activityId: '01-예측-먼저' },
      ],
    })
    expect(first).toMatchObject({ accepted: 2, rejected: 1, controls: [], controlCursor: null })
    expect(first.state).toEqual({ aiPaused: false, activityOverride: null, toolGrants: [] })
    expect(first.nextPollMs).toBeGreaterThan(0)
    const hint = await teacher.sendControl(deployment.id, { type: 'hint', studentId: (await student.profile()).user.id, text: ' 근거를 찾아 봐요 ' })
    expect(hint.control).toMatchObject({ type: 'hint', text: '근거를 찾아 봐요', scope: { kind: 'student' } })
    await teacher.sendControl(deployment.id, { type: 'pause_ai', classroomId })
    await teacher.sendControl(deployment.id, { type: 'tool_on', tool: 'web-search' })
    await teacher.sendControl(deployment.id, { type: 'tool_on', tool: 'preview' })
    const goto = await teacher.sendControl(deployment.id, { type: 'goto_activity', activityId: '02-검증' })
    expect(goto.state).toEqual({ aiPaused: false, activityOverride: '02-검증', toolGrants: ['preview', 'web-search'] })
    const second = await student.sync(session.id, { controlCursor: first.controlCursor, events: [{ clientEventId: 'e1', at: at(1), type: 'stage', stage: 1, activityId: null }] })
    expect(second.accepted).toBe(1)
    expect(second.controls.map(control => control.type)).toEqual(['hint', 'pause_ai', 'tool_on', 'tool_on', 'goto_activity'])
    expect(second.state).toEqual({ aiPaused: true, activityOverride: '02-검증', toolGrants: ['preview', 'web-search'] })
    expect(second.controlCursor).toBe(goto.control.id)
    await teacher.sendControl(deployment.id, { type: 'tool_off', tool: 'preview' })
    const resumed = await teacher.sendControl(deployment.id, { type: 'resume_ai', classroomId })
    expect(resumed.state).toEqual({ aiPaused: false, activityOverride: '02-검증', toolGrants: ['web-search'] })
    const third = await student.sync(session.id, { controlCursor: second.controlCursor, events: [] })
    expect(third.controls.map(control => control.type)).toEqual(['tool_off', 'resume_ai'])
    await teacher.sendControl(deployment.id, { type: 'clear' })
    const cleared = await student.sync(session.id, { controlCursor: third.controlCursor, events: [] })
    expect(cleared.state).toEqual({ aiPaused: false, activityOverride: null, toolGrants: [] })
    const replay = await student.sync(session.id, { controlCursor: null, events: [] })
    expect(replay.controls).toHaveLength(8)
    expect(replay.controlCursor).toBe(cleared.controlCursor)
    await expectCode(teacher.sendControl(deployment.id, { type: 'pause_ai', classroomId: 'other' as never }), 'classroom_forbidden', 403)
    await expectCode(teacher.sendControl(deployment.id, { type: 'hint', studentId: 'nobody' as never, text: 'x' }), 'not_found', 404)
    await expectCode(world.student2.sync(session.id, { controlCursor: null, events: [] }), 'not_found', 404)
  })

  withWorld('one student AI pause folds with class pause, resume, and clear', async (world) => {
    const { teacher, student, student2 } = world
    const { deployment, session, classroomId } = await started(world, 'milestones')
    const studentId = (await student.profile()).user.id
    const studentId2 = (await student2.profile()).user.id
    const paused = (await teacher.live(deployment.id, {})).students.map(item => [item.name, item.aiPaused, item.studentPaused])
    expect(paused).toEqual([['학생 하나', false, false], ['학생 둘', false, false]])
    const pause = await teacher.sendControl(deployment.id, { type: 'pause_ai', studentId })
    expect(pause.control).toMatchObject({ type: 'pause_ai', scope: { kind: 'student', studentId } })
    expect(pause.state.aiPaused).toBe(true)
    const pausedSync = await student.sync(session.id, { controlCursor: null, events: [] })
    expect(pausedSync.controls.map(control => [control.type, control.scope.kind])).toEqual([['pause_ai', 'student']])
    expect(pausedSync.state.aiPaused).toBe(true)
    const one = await teacher.live(deployment.id, {})
    expect(one.state.aiPaused).toBe(false)
    expect(one.students.map(item => [item.aiPaused, item.studentPaused])).toEqual([[true, true], [false, false]])
    await teacher.sendControl(deployment.id, { type: 'pause_ai', classroomId })
    const both = await teacher.live(deployment.id, {})
    expect(both.students.map(item => [item.aiPaused, item.studentPaused])).toEqual([[true, true], [true, false]])
    expect((await teacher.sendControl(deployment.id, { type: 'resume_ai', classroomId })).state.aiPaused).toBe(false)
    const classResumed = await teacher.live(deployment.id, {})
    expect(classResumed.students.map(item => [item.aiPaused, item.studentPaused])).toEqual([[true, true], [false, false]])
    expect((await student.sync(session.id, { controlCursor: null, events: [] })).state.aiPaused).toBe(true)
    await teacher.sendControl(deployment.id, { type: 'pause_ai' })
    const studentResumed = await teacher.sendControl(deployment.id, { type: 'resume_ai', studentId })
    expect(studentResumed.state.aiPaused).toBe(true)
    expect((await teacher.live(deployment.id, {})).students[0]).toMatchObject({ aiPaused: true, studentPaused: false })
    await teacher.sendControl(deployment.id, { type: 'pause_ai', studentId: studentId2 })
    expect((await teacher.sendControl(deployment.id, { type: 'clear' })).state.aiPaused).toBe(false)
    const cleared = await teacher.live(deployment.id, {})
    expect(cleared.students.map(item => [item.aiPaused, item.studentPaused])).toEqual([[false, false], [false, false]])
    await expectCode(teacher.sendControl(deployment.id, { type: 'pause_ai', studentId, classroomId } as never), 'invalid_request', 400)
    await expectCode(teacher.sendControl(deployment.id, { type: 'resume_ai', studentId: 'nobody' as never }), 'not_found', 404)
    await expectCode(world.teacher2.sendControl(deployment.id, { type: 'pause_ai', studentId }), 'not_found', 404)
  })

  withWorld('live view and one student messages follow the watch scope', async (world) => {
    const { teacher, student, teacher2 } = world
    const { deployment, session, classroomId } = await started(world, 'conversation')
    await student.sync(session.id, {
      controlCursor: null,
      events: [
        { clientEventId: 'a', at: at(1), type: 'stage', stage: 2, activityId: '02-검증' },
        { clientEventId: 'b', at: at(2), type: 'alert', alert: { kind: 'help' } },
        { clientEventId: 'c', at: at(3), type: 'message', role: 'student', text: '하나' },
        { clientEventId: 'd', at: at(4), type: 'message', role: 'assistant', text: '둘' },
        { clientEventId: 'e', at: at(5), type: 'milestone', milestone: { kind: 'compared', activityId: '02-검증', newPoints: 2, needsCheck: 1 } },
      ],
    })
    const live = await teacher.live(deployment.id, {})
    expect(live).toMatchObject({ deploymentId: deployment.id, versionLabel: '1.0', watch: 'conversation' })
    expect(live.students.map(item => [item.name, item.stage, item.activityId, item.submitted, item.openAlerts])).toEqual([
      ['학생 하나', 2, '02-검증', false, [{ kind: 'help' }]],
      ['학생 둘', null, null, false, []],
    ])
    expect(live.stageCounts).toEqual([{ stage: null, count: 1 }, { stage: 2, count: 1 }])
    expect(live.alerts.map(item => item.alert)).toEqual([{ kind: 'help' }])
    const again = await teacher.live(deployment.id, { classroomId, alertCursor: live.alertCursor })
    expect(again.alerts).toEqual([])
    expect(again.alertCursor).toBe(live.alertCursor)
    await expectCode(teacher.live(deployment.id, { classroomId: 'other' as never }), 'classroom_forbidden', 403)
    await expectCode(teacher2.live(deployment.id, {}), 'not_found', 404)
    const page = await teacher.sessionMessages(session.id, { limit: 1 })
    expect(page.messages.map(item => item.text)).toEqual(['둘'])
    expect(page.milestones.map(item => item.milestone.kind)).toEqual(['compared'])
    expect(page.session).toMatchObject({ studentName: '학생 하나', stage: 2, versionLabel: '1.0' })
    const older = await teacher.sessionMessages(session.id, { before: page.before!, limit: 50 })
    expect(older).toMatchObject({ messages: [{ text: '하나', role: 'student' }], milestones: [], before: null })
    await expectCode(teacher.sessionMessages(session.id, { limit: 51 }), 'invalid_request', 400)
  })

  withWorld('watch scopes: milestones hide messages, submissions refuse them', async (world) => {
    const milestones = await started(world, 'milestones')
    expect((await world.teacher.sessionMessages(milestones.session.id, {})).messages).toEqual([])
    const lesson = await world.teacher.createLesson('제출만')
    const version = await world.teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary('submissions'), files: [...LESSON_FILES] })
    const deployment = await world.teacher.deploy({ versionId: version.id, classroomIds: [milestones.classroomId], opensAt: null })
    await world.student.addLesson(deployment.id)
    const session = await world.student.startSession({ deploymentId: deployment.id, clientSessionId: 'only-submission' })
    const sync = await world.student.sync(session.id, {
      controlCursor: null,
      events: [
        { clientEventId: 's', at: at(1), type: 'stage', stage: 1, activityId: null },
        { clientEventId: 'm', at: at(2), type: 'milestone', milestone: { kind: 'reflection_saved', activityId: 'x' } },
        { clientEventId: 'a', at: at(3), type: 'alert', alert: { kind: 'risk' } },
      ],
    })
    expect([sync.accepted, sync.rejected]).toEqual([2, 1])
    await expectCode(world.teacher.sessionMessages(session.id, {}), 'watch_scope', 409)
  })

  withWorld('redeploy keeps started sessions on their version', async (world) => {
    const { teacher, student } = world
    const { deployment, session, lesson } = await started(world, 'conversation')
    const next = await teacher.publishVersion(lesson.id, { changes: '활동 고침', summary: lessonSummary('conversation'), files: [...LESSON_FILES] })
    const updated = await teacher.updateDeployment(deployment.id, { versionId: next.id, opensAt: null })
    expect(updated).toMatchObject({ versionId: next.id, versionLabel: '1.1', code: deployment.code })
    const item = (await student.inbox()).items[0]!
    expect(item).toMatchObject({ version: { id: next.id, label: '1.1', changes: '활동 고침' }, hasNewVersion: true, isNew: false })
    expect((await student.startSession({ deploymentId: deployment.id, clientSessionId: 'desk-1' })).versionLabel).toBe('1.0')
    expect((await student.startSession({ deploymentId: deployment.id, clientSessionId: 'desk-2' })).versionLabel).toBe('1.1')
    expect((await student.downloadVersion(session.versionId)).version.label).toBe('1.0')
    const other = await teacher.createLesson('다른 수업')
    const foreign = await teacher.publishVersion(other.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] })
    await expectCode(teacher.updateDeployment(deployment.id, { versionId: foreign.id }), 'not_found', 404)
    await expectCode(world.teacher2.updateDeployment(deployment.id, { opensAt: null }), 'not_found', 404)
    const closed = await teacher.updateDeployment(deployment.id, { closed: true })
    expect(closed.closedAt).not.toBeNull()
    expect((await student.inbox()).items).toEqual([])
    await expectCode(student.startSession({ deploymentId: deployment.id, clientSessionId: 'desk-3' }), 'deployment_closed', 410)
    await expectCode(teacher.sendControl(deployment.id, { type: 'clear' }), 'deployment_closed', 410)
    await expectCode(teacher.updateDeployment(deployment.id, { opensAt: null }), 'deployment_closed', 410)
  })

  withWorld('submit, review, and reflection', async (world) => {
    const { teacher, student, student2 } = world
    const { deployment, session } = await started(world, 'milestones')
    await student.sync(session.id, {
      controlCursor: null,
      events: [
        { clientEventId: '1', at: at(0), type: 'stage', stage: 1, activityId: '01-예측-먼저' },
        { clientEventId: '2', at: at(4), type: 'stage', stage: 2, activityId: '02-검증' },
        { clientEventId: '3', at: at(5), type: 'milestone', milestone: { kind: 'question_refined', activityId: '02-검증', conditions: ['근거', '대상'] } },
        { clientEventId: '4', at: at(6), type: 'milestone', milestone: { kind: 'verdict_recorded', activityId: '02-검증', verdicts: { supported: 2, contradicted: 1, unverifiable: 0 } } },
        { clientEventId: '5', at: at(7), type: 'milestone', milestone: { kind: 'activity_completed', activityId: '02-검증' } },
        { clientEventId: '6', at: at(8), type: 'alert', alert: { kind: 'idle', minutes: 6 } },
      ],
    })
    const bundle = {
      transcript: [{ at: at(9), role: 'student' as const, text: '냈어요' }],
      predictions: [{ activityId: '01-예측-먼저', text: '예측' }],
      questionComparisons: [], verifications: [], criteriaChecks: [], reflection: '배운 점',
    }
    const submitted = await student.submit(session.id, bundle)
    expect(submitted).toMatchObject({ sessionId: session.id, deploymentId: deployment.id, versionLabel: '1.0', feedback: null, domains: ['d1', 'd3'] })
    expect(submitted.suggestedLevels).toEqual({ c1: 'advanced' })
    expect((await student.submit(session.id, { ...bundle, reflection: '다시' })).id).toBe(submitted.id)
    expect((await teacher.deploymentSubmissions(deployment.id)).map(item => item.id)).toEqual([submitted.id])
    const detail = await teacher.submission(submitted.id)
    expect(detail.bundle.reflection).toBe('다시')
    expect(detail.rubric.map(item => item.id)).toEqual(['c1', 'c2'])
    await expectCode(student2.submission(submitted.id), 'not_found', 404)
    await expectCode(teacher.review(submitted.id, { levels: { zz: 'mid' }, comment: '' }), 'invalid_request', 400)
    const reviewed = await teacher.review(submitted.id, { levels: { c1: 'mid', c2: 'basic' }, comment: ' 잘했어요 ' })
    expect(reviewed.feedback).toMatchObject({ levels: { c1: 'mid', c2: 'basic' }, comment: '잘했어요' })
    expect(typeof reviewed.feedback?.reviewerName).toBe('string')
    expect((await student.mySubmissions())[0]!.feedback?.reviewerName).toBe(reviewed.feedback?.reviewerName)
    expect((await student.mySubmissions()).map(item => item.feedback?.comment)).toEqual(['잘했어요'])
    expect((await student.submission(submitted.id)).feedback?.comment).toBe('잘했어요')
    await expectCode(student.submit(session.id, bundle), 'submission_reviewed', 409)
    const reflection = await teacher.reflection(deployment.id)
    expect(reflection).toMatchObject({
      deploymentId: deployment.id, students: 2, started: 1, submitted: 1, source: 'milestones',
      verdicts: { supported: 2, contradicted: 1, unverifiable: 0 },
      conditions: [{ condition: '근거', students: 1 }, { condition: '대상', students: 1 }],
      alerts: [{ kind: 'idle', count: 1 }],
    })
    expect(reflection.activities).toEqual([
      { activityId: '01-예측-먼저', title: '예측 먼저', medianMinutes: 4, students: 1 },
      { activityId: '02-검증', title: '검증하기', medianMinutes: null, students: 0 },
    ])
  })

  withWorld('shares: list, re-share, import, and withdraw', async (world) => {
    const { teacher, teacher2 } = world
    const { version, lesson } = await deployed(world, 'conversation')
    const shared = await teacher.share({ versionId: version.id, audience: 'school', allowRemix: false })
    expect(shared).toMatchObject({ lessonTitle: 'AI 답 믿어도 될까', versionLabel: '1.0', audience: 'school', author: { mine: true } })
    expect(shared.author.schoolName).not.toBeNull()
    const theirs = await teacher2.listShares({})
    expect(theirs.shares.map(item => [item.id, item.author.mine])).toEqual([[shared.id, false]])
    expect(theirs.cursor).toBeNull()
    expect((await teacher2.listShares({ audience: 'all' })).shares).toEqual([])
    await expectCode(teacher2.importShare(shared.id), 'remix_forbidden', 403)
    const reshared = await teacher.share({ versionId: version.id, audience: 'all', allowRemix: true })
    expect(reshared.id).toBe(shared.id)
    expect(reshared.author.schoolName).toBeNull()
    expect((await teacher2.listShares({ audience: 'all' })).shares.map(item => item.id)).toEqual([shared.id])
    const imported = await teacher2.importShare(shared.id)
    const copies = await teacher2.listLessons()
    expect(copies.map(item => [item.id, item.forkedFrom?.shareId, item.versions.map(v => v.label)])).toEqual([[imported.lessonId, shared.id, ['1.0']]])
    expect((await teacher2.downloadVersion(imported.versionId)).files).toHaveLength(LESSON_FILES.length)
    await expectCode(teacher2.withdrawShare(shared.id), 'not_found', 404)
    await teacher.withdrawShare(shared.id)
    await expectCode(teacher.withdrawShare(shared.id), 'not_found', 404)
    expect((await teacher2.listShares({ audience: 'school' })).shares).toEqual([])
    expect((await teacher.listLessons()).map(item => item.id)).toEqual([lesson.id])
  })
}
