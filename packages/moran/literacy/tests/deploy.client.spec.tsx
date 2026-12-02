// @vitest-environment jsdom
/**
 * 반 배포 · 받기 Client(`src/client/deploy/` · `src/client/receive/`): 여는 때 ↔ 교시, 글 만들기, 창 상태, 배포 · 배포했어요 ·
 * 여는 때 바꾸기 · 수업 추가 확인 · 수업 코드 창, 선생님 허브 반 배포 카드, 학생 오늘 할 수업 카드, 레일 점, 붙이기 · 거두기.
 */

import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type {
  ClassDeployment,
  ClassDeploymentSummary,
  ClassLesson,
  ClassLessonId,
  ClassLessonSummary,
  ClassroomId,
  ClassVersionId,
  DeploymentId,
  DeployPlan,
  DeploySchedule,
  ClassAlert,
  ClassUserId,
  LessonId,
  LiveStudent,
  LiveView,
  ReceivedLesson,
  StudentInbox,
  TeacherClasses,
} from '../src/types.ts'
import { createClassSource, hasNewLesson, pulseOf, type ClassHub, type ClassRemote } from '../src/client/deploy/class-source.ts'
import { createDeployControl, type DeployControl, type DeployRemote } from '../src/client/deploy/control.ts'
import { DeployDialog, type DeployDialogInjected, type DeployDialogProps } from '../src/client/deploy/DeployDialog.tsx'
import { DeploymentFoot, LiveClassCards, teacherHubView, type TeacherClassActions } from '../src/client/deploy/HubParts.tsx'
import { en, ko, type ClassKey } from '../src/client/deploy/locales.ts'
import { mountDeploy } from '../src/client/deploy/mount.ts'
import { initialWhen, RescheduleDialog, type RescheduleDialogInjected, type RescheduleDialogProps } from '../src/client/deploy/RescheduleDialog.tsx'
import { formatDate, joinClassNames, nextPeriod, opensAtOf, readOpensAt, zonedInstant, zonedTime } from '../src/client/deploy/schedule.ts'
import { classesText, failureText, whenText, type ClassText } from '../src/client/deploy/text.ts'
import { opensAtOfValue, WhenField, type WhenValue } from '../src/client/deploy/WhenField.tsx'
import { hubRole, type HubSnapshot } from '../src/client/hub-source.ts'
import { LiteracyPage, type LiteracyHubActions, type LiteracyPageProps } from '../src/client/LiteracyPage.tsx'
import { ko as hubKo } from '../src/client/locales.ts'
import { LiteracyPanelIcon } from '../src/client/PanelIcon.tsx'
import type { LiteracyT } from '../src/client/parts.tsx'
import { createReceiveControl, type ReceiveControl, type ReceiveRemote } from '../src/client/receive/control.ts'
import { aiLines, modelLabel, ReceiveDialog, watchLines, type ReceiveDialogInjected, type ReceiveDialogProps } from '../src/client/receive/ReceiveDialog.tsx'
import { DoneCards, doneTodayItems, TodayCards, todayItems } from '../src/client/receive/TodayCards.tsx'
import { StudentHub } from '../src/client/StudentHub.tsx'

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

const kt = ((key: ClassKey, params?: Record<string, string | number>) =>
  ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name])))
const ht = ((key: keyof typeof hubKo, params?: Record<string, string | number>) =>
  hubKo[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as LiteracyT
const resolve = (copy: { readonly en: string; readonly ko: string }): string => copy.ko
const TEXT: ClassText = { t: kt, locale: 'ko', resolve }
const SCHEDULE: DeploySchedule = { timeZone: 'Asia/Seoul', periods: ['09:00', '09:55', '10:50'] }
/** 2026-12-03 (목) 서울 08:00. */
const NOW = Date.UTC(2026, 11, 2, 23, 0)
const AT_P2 = '2026-12-03T00:55:00.000Z'

const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code: string, details: unknown = null) => ({ ok: false as const, error: { code, message: code, details } as RemoteFailure })
const store = <T,>(value: T) => createSnapshotStore(value, { flush: 'sync' })
const hook = <T,>(value: T) => <R,>(select: (snapshot: T) => R): R => select(value)
/** 슬롯 등록이 주입하는 값을 그 등록의 주입 타입으로 읽는다. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- each overlay injects a different value type; the caller names it.
const injectedOf = <T,>(entry: { readonly inject?: (() => unknown) | undefined } | undefined): T => entry?.inject?.() as T

const C3 = { id: brandString<ClassroomId>('c3'), name: '2학년 3반' }
const C4 = { id: brandString<ClassroomId>('c4'), name: '2학년 4반' }
const LESSON = brandString<LessonId>('AI-답-믿어도-될까')

function summaryOf(fields: Partial<ClassLessonSummary> = {}): ClassLessonSummary {
  return {
    title: 'AI 답, 믿어도 될까?', grade: '2학년', subject: '정보', periods: 2, domains: ['d1', 'd2'], activities: [], stages: [],
    watch: 'conversation', alerts: { risk: true, answerOnly: { enabled: true, threshold: 3 }, idle: { enabled: true, minutes: 5 }, help: { enabled: true } },
    aiDoes: ['read-files', 'write-files', 'preview'], aiDoesNot: ['web-search', 'run-commands', 'answer-directly'], model: 'deep', tools: [],
    sandbox: 'workspace-write', rubric: [], ...fields,
  }
}

function deploymentOf(fields: Partial<ClassDeployment> = {}): ClassDeployment {
  return {
    id: brandString<DeploymentId>('dep-1'), versionId: brandString<ClassVersionId>('v1'), versionLabel: '1.0', classrooms: [C3, C4], code: 'K7Q-2MP',
    joinUrl: 'https://www.moran.school/literacy/join?code=K7Q-2MP', opensAt: AT_P2, closedAt: null, createdAt: '2026-12-01T00:00:00.000Z',
    lessonId: brandString<ClassLessonId>('l1'), lessonTitle: 'AI 답, 믿어도 될까?', ...fields,
  }
}

function planOf(fields: Partial<DeployPlan> = {}): DeployPlan {
  return {
    lessonId: LESSON, name: 'AI 답, 믿어도 될까?', version: '1.0', firstDeploy: true, classrooms: [{ ...C3, studentCount: 27 }, { ...C4, studentCount: 27 }],
    schedule: SCHEDULE, block: { errors: 0, warnings: 0, reasons: [] }, ...fields,
  }
}

function itemOf(fields: Partial<ReceivedLesson> = {}): ReceivedLesson {
  return {
    deploymentId: brandString<DeploymentId>('dep-1'), lessonTitle: 'AI 답, 믿어도 될까?', teacherName: '김하늘 선생님', via: 'classroom',
    version: { id: brandString<ClassVersionId>('v1'), label: '1.0', changes: '' }, summary: summaryOf(), opensAt: null, locked: false, isNew: true,
    hasNewVersion: false, addedAt: null, folder: null, started: false, ...fields,
  }
}

function lessonOf(deployments: ClassDeploymentSummary[], fields: Partial<ClassLesson> = {}): ClassLesson {
  return {
    id: brandString<ClassLessonId>('l1'), title: 'AI 답, 믿어도 될까?', createdAt: '', updatedAt: '', forkedFrom: null, versions: [], deployments, ...fields,
  }
}

describe('schedule', () => {
  it('converts between school wall time and instants, including across a daylight saving change', () => {
    expect(zonedInstant('2026-12-03', '09:55', 'Asia/Seoul')).toBe(Date.parse(AT_P2))
    expect(zonedTime(Date.parse(AT_P2), 'Asia/Seoul')).toEqual({ date: '2026-12-03', time: '09:55' })
    const spring = zonedInstant('2026-03-08', '09:00', 'America/New_York')
    expect(zonedTime(spring, 'America/New_York')).toEqual({ date: '2026-03-08', time: '09:00' })
    expect(opensAtOf('2026-12-03', 2, SCHEDULE)).toBe(AT_P2)
    expect(readOpensAt(AT_P2, SCHEDULE)).toEqual({ date: '2026-12-03', time: '09:55', period: 2 })
    expect(readOpensAt('2026-12-03T01:00:00.000Z', SCHEDULE).period).toBeNull()
  })

  it('suggests the next period today, or the first period tomorrow', () => {
    expect(nextPeriod(NOW, SCHEDULE)).toEqual({ date: '2026-12-03', period: 1 })
    expect(nextPeriod(Date.parse('2026-12-03T00:30:00.000Z'), SCHEDULE)).toEqual({ date: '2026-12-03', period: 2 })
    expect(nextPeriod(Date.parse('2026-12-03T05:00:00.000Z'), SCHEDULE)).toEqual({ date: '2026-12-04', period: 1 })
  })

  it('writes dates in the screen language and shortens class lists that share a grade', () => {
    expect(formatDate('2026-12-03', 'ko', false)).toBe('12월 3일')
    expect(formatDate('2026-12-03', 'ko', true)).toBe('12월 3일 (목)')
    expect(joinClassNames(['2학년 3반', '2학년 4반'])).toBe('2학년 3반 · 4반')
    expect(joinClassNames(['2학년 3반', '3학년 1반'])).toBe('2학년 3반 · 3학년 1반')
    expect(joinClassNames(['3반', '4반'])).toBe('3반 · 4반')
    expect(joinClassNames(['2학년 3반'])).toBe('2학년 3반')
    expect(joinClassNames([])).toBe('')
  })

  it('writes open times and Remote failures', () => {
    expect(whenText(TEXT, AT_P2, SCHEDULE)).toBe('12월 3일 2교시')
    expect(whenText(TEXT, AT_P2, SCHEDULE, true)).toBe('12월 3일 (목) 2교시')
    expect(whenText(TEXT, '2026-12-03T01:00:00.000Z', SCHEDULE)).toBe('12월 3일 10:00')
    expect(classesText([C3, C4])).toBe('2학년 3반 · 4반')
    const failure = (details: unknown) => fail('literacy/classroom', details).error
    expect(failureText(TEXT, 'deploy.failed', failure({ copy: { en: 'Signed out.', ko: '로그아웃했어요.' } }))).toBe('배포하지 못했어요. 로그아웃했어요.')
    for (const details of [null, 'x', {}, { copy: null }, { copy: { en: 'a' } }, { copy: { en: 1, ko: 'b' } }, { copy: { en: 'a', ko: 2 } }]) {
      expect(failureText(TEXT, 'deploy.failed', failure(details))).toBe('배포하지 못했어요.')
    }
  })

  it('keeps every locale on the English keys', () => {
    expect(Object.keys(ko)).toEqual(Object.keys(en))
  })
})

describe('deploy control', () => {
  function remoteOf() {
    return {
      prepareDeploy: vi.fn<DeployRemote['prepareDeploy']>(async () => ok(planOf())),
      deployLesson: vi.fn<DeployRemote['deployLesson']>(async () => ok(deploymentOf())),
      updateDeployment: vi.fn<DeployRemote['updateDeployment']>(async () => ok(deploymentOf())),
    }
  }

  it('loads a plan, deploys, and keeps only the latest open', async () => {
    const remote = remoteOf()
    const changed = vi.fn()
    const control = createDeployControl(remote, changed)
    expect(await control.deploy({ lessonId: LESSON, classroomIds: [], opensAt: null, changes: '' })).toBeNull()
    expect(control.dialog.getSnapshot().kind).toBe('closed')
    control.open(LESSON)
    expect(control.dialog.getSnapshot()).toEqual({ kind: 'loading', opened: 1 })
    await waitFor(() => { expect(control.dialog.getSnapshot().kind).toBe('form') })
    expect(await control.deploy({ lessonId: LESSON, classroomIds: [C3.id], opensAt: AT_P2, changes: '' })).toBeNull()
    expect(control.dialog.getSnapshot()).toMatchObject({ kind: 'done', deployment: { code: 'K7Q-2MP' } })
    expect(changed).toHaveBeenCalledTimes(2)
    control.close()
    expect(control.dialog.getSnapshot()).toEqual({ kind: 'closed', opened: 1 })

    let release: (value: Awaited<ReturnType<DeployRemote['prepareDeploy']>>) => void = () => undefined
    remote.prepareDeploy.mockImplementationOnce(() => new Promise((done) => { release = done }))
    control.open(LESSON)
    control.close()
    release(ok(planOf()))
    await Promise.resolve()
    expect(control.dialog.getSnapshot().kind).toBe('closed')
    remote.prepareDeploy.mockImplementationOnce(() => new Promise((done) => { release = done }))
    control.open(LESSON)
    control.open(LESSON)
    release(ok(planOf({ name: 'stale' })))
    await waitFor(() => { expect(control.dialog.getSnapshot()).toMatchObject({ kind: 'form', opened: 4, plan: { name: 'AI 답, 믿어도 될까?' } }) })
  })

  it('reports load and deploy failures and reschedules a deployment', async () => {
    const remote = remoteOf()
    remote.prepareDeploy.mockResolvedValue(fail('literacy/lesson-not-found'))
    remote.deployLesson.mockResolvedValue(fail('literacy/deploy-blocked'))
    const changed = vi.fn()
    const control = createDeployControl(remote, changed)
    control.open(LESSON)
    await waitFor(() => { expect(control.dialog.getSnapshot()).toMatchObject({ kind: 'load-failed', error: { code: 'literacy/lesson-not-found' } }) })
    expect(await control.deploy({ lessonId: LESSON, classroomIds: [], opensAt: null, changes: '' })).toMatchObject({ code: 'literacy/deploy-blocked' })

    expect(await control.saveReschedule(null)).toBeNull()
    control.openReschedule(deploymentOf(), SCHEDULE)
    expect(control.reschedule.getSnapshot()).toMatchObject({ kind: 'open', opened: 1 })
    remote.updateDeployment.mockResolvedValueOnce(fail('literacy/classroom'))
    expect(await control.saveReschedule(AT_P2)).toMatchObject({ code: 'literacy/classroom' })
    expect(await control.saveReschedule(null)).toBeNull()
    expect(remote.updateDeployment).toHaveBeenLastCalledWith('dep-1', { opensAt: null })
    expect(control.reschedule.getSnapshot()).toEqual({ kind: 'closed', opened: 1 })
    expect(changed).toHaveBeenCalledOnce()
    control.openReschedule(deploymentOf(), SCHEDULE)
    control.closeReschedule()
    expect(control.reschedule.getSnapshot()).toEqual({ kind: 'closed', opened: 2 })
  })
})

describe('class source', () => {
  it('reads teacher classes or the student inbox, falls back to none, and drops stale reads', async () => {
    const remote = {
      teacherClasses: vi.fn<ClassRemote['teacherClasses']>(async () => ok({ lessons: [], classrooms: [], schedule: SCHEDULE })),
      studentInbox: vi.fn<ClassRemote['studentInbox']>(async () => ok({ items: [itemOf()], serverTime: '', schedule: SCHEDULE })),
      live: vi.fn<ClassRemote['live']>(),
    }
    const attached: { remote?: ClassRemote } = {}
    const warn = vi.fn()
    const source = createClassSource(() => attached.remote, warn)
    await source.refresh('student')
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'none' })
    attached.remote = remote
    await source.refresh(null)
    expect(source.snapshot.getSnapshot().kind).toBe('teacher')
    await source.refresh('student')
    expect(hasNewLesson(source.snapshot.getSnapshot())).toBe(true)
    remote.studentInbox.mockResolvedValueOnce(fail('literacy/classroom'))
    await source.refresh('student')
    remote.teacherClasses.mockResolvedValueOnce(fail('literacy/classroom'))
    await source.refresh('teacher')
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'none' })
    expect(warn).toHaveBeenCalledTimes(2)
    expect(hasNewLesson({ kind: 'none' })).toBe(false)

    const first = source.refresh('student')
    const second = source.refresh('teacher')
    await Promise.all([first, second])
    expect(source.snapshot.getSnapshot().kind).toBe('teacher')
    const third = source.refresh('teacher')
    const fourth = source.refresh('student')
    await Promise.all([third, fourth])
    expect(source.snapshot.getSnapshot().kind).toBe('student')
    remote.teacherClasses.mockResolvedValueOnce(fail('literacy/classroom'))
    const fifth = source.refresh('teacher')
    const sixth = source.refresh('student')
    await Promise.all([fifth, sixth])
    expect(source.snapshot.getSnapshot().kind).toBe('student')
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('reads joined and help counts once for each open class, skipping classes it cannot read', async () => {
    const live = deploymentOf({ id: brandString<DeploymentId>('live'), opensAt: null, classrooms: [C3] })
    const code = deploymentOf({ id: brandString<DeploymentId>('code'), opensAt: null, classrooms: [] })
    const student = (stage: number | null, openAlerts: ClassAlert[]): LiveStudent => ({
      studentId: brandString<ClassUserId>('s'), name: '', number: null, via: 'classroom', sessionId: null, stage, activityId: null,
      stageSince: null, lastSeenAt: null, openAlerts, submitted: false, aiPaused: false, studentPaused: false,
    })
    const viewOf = (students: LiveStudent[]): LiveView => ({
      deploymentId: live.id, versionLabel: '1.0', watch: 'conversation', students, stageCounts: [], alerts: [], alertCursor: null,
      state: { aiPaused: false, activityOverride: null, toolGrants: [] }, serverTime: '', nextPollMs: 1000,
    })
    const view = viewOf([student(1, [{ kind: 'help' }]), student(0, [{ kind: 'idle', minutes: 10 }]), student(null, [])])
    const liveRead = vi.fn<ClassRemote['live']>(async id => id === 'code' ? fail('literacy/classroom') : ok(view))
    const remote: ClassRemote = {
      teacherClasses: async () => ok({
        lessons: [{ folder: LESSON, lesson: lessonOf([live, code]) }], classrooms: [{ ...C3, studentCount: 27 }], schedule: SCHEDULE,
      }),
      studentInbox: vi.fn(),
      live: liveRead,
    }
    const warn = vi.fn()
    const source = createClassSource(() => remote, warn)
    await source.refresh('teacher')
    const snapshot = source.snapshot.getSnapshot()
    expect(snapshot.kind === 'teacher' ? [...snapshot.pulse] : null).toEqual([['live:c3', { joined: 2, help: 1 }]])
    expect(liveRead).toHaveBeenCalledWith('live', { classroomId: 'c3' })
    expect(liveRead).toHaveBeenCalledWith('code', {})
    expect(warn).toHaveBeenCalledWith('literacy/classroom')
    expect(pulseOf(viewOf([]))).toEqual({ joined: 0, help: 0 })
  })
})

describe('deploy dialog', () => {
  function dialogProps(
    state: Parameters<typeof store>[0],
    control: DeployDialogInjected['control'] = { deploy: vi.fn<DeployControl['deploy']>(async () => null), close: vi.fn() },
    copy = vi.fn(async () => undefined),
  ) {
    const props = {
      t: kt, useDeployDialog: hook(state), control, resolve, locale: () => 'ko', now: () => NOW, copy,
    } as DeployDialogProps
    return { props, control, copy }
  }

  it('shows loading and load failures and nothing when closed', () => {
    const closed = render(<DeployDialog {...dialogProps({ kind: 'closed', opened: 0 }).props} />)
    expect(closed.container.textContent).toBe('')
    render(<DeployDialog {...dialogProps({ kind: 'loading', opened: 1 }).props} />)
    expect(screen.getByText('배포를 준비하고 있어요.')).toBeTruthy()
    cleanup()
    render(<DeployDialog {...dialogProps({ kind: 'load-failed', opened: 1, error: fail('x', { copy: { en: 'a', ko: '반 서비스를 쓸 수 없어요.' } }).error }).props} />)
    expect(screen.getByRole('alert').textContent).toBe('배포를 준비하지 못했어요. 반 서비스를 쓸 수 없어요.')
  })

  it('picks classes and an open period, writes the first deployment, and deploys', async () => {
    const { props, control } = dialogProps({ kind: 'form', opened: 1, plan: planOf() })
    render(<DeployDialog {...props} />)
    expect(screen.getByText('AI 답, 믿어도 될까? · v1.0')).toBeTruthy()
    expect(screen.getByDisplayValue<HTMLInputElement>('첫 배포').readOnly).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '2학년 3반' }))
    fireEvent.click(screen.getByRole('button', { name: '2학년 4반' }))
    fireEvent.click(screen.getByRole('button', { name: '2학년 4반' }))
    expect(screen.getByRole('button', { name: '2학년 3반' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(screen.getByLabelText('교시'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('날짜'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '배포' }))
    await waitFor(() => { expect(control.deploy).toHaveBeenCalledWith({ lessonId: LESSON, classroomIds: [C3.id], opensAt: AT_P2, changes: '' }) })
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(control.close).toHaveBeenCalled()
  })

  it('locks deploying while gates report findings, takes changes for later versions, and shows deploy failures', async () => {
    const control = { deploy: vi.fn<DeployControl['deploy']>(async () => fail('literacy/deploy-request-invalid').error), close: vi.fn() }
    const blocked = planOf({
      firstDeploy: false,
      classrooms: [],
      block: { errors: 1, warnings: 1, reasons: [
        { gate: 'check', severity: 'warning', title: { en: 'Web search', ko: '활동 2가 웹 검색을 써요' }, detail: 'activities/02' },
        { gate: 'bundle', severity: 'error', title: { en: 'Files', ko: '수업 파일 검증' }, detail: null },
      ] },
    })
    const view = render(<DeployDialog {...dialogProps({ kind: 'form', opened: 1, plan: blocked }, control).props} />)
    expect(screen.getByText('경고 2개를 정리하면 배포할 수 있어요.')).toBeTruthy()
    expect(screen.getByText('활동 2가 웹 검색을 써요 · activities/02')).toBeTruthy()
    expect(screen.getByText('수업 파일 검증')).toBeTruthy()
    expect(screen.getByText('맡은 반이 없어요. 학생은 수업 코드로 수업을 추가할 수 있어요.')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '배포' }).disabled).toBe(true)
    view.unmount()
    render(<DeployDialog {...dialogProps({ kind: 'form', opened: 2, plan: planOf({ firstDeploy: false, version: '1.1' }) }, control).props} />)
    fireEvent.change(screen.getByPlaceholderText('이번 버전에서 무엇을 고쳤나요?'), { target: { value: ' 활동 2 고침 ' } })
    fireEvent.change(screen.getByLabelText('교시'), { target: { value: '0' } })
    expect(screen.getByLabelText<HTMLInputElement>('날짜').disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '배포' }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('배포하지 못했어요.') })
    expect(control.deploy).toHaveBeenCalledWith({ lessonId: LESSON, classroomIds: [], opensAt: null, changes: '활동 2 고침' })
  })

  it('shows the lesson code with the classes and open time, and copies the link and the code', async () => {
    const { props, copy, control } = dialogProps({ kind: 'done', opened: 1, plan: planOf(), deployment: deploymentOf() })
    const view = render(<DeployDialog {...props} />)
    expect(screen.getByText('K7Q-2MP')).toBeTruthy()
    expect(screen.getByText('2학년 3반 · 4반 · 12월 3일 2교시부터')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '링크 복사' }))
    await waitFor(() => { expect(copy).toHaveBeenCalledWith('https://www.moran.school/literacy/join?code=K7Q-2MP') })
    await waitFor(() => { expect(screen.getByRole('button', { name: '복사했어요' })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: '코드 복사' }))
    await waitFor(() => { expect(copy).toHaveBeenLastCalledWith('K7Q-2MP') })
    fireEvent.click(screen.getAllByRole('button', { name: '닫기' }).at(-1)!)
    expect(control.close).toHaveBeenCalled()
    view.unmount()
    render(<DeployDialog {...dialogProps({ kind: 'done', opened: 1, plan: planOf(), deployment: deploymentOf({ classrooms: [], opensAt: null }) }).props} />)
    expect(screen.getByText('수업 코드로만 · 지금부터')).toBeTruthy()
  })
})

describe('reschedule dialog', () => {
  it('starts from the current open time', () => {
    expect(initialWhen(deploymentOf({ opensAt: null }), SCHEDULE, NOW)).toEqual({ date: '2026-12-03', period: 0 })
    expect(initialWhen(deploymentOf(), SCHEDULE, NOW)).toEqual({ date: '2026-12-03', period: 2 })
    expect(initialWhen(deploymentOf({ opensAt: '2026-12-05T01:00:00.000Z' }), SCHEDULE, NOW)).toEqual({ date: '2026-12-03', period: 1 })
    expect(opensAtOfValue({ date: '2026-12-03', period: 0 }, SCHEDULE)).toBeNull()
  })

  it('saves a new open time, shows failures, and cancels', async () => {
    const control = { saveReschedule: vi.fn(async () => fail('x').error), closeReschedule: vi.fn() }
    const props = (state: unknown) => ({ t: kt, useReschedule: hook(state), control, resolve, locale: () => 'ko', now: () => NOW }) as RescheduleDialogProps
    const closed = render(<RescheduleDialog {...props({ kind: 'closed', opened: 0 })} />)
    expect(closed.container.textContent).toBe('')
    render(<RescheduleDialog {...props({ kind: 'open', opened: 1, deployment: deploymentOf(), schedule: SCHEDULE })} />)
    fireEvent.change(screen.getByLabelText('날짜'), { target: { value: '2026-12-04' } })
    fireEvent.click(screen.getByRole('button', { name: '바꾸기' }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('여는 때를 바꾸지 못했어요.') })
    expect(control.saveReschedule).toHaveBeenCalledWith('2026-12-04T00:55:00.000Z')
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(control.closeReschedule).toHaveBeenCalled()
  })

  it('renders the period field on its own', () => {
    const change = vi.fn<(value: WhenValue) => void>()
    render(<WhenField value={{ date: '2026-12-03', period: 1 }} onChange={change} schedule={SCHEDULE} t={kt} />)
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['바로', '1교시', '2교시', '3교시'])
  })
})

describe('teacher hub parts', () => {
  const classes = (lessons: TeacherClasses['lessons']): TeacherClasses => ({ lessons, classrooms: [{ ...C3, studentCount: 27 }], schedule: SCHEDULE })

  it('splits open deployments into live class cards and keeps the latest deployment per lesson folder', () => {
    const open = deploymentOf({ id: brandString<DeploymentId>('open'), opensAt: null, createdAt: '2026-12-01T00:00:00.000Z' })
    const scheduled = deploymentOf({ id: brandString<DeploymentId>('later'), createdAt: '2026-12-02T00:00:00.000Z' })
    const closed = deploymentOf({ id: brandString<DeploymentId>('closed'), opensAt: null, closedAt: '2026-12-02T00:00:00.000Z', createdAt: '2026-12-03T00:00:00.000Z' })
    const code = deploymentOf({ id: brandString<DeploymentId>('code'), classrooms: [], opensAt: '2026-12-01T00:00:00.000Z' })
    const view = teacherHubView(classes([
      { folder: LESSON, lesson: lessonOf([open, scheduled, closed]) },
      { folder: null, lesson: lessonOf([code], { title: '코드 수업' }) },
      { folder: brandString<LessonId>('empty'), lesson: lessonOf([]) },
    ]), NOW)
    expect(view.live.map(entry => [entry.key, entry.classroom?.id ?? null, entry.total])).toEqual([['open:c3', 'c3', 27], ['open:c4', 'c4', null], ['code:', null, null]])
    expect([...view.byFolder.entries()].map(([folder, deployment]) => [folder, deployment.id])).toEqual([[LESSON, 'later']])
  })

  it('draws live class cards that open the live view', () => {
    const openLive = vi.fn<NonNullable<TeacherClassActions['openLive']>>()
    const view = teacherHubView(classes([
      { folder: LESSON, lesson: lessonOf([deploymentOf({ opensAt: '2026-12-02T00:55:00.000Z', classrooms: [C3] })]) },
      { folder: null, lesson: lessonOf([deploymentOf({ id: brandString<DeploymentId>('code'), classrooms: [], opensAt: null })], { title: '코드 수업' }) },
    ]), NOW)
    const cards = (pulse: ReadonlyMap<string, { joined: number; help: number }>) => (
      <LiveClassCards entries={view.live} pulse={pulse} schedule={SCHEDULE} text={TEXT} t={ht} actions={{ openLive }} />
    )
    const first = render(cards(new Map()))
    expect(screen.getByText('2학년 3반 · AI 답, 믿어도 될까?')).toBeTruthy()
    expect(screen.getByText('2교시')).toBeTruthy()
    expect(screen.getByText('–/27명 참여')).toBeTruthy()
    expect(screen.getByText('코드 수업')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: '실시간 보기' })[0]!)
    expect(openLive).toHaveBeenCalledWith('dep-1', C3)
    first.unmount()
    const counted = render(cards(new Map([[view.live[0]!.key, { joined: 24, help: 2 }], [view.live[1]!.key, { joined: 3, help: 0 }]])))
    expect(screen.getByText('24/27명 참여')).toBeTruthy()
    expect(screen.getAllByText(/^도움 요청/u).map(node => node.textContent)).toEqual(['도움 요청 2'])
    counted.unmount()
    render(<LiveClassCards pulse={new Map()} entries={teacherHubView(classes([{ folder: null, lesson: lessonOf([deploymentOf({ opensAt: '2026-12-02T01:00:00.000Z' })]) }]), NOW).live} schedule={SCHEDULE} text={TEXT} t={ht} actions={{}} />)
    expect((screen.getAllByRole('button', { name: '실시간 보기' })[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows when a scheduled lesson opens and lets the teacher change it', () => {
    const reschedule = vi.fn()
    const scheduled = deploymentOf()
    const first = render(<DeploymentFoot deployment={scheduled} schedule={SCHEDULE} now={NOW} text={TEXT} actions={{ reschedule }} />)
    expect(screen.getByText('2학년 3반 · 4반 · 12월 3일 2교시에 열려요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '여는 때 바꾸기' }))
    expect(reschedule).toHaveBeenCalledWith(scheduled)
    first.unmount()
    const second = render(<DeploymentFoot deployment={scheduled} schedule={SCHEDULE} now={NOW} text={TEXT} actions={{}} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '여는 때 바꾸기' }).disabled).toBe(true)
    second.unmount()
    const codeOnly = deploymentOf({ opensAt: null, classrooms: [] })
    render(<DeploymentFoot deployment={codeOnly} schedule={SCHEDULE} now={NOW} text={TEXT} actions={{}} />)
    expect(screen.getByText('수업 코드로만')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('receive control', () => {
  function hostOf() {
    const remote = {
      openReceivedLesson: vi.fn<ReceiveRemote['openReceivedLesson']>(async () => ok({ sessionId: brandString<SessionId>('s-1'), lessonId: LESSON })),
      addLesson: vi.fn<ReceiveRemote['addLesson']>(async () => ok(itemOf({ isNew: false }))),
      redeemCode: vi.fn<ReceiveRemote['redeemCode']>(async () => ok(itemOf({ via: 'code' }))),
    }
    return { remote, openSession: vi.fn(), changed: vi.fn() }
  }

  it('reviews, redeems a code into the confirm dialog, and adds or opens lessons', async () => {
    const host = hostOf()
    const control = createReceiveControl(host)
    expect(await control.redeem('K7Q2MP')).toBeNull()
    expect(host.remote.redeemCode).not.toHaveBeenCalled()
    control.enterCode(SCHEDULE)
    expect(control.state.getSnapshot()).toEqual({ kind: 'code', opened: 1, schedule: SCHEDULE })
    host.remote.redeemCode.mockResolvedValueOnce(fail('literacy/classroom'))
    expect(await control.redeem('K7Q2MP')).toMatchObject({ code: 'literacy/classroom' })
    expect(await control.redeem('K7Q2MP')).toBeNull()
    expect(control.state.getSnapshot()).toMatchObject({ kind: 'confirm', opened: 2, item: { via: 'code' } })

    const locked = itemOf({ locked: true, opensAt: AT_P2 })
    host.remote.addLesson.mockResolvedValueOnce(fail('literacy/classroom'))
    expect(await control.add(locked)).toMatchObject({ code: 'literacy/classroom' })
    expect(await control.add(locked)).toBeNull()
    expect(control.state.getSnapshot().kind).toBe('closed')
    expect(host.openSession).not.toHaveBeenCalled()

    control.review(itemOf(), SCHEDULE)
    host.remote.openReceivedLesson.mockResolvedValueOnce(fail('literacy/receive-unavailable'))
    expect(await control.add(itemOf())).toMatchObject({ code: 'literacy/receive-unavailable' })
    expect(control.state.getSnapshot().kind).toBe('confirm')
    expect(await control.add(itemOf())).toBeNull()
    expect(host.openSession).toHaveBeenCalledWith('s-1')
    expect(control.state.getSnapshot().kind).toBe('closed')

    host.remote.openReceivedLesson.mockResolvedValueOnce(fail('literacy/classroom'))
    await control.start(brandString<DeploymentId>('dep-1'))
    expect(control.state.getSnapshot()).toMatchObject({ kind: 'failed', error: { code: 'literacy/classroom' } })
    await control.start(brandString<DeploymentId>('dep-1'))
    expect(host.openSession).toHaveBeenCalledTimes(2)
    control.close()
    expect(control.state.getSnapshot().kind).toBe('closed')
  })
})

describe('receive dialog', () => {
  function receiveProps(
    state: unknown,
    control: ReceiveDialogInjected['control'] = { add: vi.fn<ReceiveControl['add']>(async () => null), redeem: vi.fn<ReceiveControl['redeem']>(async () => null), close: vi.fn() },
  ) {
    return { props: { t: kt, useReceive: hook(state), control, resolve, locale: () => 'ko' } as ReceiveDialogProps, control }
  }

  it('lists what AI does and does not do, merging file reading and writing, and keeps unknown keys', () => {
    expect(aiLines(summaryOf(), kt)).toEqual([
      { kind: 'yes', text: '수업 폴더 안 파일 읽기 · 만들기' },
      { kind: 'yes', text: '미리보기' },
      { kind: 'no', text: '웹 검색' },
      { kind: 'no', text: '명령 실행' },
      { kind: 'no', text: '정답 바로 주기', sub: '힌트부터 줘요' },
    ])
    expect(aiLines({ aiDoes: ['read-files', 'mystery'], aiDoesNot: ['write-files'] }, kt)).toEqual([
      { kind: 'yes', text: '수업 폴더 안 파일 읽기' },
      { kind: 'yes', text: 'mystery' },
      { kind: 'no', text: '수업 폴더 안 파일 만들기' },
    ])
  })

  it('states exactly what the teacher sees for each watch scope, always with stages and alerts', () => {
    expect(watchLines('conversation', kt).map(line => line.text)).toEqual(['이 수업의 대화 전체', '내가 낸 묶음', '단계와 알림'])
    expect(watchLines('milestones', kt).map(line => line.text)).toEqual(['예측 · 승인 · 검증 같은 순간', '내가 낸 묶음', '단계와 알림'])
    expect(watchLines('submissions', kt).map(line => line.text)).toEqual(['내가 낸 묶음', '단계와 알림'])
    expect(modelLabel('deep')).toBe('Deep')
  })

  it('confirms a lesson with its teacher, target, sessions, domains, scope and locked model', async () => {
    const { props, control } = receiveProps({ kind: 'confirm', opened: 1, item: itemOf(), schedule: SCHEDULE })
    render(<ReceiveDialog {...props} />)
    for (const text of ['AI 답, 믿어도 될까?', '김하늘 선생님', '2학년 · 정보', '2차시', 'AI 살펴보기', 'AI와 만들기', '이 수업에서 AI는', '선생님이 보는 것', '모델', 'Deep', '힌트부터 줘요']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0)
    }
    fireEvent.click(screen.getByRole('button', { name: '수업 추가' }))
    await waitFor(() => { expect(control.add).toHaveBeenCalledWith(itemOf()) })
    fireEvent.click(screen.getByRole('button', { name: '나중에' }))
    expect(control.close).toHaveBeenCalled()
  })

  it('shows when a locked lesson opens, hides missing details, and shows add failures', async () => {
    const control = { add: vi.fn<ReceiveControl['add']>(async () => fail('x', { copy: { en: 'a', ko: '아직 열리지 않았어요.' } }).error), redeem: vi.fn<ReceiveControl['redeem']>(), close: vi.fn() }
    const item = itemOf({ locked: true, opensAt: AT_P2, summary: summaryOf({ grade: null, periods: null, model: null }) })
    render(<ReceiveDialog {...receiveProps({ kind: 'confirm', opened: 1, item, schedule: SCHEDULE }, control).props} />)
    expect(screen.getByText('12월 3일 2교시에 열려요. 지금 추가해 두면 열릴 때 바로 시작할 수 있어요.')).toBeTruthy()
    expect(screen.queryByText('모델')).toBeNull()
    expect(screen.queryByText('2차시')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '수업 추가' }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('수업을 추가하지 못했어요. 아직 열리지 않았어요.') })
  })

  it('takes a six-character lesson code, ignoring hyphens and spaces', async () => {
    const control = { add: vi.fn<ReceiveControl['add']>(), redeem: vi.fn<ReceiveControl['redeem']>(async () => fail('literacy/classroom').error), close: vi.fn() }
    const closed = render(<ReceiveDialog {...receiveProps({ kind: 'closed', opened: 0 }, control).props} />)
    expect(closed.container.textContent).toBe('')
    render(<ReceiveDialog {...receiveProps({ kind: 'code', opened: 1, schedule: SCHEDULE }, control).props} />)
    const input = screen.getByPlaceholderText('K7Q-2MP') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'k7q' } })
    expect(input.value).toBe('K7Q')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '다음' }).disabled).toBe(true)
    fireEvent.submit(input.closest('form')!)
    expect(control.redeem).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'k7q-2mp' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('그 코드의 수업을 찾지 못했어요.') })
    expect(control.redeem).toHaveBeenCalledWith('K7Q-2MP')
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    await waitFor(() => { expect(control.redeem).toHaveBeenCalledTimes(2) })
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(control.close).toHaveBeenCalled()
  })

  it('tells the student when a lesson could not be opened', () => {
    const { props, control } = receiveProps({ kind: 'failed', opened: 1, error: fail('literacy/receive-unavailable').error })
    render(<ReceiveDialog {...props} />)
    expect(screen.getByRole('alert').textContent).toBe('수업을 열지 못했어요.')
    fireEvent.click(screen.getAllByRole('button', { name: '닫기' }).at(-1)!)
    expect(control.close).toHaveBeenCalled()
  })
})

describe('today cards', () => {
  const inbox = (items: ReceivedLesson[]): StudentInbox => ({ items, serverTime: '', schedule: SCHEDULE })

  it('lists received lessons not yet started, with new, start, and locked states', () => {
    const review = vi.fn()
    const start = vi.fn()
    const items = [
      itemOf(),
      itemOf({ deploymentId: brandString<DeploymentId>('added'), lessonTitle: '추가한 수업', isNew: false, hasNewVersion: true, summary: summaryOf({ grade: null, periods: null }) }),
      itemOf({ deploymentId: brandString<DeploymentId>('locked'), lessonTitle: '열리기 전 수업', isNew: false, locked: true, opensAt: AT_P2 }),
      itemOf({ deploymentId: brandString<DeploymentId>('locked-now'), lessonTitle: '여는 때 없는 수업', isNew: false, locked: true }),
      itemOf({ deploymentId: brandString<DeploymentId>('started'), lessonTitle: '시작한 수업', started: true }),
    ]
    expect(todayItems(inbox(items)).map(item => item.deploymentId)).toEqual(['dep-1', 'added', 'locked', 'locked-now'])
    render(<TodayCards inbox={inbox(items)} text={TEXT} t={ht} actions={{ review, start }} />)
    expect(screen.getByText('새 수업')).toBeTruthy()
    expect(screen.getByText('새 버전')).toBeTruthy()
    expect(screen.getByText('12월 3일 2교시에 열려요')).toBeTruthy()
    expect(screen.queryByText('시작한 수업')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '살펴보기' }))
    expect(review).toHaveBeenCalledWith(items[0])
    fireEvent.click(screen.getByRole('button', { name: '시작' }))
    expect(start).toHaveBeenCalledWith('added')
  })

  it('locks the buttons without actions', () => {
    render(<TodayCards inbox={inbox([itemOf(), itemOf({ deploymentId: brandString<DeploymentId>('added'), isNew: false })])} text={TEXT} t={ht} actions={{}} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '살펴보기' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '시작' }).disabled).toBe(true)
  })

  it('shows lessons handed in today once nothing is left to do', () => {
    const now = new Date('2026-12-02T09:00:00')
    const started = itemOf({ deploymentId: brandString<DeploymentId>('started'), lessonTitle: '낸 수업', isNew: false, started: true })
    const other = itemOf({ deploymentId: brandString<DeploymentId>('other'), lessonTitle: '어제 낸 수업', isNew: false, started: true })
    const submitted = [
      { deploymentId: started.deploymentId, submittedAt: new Date('2026-12-02T08:00:00').toISOString() },
      { deploymentId: other.deploymentId, submittedAt: new Date('2026-12-01T08:00:00').toISOString() },
      { deploymentId: brandString<DeploymentId>('dep-1'), submittedAt: new Date('2026-12-02T08:00:00').toISOString() },
    ]
    expect(doneTodayItems(inbox([itemOf(), started, other]), submitted, now).map(item => item.deploymentId)).toEqual(['started'])
    render(<DoneCards items={[started]} text={TEXT} t={ht} />)
    expect(screen.getByText('낸 수업')).toBeTruthy()
    expect(screen.getByText('냈어요')).toBeTruthy()
    cleanup()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    onTestFinished(() => { vi.useRealTimers() })
    const growth = { domains: { d1: { score: 0, added: 5 }, d2: { score: 0, added: 0 }, d3: { score: 0, added: 0 }, d4: { score: 0, added: 0 } }, added: ['d1'] as const, submitted }
    const hub = (fields: { inbox: StudentInbox | null; growth: typeof growth | null }) =>
      render(<StudentHub data={{ lessons: [], feedback: [], ...fields }} actions={{}} classText={TEXT} t={ht} />)
    hub({ inbox: inbox([started, other]), growth })
    expect(screen.getByText('오늘 한 수업')).toBeTruthy()
    expect(screen.getByText('냈어요')).toBeTruthy()
    cleanup()
    hub({ inbox: inbox([itemOf(), started]), growth })
    expect(screen.getByText('오늘 할 수업')).toBeTruthy()
    expect(screen.queryByText('냈어요')).toBeNull()
    cleanup()
    hub({ inbox: inbox([started]), growth: null })
    expect(screen.getByText('오늘 할 수업이 없어요.')).toBeTruthy()
    cleanup()
    hub({ inbox: null, growth })
    expect(screen.getByText('오늘 할 수업이 없어요.')).toBeTruthy()
  })

  it('marks the rail icon while a received lesson is new', () => {
    type IconProps = Parameters<typeof LiteracyPanelIcon>[0]
    const icon = (hub: ClassHub) => render(<LiteracyPanelIcon {...({ size: 18, useClasses: hook(hub) } as IconProps)} />)
    expect(icon({ kind: 'student', inbox: inbox([itemOf()]) }).container.querySelector('i')).not.toBeNull()
    cleanup()
    expect(icon({ kind: 'student', inbox: inbox([itemOf({ isNew: false })]) }).container.querySelector('i')).toBeNull()
  })
})

describe('mountDeploy', () => {
  async function bench() {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const deploy = {
      prepareDeploy: vi.fn(async () => ok(planOf())),
      deployLesson: vi.fn(async () => ok(deploymentOf())),
      teacherClasses: vi.fn<ClassRemote['teacherClasses']>(async () => ok({ lessons: [], classrooms: [], schedule: SCHEDULE })),
      studentInbox: vi.fn(async () => ok({ items: [itemOf()], serverTime: '', schedule: SCHEDULE })),
      openReceivedLesson: vi.fn(async () => ok({ sessionId: 's-1', lessonId: LESSON })),
    }
    const classroom = {
      updateDeployment: vi.fn(async () => ok(deploymentOf())),
      addLesson: vi.fn(async () => ok(itemOf())),
      redeemCode: vi.fn(async () => ok(itemOf())),
      live: vi.fn(async () => fail('literacy/classroom')),
    }
    new TestRemote(ctx, { literacyDeploy: deploy, literacyClassroom: classroom })
    const uiWorkspace = { openSession: vi.fn() }
    ctx.provide('uiWorkspace', uiWorkspace)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'shell.overlay': { kind: 'list', scope: 'root' } } } as never, () => null)
    const refresh = vi.fn()
    let contributions: ReturnType<typeof mountDeploy> | undefined
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { contributions = mountDeploy(scope, { refresh }) } })
    await fiber.await()
    return { ctx, fiber, slots, deploy, classroom, uiWorkspace, refresh, contributions: contributions! }
  }

  it('registers the dialogs, drives them from hub actions, and withdraws them on dispose', async () => {
    const b = await bench()
    const { contributions: c } = b
    await vi.waitFor(() => { expect(b.slots.entries('shell.overlay')).toHaveLength(3) })
    expect(b.slots.entries('shell.overlay').map(entry => entry.options.id)).toEqual(['moran-literacy.deploy', 'moran-literacy.reschedule', 'moran-literacy.receive'])
    expect(c.opener()).toBeDefined()
    expect(b.refresh).toHaveBeenCalled()
    type Injected = { readonly hooks: Readonly<Record<string, { getSnapshot(): { kind: string } }>> }
    const injected = (index: number): Injected => injectedOf<Injected>(b.slots.entries('shell.overlay')[index])

    c.opener()!.open(LESSON)
    await vi.waitFor(() => { expect(injected(0).hooks.deployDialog!.getSnapshot().kind).toBe('form') })
    c.open(LESSON)
    await vi.waitFor(() => { expect(injected(0).hooks.deployDialog!.getSnapshot().kind).toBe('form') })
    expect(b.deploy.prepareDeploy).toHaveBeenCalledWith(LESSON)
    const deployControl = injectedOf<DeployDialogInjected>(b.slots.entries('shell.overlay')[0]).control
    expect(await deployControl.deploy({ lessonId: LESSON, classroomIds: [], opensAt: null, changes: '' })).toBeNull()
    expect(b.deploy.deployLesson).toHaveBeenCalledOnce()
    const deployInjected = injectedOf<DeployDialogInjected>(b.slots.entries('shell.overlay')[0])
    expect(deployInjected.locale()).toBe('en')
    expect(deployInjected.now()).toBeGreaterThan(0)
    expect(deployInjected.resolve({ en: 'Hi', ko: '안녕' })).toBe('Hi')
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await deployInjected.copy('K7Q-2MP')
    expect(writeText).toHaveBeenCalledWith('K7Q-2MP')
    expect(c.text().t('deploy.title')).toBe('Deploy to classes')

    // 교시 표를 읽기 전에는 교시가 필요한 창을 열지 않는다.
    c.teacher.reschedule!(deploymentOf())
    c.student.review!(itemOf())
    c.student.enterCode()
    expect(injected(1).hooks.reschedule!.getSnapshot().kind).toBe('closed')
    expect(injected(2).hooks.receive!.getSnapshot().kind).toBe('closed')
    await c.source.refresh('student')
    c.student.enterCode()
    expect(injected(2).hooks.receive!.getSnapshot().kind).toBe('code')
    c.student.review!(itemOf())
    expect(injected(2).hooks.receive!.getSnapshot().kind).toBe('confirm')
    c.teacher.reschedule!(deploymentOf())
    expect(injected(1).hooks.reschedule!.getSnapshot().kind).toBe('open')
    expect(await injectedOf<RescheduleDialogInjected>(b.slots.entries('shell.overlay')[1]).control.saveReschedule(null)).toBeNull()
    expect(b.classroom.updateDeployment).toHaveBeenCalledOnce()
    const receiveControl = injectedOf<ReceiveDialogInjected>(b.slots.entries('shell.overlay')[2]).control
    expect(await receiveControl.add(itemOf({ locked: true }))).toBeNull()
    expect(b.classroom.addLesson).toHaveBeenCalledOnce()
    c.student.enterCode()
    expect(await receiveControl.redeem('K7Q2MP')).toBeNull()
    expect(b.classroom.redeemCode).toHaveBeenCalledWith('K7Q2MP')
    b.deploy.teacherClasses.mockResolvedValueOnce(fail('literacy/classroom'))
    await c.source.refresh('teacher')
    expect(c.source.snapshot.getSnapshot().kind).toBe('none')
    await c.source.refresh('teacher')
    c.student.start!(brandString<DeploymentId>('dep-1'))
    await vi.waitFor(() => { expect(b.uiWorkspace.openSession).toHaveBeenCalledWith('s-1') })

    // 실시간 보기 진입은 있을 때만 부른다.
    c.teacher.openLive!(brandString<DeploymentId>('dep-1'), C3)
    const open = vi.fn()
    b.ctx.provide('literacyLive', { open })
    c.teacher.openLive!(brandString<DeploymentId>('dep-1'), C3)
    c.teacher.openLive!(brandString<DeploymentId>('dep-1'), null)
    expect(open.mock.calls).toEqual([[{ deploymentId: 'dep-1', classroomId: 'c3' }], [{ deploymentId: 'dep-1' }]])

    // 허브 반 데이터: 열린 배포의 반마다 반 서비스 실시간 보기를 한 번 읽는다.
    const opened = {
      lessons: [{ folder: LESSON, lesson: lessonOf([deploymentOf({ opensAt: null })]) }], classrooms: [], schedule: SCHEDULE,
    }
    b.deploy.teacherClasses.mockResolvedValueOnce(ok(opened))
    await c.source.refresh('teacher')
    expect(b.classroom.live).toHaveBeenCalledWith('dep-1', { classroomId: 'c3' })
    await b.fiber.dispose()
    expect(b.slots.entries('shell.overlay')).toHaveLength(0)
    expect(c.opener()).toBeUndefined()
    c.open(LESSON)
    expect(b.deploy.prepareDeploy).toHaveBeenCalledTimes(2)
    await c.source.refresh('student')
  })
})

describe('hub pages with class data', () => {
  const TEACHER = { role: 'teacher' as const, roleSource: 'account' as const, name: '김하늘', username: 'kim', organization: '모란중학교' }
  const lessonRow = { id: LESSON, name: 'AI 답, 믿어도 될까?', grade: '2학년', subject: '정보', sessions: 2, version: '1.0', author: '김하늘 선생님', domains: ['d1' as const], status: 'ready' as const, errors: 0, warnings: 0 }

  function page(role: 'teacher' | 'student', classes: ClassHub, actions: LiteracyHubActions = {}) {
    const hub: HubSnapshot = { kind: 'ready', account: { ...TEACHER, role }, listing: { role, root: '/r', lessons: [lessonRow] } }
    const props = {
      t: ht, actions, onRetry: vi.fn(), useHub: hook(hub), useClasses: hook(classes), useGrowth: hook(null), classText: () => TEXT,
      useReview: hook({ kind: 'none' }), reviewText: () => (key: string) => key,
    } as LiteracyPageProps
    return render(<LiteracyPage {...props} />)
  }

  it('fills the teacher live section and the scheduled lesson foot', () => {
    const live = deploymentOf({ id: brandString<DeploymentId>('live'), opensAt: null, classrooms: [C3] })
    const later = deploymentOf({ id: brandString<DeploymentId>('later'), opensAt: '2099-12-03T00:55:00.000Z', createdAt: '2026-12-02T00:00:00.000Z' })
    page('teacher', { kind: 'teacher', classes: { lessons: [{ folder: LESSON, lesson: lessonOf([live, later]) }], classrooms: [{ ...C3, studentCount: 27 }], schedule: SCHEDULE }, pulse: new Map([['live:c3', { joined: 24, help: 2 }]]) })
    expect(screen.getByText('2학년 3반 · AI 답, 믿어도 될까?')).toBeTruthy()
    expect(screen.getByText('24/27명 참여')).toBeTruthy()
    // 검토할 것의 도움 요청 칸은 열린 반의 도움 요청 합계다.
    expect(screen.getByText('도움 요청 2')).toBeTruthy()
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)
    expect(screen.queryByText('지금 열린 수업이 없어요.')).toBeNull()
    expect(screen.getByText(/에 열려요$/u)).toBeTruthy()
    cleanup()
    page('teacher', { kind: 'none' })
    expect(screen.getByText('지금 열린 수업이 없어요.')).toBeTruthy()
  })

  it('reads the account role for class data', () => {
    expect(hubRole({ kind: 'loading' })).toBeNull()
    expect(hubRole({ kind: 'ready', account: { ...TEACHER, role: 'student' }, listing: { role: 'student', root: '/r', lessons: [] } })).toBe('student')
  })

  it('fills the student today section from the inbox', () => {
    page('student', { kind: 'student', inbox: { items: [itemOf()], serverTime: '', schedule: SCHEDULE } })
    expect(screen.getByText('새 수업')).toBeTruthy()
    expect(screen.queryByText('오늘 할 수업이 없어요.')).toBeNull()
    cleanup()
    page('student', { kind: 'none' })
    expect(screen.getByText('오늘 할 수업이 없어요.')).toBeTruthy()
  })
})
