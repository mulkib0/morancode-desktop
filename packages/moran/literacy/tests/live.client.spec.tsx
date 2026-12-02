// @vitest-environment jsdom
/**
 * 실시간 보기(`src/client/live/`): 순수 규칙, 폴링 데이터(창이 숨으면 멈춤 · 커서 이어 받기), 반 전체 화면 · 학생 판 · 힌트 · 반 전체 적용 창,
 * 학생 '선생님 힌트' 카드, 토스트, 붙이기(진입 서비스 · 등록 · 해제).
 */

import { Context } from '@deepseek-ai/cordis'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { useSyncExternalStore, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { ApplyDialog } from '../src/client/live/ApplyDialog.tsx'
import { HINT_CARD_NODE, HintCard, hintCardDefinition, HintCardNode } from '../src/client/live/HintCard.tsx'
import { LiveIcon } from '../src/client/live/icons.tsx'
import { LivePage, type LivePageInjected, type LivePageProps } from '../src/client/live/LivePage.tsx'
import { createLiveToast, LiveToast } from '../src/client/live/LiveToast.tsx'
import { en, ko, NS } from '../src/client/live/locales.ts'
import {
  activityOf, alertText, clockOf, currentPeriod, filterCounts, filterKey, gotoKey, grantableTools, hasApplied, LIVE_FILTERS, matchesFilter,
  milestoneText,
  mergeById, minutesBetween, openDeployments, pickDeployment, say, stageName, stageSummary, stageTotal, studentLine, studentPauseOf,
  suggestedActivity, type LiveT,
} from '../src/client/live/model.ts'
import { CONVERSATION_PAGE } from '../src/client/live/ConversationDialog.tsx'
import { createLiveSchedule, failureText, LIVE_PANEL_ID, mountLive, type LiveNavigator } from '../src/client/live/mount.ts'
import { createLiveSource, documentVisibility, type LiveRemote, type LiveSnapshot } from '../src/client/live/source.ts'
import { StudentPanel, whereText } from '../src/client/live/StudentPanel.tsx'
import type {
  ClassAlert, ClassLesson, ClassLessonSummary, ClassMessage, ClassMilestone, ClassState, DeploySchedule, LiveStudent, LiveView,
  SessionMessages,
} from '../src/types.ts'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const t: LiveT = (key, params) => ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))
const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code = 'literacy/classroom', details: object = { code: 'server_error', copy: { ko: '서버 오류예요.', en: 'Server error.' } }) =>
  ({ ok: false as const, error: new RemoteError(code as never, 'x', details as never) })

const SUMMARY: ClassLessonSummary = {
  title: 'AI 답, 믿어도 될까?',
  grade: '중2',
  subject: '정보',
  periods: 2,
  domains: ['d1'],
  activities: [
    { id: '01-예측-먼저', title: '예측 먼저', kind: 'predict-first', domains: ['d1'] },
    { id: '02-질문-다듬기', title: '질문 다듬기', kind: 'refine-question', domains: ['d2'] },
    { id: '03-AI-답-검증', title: 'AI 답 검증', kind: 'verify-answer', domains: ['d1'] },
    { id: '04-돌아보기', title: '돌아보기', kind: 'reflect', domains: ['d1'] },
  ],
  stages: [{ id: 'a', title: '예측하기' }, { id: 'b', title: '시도하기' }, { id: 'c', title: '설명하기' }, { id: 'd', title: '돌아보기' }],
  watch: 'conversation',
  alerts: {} as never,
  aiDoes: [],
  aiDoesNot: [],
  model: null,
  tools: ['read-files', 'write-files', 'preview'],
  sandbox: 'read-only',
  rubric: [],
}

const DEPLOYMENT = {
  id: 'dep-1' as never,
  versionId: 'v1' as never,
  versionLabel: '1.0',
  classrooms: [{ id: 'c3' as never, name: '2학년 3반' }, { id: 'c4' as never, name: '2학년 4반' }],
  code: 'K7Q-2MP',
  joinUrl: '',
  opensAt: null,
  closedAt: null,
  createdAt: '2026-12-01T01:00:00.000Z',
}

function lessonOf(fields: Partial<ClassLesson> = {}): ClassLesson {
  return {
    id: 'l1' as never,
    title: SUMMARY.title,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    forkedFrom: null,
    versions: [{ id: 'v1' as never, lessonId: 'l1' as never, label: '1.0', changes: '', status: 'ready', createdAt: '', readyAt: '', summary: SUMMARY, totalBytes: 1 }],
    deployments: [DEPLOYMENT],
    ...fields,
  }
}

const NOW = '2026-12-01T01:30:00.000Z'

function studentOf(number: number | null, name: string, stage: number | null, fields: Partial<LiveStudent> = {}): LiveStudent {
  const activity = stage === null ? null : SUMMARY.activities[stage]?.id ?? null
  return {
    studentId: `u${String(number)}` as never,
    name,
    number,
    via: 'classroom',
    sessionId: stage === null ? null : `s${String(number)}` as never,
    stage,
    activityId: activity,
    stageSince: stage === null ? null : '2026-12-01T01:16:00.000Z',
    lastSeenAt: stage === null ? null : '2026-12-01T01:29:00.000Z',
    openAlerts: [],
    submitted: false,
    aiPaused: false,
    studentPaused: false,
    ...fields,
  }
}

const STATE: ClassState = { aiPaused: false, activityOverride: null, toolGrants: [] }

function viewOf(students: LiveStudent[], fields: Partial<LiveView> = {}): LiveView {
  const stages = new Map<number | null, number>()
  for (const student of students) stages.set(student.stage, (stages.get(student.stage) ?? 0) + 1)
  return {
    deploymentId: DEPLOYMENT.id,
    versionLabel: '1.0',
    watch: 'conversation',
    students,
    stageCounts: [...stages].map(([stage, count]) => ({ stage, count })),
    alerts: [],
    alertCursor: 'a1' as never,
    state: STATE,
    serverTime: NOW,
    nextPollMs: 3000,
    ...fields,
  }
}

const ROSTER = (): LiveStudent[] => [
  studentOf(1, '강서윤', 1),
  studentOf(7, '송예준', 1, { openAlerts: [{ kind: 'help' }] }),
  studentOf(9, '정시우', 1, { openAlerts: [{ kind: 'answer_only', count: 3 }] }),
  studentOf(13, '이하린', 3, { submitted: true }),
  studentOf(20, '최준서', 0, { openAlerts: [{ kind: 'idle', minutes: 12 }] }),
  studentOf(23, '홍우진', null),
]

const flush = async (): Promise<void> => { await act(async () => { await Promise.resolve() }) }

function fakeVisibility() {
  let visible = true
  const listeners = new Set<() => void>()
  return {
    visible: () => visible,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: boolean) {
      visible = next
      for (const listener of listeners) listener()
    },
    size: () => listeners.size,
  }
}

describe('순수 규칙', () => {
  it('열린 배포를 최근 순으로 고르고, 대상이 없으면 가장 최근 것을 연다', () => {
    const older = { ...DEPLOYMENT, id: 'dep-0' as never, createdAt: '2026-11-30T00:00:00.000Z', versionId: 'gone' as never }
    const closed = { ...DEPLOYMENT, id: 'dep-x' as never, closedAt: '2026-12-01T00:00:00.000Z' }
    const open = openDeployments([lessonOf({ deployments: [older, DEPLOYMENT, closed] })])
    expect(open.map(item => item.deployment.id)).toEqual(['dep-1', 'dep-0'])
    expect(open[1]?.summary).toBeNull()
    expect(pickDeployment(open, null)?.deployment.id).toBe('dep-1')
    expect(pickDeployment(open, { deploymentId: 'dep-0' as never })?.deployment.id).toBe('dep-0')
    expect(pickDeployment(open, { deploymentId: 'dep-x' as never })).toBeUndefined()
  })

  it('거르기 · 알림 글 · 학생 칸 줄', () => {
    const roster = ROSTER()
    expect(LIVE_FILTERS.map(filterKey)).toEqual(['filter.all', 'filter.help', 'filter.answerOnly', 'filter.idle', 'filter.risk', 'filter.absent'])
    expect(filterCounts(roster)).toEqual({ all: 6, help: 1, answer_only: 1, idle: 1, risk: 0, absent: 1 })
    expect(matchesFilter(roster[0]!, 'help')).toBe(false)
    const alerts: ClassAlert[] = [{ kind: 'help' }, { kind: 'answer_only', count: 3 }, { kind: 'idle', minutes: 12 }, { kind: 'risk' }]
    expect(alerts.map(alert => say(t, alertText(alert)))).toEqual(['도움 요청', '답만 거듭 요구 · 3번', '오래 멈춤 · 12분', '위험 신호'])
    const lines = roster.map(student => studentLine(student, SUMMARY))
    expect(lines.map(line => line.kind === 'text' ? say(t, line.text) : line.text)).toEqual(
      ['질문 다듬기', '도움 요청', '답만 거듭 요구 · 3번', '냈어요', '오래 멈춤 · 12분', '아직 안 들어옴'],
    )
    expect(studentLine(studentOf(2, '김도윤', 2, { activityId: 'unknown' }), SUMMARY)).toEqual({ kind: 'plain', text: '설명하기' })
  })

  it('활동 · 단계 이름, 분, 단계 막대와 인원', () => {
    expect(activityOf(null, 'x')).toBeNull()
    expect(activityOf(SUMMARY, null)).toBeNull()
    expect(activityOf(SUMMARY, 'nope')).toBeNull()
    expect(activityOf(SUMMARY, '03-AI-답-검증')).toEqual({ order: 3, title: 'AI 답 검증' })
    expect(stageName(SUMMARY, 1)).toBe('시도하기')
    expect(stageName(null, 1)).toBe('2')
    expect(minutesBetween('2026-12-01T01:16:30.000Z', NOW)).toBe(13)
    expect(minutesBetween(NOW, '2026-12-01T01:00:00.000Z')).toBe(0)
    const roster = ROSTER()
    expect(stageTotal(SUMMARY, roster)).toBe(4)
    expect(stageTotal(null, roster)).toBe(4)
    expect(stageTotal(null, [])).toBe(0)
    const view = viewOf(roster)
    expect(stageSummary(view, SUMMARY)).toEqual([
      { stage: 0, name: '예측하기', count: 1 }, { stage: 1, name: '시도하기', count: 3 },
      { stage: 2, name: '설명하기', count: 0 }, { stage: 3, name: '돌아보기', count: 1 },
    ])
    // 요약에 없는 단계에 학생이 있으면 막대를 늘린다.
    expect(stageSummary(viewOf([], { stageCounts: [{ stage: 5, count: 1 }, { stage: null, count: 2 }] }), SUMMARY)).toHaveLength(6)
  })

  it('함께 넘어가기 키 · 처음 고를 활동 · 켤 수 있는 도구 · 걸린 적용', () => {
    expect([1, 2, 3, 6, 10, 13].map(gotoKey)).toEqual(['apply.goto', 'apply.goto', 'apply.gotoAlt', 'apply.gotoAlt', 'apply.gotoAlt', 'apply.gotoAlt'])
    expect(suggestedActivity(null, [])).toBeNull()
    expect(suggestedActivity(SUMMARY, ROSTER())).toBe('03-AI-답-검증')
    expect(suggestedActivity(SUMMARY, [studentOf(1, 'a', 3)])).toBe('04-돌아보기')
    expect(grantableTools(SUMMARY, STATE)).toEqual(['web-search', 'run-commands'])
    expect(grantableTools(null, { ...STATE, toolGrants: ['web-search'] })).toEqual(['read-files', 'write-files', 'preview', 'run-commands'])
    expect(hasApplied(STATE)).toBe(false)
    expect(hasApplied({ ...STATE, aiPaused: true })).toBe(true)
    expect(hasApplied({ ...STATE, activityOverride: 'x' })).toBe(true)
    expect(hasApplied({ ...STATE, toolGrants: ['web-search'] })).toBe(true)
  })

  it('지금 교시: 교시 길이는 가장 짧은 간격, 점심 · 마지막 뒤 · 여는 때 전 · 표 없음은 null; 학생 멈춤 단추', () => {
    const schedule: DeploySchedule = { timeZone: 'Asia/Seoul', periods: ['09:00', '09:55', '10:50', '11:45', '13:30'] }
    const at = (seoul: string) => new Date(`2026-12-01T${seoul}:00+09:00`).toISOString()
    expect(currentPeriod(at('09:00'), null, schedule)).toBe(1)
    expect(currentPeriod(at('10:00'), null, schedule)).toBe(2)
    expect(currentPeriod(at('12:39'), null, schedule)).toBe(4)
    expect(currentPeriod(at('12:50'), null, schedule)).toBeNull()
    expect(currentPeriod(at('13:40'), null, schedule)).toBe(5)
    expect(currentPeriod(at('14:30'), null, schedule)).toBeNull()
    expect(currentPeriod(at('08:00'), null, schedule)).toBeNull()
    expect(currentPeriod(at('10:00'), at('10:50'), schedule)).toBeNull()
    expect(currentPeriod(at('10:00'), at('09:55'), schedule)).toBe(2)
    expect(currentPeriod(at('10:00'), null, null)).toBeNull()
    expect(currentPeriod(at('10:00'), null, { ...schedule, periods: ['09:00'] })).toBeNull()
    expect(studentPauseOf(studentOf(9, '정시우', 1))).toBe('pause_ai')
    expect(studentPauseOf(studentOf(9, '정시우', 1, { aiPaused: true }))).toBe('pause_ai')
    expect(studentPauseOf(studentOf(9, '정시우', 1, { aiPaused: true, studentPaused: true }))).toBe('resume_ai')
  })

  it('이정표 글 · 시계', () => {
    const lines = [
      { kind: 'prediction_saved', activityId: 'a' },
      { kind: 'compared', activityId: 'a', newPoints: 2, needsCheck: 1 },
      { kind: 'question_refined', activityId: 'a', conditions: ['target'] },
      { kind: 'verdict_recorded', activityId: 'a', verdicts: { supported: 3, contradicted: 1, unverifiable: 2 } },
      { kind: 'criteria_checked', activityId: 'a', met: 2, unmet: 1 },
      { kind: 'reflection_saved', activityId: 'a' },
      { kind: 'activity_completed', activityId: 'a' },
    ] satisfies ClassMilestone[]
    expect(lines.map(line => say(t, milestoneText(line)))).toEqual([
      '예측을 남겼어요', '예측과 견줬어요 · 새로 안 점 2 · 확인할 점 1', '질문을 다듬었어요',
      'AI 답을 검증했어요 · 근거 있음 3 · 틀림 1 · 출처 확인 2', '기준을 확인했어요 · 지킴 2 · 못 지킴 1', '돌아보기를 남겼어요', '활동을 마쳤어요',
    ])
    expect(clockOf(new Date(2026, 11, 1, 9, 5).toISOString())).toBe('09:05')
  })

  it('사전은 네임스페이스 하나에 시안 문구를 싣는다', () => {
    expect(NS).toBe('literacyLive')
    expect(ko['hint.sent']).toBe('{name}에게 힌트를 보냈어요')
    expect(Object.keys(ko)).toEqual(Object.keys(en))
  })
})

describe('폴링 데이터', () => {
  beforeEach(() => { vi.useFakeTimers() })

  function remoteOf(views: Array<ReturnType<typeof ok<LiveView>> | ReturnType<typeof fail>> = []) {
    const live = vi.fn<LiveRemote['live']>(async () => views.shift() ?? ok(viewOf(ROSTER())))
    const listLessons = vi.fn<LiveRemote['listLessons']>(async () => ok([lessonOf()]))
    return { live, listLessons }
  }

  it('화면이 붙으면 가장 최근 배포를 열고 nextPollMs마다 다시 읽으며 알림 커서를 이어 넘긴다', async () => {
    const remote = remoteOf([ok(viewOf(ROSTER(), { alertCursor: 'a7' as never, nextPollMs: 2000 }))])
    const visibility = fakeVisibility()
    const source = createLiveSource(remote, visibility)
    const detach = source.attach()
    await vi.advanceTimersByTimeAsync(0)
    const ready = source.snapshot.getSnapshot()
    expect(ready).toMatchObject({ kind: 'ready', classroomId: 'c3', stale: false, view: { alertCursor: 'a7' } })
    expect(remote.live).toHaveBeenLastCalledWith('dep-1', { alertCursor: null, classroomId: 'c3' })
    await vi.advanceTimersByTimeAsync(1999)
    expect(remote.live).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(remote.live).toHaveBeenLastCalledWith('dep-1', { alertCursor: 'a7', classroomId: 'c3' })
    detach()
    detach()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(remote.live).toHaveBeenCalledTimes(2)
    source.dispose()
    expect(visibility.size()).toBe(0)
  })

  it('창이 숨으면 멈추고, 다시 보이면 바로 읽는다', async () => {
    const remote = remoteOf()
    const visibility = fakeVisibility()
    const source = createLiveSource(remote, visibility)
    source.attach()
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.live).toHaveBeenCalledTimes(1)
    visibility.set(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(remote.live).toHaveBeenCalledTimes(1)
    visibility.set(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.live).toHaveBeenCalledTimes(2)
    // 응답이 오는 사이 숨으면 다음 읽기를 걸지 않는다.
    let release!: (value: ReturnType<typeof ok<LiveView>>) => void
    remote.live.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    await vi.advanceTimersByTimeAsync(3000)
    expect(remote.live).toHaveBeenCalledTimes(3)
    visibility.set(false)
    release(ok(viewOf(ROSTER())))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(remote.live).toHaveBeenCalledTimes(3)
    // 화면 둘이 붙었으면 하나가 떨어져도 계속 읽는다.
    visibility.set(true)
    const first = source.attach()
    const second = source.attach()
    first()
    await vi.advanceTimersByTimeAsync(3000)
    expect(remote.live).toHaveBeenCalledTimes(5)
    second()
    source.dispose()
  })

  it('진입으로 연 대상(배포 · 반)을 따르고, 반을 바꾸면 커서를 처음부터 받는다', async () => {
    const remote = remoteOf()
    const source = createLiveSource(remote, fakeVisibility())
    await source.open({ deploymentId: 'dep-1' as never, classroomId: 'c4' as never })
    // 붙기 전에는 읽지 않는다.
    expect(remote.live).not.toHaveBeenCalled()
    source.attach()
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.live).toHaveBeenLastCalledWith('dep-1', { alertCursor: null, classroomId: 'c4' })
    source.selectClassroom('c4' as never)
    expect(remote.live).toHaveBeenCalledTimes(1)
    source.selectClassroom(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.live).toHaveBeenLastCalledWith('dep-1', { alertCursor: null })
    expect(source.snapshot.getSnapshot()).toMatchObject({ classroomId: null })
    source.applyState({ ...STATE, aiPaused: true })
    expect(source.snapshot.getSnapshot()).toMatchObject({ view: { state: { aiPaused: true } } })
    source.dispose()
  })

  it('반이 없는 배포는 배포 전체를 보고, 열린 배포가 없으면 비어 있다', async () => {
    const remote = remoteOf()
    remote.listLessons.mockResolvedValueOnce(ok([lessonOf({ deployments: [{ ...DEPLOYMENT, classrooms: [] }] })]))
    const source = createLiveSource(remote, fakeVisibility())
    await source.open(null)
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'ready', classroomId: null })
    remote.listLessons.mockResolvedValueOnce(ok([]))
    await source.open(null)
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'empty' })
    source.selectClassroom(null)
    source.applyState(STATE)
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'empty' })
    source.dispose()
  })

  it('수업 목록 실패는 failed, 다시 시도하면 다시 연다', async () => {
    const remote = remoteOf()
    remote.listLessons.mockResolvedValueOnce(fail())
    const source = createLiveSource(remote, fakeVisibility())
    await source.open(null)
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'failed' })
    await source.retry()
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'ready' })
    source.dispose()
  })

  it('첫 읽기 실패는 다시 시도를 기다리고, 받은 뒤의 실패는 받은 것을 두고 마지막 간격으로 다시 읽는다', async () => {
    const remote = remoteOf([fail(), ok(viewOf(ROSTER(), { nextPollMs: 4000 })), fail()])
    const source = createLiveSource(remote, fakeVisibility())
    source.attach()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'ready', view: null, stale: true })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(remote.live).toHaveBeenCalledTimes(1)
    source.applyState(STATE)
    await source.retry()
    expect(source.snapshot.getSnapshot()).toMatchObject({ stale: false, view: { nextPollMs: 4000 } })
    await vi.advanceTimersByTimeAsync(4000)
    expect(source.snapshot.getSnapshot()).toMatchObject({ stale: true, view: { nextPollMs: 4000 } })
    await vi.advanceTimersByTimeAsync(4000)
    expect(remote.live).toHaveBeenCalledTimes(4)
    source.dispose()
  })

  it('볼 곳이 바뀌거나 거둔 뒤 도착한 응답은 버린다', async () => {
    let release!: (value: ReturnType<typeof ok<LiveView>>) => void
    const remote = remoteOf()
    remote.live.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    const source = createLiveSource(remote, fakeVisibility())
    source.attach()
    await vi.advanceTimersByTimeAsync(0)
    source.selectClassroom('c4' as never)
    release(ok(viewOf([], { alertCursor: 'old' as never })))
    await vi.advanceTimersByTimeAsync(0)
    expect(source.snapshot.getSnapshot()).toMatchObject({ classroomId: 'c4', view: { students: { length: 6 } } })

    let lessons!: (value: ReturnType<typeof ok<ClassLesson[]>>) => void
    remote.listLessons.mockImplementationOnce(() => new Promise((resolve) => { lessons = resolve }))
    const opening = source.open(null)
    source.dispose()
    lessons(ok([lessonOf()]))
    await opening
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'loading' })
    // 목록을 읽는 사이 숨겨진 창의 읽기는 거른다.
    const hidden = fakeVisibility()
    hidden.set(false)
    const quiet = createLiveSource(remoteOf(), hidden)
    quiet.attach()
    await vi.advanceTimersByTimeAsync(0)
    expect(quiet.snapshot.getSnapshot()).toMatchObject({ kind: 'ready', view: null })
    quiet.dispose()
  })

  it('학생 한 명 멈춤을 받은 보기에 바로 반영한다(보기 전에는 그대로)', async () => {
    const remote = {
      listLessons: vi.fn(async () => ok([lessonOf()])),
      live: vi.fn(async () => ok(viewOf(ROSTER()))),
    } satisfies LiveRemote
    const source = createLiveSource(remote, fakeVisibility())
    onTestFinished(() => { source.dispose() })
    source.applyStudent('u9' as never, { aiPaused: true, studentPaused: true })
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'loading' })
    remote.live.mockImplementationOnce(() => new Promise(() => undefined))
    const detach = source.attach()
    onTestFinished(detach)
    await vi.waitFor(() => { expect(remote.live).toHaveBeenCalledTimes(1) })
    source.applyStudent('u9' as never, { aiPaused: true, studentPaused: true })
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'ready', view: null })
    remote.live.mockResolvedValueOnce(ok(viewOf(ROSTER())))
    await source.retry()
    source.applyStudent('u9' as never, { aiPaused: true, studentPaused: true })
    const now = source.snapshot.getSnapshot()
    const paused = now.kind === 'ready' ? now.view?.students.filter(student => student.aiPaused).map(student => [student.studentId, student.studentPaused]) : null
    expect(paused).toEqual([['u9', true]])
  })

  it('브라우저 문서의 보임 여부를 읽고 구독을 거둔다', () => {
    const visibility = documentVisibility(document)
    expect(visibility.visible()).toBe(true)
    const listener = vi.fn()
    const unsubscribe = visibility.subscribe(listener)
    document.dispatchEvent(new Event('visibilitychange'))
    unsubscribe()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

interface Harness {
  readonly store: ReturnType<typeof createSnapshotStore<LiveSnapshot>>
  readonly injected: LivePageInjected
  readonly source: {
    attach: ReturnType<typeof vi.fn>
    retry: ReturnType<typeof vi.fn>
    selectClassroom: ReturnType<typeof vi.fn>
    open: ReturnType<typeof vi.fn>
  }
  readonly messages: ReturnType<typeof vi.fn<LivePageInjected['messages']>>
  readonly sendHint: ReturnType<typeof vi.fn<LivePageInjected['sendHint']>>
  readonly sendClassControl: ReturnType<typeof vi.fn<LivePageInjected['sendClassControl']>>
  readonly pauseStudent: ReturnType<typeof vi.fn<LivePageInjected['pauseStudent']>>
  readonly schedule: ReturnType<typeof createSnapshotStore<DeploySchedule | null>>
}

function messagesOf(messages: Partial<ClassMessage>[], fields: Partial<SessionMessages> = {}): SessionMessages {
  return {
    session: { id: 's9' as never, studentId: 'u9' as never, studentName: '정시우', versionLabel: '1.0', stage: 1, activityId: '02-질문-다듬기' },
    watch: 'conversation',
    messages: messages.map((message, index) => ({ id: `m${String(index + 1)}` as never, at: `2026-12-01T01:2${String(index)}:00.000Z`, role: 'student', text: '', ...message })),
    milestones: [],
    before: null,
    ...fields,
  }
}

function harness(initial: LiveSnapshot): Harness {
  const store = createSnapshotStore<LiveSnapshot>(initial, { flush: 'sync' })
  const source = {
    attach: vi.fn(() => () => undefined),
    retry: vi.fn(async () => undefined),
    selectClassroom: vi.fn(),
    open: vi.fn(async () => undefined),
  }
  const messages = vi.fn<LivePageInjected['messages']>(async () => ok(messagesOf([
    { role: 'student', text: '그냥 답 알려 줘' }, { role: 'assistant', text: '먼저 네 예측을 볼까?' }, { role: 'activity', text: '활동 2 시작' },
  ])))
  const sendHint = vi.fn<LivePageInjected['sendHint']>(async () => null)
  const sendClassControl = vi.fn<LivePageInjected['sendClassControl']>(async () => null)
  const pauseStudent = vi.fn<LivePageInjected['pauseStudent']>(async () => null)
  const schedule = createSnapshotStore<DeploySchedule | null>(null, { flush: 'sync' })
  const injected: LivePageInjected = {
    hooks: { live: store, schedule },
    source,
    messages,
    sendHint,
    sendClassControl,
    pauseStudent,
    toolLabel: tool => ({ 'web-search': '웹 검색', 'run-commands': '명령 실행' } as Record<string, string>)[tool] ?? tool,
  }
  return { store, injected, source, messages, sendHint, sendClassControl, pauseStudent, schedule }
}

function Page({ h }: { readonly h: Harness }): ReactNode {
  const useLive = <R,>(selector: (value: LiveSnapshot) => R): R =>
    selector(useSyncExternalStore(listener => h.store.subscribe(listener), () => h.store.getSnapshot()))
  const useSchedule = <R,>(selector: (value: DeploySchedule | null) => R): R =>
    selector(useSyncExternalStore(listener => h.schedule.subscribe(listener), () => h.schedule.getSnapshot()))
  const props: LivePageProps = { ...h.injected, useLive, useSchedule, t } as never
  return <LivePage {...props} />
}

function ready(view: LiveView | null, fields: Partial<Extract<LiveSnapshot, { kind: 'ready' }>> = {}): LiveSnapshot {
  const open = openDeployments([lessonOf()])
  return { kind: 'ready', open, lesson: open[0]!, classroomId: 'c3' as never, view, stale: false, ...fields }
}

describe('반 전체 화면', () => {
  it('불러오기 · 비어 있음 · 실패(다시 시도)를 보이고 화면이 붙으면 데이터에 알린다', async () => {
    const h = harness({ kind: 'loading' })
    render(<Page h={h} />)
    expect(h.source.attach).toHaveBeenCalledTimes(1)
    expect(screen.getByText(ko.loading)).toBeTruthy()
    act(() => { h.store.set({ kind: 'empty' }) })
    expect(screen.getByText(ko.noDeployment)).toBeTruthy()
    act(() => { h.store.set({ kind: 'failed' }) })
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: ko.retry }))
    expect(h.source.retry).toHaveBeenCalledTimes(1)
  })

  it('반 · 수업 이름, 반 고르기, 단계 인원, 거르기, 학생 칸(노란 칸 · 막대 · 줄)을 그린다', async () => {
    const h = harness(ready(null))
    const { container } = render(<Page h={h} />)
    expect(screen.getByRole('heading', { name: `2학년 3반 · ${SUMMARY.title}` })).toBeTruthy()
    expect(screen.getByText(ko.loading)).toBeTruthy()
    expect(screen.getByRole('button', { name: ko['apply.open'] }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '2학년 4반' }))
    fireEvent.click(screen.getByRole('button', { name: ko['classroom.all'] }))
    expect(h.source.selectClassroom.mock.calls).toEqual([['c4'], [null]])

    act(() => { h.store.set(ready(viewOf(ROSTER()))) })
    expect([...container.querySelectorAll('[class*="stageSum"] > div')].map(node => node.textContent)).toEqual(['예측하기1명', '시도하기3명', '설명하기0명', '돌아보기1명'])
    expect(screen.getAllByRole('button', { pressed: false }).map(node => node.textContent)).toEqual(expect.arrayContaining(['도움 요청 1', '답만 거듭 요구 1', '오래 멈춤 1', '아직 안 들어옴 1']))
    expect(screen.queryByText(/위험 신호/)).toBeNull()
    const cells = [...container.querySelectorAll('[data-literacy-student-cell]')]
    expect(cells.map(cell => cell.textContent)).toEqual([
      '1강서윤질문 다듬기', '7송예준도움 요청', '9정시우답만 거듭 요구 · 3번', '13이하린냈어요', '20최준서오래 멈춤 · 12분', '23홍우진아직 안 들어옴',
    ])
    expect(cells.map(cell => /flag/.test(cell.className))).toEqual([false, true, true, false, true, false])
    expect(/off/.test(cells[5]!.className)).toBe(true)
    expect([...cells[0]!.querySelectorAll('i')].map(dot => /done/.test(dot.className) ? 'done' : /now/.test(dot.className) ? 'now' : '')).toEqual(['done', 'now', '', ''])

    fireEvent.click(screen.getByRole('button', { name: '도움 요청 1' }))
    expect(container.querySelectorAll('[data-literacy-student-cell]')).toHaveLength(1)
    // 거른 학생의 알림이 닫히면 빈 안내.
    act(() => { h.store.set(ready(viewOf(ROSTER().map(student => ({ ...student, openAlerts: [] }))))) })
    expect(screen.getByText(ko['roster.filterEmpty'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '전체 6' }))
    expect(container.querySelectorAll('[data-literacy-student-cell]')).toHaveLength(6)
  })

  it('교시 표를 받으면 머리 줄에 지금 교시를 보이고, 학생 한 명 멈춤은 칸에 표시한다', () => {
    const h = harness(ready(viewOf(ROSTER().map(student => student.studentId === 'u9' ? { ...student, aiPaused: true, studentPaused: true } : student))))
    const { container } = render(<Page h={h} />)
    // 교시 표를 받기 전에는 교시를 모른다.
    expect(screen.queryByText(/교시 진행 중/)).toBeNull()
    act(() => { h.schedule.set({ timeZone: 'Asia/Seoul', periods: ['09:00', '09:55', '10:50'] }) })
    expect(screen.getByText('2교시 진행 중')).toBeTruthy()
    const paused = [...container.querySelectorAll('[data-literacy-student-cell]')].filter(cell => cell.querySelector(`[title="${ko['panel.paused']}"]`) !== null)
    expect(paused.map(cell => cell.getAttribute('data-literacy-student-cell'))).toEqual(['u9'])
    // 보기를 받기 전에는 서버 시각이 없어 교시를 보이지 않는다. 배포 전체를 고르면 '전체' 칩에 표시가 붙는다.
    act(() => { h.store.set(ready(null, { classroomId: null })) })
    expect(screen.queryByText(/교시 진행 중/)).toBeNull()
    expect(screen.getByRole('button', { name: ko['classroom.all'] }).getAttribute('aria-pressed')).toBe('true')
  })

  it('반이 하나뿐이거나 없는 배포 · 빈 명단 · 요약 없는 버전 · 받은 뒤의 실패를 그린다', () => {
    const single = { ...lessonOf(), deployments: [{ ...DEPLOYMENT, classrooms: [] }], versions: [] }
    const open = openDeployments([single])
    const h = harness({ kind: 'ready', open, lesson: open[0]!, classroomId: null, view: viewOf([]), stale: true })
    const { container } = render(<Page h={h} />)
    expect(screen.getByRole('heading', { name: SUMMARY.title })).toBeTruthy()
    expect(screen.queryByRole('button', { name: ko['classroom.all'] })).toBeNull()
    expect(screen.getByText(ko['roster.empty'])).toBeTruthy()
    expect(container.querySelector('[class*="stageSum"]')).toBeNull()
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: ko.retry }))
    expect(h.source.retry).toHaveBeenCalledTimes(1)
    act(() => { h.store.set({ kind: 'ready', open, lesson: open[0]!, classroomId: null, view: null, stale: true }) })
    expect(screen.getByRole('status')).toBeTruthy()
    act(() => { h.store.set({ kind: 'ready', open, lesson: open[0]!, classroomId: null, view: viewOf([studentOf(null, '이름만', 1, { stageSince: null })]), stale: false }) })
    expect(container.querySelector('[data-literacy-student-cell]')?.textContent).toBe('이름만2')
  })

  it('지금 적용 상태를 보이고 거둔다(다시 켜기 · 도구 끄기 · 모두 거두기), 실패하면 글을 보인다', async () => {
    const h = harness(ready(viewOf(ROSTER(), { state: { aiPaused: true, activityOverride: '03-AI-답-검증', toolGrants: ['web-search'] } })))
    render(<Page h={h} />)
    expect(screen.getByText(ko['state.paused'])).toBeTruthy()
    expect(screen.getByText('활동 3 함께')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: ko['state.resume'] }))
    fireEvent.click(screen.getByRole('button', { name: '웹 검색 끄기' }))
    h.sendClassControl.mockResolvedValueOnce('적용하지 못했어요.')
    fireEvent.click(screen.getByRole('button', { name: ko['state.clear'] }))
    await flush()
    expect(h.sendClassControl.mock.calls.map(([request]) => request)).toEqual([{ type: 'resume_ai' }, { type: 'tool_off', tool: 'web-search' }, { type: 'clear' }])
    expect(screen.getByRole('alert').textContent).toBe('적용하지 못했어요.')
    act(() => { h.store.set(ready(viewOf(ROSTER(), { state: { aiPaused: false, activityOverride: 'gone', toolGrants: [] } }))) })
    expect(screen.getByText('활동 gone 함께')).toBeTruthy()
    expect(screen.queryByRole('button', { name: ko['state.resume'] })).toBeNull()
  })
})

describe('학생 한 명', () => {
  it('칸을 누르면 판이 열리고 최근 대화 · 기록을 보이며, 새 신호면 다시 받아 합치고 더 보기로 앞 대화를 받는다', async () => {
    const h = harness(ready(viewOf(ROSTER())))
    h.messages.mockResolvedValueOnce(ok(messagesOf([{ role: 'student', text: '그냥 답 알려 줘' }, { role: 'teacher_hint', text: '58쪽' }], {
      before: 'm0' as never,
      milestones: [{ id: 'k1' as never, at: '2026-12-01T01:20:00.000Z', milestone: { kind: 'prediction_saved', activityId: '01-예측-먼저' } }],
    })))
    const { container } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u9"]')!)
    await flush()
    const panel = screen.getByRole('complementary', { name: '정시우' })
    expect(within(panel).getByText('활동 2 · 질문 다듬기 · 14분째')).toBeTruthy()
    expect(within(panel).getByText('답만 거듭 요구 · 3번')).toBeTruthy()
    expect(within(panel).getByText(ko['panel.recent'])).toBeTruthy()
    expect(panel.querySelector('[data-literacy-hint]')?.textContent).toBe('선생님 힌트58쪽')
    expect(h.messages).toHaveBeenLastCalledWith('s9', {})

    // 새 신호: 최근 쪽을 다시 받아 합친다(같은 id는 한 번).
    h.messages.mockResolvedValueOnce(ok(messagesOf([{ role: 'student', text: '그냥 답 알려 줘' }, { role: 'teacher_hint', text: '58쪽' }, { role: 'assistant', text: '새 답' }])))
    act(() => { h.store.set(ready(viewOf(ROSTER().map(s => s.studentId === 'u9' ? { ...s, lastSeenAt: NOW } : s)))) })
    await flush()
    expect(within(panel).getByText('새 답')).toBeTruthy()
    // 다시 받기가 실패해도 받은 것은 둔다.
    h.messages.mockResolvedValueOnce(fail())
    act(() => { h.store.set(ready(viewOf(ROSTER().map(s => s.studentId === 'u9' ? { ...s, lastSeenAt: '2026-12-01T01:31:00.000Z' } : s)))) })
    await flush()
    expect(within(panel).getByText('새 답')).toBeTruthy()

    h.messages.mockResolvedValueOnce(ok(messagesOf([{ role: 'student', text: '앞 대화' }], { before: null })))
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.more'] }))
    await flush()
    expect(h.messages).toHaveBeenLastCalledWith('s9', { before: 'm0' })
    expect(within(panel).queryByRole('button', { name: ko['panel.more'] })).toBeNull()

    fireEvent.click(within(panel).getByRole('tab', { name: ko['panel.record'] }))
    expect(within(panel).getByText('예측을 남겼어요')).toBeTruthy()
    fireEvent.click(within(panel).getAllByRole('tab')[0]!)
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.close'] }))
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('더 보기 실패 · 첫 읽기 실패 · 빈 대화 · 빈 기록 · 떠난 뒤 도착한 응답', async () => {
    const h = harness(ready(viewOf(ROSTER())))
    h.messages.mockResolvedValueOnce(ok(messagesOf([], { before: 'm0' as never })))
    const { container, unmount } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u1"]')!)
    await flush()
    const panel = screen.getByRole('complementary', { name: '강서윤' })
    expect(within(panel).getByText(ko['panel.empty'])).toBeTruthy()
    h.messages.mockResolvedValueOnce(fail())
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.more'] }))
    await flush()
    expect(within(panel).getByRole('button', { name: ko['panel.more'] })).toBeTruthy()
    fireEvent.click(within(panel).getByRole('tab', { name: ko['panel.record'] }))
    expect(within(panel).getByText(ko['panel.milestones.empty'])).toBeTruthy()

    h.messages.mockResolvedValueOnce(fail())
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u7"]')!)
    await flush()
    expect(within(screen.getByRole('complementary', { name: '송예준' })).getByRole('alert').textContent).toBe(ko['panel.failed'])

    let late!: (value: ReturnType<typeof ok<SessionMessages>>) => void
    h.messages.mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u13"]')!)
    expect(within(screen.getByRole('complementary', { name: '이하린' })).getByText(ko['panel.loading'])).toBeTruthy()
    unmount()
    late(ok(messagesOf([])))
    await flush()
  })

  it('보는 범위가 이정표면 대화 없이 안내, 제출 묶음이면 묻지 않고 안내, 아직 안 들어온 학생은 빈 안내', async () => {
    const h = harness(ready(viewOf(ROSTER(), { watch: 'milestones' })))
    const { container } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u9"]')!)
    await flush()
    let panel = screen.getByRole('complementary', { name: '정시우' })
    expect(within(panel).getByText(ko['panel.scope.milestones'])).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: ko['hint.send'] }))
    fireEvent.change(within(panel).getByRole('textbox'), { target: { value: '힌트 하나' } })
    fireEvent.click(within(panel).getByRole('button', { name: ko['hint.submit'] }))
    await flush()
    expect(within(panel).queryByRole('textbox')).toBeNull()
    expect(panel.querySelector('[data-literacy-hint]')?.textContent).toBe('선생님 힌트힌트 하나')

    act(() => { h.store.set(ready(viewOf(ROSTER(), { watch: 'submissions' }))) })
    panel = screen.getByRole('complementary', { name: '정시우' })
    expect(within(panel).getByText(ko['panel.scope.submissions'])).toBeTruthy()
    fireEvent.click(within(panel).getByRole('tab', { name: ko['panel.record'] }))
    expect(within(panel).getByText(ko['panel.scope.submissions'])).toBeTruthy()
    expect(h.messages).toHaveBeenCalledTimes(1)

    act(() => { h.store.set(ready(viewOf(ROSTER()))) })
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u23"]')!)
    panel = screen.getByRole('complementary', { name: '홍우진' })
    expect(within(panel).getByText(ko['panel.absent'])).toBeTruthy()
    expect(within(panel).getByText(ko['panel.empty'])).toBeTruthy()
    fireEvent.click(within(panel).getByRole('tab', { name: ko['panel.record'] }))
    expect(within(panel).getByText(ko['panel.milestones.empty'])).toBeTruthy()
    // 학생이 명단에서 빠지면 판이 닫힌다.
    act(() => { h.store.set(ready(viewOf(ROSTER().slice(0, 2)))) })
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('힌트를 보내면 입력을 비우고 카드로 보이며, 서버가 같은 힌트를 돌려주면 한 번만 보인다; 실패는 글로 보인다', async () => {
    const h = harness(ready(viewOf(ROSTER())))
    const { container } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u9"]')!)
    await flush()
    const panel = screen.getByRole('complementary', { name: '정시우' })
    // 아래 줄은 시안 차례: 대화 열기 · AI 잠시 멈추기 · 힌트 보내기. 글 칸은 '힌트 보내기'를 눌러야 열린다.
    expect(within(panel).queryByRole('textbox')).toBeNull()
    const foot = within(panel).getAllByRole('button').slice(-3).map(node => node.textContent)
    expect(foot).toEqual([ko['panel.open'], ko['panel.pause'], ko['hint.send']])
    fireEvent.click(within(panel).getByRole('button', { name: ko['hint.send'] }))
    fireEvent.change(within(panel).getByRole('textbox'), { target: { value: '버릴 글' } })
    fireEvent.click(within(panel).getByRole('button', { name: ko['apply.cancel'] }))
    expect(within(panel).queryByRole('textbox')).toBeNull()
    fireEvent.click(within(panel).getByRole('button', { name: ko['hint.send'] }))
    const box = within(panel).getByRole('textbox') as HTMLTextAreaElement
    expect(box.value).toBe('')
    const send = within(panel).getByRole('button', { name: ko['hint.submit'] })
    expect(send.hasAttribute('disabled')).toBe(true)
    fireEvent.change(box, { target: { value: '  ' } })
    expect(send.hasAttribute('disabled')).toBe(true)
    h.sendHint.mockResolvedValueOnce('힌트를 보내지 못했어요. 서버 오류예요.')
    fireEvent.change(box, { target: { value: ' 58쪽 그림에서 ‘가지 돌기’를 찾아보자. ' } })
    expect(within(panel).getByText(`${String(box.value.length)}/500`)).toBeTruthy()
    fireEvent.click(send)
    await flush()
    expect(within(panel).getByRole('alert').textContent).toBe('힌트를 보내지 못했어요. 서버 오류예요.')
    expect(box.value).not.toBe('')
    fireEvent.submit(box.closest('form')!)
    await flush()
    expect(h.sendHint).toHaveBeenLastCalledWith(expect.objectContaining({ studentId: 'u9' }), '58쪽 그림에서 ‘가지 돌기’를 찾아보자.')
    expect(within(panel).queryByRole('textbox')).toBeNull()
    expect(within(panel).queryByRole('alert')).toBeNull()
    expect([...panel.querySelectorAll('[data-literacy-hint]')].map(node => node.textContent)).toEqual(['선생님 힌트58쪽 그림에서 ‘가지 돌기’를 찾아보자.'])
    h.messages.mockResolvedValueOnce(ok(messagesOf([{ role: 'teacher_hint', text: '58쪽 그림에서 ‘가지 돌기’를 찾아보자.' }])))
    act(() => { h.store.set(ready(viewOf(ROSTER().map(s => s.studentId === 'u9' ? { ...s, lastSeenAt: NOW } : s)))) })
    await flush()
    expect(panel.querySelectorAll('[data-literacy-hint]')).toHaveLength(1)
  })

  it('AI 잠시 멈추기 ↔ 다시 켜기는 학생 한 명 멈춤을 따르고, 멈춤 표시는 학생 · 반 멈춤을 가르며, 실패는 글로 보인다', async () => {
    const h = harness(ready(viewOf(ROSTER())))
    const { container } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u9"]')!)
    await flush()
    const panel = screen.getByRole('complementary', { name: '정시우' })
    expect(within(panel).queryByText(ko['panel.paused'])).toBeNull()
    h.pauseStudent.mockResolvedValueOnce('AI를 멈추지 못했어요. 서버 오류예요.')
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.pause'] }))
    await flush()
    expect(h.pauseStudent).toHaveBeenLastCalledWith(expect.objectContaining({ studentId: 'u9' }), 'pause_ai')
    expect(within(panel).getByRole('alert').textContent).toBe('AI를 멈추지 못했어요. 서버 오류예요.')
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.pause'] }))
    await flush()
    expect(within(panel).queryByRole('alert')).toBeNull()
    act(() => { h.store.set(ready(viewOf(ROSTER().map(s => s.studentId === 'u9' ? { ...s, aiPaused: true, studentPaused: true } : s)))) })
    expect(within(panel).getByText(ko['panel.paused'])).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: ko['panel.resume'] }))
    await flush()
    expect(h.pauseStudent).toHaveBeenLastCalledWith(expect.objectContaining({ studentId: 'u9' }), 'resume_ai')
    // 반 멈춤 때문에 멈춘 학생: 반 멈춤 표시, 단추는 그대로 '잠시 멈추기'.
    act(() => { h.store.set(ready(viewOf(ROSTER().map(s => ({ ...s, aiPaused: true }))))) })
    expect(within(panel).getByText(ko['panel.classPaused'])).toBeTruthy()
    expect(within(panel).getByRole('button', { name: ko['panel.pause'] })).toBeTruthy()
    // 아직 안 들어온 학생은 열 대화가 없다.
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u23"]')!)
    expect(within(screen.getByRole('complementary', { name: '홍우진' })).getByRole('button', { name: ko['panel.open'] }).hasAttribute('disabled')).toBe(true)
  })

  it('대화 열기는 대화 전체를 50개씩 받고 이전 대화를 위에 붙이며, 보는 범위가 대화가 아니면 묻지 않고 안내한다', async () => {
    const h = harness(ready(viewOf(ROSTER())))
    const page = vi.fn<LivePageInjected['messages']>()
    h.messages.mockImplementation((sessionId, query) =>
      query.limit === CONVERSATION_PAGE ? page(sessionId, query) : Promise.resolve(ok(messagesOf([]))))
    const { container } = render(<Page h={h} />)
    fireEvent.click(container.querySelector('[data-literacy-student-cell="u9"]')!)
    await flush()
    const panel = screen.getByRole('complementary', { name: '정시우' })
    const openDialog = async () => {
      fireEvent.click(within(panel).getByRole('button', { name: ko['panel.open'] }))
      await flush()
      return screen.getByRole('dialog', { name: '정시우 · 대화 전체' })
    }
    let late!: (value: ReturnType<typeof ok<SessionMessages>>) => void
    page.mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
    let dialog = await openDialog()
    expect(within(dialog).getByText(ko['panel.loading'])).toBeTruthy()
    late(ok(messagesOf([{ role: 'student', text: '최근 말' }, { role: 'teacher_hint', text: '58쪽' }], { before: 'm0' as never })))
    await flush()
    expect(page).toHaveBeenLastCalledWith('s9', { limit: 50 })
    expect(dialog.querySelector('[data-literacy-hint]')?.textContent).toBe('선생님 힌트58쪽')
    page.mockResolvedValueOnce(fail())
    fireEvent.click(within(dialog).getByRole('button', { name: ko['panel.more'] }))
    await flush()
    expect(within(dialog).getByText('최근 말')).toBeTruthy()
    page.mockImplementationOnce(async () => ok({ ...messagesOf([]), messages: [{ id: 'm0' as never, at: '2026-12-01T01:00:00.000Z', role: 'assistant', text: '옛 답' }], before: null }))
    fireEvent.click(within(dialog).getByRole('button', { name: ko['panel.more'] }))
    await flush()
    expect(page).toHaveBeenLastCalledWith('s9', { before: 'm0', limit: 50 })
    expect(within(dialog).queryByRole('button', { name: ko['panel.more'] })).toBeNull()
    expect([...dialog.querySelectorAll('[class*="excerpt"] > span')].map(node => node.textContent)).toEqual(['옛 답', '최근 말'])
    fireEvent.click(within(dialog).getAllByRole('button', { name: ko['panel.close'] }).at(-1)!)
    expect(screen.queryByRole('dialog')).toBeNull()

    page.mockResolvedValueOnce(fail())
    dialog = await openDialog()
    expect(within(dialog).getByRole('alert').textContent).toBe(ko['panel.failed'])
    fireEvent.click(within(dialog).getAllByRole('button', { name: ko['panel.close'] })[0]!)
    page.mockResolvedValueOnce(ok(messagesOf([])))
    dialog = await openDialog()
    expect(within(dialog).getByText(ko['panel.empty'])).toBeTruthy()
    fireEvent.click(within(dialog).getAllByRole('button', { name: ko['panel.close'] })[0]!)
    // 창을 닫은 뒤 도착한 응답은 버린다.
    page.mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
    dialog = await openDialog()
    fireEvent.click(within(dialog).getAllByRole('button', { name: ko['panel.close'] })[0]!)
    late(ok(messagesOf([])))
    await flush()

    const calls = page.mock.calls.length
    act(() => { h.store.set(ready(viewOf(ROSTER(), { watch: 'milestones' }))) })
    dialog = await openDialog()
    expect(within(dialog).getByText(ko['panel.scope.milestones'])).toBeTruthy()
    fireEvent.click(within(dialog).getAllByRole('button', { name: ko['panel.close'] })[0]!)
    act(() => { h.store.set(ready(viewOf(ROSTER(), { watch: 'submissions' }))) })
    expect(within(panel).getByRole('button', { name: ko['panel.open'] }).hasAttribute('disabled')).toBe(false)
    dialog = await openDialog()
    expect(within(dialog).getByText(ko['panel.scope.submissions'])).toBeTruthy()
    expect(page.mock.calls.length).toBe(calls)
  })

  it('판 제목 줄 · 쪽 합치기', () => {
    const view = viewOf([])
    expect(whereText(studentOf(1, 'a', null), view, SUMMARY)).toEqual({ key: 'panel.absent' })
    expect(whereText(studentOf(1, 'a', 2, { stageSince: null, activityId: null }), view, SUMMARY)).toEqual({ key: 'panel.whereStage', params: { stage: '설명하기', minutes: 0 } })
    expect(mergeById([{ id: 'b' as never, at: '2' }], [{ id: 'a' as never, at: '1' }, { id: 'b' as never, at: '2' }]).map(item => item.id)).toEqual(['a', 'b'])
  })

  it('번호 없는 학생 탭은 이름만', () => {
    render(<StudentPanel student={studentOf(null, '코드 학생', null)} view={viewOf([])} summary={null} messages={vi.fn()} sendHint={vi.fn()} pauseStudent={vi.fn()} t={t} onClose={vi.fn()} />)
    expect(screen.getAllByRole('tab')[0]!.textContent).toBe('코드 학생')
  })
})

describe('반 전체 적용 창', () => {
  async function openDialog(view: LiveView, summaryless = false) {
    const lesson = summaryless ? { ...lessonOf(), versions: [] } : lessonOf()
    const open = openDeployments([lesson])
    const h = harness({ kind: 'ready', open, lesson: open[0]!, classroomId: 'c3' as never, view, stale: false })
    render(<Page h={h} />)
    fireEvent.click(screen.getByRole('button', { name: ko['apply.open'] }))
    return { h, dialog: await screen.findByRole('dialog') }
  }

  it('AI 멈추기가 먼저 골라져 있고, 적용하면 보내고 닫는다', async () => {
    const { h, dialog } = await openDialog(viewOf(ROSTER()))
    expect(within(dialog).getByText(ko['apply.pause.desc'])).toBeTruthy()
    expect(within(dialog).getByText('활동 3으로 함께 넘어가기')).toBeTruthy()
    expect(within(dialog).getByText('모두 ‘AI 답 검증’에서 다시 시작해요.')).toBeTruthy()
    expect(within(dialog).getByText('웹 검색 켜기')).toBeTruthy()
    const radios = within(dialog).getAllByRole('radio')
    fireEvent.click(radios[1]!)
    expect((radios[1] as HTMLInputElement).checked).toBe(true)
    fireEvent.click(radios[0]!)
    fireEvent.click(within(dialog).getByRole('button', { name: ko['apply.submit'] }))
    await flush()
    expect(h.sendClassControl).toHaveBeenLastCalledWith({ type: 'pause_ai' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('활동 · 도구를 고르고, 실패하면 창을 두고 글을 보이며, 취소로 닫는다', async () => {
    const { h, dialog } = await openDialog(viewOf(ROSTER(), { state: { ...STATE, aiPaused: true } }))
    const submit = within(dialog).getByRole('button', { name: ko['apply.submit'] })
    expect(submit.hasAttribute('disabled')).toBe(true)
    const radios = within(dialog).getAllByRole('radio')
    expect(radios[0]!.hasAttribute('disabled')).toBe(true)
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    fireEvent.click(radios[1]!)
    fireEvent.change(within(dialog).getByRole('combobox', { name: ko['apply.activity'] }), { target: { value: '02-질문-다듬기' } })
    expect(within(dialog).getByText('활동 2로 함께 넘어가기')).toBeTruthy()
    h.sendClassControl.mockResolvedValueOnce('적용하지 못했어요.')
    fireEvent.click(submit)
    await flush()
    expect(h.sendClassControl).toHaveBeenLastCalledWith({ type: 'goto_activity', activityId: '02-질문-다듬기' })
    expect(within(dialog).getByRole('alert').textContent).toBe('적용하지 못했어요.')
    fireEvent.click(radios[1]!)
    fireEvent.click(radios[2]!)
    fireEvent.change(within(dialog).getByRole('combobox', { name: ko['apply.toolPick'] }), { target: { value: 'run-commands' } })
    expect(within(dialog).getByText('명령 실행 켜기')).toBeTruthy()
    fireEvent.click(submit)
    await flush()
    expect(h.sendClassControl).toHaveBeenLastCalledWith({ type: 'tool_on', tool: 'run-commands' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: ko['apply.open'] }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: ko['apply.cancel'] }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('요약이 없으면 활동을 고를 수 없고, 켤 도구가 하나뿐이면 고르는 칸이 없으며, 없으면 막힌다', async () => {
    const { dialog } = await openDialog(viewOf([], { state: { ...STATE, toolGrants: ['read-files', 'write-files', 'preview', 'web-search'] } }), true)
    const radios = within(dialog).getAllByRole('radio')
    expect(radios[1]!.hasAttribute('disabled')).toBe(true)
    expect(within(dialog).getByText('활동 –로 함께 넘어가기')).toBeTruthy()
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).getByText('명령 실행 켜기')).toBeTruthy()
    cleanup()
    const none = { ...STATE, toolGrants: ['read-files', 'write-files', 'preview', 'web-search', 'run-commands'] }
    render(<ApplyDialog summary={null} students={[]} state={none} t={t} toolLabel={tool => tool} onApply={vi.fn()} onClose={vi.fn()} />)
    const last = within(await screen.findByRole('dialog')).getAllByRole('radio')[2]!
    expect(last.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('– 켜기')).toBeTruthy()
  })
})

describe('학생 선생님 힌트 카드 · 토스트 · 아이콘', () => {
  it('literacy/hint 사건만 카드 노드가 되고, 노드는 제목과 글을 그린다', () => {
    const event = { type: 'literacy/hint', seq: 7, data: { text: '58쪽을 보자' } }
    const match = hintCardDefinition.match(event as never)
    expect(match).toEqual({ id: 'literacy-hint:7', role: 'start' })
    expect(hintCardDefinition.match({ type: 'literacy/card', seq: 1 } as never)).toBeNull()
    expect(() => hintCardDefinition.start({} as never, { event: { type: 'literacy/card' } } as never, {} as never)).toThrow('literacy-hint')
    const state = hintCardDefinition.start({} as never, { event } as never, {} as never)
    expect(hintCardDefinition.update({ state } as never, {} as never)).toBe(state)
    const build = (context: object): unknown => hintCardDefinition.buildViewNode?.(context as never)
    expect(build({ state: undefined })).toBeNull()
    expect(build({ key: 'k', id: 'i', state, start: undefined })).toMatchObject({
      kind: HINT_CARD_NODE, anchorSeq: 7, location: { kind: 'unresolved' }, data: { text: '58쪽을 보자' },
    })
    expect(build({ key: 'k', id: 'i', state, start: { location: { kind: 'turn' } } })).toMatchObject({ location: { kind: 'turn' } })
    const { container } = render(<HintCardNode node={{ data: { text: '58쪽을 보자' } } as never} t={t as never} />)
    expect(container.textContent).toBe('선생님 힌트58쪽을 보자')
    render(<HintCard title="T" text="x" />)
    render(<LiveIcon name="pause" />)
  })

  it('토스트는 띄운 글을 보이고 끝나면 거둔다', () => {
    const toast = createLiveToast()
    const useToast = <R,>(selector: (value: ReturnType<typeof toast.hooks.toast.getSnapshot>) => R): R =>
      selector(useSyncExternalStore(listener => toast.hooks.toast.subscribe(listener), () => toast.hooks.toast.getSnapshot()))
    const { container } = render(<LiveToast useToast={useToast as never} dismiss={toast.dismiss} />)
    expect(container.textContent).toBe('')
    act(() => { toast.show('정시우에게 힌트를 보냈어요') })
    expect(screen.getByText('정시우에게 힌트를 보냈어요')).toBeTruthy()
    act(() => { toast.dismiss() })
    expect(screen.queryByText('정시우에게 힌트를 보냈어요')).toBeNull()
  })
})

describe('붙이기', () => {
  async function mounted(classroom: Record<string, ReturnType<typeof vi.fn>>, deploy?: Record<string, ReturnType<typeof vi.fn>>) {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.locale.register('literacy', { en: { 'studio.scope.tool.web-search': 'Web search' } } as never)
    new TestRemote(ctx, deploy === undefined ? { literacyClassroom: classroom } : { literacyClassroom: classroom, literacyDeploy: deploy })
    const register = vi.fn(() => () => undefined)
    ctx.provide('uiConversation', { events: { register } })
    const layout = { selectPanel: vi.fn() }
    ctx.provide('layout', layout)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'main': { kind: 'keyed', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
        'conversation.chat.node': { kind: 'keyed', scope: 'session' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { mountLive(scope) } })
    await fiber.await()
    await vi.waitFor(() => { expect(slots.entries('main')).toHaveLength(1) })
    const injected: LivePageInjected = slots.entries('main')[0]?.inject?.() as never
    return { ctx, fiber, slots, register, layout, injected }
  }

  it('화면 · 토스트 · 카드 노드 · 진입 서비스를 붙이고, 진입하면 화면을 고르고 데이터를 열며, 내리면 거둔다', async () => {
    const classroom = {
      listLessons: vi.fn(async () => ok([lessonOf()])),
      live: vi.fn(async () => ok(viewOf(ROSTER()))),
      sessionMessages: vi.fn(async () => ok(messagesOf([]))),
      sendControl: vi.fn(async () => ok({ control: {}, state: { ...STATE, aiPaused: true } })),
    }
    const { ctx, fiber, slots, register, layout, injected } = await mounted(classroom)
    expect(register).toHaveBeenCalledWith(hintCardDefinition)
    expect(slots.entries('conversation.chat.node')[0]?.options).toMatchObject({ key: HINT_CARD_NODE })
    expect(slots.entries('conversation.chat.node')[0]?.component).toBe(HintCardNode)
    expect(slots.entries('main')[0]?.options).toMatchObject({ key: LIVE_PANEL_ID })
    expect(slots.entries('shell.overlay')[0]?.options).toMatchObject({ id: 'moran-literacy.live-toast' })
    expect(injected.toolLabel('web-search')).toBe('Web search')

    // 데이터가 열리기 전의 보내기는 실패 글.
    expect(await injected.sendHint(studentOf(9, '정시우', 1), 'x')).toBe(en['hint.failed'])
    expect(await injected.sendClassControl({ type: 'pause_ai' })).toBe(en['apply.failed'])
    expect(await injected.pauseStudent(studentOf(9, '정시우', 1), 'pause_ai')).toBe(en['pause.failed'])

    const navigator = ctx.get('literacyLive') as LiveNavigator
    navigator.open({ deploymentId: 'dep-1' as never })
    expect(layout.selectPanel).toHaveBeenCalledWith(LIVE_PANEL_ID)
    await vi.waitFor(() => { expect(injected.hooks.live.getSnapshot()).toMatchObject({ kind: 'ready', classroomId: 'c3' }) })
    const detach = injected.source.attach()
    await vi.waitFor(() => { expect(classroom.live).toHaveBeenCalledWith('dep-1', { alertCursor: null, classroomId: 'c3' }) })
    await vi.waitFor(() => { expect(injected.hooks.live.getSnapshot()).toMatchObject({ view: { state: { aiPaused: false } } }) })

    expect(await injected.sendHint(studentOf(9, '정시우', 1), '58쪽')).toBeNull()
    expect(classroom.sendControl).toHaveBeenLastCalledWith('dep-1', { type: 'hint', studentId: 'u9', text: '58쪽' })
    const overlay = slots.entries('shell.overlay')[0]?.inject?.() as { hooks: { toast: { getSnapshot(): { text: string } | null } } }
    expect(overlay.hooks.toast.getSnapshot()?.text).toBe('Sent a hint to 정시우')
    expect(await injected.sendClassControl({ type: 'pause_ai' })).toBeNull()
    expect(classroom.sendControl).toHaveBeenLastCalledWith('dep-1', { type: 'pause_ai', classroomId: 'c3' })
    expect(injected.hooks.live.getSnapshot()).toMatchObject({ view: { state: { aiPaused: true } } })
    expect(await injected.messages('s9' as never, {})).toMatchObject({ ok: true })

    // 학생 한 명 멈추기: 반 없이 그 학생에게 보내고, 칸을 바로 고치며 토스트를 띄운다.
    expect(await injected.pauseStudent(studentOf(9, '정시우', 1), 'pause_ai')).toBeNull()
    expect(classroom.sendControl).toHaveBeenLastCalledWith('dep-1', { type: 'pause_ai', studentId: 'u9' })
    const u9 = () => {
      const now = injected.hooks.live.getSnapshot()
      return now.kind === 'ready' ? now.view?.students.find(student => student.studentId === 'u9') : undefined
    }
    expect(u9()).toMatchObject({ aiPaused: true, studentPaused: true })
    expect(overlay.hooks.toast.getSnapshot()?.text).toBe(en['pause.sent'].replace('{name}', '정시우'))
    classroom.sendControl.mockResolvedValueOnce(ok({ control: {}, state: STATE }))
    expect(await injected.pauseStudent(studentOf(9, '정시우', 1), 'resume_ai')).toBeNull()
    expect(classroom.sendControl).toHaveBeenLastCalledWith('dep-1', { type: 'resume_ai', studentId: 'u9' })
    expect(u9()).toMatchObject({ aiPaused: false, studentPaused: false })
    expect(overlay.hooks.toast.getSnapshot()?.text).toBe(en['resume.sent'].replace('{name}', '정시우'))
    classroom.sendControl.mockResolvedValueOnce(fail() as never)
    expect(await injected.pauseStudent(studentOf(9, '정시우', 1), 'resume_ai')).toBe(`${en['resume.failed']} Server error.`)
    // 반 배포 Remote가 없으면 교시 표를 읽지 않는다.
    expect(injected.hooks.schedule.getSnapshot()).toBeNull()

    // 배포 전체를 보면 반 없이 보낸다. 실패는 반 서비스 문구를 붙인다.
    injected.source.selectClassroom(null)
    classroom.sendControl.mockResolvedValueOnce(fail() as never)
    expect(await injected.sendClassControl({ type: 'clear' })).toBe(`${en['apply.failed']} Server error.`)
    expect(classroom.sendControl).toHaveBeenLastCalledWith('dep-1', { type: 'clear' })
    classroom.sendControl.mockResolvedValueOnce(fail('gateway/internal', {}) as never)
    expect(await injected.sendHint(studentOf(9, '정시우', 1), 'x')).toBe(en['hint.failed'])
    detach()

    await fiber.dispose()
    expect(slots.entries('main')).toHaveLength(0)
    expect(slots.entries('shell.overlay')).toHaveLength(0)
    expect(slots.entries('conversation.chat.node')).toHaveLength(0)
    await vi.waitFor(() => { expect(ctx.get('literacyLive')).toBeUndefined() })
  })

  it('반 배포 Remote가 있으면 화면이 처음 붙을 때 교시 표를 읽고, 내리면 다시 읽지 않는다', async () => {
    const schedule: DeploySchedule = { timeZone: 'Asia/Seoul', periods: ['09:00', '09:55'] }
    const classroom = { listLessons: vi.fn(async () => ok([lessonOf()])), live: vi.fn(async () => ok(viewOf([]))) }
    const deploy = { teacherClasses: vi.fn(async () => ok({ lessons: [], classrooms: [], schedule })) }
    const { injected } = await mounted(classroom, deploy)
    await vi.waitFor(() => { injected.source.attach()(); expect(deploy.teacherClasses).toHaveBeenCalled() })
    await vi.waitFor(() => { expect(injected.hooks.schedule.getSnapshot()).toEqual(schedule) })
    injected.source.attach()()
    expect(deploy.teacherClasses).toHaveBeenCalledTimes(1)
  })

  it('교시 표 읽기: 겹쳐 읽지 않고, 실패하면 다음에 다시 읽으며, 받은 뒤에는 읽지 않는다', async () => {
    const schedule = createLiveSchedule()
    const remote = { teacherClasses: vi.fn<() => Promise<ReturnType<typeof fail> | ReturnType<typeof ok<{ schedule: DeploySchedule }>>>>() }
    schedule.load(undefined)
    let answer!: (value: ReturnType<typeof fail>) => void
    remote.teacherClasses.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    schedule.load(remote as never)
    schedule.load(remote as never)
    expect(remote.teacherClasses).toHaveBeenCalledTimes(1)
    answer(fail())
    await flush()
    expect(schedule.snapshot.getSnapshot()).toBeNull()
    remote.teacherClasses.mockResolvedValueOnce(ok({ schedule: { timeZone: 'Asia/Seoul', periods: ['09:00'] } }))
    schedule.load(remote as never)
    await flush()
    expect(schedule.snapshot.getSnapshot()).toEqual({ timeZone: 'Asia/Seoul', periods: ['09:00'] })
    schedule.load(remote as never)
    expect(remote.teacherClasses).toHaveBeenCalledTimes(2)
  })

  it('실패 글: 반 서비스 문구가 꼴에 맞을 때만 붙인다', () => {
    const resolve = (text: { en: string; ko: string }) => text.ko
    const of = (details: unknown) => new RemoteError('literacy/classroom' as never, 'x', details as never)
    expect(failureText('앞', of({ copy: { en: 'e', ko: '한' } }) as never, resolve)).toBe('앞 한')
    expect(failureText('앞', of(null) as never, resolve)).toBe('앞')
    expect(failureText('앞', of({ copy: null }) as never, resolve)).toBe('앞')
    expect(failureText('앞', of({ copy: { en: 1, ko: '한' } }) as never, resolve)).toBe('앞')
    expect(failureText('앞', of({ copy: { en: 'e' } }) as never, resolve)).toBe('앞')
    expect(failureText('앞', of({ copy: { en: 'e', ko: 2 } }) as never, resolve)).toBe('앞')
    expect(failureText('앞', of({}) as never, resolve)).toBe('앞')
  })
})
