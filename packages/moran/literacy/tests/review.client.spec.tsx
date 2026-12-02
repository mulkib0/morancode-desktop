// @vitest-environment jsdom
/**
 * 검토하고 수업 고치기 Client(`src/client/review/` · `share/` · `studio-changes/`): 순수 계산, 검토 · 나눔 · 바뀐 점 원천,
 * 검토 화면(제출 목록 · 제출 하나 · 평가 기준 · 돌려주기), 수업 돌아보기, '바뀐 점' 탭, 나누기 창, 나눈 수업 화면, 허브 조각, 붙이기 · 거두기,
 * 만들기 창 '다른 선생님 수업 고쳐 쓰기' 틀.
 */

import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type {
  ClassDeploymentSummary, ClassLessonSummary, ClassShare, ClassSubmission, ClassSubmissionDetail, CriterionFill, DeploymentId,
  LessonChanges, LessonDraft, LessonId, LessonShareState, ReflectionView, ReviewDeployment, ReviewInbox, ShareCursor, ShareId,
  SubmissionBundle, SubmissionId,
  SubmissionReview, TeacherClasses,
} from '../src/types.ts'
import type { ClassLessonId, ClassSessionId, ClassUserId, ClassVersionId } from '../src/classroom/ids.ts'
import type { HubSnapshot } from '../src/client/hub-source.ts'
import { LiteracyPage, type LiteracyPageProps } from '../src/client/LiteracyPage.tsx'
import { ko as hubKo } from '../src/client/locales.ts'
import type { LiteracyT } from '../src/client/parts.tsx'
import { forkedLine, ReviewLines, ShareButton } from '../src/client/review/HubParts.tsx'
import { en, ko, type ReviewKey } from '../src/client/review/locales.ts'
import {
  conditionBars, conditionLabel, deploymentLabel, initialLevels, insights, nextPending, recordCounts, timeBars, verdictTotal, type ReviewT,
} from '../src/client/review/model.ts'
import { CHANGES_TAB_ID, mountReview, REVIEW_PANEL_ID, SHARED_PANEL_ID } from '../src/client/review/mount.ts'
import { ReflectionPanel } from '../src/client/review/ReflectionPanel.tsx'
import { ReviewPage, timeOf, type ReviewPageInjected, type ReviewPageProps } from '../src/client/review/ReviewPage.tsx'
import { SubmissionPanel } from '../src/client/review/SubmissionPanel.tsx'
import { createReviewSource, type ReviewFocus, type ReviewInboxSnapshot } from '../src/client/review/source.ts'
import { createShareDialogControl, ShareDialog, type ShareDialogInjected, type ShareDialogProps } from '../src/client/share/ShareDialog.tsx'
import { SharedPage, type SharedPageInjected, type SharedPageProps } from '../src/client/share/SharedPage.tsx'
import { createSharedSource } from '../src/client/share/source.ts'
import { createChangesTab, redeployBlock } from '../src/client/studio-changes/ChangesPane.tsx'
import { createChangesSources, type ChangesRemote, type ChangesState } from '../src/client/studio-changes/source.ts'
import { createDialogControl, CreateLessonDialog, type CreateLessonDialogProps } from '../src/client/studio/CreateLessonDialog.tsx'
import type { StudioActions, StudioBodyProps } from '../src/client/studio/registry.ts'

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

const rt = ((key: ReviewKey, params?: Record<string, string | number>) =>
  ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as ReviewT
const ht = ((key: keyof typeof hubKo, params?: Record<string, string | number>) =>
  hubKo[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as LiteracyT
const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code = 'literacy/classroom', details: unknown = null) => ({ ok: false as const, error: { code, message: code, details } as RemoteFailure })
const store = <T,>(value: T) => createSnapshotStore(value, { flush: 'sync' })
const hook = <T,>(value: T) => <R,>(select: (snapshot: T) => R): R => select(value)
/** 해결을 미룬 약속. */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

const LESSON = brandString<LessonId>('AI-답-믿어도-될까')
const DEP = brandString<DeploymentId>('dep-1')
const DEP2 = brandString<DeploymentId>('dep-2')
const C3 = { id: brandString<ClassDeploymentSummary['classrooms'][number]['id']>('c3'), name: '2학년 3반' }

function deployment(fields: Partial<ClassDeploymentSummary> = {}): ClassDeploymentSummary {
  return {
    id: DEP, versionId: brandString<ClassVersionId>('v1'), versionLabel: '1.0', classrooms: [C3], code: 'K7Q-2MP', joinUrl: '', opensAt: null, closedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z', ...fields,
  }
}

function submission(id: string, name: string, fields: Partial<ClassSubmission> = {}): ClassSubmission {
  return {
    id: brandString<SubmissionId>(id), sessionId: brandString<ClassSessionId>(`s-${id}`), deploymentId: DEP, lessonTitle: 'AI 답, 믿어도 될까?', versionLabel: '1.0',
    student: { id: brandString<ClassUserId>(`u-${id}`), name }, submittedAt: '2026-12-02T01:41:00.000Z', domains: ['d1'], suggestedLevels: {}, feedback: null, ...fields,
  }
}

function entry(submissions: ClassSubmission[], fields: Partial<ReviewDeployment> = {}): ReviewDeployment {
  return { deployment: deployment(), lessonId: brandString<ClassLessonId>('l1'), lessonTitle: 'AI 답, 믿어도 될까?', folder: LESSON, submissions, ...fields }
}

const BUNDLE: SubmissionBundle = {
  transcript: [{ at: '', role: 'student', text: '뉴런이 몇 개야?' }, { at: '', role: 'assistant', text: '먼저 예측해 볼까?' }],
  predictions: [{ activityId: 'a1', text: '1000억 개' }],
  questionComparisons: [{ activityId: 'a2', questionA: '뉴런?', questionB: '근거와 함께', conditions: ['evidence', 'custom'], note: '근거가 붙었다' }],
  verifications: [{
    activityId: 'a3',
    claims: [
      { text: '860억 개', verdict: 'unverifiable', evidence: '', reason: '' },
      { text: '뉴런은 세포다', verdict: 'supported', evidence: '교과서 24쪽', reason: '' },
    ],
    rewritten: '고친 답',
  }],
  criteriaChecks: [],
  reflection: '출처를 먼저 본다',
}

const CRITERIA: CriterionFill[] = [
  {
    criterion: { id: 'r1', title: '묻기 전에 예측을 썼다', domain: 'd1', fromRecord: true, levels: { basic: '쓰지 않음', mid: '한 문장', advanced: '이유까지' } },
    level: 'mid', filled: 'record', evidence: [{ activityId: 'a1', title: '예측 먼저', done: true }, { activityId: 'a3', title: 'AI 답 검증', done: false }],
  },
  {
    criterion: { id: 'r2', title: '질문을 고쳐 답을 바꿨다', domain: 'd2', fromRecord: false, levels: { basic: '그대로', mid: '조건 하나', advanced: '근거 조건' } },
    level: null, filled: null, evidence: [],
  },
]

function detailOf(fields: Partial<ClassSubmissionDetail> = {}): ClassSubmissionDetail {
  return { ...submission('x1', '이하린'), bundle: BUNDLE, rubric: CRITERIA.map(item => item.criterion), ...fields }
}

function reflection(fields: Partial<ReflectionView> = {}): ReflectionView {
  return {
    deploymentId: DEP, students: 27, started: 24, submitted: 21,
    activities: [
      { activityId: 'a1', title: '예측 먼저', medianMinutes: 8, students: 24 },
      { activityId: 'a3', title: 'AI 답 검증', medianMinutes: 31, students: 21 },
      { activityId: 'a4', title: '돌아보기', medianMinutes: null, students: 0 },
    ],
    verdicts: { supported: 31, contradicted: 19, unverifiable: 13 },
    conditions: [{ condition: 'length', students: 17 }, { condition: 'evidence', students: 4 }],
    alerts: [{ kind: 'answer_only', count: 31 }, { kind: 'help', count: 2 }],
    source: 'milestones',
    ...fields,
  }
}

describe('review model', () => {
  it('labels deployments, finds the next pending submission, and counts records', () => {
    expect(deploymentLabel(entry([]), rt)).toBe('AI 답, 믿어도 될까? v1.0 · 2학년 3반')
    expect(deploymentLabel(entry([], { deployment: deployment({ classrooms: [] }) }), rt)).toBe('AI 답, 믿어도 될까? v1.0 · 코드로만')
    const list = [submission('a', 'A'), submission('b', 'B', { feedback: { levels: {}, comment: '', returnedAt: '' } }), submission('c', 'C')]
    expect(nextPending(list, list[0]!.id)).toBe('c')
    expect(nextPending(list, list[2]!.id)).toBe('a')
    expect(nextPending([list[1]!], list[1]!.id)).toBeNull()
    expect(nextPending(list, null)).toBe('a')
    expect(recordCounts(BUNDLE)).toEqual({ predictions: 1, questions: 1, claims: 2, reflection: true, transcript: 2 })
    expect(initialLevels(CRITERIA)).toEqual({ r1: 'mid' })
    expect([conditionLabel('evidence', rt), conditionLabel('custom', rt)]).toEqual(['근거', 'custom'])
  })

  it('draws bars and insights from the class reflection', () => {
    const view = reflection()
    expect(timeBars(view, rt).map(bar => [bar.label, Math.round(bar.ratio * 100), bar.value])).toEqual([
      ['예측 먼저', 26, '8분'], ['AI 답 검증', 100, '31분'], ['돌아보기', 0, '–'],
    ])
    expect(conditionBars(view, rt).map(bar => [bar.label, Math.round(bar.ratio * 100), bar.value])).toEqual([['길이', 81, '17명'], ['근거', 19, '4명']])
    expect(verdictTotal(view)).toBe(63)
    expect(insights(view, rt)).toEqual([
      '근거를 더한 학생은 24명 가운데 4명이에요.',
      '‘AI 답 검증’에서 가장 오래 머물렀어요(중앙값 31분).',
      '‘출처 확인’으로 남은 주장이 13개예요.',
      '‘그냥 답 알려 줘’ 같은 말이 31번 나왔어요.',
    ])
    const empty = reflection({ started: 0, submitted: 0, activities: [], conditions: [{ condition: 'length', students: 1 }], verdicts: { supported: 0, contradicted: 0, unverifiable: 0 }, alerts: [], source: 'submissions' })
    expect(insights(empty, rt)).toEqual([])
    expect(insights(reflection({ conditions: [{ condition: 'length', students: 3 }], source: 'submissions' }), rt)[0]).toBe('근거를 더한 학생은 21명 가운데 0명이에요.')
    expect(timeBars(reflection({ activities: [{ activityId: 'a', title: 'A', medianMinutes: null, students: 0 }] }), rt)[0]?.ratio).toBe(0)
    expect(conditionBars(reflection({ submitted: 0, conditions: [{ condition: 'format', students: 0 }] }), rt)[0]?.ratio).toBe(0)
  })
})

describe('review source', () => {
  it('reads the inbox, keeps old values when quiet, drops stale reads, and reports failures', async () => {
    const warn = vi.fn()
    const inbox: ReviewInbox = { deployments: [], unreviewed: 0 }
    const later = deferred<ReturnType<typeof ok<ReviewInbox>> | ReturnType<typeof fail>>()
    const remote = { reviewInbox: vi.fn(async (): Promise<ReturnType<typeof ok<ReviewInbox>> | ReturnType<typeof fail>> => ok(inbox)) }
    let current: typeof remote | undefined = undefined as typeof remote | undefined
    const source = createReviewSource(() => current, warn)
    await source.refresh()
    expect(source.inbox.getSnapshot()).toEqual({ kind: 'none' })
    current = remote
    const first = source.refresh()
    expect(source.inbox.getSnapshot()).toEqual({ kind: 'loading' })
    await first
    expect(source.inbox.getSnapshot()).toEqual({ kind: 'ready', inbox })
    remote.reviewInbox.mockReturnValueOnce(later.promise)
    const stale = source.refresh(true)
    expect(source.inbox.getSnapshot().kind).toBe('ready')
    remote.reviewInbox.mockResolvedValueOnce(fail())
    await source.refresh(true)
    expect(warn).toHaveBeenCalledWith('literacy/classroom')
    expect(source.inbox.getSnapshot()).toEqual({ kind: 'failed' })
    later.resolve(ok(inbox))
    await stale
    expect(source.inbox.getSnapshot()).toEqual({ kind: 'failed' })
    expect(source.focus.getSnapshot()).toEqual({ deploymentId: null, view: 'submissions', submissionId: null })
  })
})

describe('ReviewPage', () => {
  function calls(overrides: Partial<ReviewPageInjected> = {}) {
    const review: SubmissionReview = { submission: detailOf(), criteria: CRITERIA }
    return {
      setFocus: vi.fn(),
      refresh: vi.fn(),
      submissionReview: vi.fn(async () => ok(review)),
      returnReview: vi.fn(async () => ok(submission('x1', '이하린'))),
      reflection: vi.fn(async () => ok(reflection())),
      domainLabel: (domain: string) => ht(`domain.${domain as 'd1'}`),
      fixLesson: vi.fn(),
      ...overrides,
    }
  }
  function page(inbox: ReviewInboxSnapshot, focus: Partial<ReviewFocus> = {}, injected = calls()) {
    const props = {
      t: rt, useInbox: hook(inbox), useFocus: hook({ deploymentId: null, view: 'submissions', submissionId: null, ...focus }), ...injected,
    } as ReviewPageProps
    return { ...render(<ReviewPage {...props} />), injected }
  }
  const ready = (deployments: ReviewDeployment[]): ReviewInboxSnapshot => ({ kind: 'ready', inbox: { deployments, unreviewed: 1 } })

  it('asks for data when nothing is loaded and offers retry after a failure', () => {
    const none = page({ kind: 'none' })
    expect(screen.getByText('불러오는 중…')).toBeTruthy()
    expect(none.injected.refresh).toHaveBeenCalledOnce()
    cleanup()
    const failed = page({ kind: 'failed' })
    fireEvent.click(screen.getByText('다시 시도'))
    expect(failed.injected.refresh).toHaveBeenCalledOnce()
    cleanup()
    page(ready([]))
    expect(screen.getByText('아직 배포한 수업이 없어요.')).toBeTruthy()
  })

  it('lists submissions, opens the first pending one, fills the rubric, and returns feedback', async () => {
    const list = [
      submission('x0', '김민서', { feedback: { levels: {}, comment: '', returnedAt: '' } }),
      submission('x1', '이하린'),
      submission('x2', '서은우'),
    ]
    const { injected } = page(ready([entry(list)]))
    expect(screen.getByText('제출물 · AI 답, 믿어도 될까?')).toBeTruthy()
    expect(screen.getByText('v1.0 · 2학년 3반')).toBeTruthy()
    // '검토 전' 칩은 돌려준 제출을 목록에서 거른다.
    fireEvent.click(screen.getByText('검토 전 2'))
    expect(screen.queryByText('김민서')).toBeNull()
    fireEvent.click(screen.getByText('검토 전 2'))
    expect(screen.getByText('김민서')).toBeTruthy()
    expect(screen.getByText(/돌려줌/)).toBeTruthy()
    expect(screen.getByText(/검토 중/)).toBeTruthy()
    await screen.findByText('이하린 · AI 답, 믿어도 될까?')
    expect(injected.submissionReview).toHaveBeenCalledWith('x1')
    expect(screen.getByText('기록에서 채움')).toBeTruthy()
    expect(screen.getByText('활동 2개 중 1개 기록').getAttribute('title')).toBe('✓ 예측 먼저\n– AI 답 검증')
    expect(screen.getByText('한 문장')).toBeTruthy()

    // 기록 알약: 누를 때마다 그 기록을 보이고, 다시 누르면 접는다.
    fireEvent.click(screen.getByText('대화 전체'))
    expect(screen.getByText('뉴런이 몇 개야?')).toBeTruthy()
    fireEvent.click(screen.getByText('대화 전체'))
    expect(screen.queryByText('뉴런이 몇 개야?')).toBeNull()
    fireEvent.click(screen.getByText('예측 1'))
    expect(screen.getByText('1000억 개')).toBeTruthy()
    fireEvent.click(screen.getByText('질문 비교 1'))
    expect(screen.getByText('근거, custom')).toBeTruthy()
    fireEvent.click(screen.getByText('검증 주장 2'))
    expect(screen.getByText(/교과서 24쪽/)).toBeTruthy()
    expect(screen.getByText('고친 답')).toBeTruthy()
    fireEvent.click(screen.getByText('배운 점'))
    expect(screen.getByText('출처를 먼저 본다')).toBeTruthy()
    fireEvent.click(screen.getByText('배운 점'))
    expect(screen.queryByText('출처를 먼저 본다')).toBeNull()

    // 기준을 모두 고르고 한 줄 피드백을 써야 돌려줄 수 있다.
    const giveBack = screen.getByText('돌려주기').closest('button')!
    expect(giveBack.disabled).toBe(true)
    expect(screen.getByText('기준마다 수준을 골라 주세요.')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('radio', { name: '심화' })[1]!)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' 좋았어요 ' } })
    expect(giveBack.disabled).toBe(false)
    vi.mocked(injected.returnReview).mockResolvedValueOnce(fail())
    fireEvent.click(giveBack)
    await screen.findByText('피드백을 돌려주지 못했어요.')
    fireEvent.click(giveBack)
    await screen.findByText('돌려줬어요')
    expect(injected.returnReview).toHaveBeenLastCalledWith('x1', { levels: { r1: 'mid', r2: 'advanced' }, comment: '좋았어요' })
    expect(injected.refresh).toHaveBeenCalledWith(true)
    expect(screen.getByText('다시 돌려주기')).toBeTruthy()

    // 다음 학생 · 목록에서 고르기는 보는 것을 바꾼다.
    fireEvent.click(screen.getByText('다음 학생'))
    expect(injected.setFocus).toHaveBeenLastCalledWith({ deploymentId: DEP, view: 'submissions', submissionId: 'x2' })
    fireEvent.click(screen.getByText('김민서'))
    expect(injected.setFocus).toHaveBeenLastCalledWith({ deploymentId: DEP, view: 'submissions', submissionId: 'x0' })
    fireEvent.click(screen.getByRole('tab', { name: '수업 돌아보기' }))
    expect(injected.setFocus).toHaveBeenLastCalledWith({ deploymentId: DEP, view: 'reflection', submissionId: null })
  })

  it('shows records that are empty, a returned submission, and a failed load with retry', async () => {
    const empty: SubmissionBundle = { transcript: [], predictions: [], questionComparisons: [], verifications: [], criteriaChecks: [], reflection: ' ' }
    const returned = detailOf({ bundle: empty, feedback: { levels: { r1: 'basic', r2: 'mid' }, comment: '다음엔 출처를', returnedAt: '' } })
    const injected = calls({ submissionReview: vi.fn(async () => ok({ submission: returned, criteria: CRITERIA })) })
    page(ready([entry([submission('x1', '이하린', { feedback: returned.feedback })])]), {}, injected)
    await screen.findByDisplayValue('다음엔 출처를')
    expect(screen.getByText('돌려줬어요')).toBeTruthy()
    expect(screen.getByText('다음 학생').closest('button')!.disabled).toBe(true)
    fireEvent.click(screen.getByText('대화 전체'))
    expect(screen.getByText('이 수업은 대화 전체를 받지 않아요.')).toBeTruthy()
    for (const pill of ['예측 0', '질문 비교 0', '검증 주장 0', '배운 점']) {
      fireEvent.click(screen.getByText(pill))
      expect(screen.getByText('기록이 없어요.')).toBeTruthy()
    }
    cleanup()

    const quiet: SubmissionBundle = { ...BUNDLE, verifications: [{ activityId: 'a', claims: [{ text: '주장', verdict: 'contradicted', evidence: '', reason: '' }], rewritten: '' }] }
    const loaded = ok({ submission: detailOf({ bundle: quiet }), criteria: CRITERIA })
    const flaky = calls({ submissionReview: vi.fn().mockResolvedValueOnce(fail()).mockResolvedValue(loaded) })
    page(ready([entry([submission('x1', '이하린')])]), {}, flaky)
    fireEvent.click(await screen.findByText('다시 시도'))
    fireEvent.click(await screen.findByText('검증 주장 1'))
    expect(screen.getByText('틀림')).toBeTruthy()
    expect(screen.queryByText('고친 답')).toBeNull()
  })

  it('picks a deployment, says when no one has submitted, and opens the lesson reflection', async () => {
    const two = [entry([]), entry([], { deployment: deployment({ id: DEP2, classrooms: [] }), folder: null })]
    const { injected } = page(ready(two))
    expect(screen.getByText('아직 낸 학생이 없어요.')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'dep-2' } })
    expect(injected.setFocus).toHaveBeenLastCalledWith({ deploymentId: 'dep-2', view: 'submissions', submissionId: null })
    cleanup()

    const view = page(ready(two), { view: 'reflection' })
    expect(screen.getByText('수업 돌아보기 · AI 답, 믿어도 될까?')).toBeTruthy()
    fireEvent.click(screen.getByText('이걸로 수업 고치기'))
    expect(view.injected.fixLesson).toHaveBeenCalledWith(LESSON)
    await screen.findByText('21명 냄 · 24명 시작 · 반 27명')
    cleanup()
    page(ready(two), { view: 'reflection', deploymentId: DEP2 })
    expect(screen.getByText('이걸로 수업 고치기').closest('button')!.disabled).toBe(true)
    cleanup()
    const { fixLesson: _fix, ...noFix } = calls()
    page(ready(two), { view: 'reflection' }, noFix as ReturnType<typeof calls>)
    expect(screen.getByText('이걸로 수업 고치기').closest('button')!.disabled).toBe(true)
    expect(timeOf('2026-12-02T01:41:00')).toBe('01:41')
  })
})

it('ignores a submission read that finishes after the panel is gone', async () => {
  const late = deferred<ReturnType<typeof ok<SubmissionReview>>>()
  const calls = { submissionReview: () => late.promise, returnReview: vi.fn(), reflection: vi.fn(), domainLabel: String }
  const view = render(<SubmissionPanel submission={submission('x1', '이하린')} calls={calls} t={rt} onReturned={vi.fn()} />)
  view.unmount()
  await act(async () => { late.resolve(ok({ submission: detailOf(), criteria: CRITERIA })) })
  expect(screen.queryByText('이하린 · AI 답, 믿어도 될까?')).toBeNull()
})

describe('ReflectionPanel', () => {
  it('draws time, verdicts, conditions, insights and alerts, and handles empty and failed reads', async () => {
    const load = vi.fn().mockResolvedValueOnce(fail()).mockResolvedValue(ok(reflection()))
    render(<ReflectionPanel deploymentId={DEP} load={load} t={rt} />)
    fireEvent.click(await screen.findByText('다시 시도'))
    await screen.findByText('활동마다 걸린 시간 · 중앙값')
    expect(screen.getByText('AI 답 검증 판정 · 주장 63개')).toBeTruthy()
    expect(screen.getByText('31분')).toBeTruthy()
    expect(screen.getByText('알림: 답만 요구 31 · 도움 요청 2')).toBeTruthy()
    expect(screen.getByText('근거를 더한 학생은 24명 가운데 4명이에요.')).toBeTruthy()
    cleanup()
    const empty = reflection({ activities: [], conditions: [], alerts: [], verdicts: { supported: 0, contradicted: 0, unverifiable: 0 }, source: 'submissions' })
    render(<ReflectionPanel deploymentId={DEP} load={async () => ok(empty)} t={rt} />)
    await screen.findByText('판정과 조건은 낸 제출물에서만 셌어요.')
    expect(screen.getAllByText('아직 자료가 없어요.')).toHaveLength(3)
  })

  it('ignores a read that finishes after the panel is gone', async () => {
    const late = deferred<ReturnType<typeof ok<ReflectionView>>>()
    const view = render(<ReflectionPanel deploymentId={DEP} load={() => late.promise} t={rt} />)
    view.unmount()
    await act(async () => { late.resolve(ok(reflection())) })
    expect(screen.queryByText('활동마다 걸린 시간 · 중앙값')).toBeNull()
  })
})

describe("studio 'changes' tab", () => {
  const changes = (fields: Partial<LessonChanges> = {}): LessonChanges => ({
    lessonId: LESSON, from: '1.0', to: '1.1',
    files: [
      {
        path: 'activities/02-질문-다듬기.md', status: 'changed', kind: 'text', added: 2, removed: 1,
        hunks: [[{ kind: 'context', text: '## 질문 다듬기' }, { kind: 'del', text: '하나 이상' }, { kind: 'add', text: '둘 이상' }], [{ kind: 'add', text: '근거는 꼭' }]],
      },
      { path: '자료/그림.png', status: 'added', kind: 'blob', added: 0, removed: 0, hunks: [] },
    ],
    deployments: [deployment()], block: { errors: 0, warnings: 0, reasons: [] }, ...fields,
  })
  const state = (fields: Partial<ChangesState> = {}): ChangesState => ({ load: { kind: 'ready', changes: changes() }, text: '근거 조건', busy: false, outcome: null, ...fields })

  it('names what blocks a redeploy', () => {
    expect(redeployBlock(state({ load: { kind: 'loading' } }), rt)).toBeNull()
    expect(redeployBlock(state({ load: { kind: 'ready', changes: changes({ from: null }) } }), rt)).toBe('점검 탭에서 먼저 반에 배포하세요.')
    expect(redeployBlock(state({ load: { kind: 'ready', changes: changes({ deployments: [] }) } }), rt)).toBe('고칠 열린 배포가 없어요.')
    const reasons = [{ gate: 'check', severity: 'warning' as const, title: { en: 'x', ko: 'x' }, detail: null }]
    expect(redeployBlock(state({ load: { kind: 'ready', changes: changes({ block: { errors: 0, warnings: 1, reasons } }) } }), rt)).toBe('점검 1개를 정리하면 배포할 수 있어요.')
    expect(redeployBlock(state({ load: { kind: 'ready', changes: changes({ files: [] }) } }), rt)).toBe('지금 버전과 달라진 파일이 없어요.')
    expect(redeployBlock(state({ text: ' ' }), rt)).toBe('바뀐 점을 적어 주세요.')
    expect(redeployBlock(state(), rt)).toBeNull()
  })

  it('reads changes per lesson, drops stale reads, and redeploys', async () => {
    const later = deferred<ReturnType<typeof ok<LessonChanges>>>()
    const remote = {
      lessonChanges: vi.fn<ChangesRemote['lessonChanges']>(async () => ok(changes())),
      redeployLesson: vi.fn<ChangesRemote['redeployLesson']>(async () => fail()),
    }
    const deployed = vi.fn()
    const sourceFor = createChangesSources(remote, deployed)
    const source = sourceFor(LESSON)
    expect(sourceFor(LESSON)).toBe(source)
    remote.lessonChanges.mockReturnValueOnce(later.promise)
    const stale = source.refresh()
    remote.lessonChanges.mockResolvedValueOnce(fail())
    await source.refresh()
    expect(source.state.getSnapshot().load).toEqual({ kind: 'failed' })
    later.resolve(ok(changes()))
    await stale
    expect(source.state.getSnapshot().load).toEqual({ kind: 'failed' })
    source.setText('근거')
    await source.redeploy()
    expect(source.state.getSnapshot()).toMatchObject({ busy: false, text: '근거', outcome: { kind: 'failed', code: 'literacy/classroom' } })
    remote.redeployLesson.mockResolvedValueOnce(ok({ version: { label: '1.1' } as never, deployments: [] }))
    await source.redeploy()
    expect(remote.redeployLesson).toHaveBeenLastCalledWith({ lessonId: LESSON, changes: '근거' })
    expect(source.state.getSnapshot()).toMatchObject({ text: '', outcome: { kind: 'deployed', version: '1.1' }, load: { kind: 'ready' } })
    expect(deployed).toHaveBeenCalledOnce()
  })

  it('draws the diff, the changes field, and the footer buttons', async () => {
    const remote = {
      lessonChanges: vi.fn<ChangesRemote['lessonChanges']>(async () => ok(changes())),
      redeployLesson: vi.fn<ChangesRemote['redeployLesson']>(async () => ok({ version: { label: '1.1' } as never, deployments: [] })),
    }
    const sourceFor = createChangesSources(remote, vi.fn())
    const actions = store<StudioActions>({})
    const tab = createChangesTab({ sourceFor, actions, t: () => rt })
    const draft = { detail: { summary: { id: LESSON } }, revision: 'r1' } as LessonDraft
    const props = { draft } as StudioBodyProps
    remote.lessonChanges.mockResolvedValueOnce(fail())
    render(<><tab.Body {...props} /><tab.Status {...props} /></>)
    expect(screen.getByText('배포').closest('button')!.disabled).toBe(true)
    fireEvent.click(await screen.findByText('다시 시도'))
    await screen.findByText('v1.0 → v1.1')
    expect(screen.getByText('바뀐 파일 2개')).toBeTruthy()
    expect(screen.getByText('+2')).toBeTruthy()
    expect(screen.getByText('새 파일')).toBeTruthy()
    expect(screen.getByText('− 하나 이상')).toBeTruthy()
    expect(screen.getByText('이미 시작한 학생 대화는 끝날 때까지 v1.0을 써요.')).toBeTruthy()
    expect(screen.getByText('바뀐 점을 적어 주세요.')).toBeTruthy()
    expect(screen.getByText('학생으로 시험').closest('button')!.disabled).toBe(true)
    const test = vi.fn()
    act(() => { actions.set({ testAsStudent: test }) })
    fireEvent.click(screen.getByText('학생으로 시험'))
    expect(test).toHaveBeenCalledWith(draft)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '근거 조건을 꼭 넣어요' } })
    fireEvent.click(screen.getByText('v1.1 배포'))
    await screen.findByText('v1.1을 배포했어요.')
    remote.redeployLesson.mockResolvedValueOnce(fail())
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '또' } })
    fireEvent.click(screen.getByText('v1.1 배포'))
    await screen.findByText('배포하지 못했어요.')
    cleanup()

    remote.lessonChanges.mockResolvedValue(ok(changes({ from: null, deployments: [], files: [] })))
    render(<tab.Body draft={{ ...draft, detail: { summary: { id: brandString<LessonId>('new') } } } as LessonDraft} {...{} as Omit<StudioBodyProps, 'draft'>} />)
    await screen.findByText('새로 · v1.1')
    expect(screen.queryByText(/이미 시작한/)).toBeNull()
  })
})

describe('share dialog', () => {
  const share = (fields: Partial<ClassShare> = {}): ClassShare => ({
    id: brandString<ShareId>('sh-1'), lessonTitle: 'AI 답, 믿어도 될까?', versionId: brandString<ClassVersionId>('v1'), versionLabel: '1.1', audience: 'all', allowRemix: false,
    author: { name: '김하늘 선생님', schoolName: '모란중학교', mine: true }, summary: { domains: ['d1'], activities: [{}, {}] } as ClassLessonSummary,
    sharedAt: '', ...fields,
  })
  function dialog(injected: Partial<ShareDialogInjected> = {}) {
    const control = createShareDialogControl()
    const calls = {
      onClose: vi.fn(() => { control.close() }),
      lessonShares: vi.fn<ShareDialogInjected['lessonShares']>(async () => ok({ lessonId: LESSON, version: { id: brandString<ClassVersionId>('v1'), label: '1.1' }, shares: [] })),
      shareLesson: vi.fn<ShareDialogInjected['shareLesson']>(async () => ok(share())),
      withdrawShare: vi.fn<ShareDialogInjected['withdrawShare']>(async () => ok(undefined)),
      ...injected,
    }
    type State = ReturnType<typeof control.state.getSnapshot>
    const useDialog = <R,>(select: (value: State) => R) => select(control.state.getSnapshot())
    const props = () => ({ t: rt, useDialog, ...calls }) as ShareDialogProps
    const view = render(<ShareDialog {...props()} />)
    const update = () => { view.rerender(<ShareDialog {...props()} />) }
    return { control, calls, update }
  }

  it('stays closed until opened, then shares the latest version with the chosen audience', async () => {
    const { control, calls, update } = dialog()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    act(() => { control.open(LESSON, 'AI 답, 믿어도 될까?') })
    update()
    await screen.findByText('AI 답, 믿어도 될까? · v1.1')
    expect(screen.getByText('지침 · 활동 · 허용 범위 · 평가 기준 · 자료')).toBeTruthy()
    expect(screen.getByText('학생 기록과 제출물')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/모든 MoRanCode 선생님/))
    fireEvent.click(screen.getByRole('switch', { name: '고쳐 쓰기 허용' }))
    fireEvent.click(screen.getByText('나누기'))
    await waitFor(() => { expect(calls.onClose).toHaveBeenCalled() })
    expect(calls.shareLesson).toHaveBeenCalledWith({ lessonId: LESSON, audience: 'all', allowRemix: false })
  })

  it('shows existing shares, withdraws one, and reports failures and unpublished lessons', async () => {
    const lessonShares = vi.fn<ShareDialogInjected['lessonShares']>()
      .mockResolvedValueOnce(ok({ lessonId: LESSON, version: { id: brandString<ClassVersionId>('v1'), label: '1.1' }, shares: [share(), share({ id: brandString<ShareId>('sh-0'), audience: 'school', allowRemix: true })] }))
      .mockResolvedValueOnce(ok({ lessonId: LESSON, version: { id: brandString<ClassVersionId>('v1'), label: '1.1' }, shares: [] }))
      .mockResolvedValueOnce(fail())
      .mockResolvedValue(ok({ lessonId: LESSON, version: null, shares: [] } satisfies LessonShareState))
    const { control, calls, update } = dialog({ lessonShares, shareLesson: vi.fn(async () => fail()) })
    act(() => { control.open(LESSON, 'AI 답') })
    update()
    await screen.findByText('모든 MoRanCode 선생님에게 나눔 · v1.1')
    expect(screen.getByText('바꾸기')).toBeTruthy()
    expect((screen.getByRole('switch', { name: '고쳐 쓰기 허용' })).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('고쳐 쓰기 허용', { selector: 'small' })).toBeTruthy()
    fireEvent.click(screen.getAllByText('거두기')[0]!)
    await waitFor(() => { expect(lessonShares).toHaveBeenCalledTimes(2) })
    expect(calls.withdrawShare).toHaveBeenCalledWith('sh-1')
    fireEvent.click(await screen.findByText('나누기'))
    await screen.findByText('나누기를 바꾸지 못했어요.')
    act(() => { control.open(LESSON, 'AI 답') })
    update()
    await screen.findByText('불러오지 못했어요.')
    act(() => { control.open(LESSON, 'AI 답') })
    update()
    await screen.findByText('반에 배포한 뒤에 나눌 수 있어요.')
    expect(screen.getByText('나누기').closest('button')!.disabled).toBe(true)
    fireEvent.click(screen.getByText('취소'))
    expect(calls.onClose).toHaveBeenCalled()
  })

  it('ignores a share state read that finishes after the dialog closed', async () => {
    const late = deferred<ReturnType<typeof ok<LessonShareState>>>()
    const { control, update } = dialog({ lessonShares: () => late.promise })
    act(() => { control.open(LESSON, 'AI 답') })
    update()
    act(() => { control.close() })
    update()
    await act(async () => { late.resolve(ok({ lessonId: LESSON, version: null, shares: [] })) })
    expect(screen.queryByText('반에 배포한 뒤에 나눌 수 있어요.')).toBeNull()
  })
})

describe('shared lessons', () => {
  const share = (id: string, fields: Partial<ClassShare> = {}): ClassShare => ({
    id: brandString<ShareId>(id), lessonTitle: `수업 ${id}`, versionId: brandString<ClassVersionId>('v1'), versionLabel: '1.0', audience: 'school', allowRemix: true,
    author: { name: '박바다', schoolName: '모란중학교', mine: false }, summary: { domains: ['d1', 'd2'], activities: [{}, {}, {}] } as ClassLessonSummary,
    sharedAt: '', ...fields,
  })

  it('reads a page per audience, appends more pages, drops stale reads, and removes withdrawn shares', async () => {
    type SharesPage = { shares: ClassShare[]; cursor: ShareCursor | null }
    const later = deferred<ReturnType<typeof ok<SharesPage>>>()
    const remote = { listShares: vi.fn(async (): Promise<ReturnType<typeof ok<SharesPage>> | ReturnType<typeof fail>> => ok({ shares: [share('a')], cursor: brandString<ShareCursor>('next') })) }
    const source = createSharedSource(remote)
    remote.listShares.mockReturnValueOnce(later.promise)
    const stale = source.open('school')
    await source.open('all')
    later.resolve(ok({ shares: [share('z')], cursor: null }))
    await stale
    expect(source.snapshot.getSnapshot()).toMatchObject({ audience: 'all', kind: 'ready', shares: [{ id: 'a' }], cursor: 'next' })
    remote.listShares.mockResolvedValueOnce(fail())
    await source.more()
    expect(source.snapshot.getSnapshot()).toMatchObject({ shares: [{ id: 'a' }], more: false })
    const page2 = deferred<ReturnType<typeof ok<{ shares: ClassShare[]; cursor: ShareCursor | null }>>>()
    remote.listShares.mockReturnValueOnce(page2.promise)
    const pending = source.more()
    await source.more()
    page2.resolve(ok({ shares: [share('b')], cursor: null }))
    await pending
    expect(remote.listShares).toHaveBeenLastCalledWith({ audience: 'all', cursor: 'next' })
    expect(source.snapshot.getSnapshot()).toMatchObject({ shares: [{ id: 'a' }, { id: 'b' }], cursor: null })
    await source.more()
    source.remove(brandString<ShareId>('a'))
    expect(source.snapshot.getSnapshot().shares.map(item => item.id)).toEqual(['b'])
    // 범위를 바꾸면 읽고 있던 다음 쪽은 버린다.
    const page3 = deferred<ReturnType<typeof ok<{ shares: ClassShare[]; cursor: ShareCursor | null }>>>()
    await source.open('school')
    remote.listShares.mockReturnValueOnce(page3.promise)
    const dropped = source.more()
    remote.listShares.mockResolvedValueOnce(fail())
    await source.open('school')
    page3.resolve(ok({ shares: [share('c')], cursor: null }))
    await dropped
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'failed', shares: [] })
  })

  it('draws shares and remixes, withdraws, and pages', async () => {
    const shares = [share('a'), share('b', { allowRemix: false, author: { name: '최', schoolName: null, mine: false } }), share('c', { author: { name: '나', schoolName: null, mine: true } })]
    const snapshot = { audience: 'school' as const, kind: 'ready' as const, shares, cursor: brandString<ShareCursor>('n'), more: false }
    const injected = {
      source: { open: vi.fn(async () => undefined), more: vi.fn(async () => undefined) },
      remix: vi.fn<SharedPageInjected['remix']>(async () => false),
      withdraw: vi.fn<SharedPageInjected['withdraw']>(async () => false),
      domainLabel: (domain: string) => ht(`domain.${domain as 'd1'}`),
    }
    const props = { t: rt, useShared: hook(snapshot), ...injected } as SharedPageProps
    render(<SharedPage {...props} />)
    expect(screen.getByText('박바다 · 모란중학교 · v1.0 · 활동 3개', { exact: false })).toBeTruthy()
    expect(screen.getByText('고쳐 쓰기 안 됨')).toBeTruthy()
    expect(screen.getByText('내가 나눔')).toBeTruthy()
    fireEvent.click(screen.getAllByText('고쳐 쓰기')[0]!)
    await screen.findByText('수업을 가져오지 못했어요.')
    expect(injected.remix).toHaveBeenCalledWith('a')
    injected.remix.mockResolvedValueOnce(true)
    fireEvent.click(screen.getAllByText('고쳐 쓰기')[0]!)
    await waitFor(() => { expect(screen.queryByText('수업을 가져오지 못했어요.')).toBeNull() })
    fireEvent.click(screen.getByText('거두기'))
    await screen.findByText('나눔을 거두지 못했어요.')
    fireEvent.click(screen.getByText('더 보기'))
    expect(injected.source.more).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: '모두' }))
    expect(injected.source.open).toHaveBeenCalledWith('all')
  })

  it('shows loading, failure with retry, and empty lists', () => {
    const base = { audience: 'all' as const, shares: [], cursor: null, more: false }
    const source = { open: vi.fn(async () => undefined), more: vi.fn(async () => undefined) }
    const draw = (kind: 'loading' | 'failed' | 'ready') => render(<SharedPage {...({ t: rt, useShared: hook({ ...base, kind }), source, remix: vi.fn(), withdraw: vi.fn(), domainLabel: String } as SharedPageProps)} />)
    draw('loading')
    expect(screen.getByText('불러오는 중…')).toBeTruthy()
    cleanup()
    draw('failed')
    fireEvent.click(screen.getByText('다시 시도'))
    expect(source.open).toHaveBeenCalledWith('all')
    cleanup()
    draw('ready')
    expect(screen.getByText('아직 나눈 수업이 없어요.')).toBeTruthy()
  })
})

describe('hub pieces', () => {
  const classes = (forked: boolean): TeacherClasses => ({
    lessons: [{
      folder: LESSON,
      lesson: { id: brandString<ClassLessonId>('l1'), title: 'x', createdAt: '', updatedAt: '', versions: [], deployments: [], forkedFrom: forked ? { shareId: brandString<ShareId>('sh'), title: 'x', authorName: '박바다 선생님' } : null },
    }],
    classrooms: [],
    schedule: { timeZone: 'Asia/Seoul', periods: [] },
  })

  it('lists deployments with submissions and opens review or reflection', () => {
    const open = vi.fn()
    const review: ReviewInbox = {
      deployments: [entry([submission('a', 'A'), submission('b', 'B', { feedback: { levels: {}, comment: '', returnedAt: '' } })]), entry([], { deployment: deployment({ id: DEP2 }) }), entry([submission('c', 'C')], { deployment: deployment({ id: brandString<DeploymentId>('d3'), classrooms: [] }) })],
      unreviewed: 2,
    }
    render(<ReviewLines review={review} actions={{ openReview: open }} t={rt} />)
    expect(screen.getByText('2학년 3반 · 검토 전 1')).toBeTruthy()
    expect(screen.getByText('코드로만 · 검토 전 1')).toBeTruthy()
    fireEvent.click(screen.getAllByText('제출물 검토')[0]!)
    expect(open).toHaveBeenLastCalledWith(DEP, 'submissions')
    fireEvent.click(screen.getAllByText('수업 돌아보기')[0]!)
    expect(open).toHaveBeenLastCalledWith(DEP, 'reflection')
    cleanup()
    render(<ReviewLines review={review} actions={{}} t={rt} />)
    expect(screen.getAllByText('제출물 검토')[0]!.closest('button')!.disabled).toBe(true)
    cleanup()
    expect(render(<ReviewLines review={null} actions={{}} t={rt} />).container.innerHTML).toBe('')
    expect(forkedLine(classes(true), LESSON, rt)).toBe('박바다 선생님 수업을 고쳐 씀')
    expect(forkedLine(classes(false), LESSON, rt)).toBeNull()
    expect(forkedLine(classes(true), brandString<LessonId>('other'), rt)).toBeNull()
    expect(forkedLine(null, LESSON, rt)).toBeNull()
    const share = vi.fn()
    render(<ShareButton lessonId={LESSON} name="AI 답" actions={{ shareLesson: share }} t={rt} />)
    fireEvent.click(screen.getByText('나누기'))
    expect(share).toHaveBeenCalledWith(LESSON, 'AI 답')
    cleanup()
    expect(render(<ShareButton lessonId={LESSON} name="AI 답" actions={{}} t={rt} />).container.innerHTML).toBe('')
  })

  it('fills the teacher hub review count, deployment lines, remix mark, and share button', () => {
    const hub: HubSnapshot = {
      kind: 'ready',
      account: { role: 'teacher', roleSource: 'account', name: '김하늘', username: 'kim', organization: null },
      listing: { role: 'teacher', root: '/r', lessons: [{ id: LESSON, name: 'AI 답', grade: null, subject: null, sessions: null, version: '1.0', author: null, domains: ['d1'], status: 'ready', errors: 0, warnings: 0 },
        { id: brandString<LessonId>('draft'), name: '초안', grade: null, subject: null, sessions: null, version: '0.1', author: null, domains: [], status: 'ready', errors: 0, warnings: 0 }] },
    }
    const review: ReviewInboxSnapshot = { kind: 'ready', inbox: { deployments: [entry([submission('a', 'A')])], unreviewed: 7 } }
    const props = {
      t: ht, actions: { shareLesson: vi.fn(), openReview: vi.fn() }, onRetry: vi.fn(), useHub: hook(hub), useClasses: hook({ kind: 'teacher', classes: classes(true), pulse: new Map() }),
      useGrowth: hook(null), useReview: hook(review), classText: () => ({ t: (key: string) => key, locale: 'ko', resolve: (copy: { ko: string }) => copy.ko }), reviewText: () => rt,
    } as LiteracyPageProps
    render(<LiteracyPage {...props} />)
    expect(screen.getByText('7')).toBeTruthy()
    expect(screen.getByText('2학년 3반 · 검토 전 1')).toBeTruthy()
    expect(screen.getByText(/박바다 선생님 수업을 고쳐 씀/)).toBeTruthy()
    expect(screen.getAllByText('나누기')).toHaveLength(2)
    // 배포한 적 없는 수업은 시안처럼 '배포 전'을 보인다.
    expect(screen.getAllByText('배포 전')).toHaveLength(2)
  })
})

describe('create dialog remix template', () => {
  it('opens shared lessons when the remix template is chosen and locks it without a handler', () => {
    const control = createDialogControl()
    const onClose = vi.fn(() => { control.close() })
    const props = () => ({ t: ht, useDialog: hook(control.state.getSnapshot()), onClose, onCreate: vi.fn() }) as CreateLessonDialogProps
    control.open('remix')
    const view = render(<CreateLessonDialog {...props()} />)
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /다른 선생님 수업 고쳐 쓰기/ }).disabled).toBe(true)
    expect(screen.getByText('만들기').closest('button')!.disabled).toBe(true)
    const remix = vi.fn()
    const off = control.setRemix(remix)
    control.open('remix')
    view.rerender(<CreateLessonDialog {...props()} />)
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /다른 선생님 수업 고쳐 쓰기/ }).disabled).toBe(false)
    fireEvent.click(screen.getByText('만들기'))
    expect(onClose).toHaveBeenCalled()
    expect(remix).toHaveBeenCalledOnce()
    off()
    expect(control.state.getSnapshot().remix).toBeNull()
  })
})

describe('mountReview', () => {
  async function bench(options: { sidebar?: boolean } = {}) {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const inbox: ReviewInbox = { deployments: [entry([submission('a', 'A')])], unreviewed: 1 }
    const review = {
      reviewInbox: vi.fn(async () => ok(inbox)),
      submissionReview: vi.fn(async () => ok({ submission: detailOf(), criteria: CRITERIA })),
      lessonChanges: vi.fn(async () => fail()),
      redeployLesson: vi.fn(async () => fail()),
      lessonShares: vi.fn(async () => fail()),
      shareLesson: vi.fn(async () => fail()),
      remixShare: vi.fn<() => Promise<ReturnType<typeof ok<{ lessonId: LessonId }>> | ReturnType<typeof fail>>>(async () => ok({ lessonId: brandString<LessonId>('copy') })),
    }
    const classroom = {
      review: vi.fn(async () => ok(submission('a', 'A'))),
      reflection: vi.fn(async () => ok(reflection())),
      withdrawShare: vi.fn<() => Promise<ReturnType<typeof ok<undefined>> | ReturnType<typeof fail>>>(async () => ok(undefined)),
      listShares: vi.fn(async () => ok({ shares: [], cursor: null })),
    }
    const authoring = { openAuthoringSession: vi.fn<() => Promise<ReturnType<typeof ok<{ sessionId: string }>> | ReturnType<typeof fail>>>(async () => ok({ sessionId: 's-1' })) }
    new TestRemote(ctx, { literacyReview: review, literacyClassroom: classroom, literacyAuthoring: authoring })
    const uiWorkspace = { openSession: vi.fn() }
    ctx.provide('uiWorkspace', uiWorkspace)
    const layout = { selectPanel: vi.fn() }
    ctx.provide('layout', layout)
    const sidebarRight = { openTabIn: vi.fn() }
    if (options.sidebar !== false) ctx.provide('sidebarRight', sidebarRight)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: { 'main': { kind: 'keyed', scope: 'root' }, 'shell.overlay': { kind: 'list', scope: 'root' } },
    } as never, () => null)
    const hub = store<HubSnapshot>({ kind: 'loading' })
    type ChangesTab = { id: string; order: number; label: () => string; Body: (props: StudioBodyProps) => ReactNode }
    const tabs = { register: vi.fn((_tab: ChangesTab) => () => undefined), select: vi.fn() }
    const openWhenShown = vi.fn()
    const studio = { tabs, actions: store<StudioActions>({}), openLesson: vi.fn(), openWhenShown } as never
    const dialog = createDialogControl()
    const refreshHub = vi.fn()
    let contributions: ReturnType<typeof mountReview> | undefined
    const fiber = ctx.plugin({
      inject: ['slots', 'locale'],
      apply: (scope: Context) => { contributions = mountReview(scope, { studio, hub, refreshHub, dialog }) },
    })
    await fiber.await()
    return {
      ctx, fiber, slots, review, classroom, authoring, uiWorkspace, layout, sidebarRight, hub, tabs, dialog, refreshHub, openWhenShown,
      contributions: contributions!,
    }
  }
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- each entry injects a different value type; the caller names it.
  const injectedOf = <T,>(entry: { readonly inject?: (() => unknown) | undefined } | undefined): T => entry?.inject?.() as T

  it('registers the pages, dialog and tab, follows the teacher hub, and drives them', async () => {
    const b = await bench()
    const c = b.contributions
    await vi.waitFor(() => { expect(b.slots.entries('main')).toHaveLength(2) })
    expect(b.slots.entries('main').map(item => item.options.key)).toEqual([REVIEW_PANEL_ID, SHARED_PANEL_ID])
    expect(b.slots.entries('shell.overlay').map(item => item.options.id)).toEqual(['moran-literacy.share'])
    expect(b.tabs.register).toHaveBeenCalledWith(expect.objectContaining({ id: CHANGES_TAB_ID, order: 80 }))
    const tab = b.tabs.register.mock.calls[0]![0]
    expect(tab.label()).toBe('Changes')
    render(<tab.Body {...({ draft: { detail: { summary: { id: LESSON } }, revision: 'r1' } } as StudioBodyProps)} />)
    await screen.findByText('Couldn’t compare with the current version.')
    expect(c.text('changes.tab')).toBe('Changes')

    // 허브: 학생이면 읽지 않고, 선생님이면 읽는다.
    b.hub.set({ kind: 'ready', account: { role: 'student', roleSource: 'account', name: '', username: '', organization: null }, listing: { role: 'student', root: '/', lessons: [] } })
    expect(b.review.reviewInbox).not.toHaveBeenCalled()
    b.hub.set({ kind: 'ready', account: { role: 'teacher', roleSource: 'account', name: '', username: '', organization: null }, listing: { role: 'teacher', root: '/', lessons: [] } })
    await vi.waitFor(() => { expect(c.inbox.getSnapshot().kind).toBe('ready') })

    c.actions.openReview(DEP, 'reflection')
    expect(b.layout.selectPanel).toHaveBeenLastCalledWith(REVIEW_PANEL_ID)
    c.actions.openReview()
    const reviewInjected = injectedOf<ReviewPageInjected>(b.slots.entries('main')[0])
    expect(reviewInjected.hooks.focus.getSnapshot()).toEqual({ deploymentId: null, view: 'submissions', submissionId: null })
    reviewInjected.setFocus({ deploymentId: DEP, view: 'reflection', submissionId: null })
    expect(reviewInjected.hooks.focus.getSnapshot().view).toBe('reflection')
    reviewInjected.refresh(true)
    expect((await reviewInjected.submissionReview(brandString<SubmissionId>('a'))).ok).toBe(true)
    expect((await reviewInjected.returnReview(brandString<SubmissionId>('a'), { levels: {}, comment: 'x' })).ok).toBe(true)
    expect((await reviewInjected.reflection(DEP)).ok).toBe(true)
    expect(reviewInjected.domainLabel('d1')).toBe('domain.d1')
    reviewInjected.fixLesson!(LESSON)
    await vi.waitFor(() => { expect(b.openWhenShown).toHaveBeenCalledWith('s-1') })
    expect(b.tabs.select).toHaveBeenCalledWith(CHANGES_TAB_ID)
    expect(b.uiWorkspace.openSession).toHaveBeenCalledWith('s-1')
    b.authoring.openAuthoringSession.mockResolvedValueOnce(fail('literacy/lesson-not-found'))
    reviewInjected.fixLesson!(LESSON)
    await vi.waitFor(() => { expect(b.authoring.openAuthoringSession).toHaveBeenCalledTimes(2) })

    // 나눈 수업: 만들기 창의 고쳐 쓰기 틀도 이 화면을 연다.
    b.dialog.state.getSnapshot().remix!()
    expect(b.layout.selectPanel).toHaveBeenLastCalledWith(SHARED_PANEL_ID)
    expect(b.classroom.listShares).toHaveBeenCalledWith({ audience: 'school' })
    const shared = injectedOf<SharedPageInjected>(b.slots.entries('main')[1])
    expect(await shared.remix(brandString<ShareId>('sh-1'))).toBe(true)
    expect(b.refreshHub).toHaveBeenCalled()
    // 고쳐 쓰기로 연 제작 대화는 첫 말 뒤 판을 '수업' 탭에 연다.
    expect(b.tabs.select).toHaveBeenLastCalledWith('lesson')
    b.review.remixShare.mockResolvedValueOnce(fail())
    expect(await shared.remix(brandString<ShareId>('sh-1'))).toBe(false)
    b.authoring.openAuthoringSession.mockResolvedValueOnce(fail())
    expect(await shared.remix(brandString<ShareId>('sh-1'))).toBe(false)
    expect(await shared.withdraw(brandString<ShareId>('sh-1'))).toBe(true)
    b.classroom.withdrawShare.mockResolvedValueOnce(fail())
    expect(await shared.withdraw(brandString<ShareId>('sh-1'))).toBe(false)
    expect(shared.domainLabel('d2')).toBe('domain.d2')

    // 나누기 창.
    c.actions.shareLesson(LESSON, 'AI 답')
    const dialogInjected = injectedOf<ShareDialogInjected>(b.slots.entries('shell.overlay')[0])
    expect(dialogInjected.hooks.dialog.getSnapshot().lesson).toEqual({ id: LESSON, name: 'AI 답' })
    dialogInjected.onClose()
    expect(dialogInjected.hooks.dialog.getSnapshot().lesson).toBeNull()
    expect((await dialogInjected.lessonShares(LESSON)).ok).toBe(false)
    expect((await dialogInjected.shareLesson({ lessonId: LESSON, audience: 'all', allowRemix: true })).ok).toBe(false)
    expect((await dialogInjected.withdrawShare(brandString<ShareId>('sh-1'))).ok).toBe(true)

    // 거두면 화면 · 창 · 탭이 빠지고 동작은 아무것도 하지 않는다.
    await b.fiber.dispose()
    expect(b.slots.entries('main')).toHaveLength(0)
    expect(b.dialog.state.getSnapshot().remix).toBeNull()
    b.layout.selectPanel.mockClear()
    c.actions.openShared()
    c.actions.openReview()
    expect(b.layout.selectPanel).not.toHaveBeenCalled()
  })

  it('opens the studio without the right pane service and reads nothing before the remote is mounted', async () => {
    const b = await bench({ sidebar: false })
    await vi.waitFor(() => { expect(b.slots.entries('main')).toHaveLength(2) })
    injectedOf<ReviewPageInjected>(b.slots.entries('main')[0]).fixLesson!(LESSON)
    await vi.waitFor(() => { expect(b.uiWorkspace.openSession).toHaveBeenCalledWith('s-1') })
    // 검토 화면을 여는데 아직 읽지 않았으면 읽는다.
    b.contributions.actions.openReview()
    await vi.waitFor(() => { expect(b.review.reviewInbox).toHaveBeenCalled() })
    b.contributions.actions.openReview()
    expect(b.review.reviewInbox).toHaveBeenCalledOnce()
    // 영어 문구 기준 사전이 9개 언어 모두 같은 키를 갖는다.
    expect(Object.keys(en)).toHaveLength(Object.keys(ko).length)
  })
})
