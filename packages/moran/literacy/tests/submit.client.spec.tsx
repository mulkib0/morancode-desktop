// @vitest-environment jsdom
/** 돌아보기 카드 · 선생님께 내기 창 · 내기 칸 · 학생 성장 지도(U5-submit-growth). */

import { Context } from '@deepseek-ai/cordis'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { RemoteError, TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { ClassSubmission, LessonCard, LessonSessionState, LiteracyAccount, SubmissionPlan } from '../src/types.ts'
import { addedText, GrowthMap } from '../src/client/DomainMap.tsx'
import { feedbackEntries, feedbackLevel, growthOf } from '../src/client/growth/model.ts'
import { mountGrowth } from '../src/client/growth/mount.ts'
import { createGrowthSource, type GrowthRemote, type GrowthSnapshot } from '../src/client/growth/source.ts'
import type { HubSnapshot } from '../src/client/hub-source.ts'
import { LiteracyPage, type LiteracyPageProps } from '../src/client/LiteracyPage.tsx'
import { ko as hubKo } from '../src/client/locales.ts'
import { ko as lessonKo } from '../src/client/lesson/locales.ts'
import type { LessonT } from '../src/client/lesson/model.ts'
import { createLessonViewRegistry } from '../src/client/lesson/registry.ts'
import type { LiteracyT } from '../src/client/parts.tsx'
import { createSubmitControl, failureText, type PlanEntry, type SubmitControl, type SubmitRemote, type SubmitT } from '../src/client/submit/control.ts'
import { en as submitEn, ko as submitKo } from '../src/client/submit/locales.ts'
import { checkRows, lessonFinished, reflectionPrompts } from '../src/client/submit/model.ts'
import { mountSubmit, REFLECT_VIEW, SUBMIT_PANEL_ID } from '../src/client/submit/mount.ts'
import { ReflectCard } from '../src/client/submit/ReflectCard.tsx'
import { SubmitDialog } from '../src/client/submit/SubmitDialog.tsx'
import { SubmitPanel } from '../src/client/submit/SubmitPanel.tsx'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

function translator<D extends Record<string, string>>(dict: D) {
  return (key: keyof D, params?: Readonly<Record<string, string | number>>) =>
    (dict[key] as string).replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))
}
const t: SubmitT = translator(submitKo)
const hubT = translator(hubKo) as LiteracyT
const lessonT: LessonT = translator(lessonKo)

const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code: string, details: object) => ({ ok: false as const, error: new RemoteError(code as never, 'x', details as never) })
const SERVER_COPY = { code: 'server_error', copy: { ko: '서버 오류예요.', en: 'Server error.' } }
const SESSION = 'session-1' as SessionId

function submission(fields: Omit<Partial<ClassSubmission>, 'id'> & { readonly id?: string } = {}): ClassSubmission {
  return {
    id: 'sub-1', sessionId: 'class-1', deploymentId: 'dep-1', lessonTitle: 'AI 답, 믿어도 될까?', versionLabel: '1.0',
    student: { id: 'u1', name: '이도윤' }, submittedAt: '2026-12-02T00:00:00Z', domains: ['d1'], suggestedLevels: {}, feedback: null,
    ...fields,
  } as ClassSubmission
}

const feedback = (levels: Record<string, 'basic' | 'mid' | 'advanced'>, returnedAt = '2026-12-02T00:00:00Z', comment = '') => ({ levels, comment, returnedAt })

const ACTIVITIES = [
  { order: 1, id: '01-예측-먼저', name: '예측 먼저', description: '', kind: 'predict-first', domains: ['d1'], stage: 0, card: '', prompt: '' },
  { order: 2, id: '02-돌아보기', name: '돌아보기', description: '', kind: 'reflect', domains: ['d1'], stage: 1, card: '오늘 AI 답을 그대로 믿지 않아도 됐던 때는 언제였나요?', prompt: '' },
] as const

function lessonState(
  fields: { done?: boolean; excluded?: boolean; cards?: readonly { activity: number; card: LessonCard }[] } = {},
): LessonSessionState {
  return {
    binding: { name: 'AI 답, 믿어도 될까?', stages: ['예측', '돌아보기'], activities: ACTIVITIES, excluded: fields.excluded ?? false } as Partial<LessonSessionState['binding']>,
    stage: 1,
    activity: 2,
    activities: ['done', fields.done === true ? 'done' : 'active'],
    cards: (fields.cards ?? []).map((entry, index) => ({ ...entry, time: index })),
  } as Pick<LessonSessionState, 'binding' | 'stage' | 'activity' | 'activities' | 'cards'> as LessonSessionState
}

function plan(fields: Partial<SubmissionPlan> = {}): SubmissionPlan {
  return {
    sessionId: SESSION, blocked: null, watch: 'conversation', transcript: true, previous: null,
    counts: { predictions: 1, questionComparisons: 1, verifications: 1, claims: 3, criteriaChecks: 0, reflection: true },
    ...fields,
  }
}

describe('growth map', () => {
  it('derives levels from feedback, adds pending submissions as this lesson, clamps at 100, and orders feedback newest first', () => {
    expect(feedbackLevel(feedback({}))).toBe('basic')
    expect(feedbackLevel(feedback({ a: 'mid', b: 'advanced' }))).toBe('advanced')
    expect(feedbackLevel(feedback({ a: 'basic', b: 'mid', c: 'basic' }))).toBe('basic')
    expect(growthOf([])).toBeNull()
    const growth = growthOf([
      submission({ id: 'a', domains: ['d1', 'd1', 'd2'], feedback: feedback({ x: 'mid' }) }),
      submission({ id: 'b', domains: ['d1', 'd2'] }),
      ...Array.from({ length: 8 }, (_, index) => submission({ id: `c${String(index)}`, domains: ['d3'], feedback: feedback({ x: 'advanced' }) })),
      submission({ id: 'd', domains: ['d3'] }),
    ])
    expect(growth).toEqual({
      domains: { d1: { score: 10, added: 5 }, d2: { score: 10, added: 5 }, d3: { score: 100, added: 0 }, d4: { score: 0, added: 0 } },
      added: ['d1', 'd2'],
      submitted: [
        { deploymentId: 'dep-1', submittedAt: '2026-12-02T00:00:00Z' },
        { deploymentId: 'dep-1', submittedAt: '2026-12-02T00:00:00Z' },
        ...Array.from({ length: 9 }, () => ({ deploymentId: 'dep-1', submittedAt: '2026-12-02T00:00:00Z' })),
      ],
    })
    expect(feedbackEntries([
      submission({ id: 'old', feedback: feedback({ x: 'basic' }, '2026-11-01T00:00:00Z', ' 좋아요 ') }),
      submission({ id: 'none' }),
      submission({ id: 'new', lessonTitle: '추천', feedback: { ...feedback({ x: 'mid' }, '2026-12-01T00:00:00Z'), reviewerName: '김하늘' } }),
    ])).toEqual([
      { id: 'new', comment: '', lesson: '추천', level: 'mid', returnedAt: '2026-12-01T00:00:00Z', reviewer: '김하늘' },
      { id: 'old', comment: '좋아요', lesson: 'AI 답, 믿어도 될까?', level: 'basic', returnedAt: '2026-11-01T00:00:00Z', reviewer: null },
    ])
  })

  it('draws the plus segment for pending growth and names the added domains', () => {
    const one = growthOf([submission({ domains: ['d4'] })])
    const { container } = render(<GrowthMap growth={one} t={hubT} />)
    expect(container.querySelectorAll('[data-growth-plus]')).toHaveLength(1)
    expect(screen.getByText('이번 수업으로 AI 바꾸기가 늘었어요.')).toBeTruthy()
    expect(addedText(['d1', 'd2', 'd3'], hubT)).toBe('이번 수업으로 3개 영역이 늘었어요.')
    cleanup()
    const reviewed = render(<GrowthMap growth={growthOf([submission({ feedback: feedback({}) })])} t={hubT} />)
    expect(reviewed.container.querySelector('[data-growth-added]')).toBeNull()
  })

  it('feeds the student hub from the submissions hook', () => {
    const student: LiteracyAccount = { role: 'student', roleSource: 'account', name: '이도윤', username: 'u', organization: null }
    const hub: HubSnapshot = { kind: 'ready', account: student, listing: { role: 'student', root: '/s', lessons: [] } }
    const props = {
      t: hubT, actions: {}, onRetry: vi.fn(), useHub: <T,>(select: (snapshot: HubSnapshot) => T) => select(hub),
      useClasses: <T,>(select: (snapshot: { kind: 'none' }) => T) => select({ kind: 'none' }),
      useGrowth: <T,>(select: (snapshot: GrowthSnapshot) => T) => select([submission({ feedback: feedback({ x: 'mid' }, '2026-12-01T00:00:00Z', '잘했어요') })]),
      classText: () => ({ t: (key: string) => key, locale: 'ko', resolve: (copy: { ko: string }) => copy.ko }),
      useReview: <T,>(select: (snapshot: { kind: 'none' }) => T) => select({ kind: 'none' }),
      reviewText: () => (key: string) => key,
    } as LiteracyPageProps
    render(<LiteracyPage {...props} />)
    expect(screen.getByText('“잘했어요”')).toBeTruthy()
    expect(screen.getByText('AI 답, 믿어도 될까? · 중간')).toBeTruthy()
  })

  it('reads my submissions, keeps the last value on failure, drops stale reads, and clears without a remote', async () => {
    const source = createGrowthSource()
    await source.refresh()
    expect(source.snapshot.getSnapshot()).toBeNull()
    let finish: (value: Awaited<ReturnType<GrowthRemote['mySubmissions']>>) => void = () => undefined
    const remote = { mySubmissions: vi.fn(async () => ok([submission()]) as Awaited<ReturnType<GrowthRemote['mySubmissions']>>) }
    source.setRemote(remote)
    await source.refresh()
    expect(source.snapshot.getSnapshot()).toHaveLength(1)
    remote.mySubmissions.mockResolvedValueOnce(fail('literacy/classroom', SERVER_COPY))
    await source.refresh()
    expect(source.snapshot.getSnapshot()).toHaveLength(1)
    remote.mySubmissions.mockImplementationOnce(() => new Promise((done) => { finish = done }))
    const stale = source.refresh()
    await source.refresh()
    finish(ok([]))
    await stale
    expect(source.snapshot.getSnapshot()).toHaveLength(1)
    source.setRemote(null)
    expect(source.snapshot.getSnapshot()).toBeNull()
  })

  it('rereads my submissions whenever the hub reloads as a student, and stops when the class remote goes away', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    const mySubmissions = vi.fn(async () => ok([submission()]))
    new TestRemote(ctx, { literacyClassroom: { mySubmissions } })
    const account = (role: 'teacher' | 'student'): HubSnapshot =>
      ({ kind: 'ready', account: { role, roleSource: 'account', name: 'n', username: 'u', organization: null }, listing: { role, root: '/', lessons: [] } })
    const hub = createSnapshotStore<HubSnapshot>({ kind: 'loading' }, { flush: 'sync' })
    let source: ReturnType<typeof mountGrowth> | undefined
    const fiber = ctx.plugin({ apply: (scope: Context) => { source = mountGrowth(scope, hub) } })
    await fiber.await()
    await vi.waitFor(() => { expect(source).toBeDefined() })
    expect(mySubmissions).not.toHaveBeenCalled()
    hub.set(account('teacher'))
    expect(mySubmissions).not.toHaveBeenCalled()
    hub.set(account('student'))
    await vi.waitFor(() => { expect(source?.snapshot.getSnapshot()).toHaveLength(1) })
    expect(mySubmissions).toHaveBeenCalledOnce()
    await fiber.dispose()
    expect(source?.snapshot.getSnapshot()).toBeNull()
  })
})

describe('submit model', () => {
  it('picks reflection questions, check rows, and the finished lesson', () => {
    expect(reflectionPrompts('## 안내\n- 언제 믿지 않아도 됐나요?\n2. 다음엔 무엇을 바꿀까요？\n끝.', '돌아보기')).toEqual(['언제 믿지 않아도 됐나요?', '다음엔 무엇을 바꿀까요？'])
    expect(reflectionPrompts('오늘 한 일을 쓰고\n바꿀 점을 적어 보세요.', '돌아보기')).toEqual(['오늘 한 일을 쓰고 바꿀 점을 적어 보세요.'])
    expect(reflectionPrompts('  \n', '돌아보기')).toEqual(['돌아보기'])
    expect(checkRows(plan().counts)).toEqual([
      { part: 'predictions', count: 1 }, { part: 'questionComparisons', count: 1 }, { part: 'verifications', count: 3 }, { part: 'reflection', count: 1 },
    ])
    expect(checkRows({ predictions: 0, questionComparisons: 0, verifications: 0, claims: 0, criteriaChecks: 2, reflection: false })).toEqual([{ part: 'criteriaChecks', count: 2 }])
    expect(lessonFinished(lessonState({ done: true }))).toBe(true)
    expect(lessonFinished(lessonState())).toBe(false)
    expect(lessonFinished({ ...lessonState(), activities: [] })).toBe(false)
  })
})

describe('submit control', () => {
  function control(remote: Partial<Record<keyof SubmitRemote, ReturnType<typeof vi.fn>>>) {
    const host = { t, resolve: (copy: { ko: string }) => copy.ko, toast: vi.fn(), submitted: vi.fn() }
    return { control: createSubmitControl(remote as never, host), host }
  }

  it('loads plans per conversation, drops stale reads, opens and closes the dialog', async () => {
    type PlanResult = ReturnType<typeof ok<SubmissionPlan>> | ReturnType<typeof fail>
    let finish: (value: PlanResult) => void = () => undefined
    const submissionPlan = vi.fn(async (): Promise<PlanResult> => ok(plan()))
    const { control: c } = control({ submissionPlan })
    submissionPlan.mockImplementationOnce(() => new Promise((done) => { finish = done }))
    const stale = c.load(SESSION)
    expect(c.plans.getSnapshot().get(SESSION)).toEqual({ kind: 'loading' })
    c.open(SESSION)
    expect(c.dialog.getSnapshot()).toBe(SESSION)
    await vi.waitFor(() => { expect(c.plans.getSnapshot().get(SESSION)).toEqual({ kind: 'ready', plan: plan() }) })
    finish(fail('literacy/classroom', SERVER_COPY))
    await stale
    expect(c.plans.getSnapshot().get(SESSION)).toMatchObject({ kind: 'ready' })
    submissionPlan.mockResolvedValueOnce(fail('gateway/internal', {}))
    await c.load(SESSION)
    expect(c.plans.getSnapshot().get(SESSION)).toEqual({ kind: 'failed', message: submitKo['dialog.failed'] })
    c.close()
    expect(c.dialog.getSnapshot()).toBeNull()
  })

  it('submits, toasts, rereads growth, and reports failures in words', async () => {
    const submissionPlan = vi.fn(async () => ok(plan()))
    type SubmitResult = ReturnType<typeof ok<{ submission: ClassSubmission; omittedMessages: number }>> | ReturnType<typeof fail>
    const submitLesson = vi.fn(async (): Promise<SubmitResult> => ok({ submission: submission(), omittedMessages: 0 }))
    const { control: c, host } = control({ submissionPlan, submitLesson })
    c.open(SESSION)
    expect(await c.submit(SESSION, ['reflection'])).toBeNull()
    expect(submitLesson).toHaveBeenCalledWith({ sessionId: SESSION, parts: ['reflection'] })
    expect(c.dialog.getSnapshot()).toBeNull()
    expect(host.toast).toHaveBeenLastCalledWith('냈어요')
    expect(host.submitted).toHaveBeenCalledOnce()
    submitLesson.mockResolvedValueOnce(ok({ submission: submission(), omittedMessages: 4 }))
    await c.submit(SESSION, [])
    expect(host.toast).toHaveBeenLastCalledWith('냈어요. 앞 대화 4개는 크기 한도 때문에 빠졌어요.')
    submitLesson.mockResolvedValueOnce(fail('literacy/classroom', { code: 'submission_reviewed', copy: { ko: 'r', en: 'r' } }))
    expect(await c.submit(SESSION, [])).toBe(submitKo['dialog.reviewed'])
    expect(host.submitted).toHaveBeenCalledTimes(2)

    const words = (code: string, details: object) => failureText(fail(code, details).error, host)
    expect(words('literacy/submit-blocked', { sessionId: SESSION, reason: 'not-class' })).toBe(submitKo['blocked.not-class'])
    expect(words('literacy/submission-too-large', { sessionId: SESSION, bytes: 9, limit: 1 })).toBe(submitKo['dialog.tooLarge'])
    expect(words('literacy/classroom', { code: 'too_large', copy: { ko: 'x', en: 'x' } })).toBe(submitKo['dialog.tooLarge'])
    expect(words('literacy/classroom', SERVER_COPY)).toBe('내지 못했어요. 서버 오류예요.')
    expect(words('literacy/classroom', { code: 'x' })).toBe(submitKo['dialog.failed'])
    expect(words('literacy/classroom', { code: 'x', copy: null })).toBe(submitKo['dialog.failed'])
    expect(words('literacy/classroom', null as never)).toBe(submitKo['dialog.failed'])
    expect(words('gateway/internal', SERVER_COPY)).toBe(submitKo['dialog.failed'])
  })
})

describe('reflect card', () => {
  function actionsOf(results: { submit?: boolean; advance?: boolean } = {}) {
    return {
      submit: vi.fn(async () => results.submit ?? true), advance: vi.fn(async () => results.advance ?? true), start: vi.fn(),
      openTab: vi.fn(), openFile: vi.fn(), draft: vi.fn(),
    }
  }

  it('asks the activity question, saves the reflection card, and finishes the activity', async () => {
    const actions = actionsOf()
    const state = lessonState()
    render(<ReflectCard state={state} activity={state.binding.activities[1]!} transcript={{ messages: [], tools: [] }} actions={actions as never} t={lessonT} domainLabel={domain => hubT(`domain.${domain}`)} drafts={{} as never} />)
    expect(screen.getByText('활동 2/2 · 돌아보기')).toBeTruthy()
    const save = screen.getByRole('button', { name: '남기기' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('오늘 AI 답을 그대로 믿지 않아도 됐던 때는 언제였나요?'), { target: { value: ' 출처를 확인했다 ' } })
    fireEvent.click(save)
    await vi.waitFor(() => { expect(actions.advance).toHaveBeenCalledOnce() })
    expect(actions.submit).toHaveBeenCalledWith({ kind: 'reflection', answers: [{ prompt: '오늘 AI 답을 그대로 믿지 않아도 됐던 때는 언제였나요?', text: '출처를 확인했다' }] })
  })

  it('does not finish the activity when the card is refused', async () => {
    const actions = actionsOf({ submit: false })
    const state = lessonState()
    render(<ReflectCard state={state} activity={{ ...state.binding.activities[1]!, card: '하나?\n둘?' }} transcript={{ messages: [], tools: [] }} actions={actions as never} t={lessonT} domainLabel={() => ''} drafts={{} as never} />)
    fireEvent.change(screen.getByLabelText('하나?'), { target: { value: 'a' } })
    fireEvent.change(screen.getByLabelText('둘?'), { target: { value: 'b' } })
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    await vi.waitFor(() => { expect(screen.getByRole('alert')).toBeTruthy() })
    expect(actions.advance).not.toHaveBeenCalled()
  })
})

describe('submit panel', () => {
  function panel(state: LessonSessionState | null | undefined, entry: PlanEntry | undefined) {
    const control = { open: vi.fn(), load: vi.fn(async () => undefined) }
    const props = {
      useProjection: () => state,
      usePlans: <T,>(select: (plans: ReadonlyMap<SessionId, PlanEntry>) => T) =>
        select(entry === undefined ? new Map() : new Map([[SESSION, entry]])),
      sessionId: SESSION, control: control as never, lessonT, domainLabel: () => '', t,
    } as Parameters<typeof SubmitPanel>[0]
    return { control, view: render(<SubmitPanel {...props} />), props }
  }

  it('stays hidden until the last activity is done, then opens the dialog when it finishes while watched', () => {
    const { control, view, props } = panel(undefined, undefined)
    expect(view.container.innerHTML).toBe('')
    view.rerender(<SubmitPanel {...props} useProjection={() => lessonState()} />)
    expect(view.container.innerHTML).toBe('')
    view.rerender(<SubmitPanel {...props} useProjection={() => lessonState({ done: true })} />)
    expect(control.open).toHaveBeenCalledWith(SESSION)
    expect(control.load).not.toHaveBeenCalled()
  })

  it('reloads the plan for an already finished conversation and shows the saved reflection with the submit button', () => {
    const reflection = { activity: 2, card: { kind: 'reflection' as const, answers: [{ prompt: 'q', text: '출처' }, { prompt: 'r', text: '쪽수' }] } }
    const { control } = panel(lessonState({ done: true, cards: [reflection] }), { kind: 'ready', plan: plan() })
    expect(control.load).toHaveBeenCalledWith(SESSION)
    expect(control.open).not.toHaveBeenCalled()
    expect(screen.getByText('출처 쪽수', { normalizer: text => text.replace(/\s+/g, ' ') })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '선생님께 내기' }))
    expect(control.open).toHaveBeenCalledWith(SESSION)
  })

  it('shows each state of the submit row', () => {
    const done = lessonState({ done: true })
    const { control } = panel(lessonState({ done: true, excluded: true }), undefined)
    expect(screen.getByText(submitKo['blocked.test'])).toBeTruthy()
    expect(control.load).not.toHaveBeenCalled()
    cleanup()
    panel(done, { kind: 'loading' })
    expect(screen.getByText(submitKo['panel.loading'])).toBeTruthy()
    cleanup()
    panel(done, undefined)
    expect(screen.getByText(submitKo['panel.loading'])).toBeTruthy()
    cleanup()
    const failed = panel(done, { kind: 'failed', message: '못 읽었어요' })
    fireEvent.click(screen.getByRole('button', { name: submitKo['panel.retry'] }))
    expect(failed.control.load).toHaveBeenCalledTimes(2)
    cleanup()
    panel(done, { kind: 'ready', plan: plan({ blocked: 'not-class' }) })
    expect(screen.getByText(submitKo['blocked.not-class'])).toBeTruthy()
    cleanup()
    panel(done, { kind: 'ready', plan: plan({ previous: { submittedAt: 'x', reviewed: true } }) })
    expect(screen.getByText(submitKo['panel.reviewed'])).toBeTruthy()
    cleanup()
    panel(done, { kind: 'ready', plan: plan({ previous: { submittedAt: 'x', reviewed: false } }) })
    expect(screen.getByText(submitKo['panel.submitted'])).toBeTruthy()
    expect(screen.getByRole('button', { name: submitKo['panel.resubmit'] })).toBeTruthy()
  })
})

describe('submit dialog', () => {
  function dialog(open: SessionId | null, entry: PlanEntry | undefined, submit = vi.fn(async () => null as string | null)) {
    const control = { close: vi.fn(), submit }
    const props = {
      useDialog: <T,>(select: (value: SessionId | null) => T) => select(open),
      usePlans: <T,>(select: (plans: ReadonlyMap<SessionId, PlanEntry>) => T) =>
        select(entry === undefined ? new Map() : new Map([[SESSION, entry]])),
      control: control as never, t,
    } as Parameters<typeof SubmitDialog>[0]
    render(<SubmitDialog {...props} />)
    return control
  }

  it('lists what goes in with the locked full conversation, lets the student leave parts out, and submits', async () => {
    const submit = vi.fn(async (): Promise<string | null> => '내지 못했어요.')
    const control = dialog(SESSION, { kind: 'ready', plan: plan({ previous: { submittedAt: 'x', reviewed: false } }) }, submit)
    const whole = screen.getByLabelText('대화 전체') as HTMLInputElement
    fireEvent.click(whole)
    expect(whole.checked).toBe(true)
    expect(screen.getByText(submitKo['dialog.transcriptLocked'])).toBeTruthy()
    expect(screen.getByText(submitKo['dialog.resubmit'])).toBeTruthy()
    expect(screen.getByLabelText('검증 기록 · 주장 3개')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('예측 1개'))
    fireEvent.click(screen.getByLabelText('질문 비교 1개'))
    fireEvent.click(screen.getByLabelText('질문 비교 1개'))
    fireEvent.click(screen.getByRole('button', { name: '내기' }))
    await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('내지 못했어요.') })
    expect(submit).toHaveBeenCalledWith(SESSION, ['questionComparisons', 'verifications', 'reflection'])
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    fireEvent.click(screen.getByRole('button', { name: submitKo['dialog.close'] }))
    expect(control.close).toHaveBeenCalledTimes(2)
    // 다른 무엇이든 한 칸에 남는 대화 전체는 그것만으로도 낼 수 있다.
    expect(submitEn['dialog.transcript']).toBe('Full conversation')
  })

  it('locks the submit button with a reason', () => {
    const counts = { predictions: 0, questionComparisons: 0, verifications: 0, claims: 0, criteriaChecks: 0, reflection: false }
    dialog(SESSION, { kind: 'ready', plan: plan({ transcript: false, watch: 'submission' as never, counts }) })
    expect(screen.getByText(submitKo['dialog.nothing'])).toBeTruthy()
    expect(screen.getByRole('button', { name: '내기' })).toHaveProperty('disabled', true)
    expect(screen.queryByLabelText('대화 전체')).toBeNull()
    cleanup()
    dialog(SESSION, { kind: 'ready', plan: plan({ previous: { submittedAt: 'x', reviewed: true } }) })
    expect(screen.getByText(submitKo['dialog.reviewed'])).toBeTruthy()
    expect(screen.queryByText(submitKo['dialog.resubmit'])).toBeNull()
    cleanup()
    dialog(SESSION, { kind: 'ready', plan: plan({ blocked: 'signed-out' }) })
    expect(screen.getByText(submitKo['blocked.signed-out'])).toBeTruthy()
  })

  it('shows nothing when closed, then loading and failure while the plan is read', () => {
    dialog(null, undefined)
    expect(screen.queryByRole('dialog')).toBeNull()
    dialog(SESSION, undefined)
    expect(screen.getByText(submitKo['dialog.loading'])).toBeTruthy()
    cleanup()
    dialog(SESSION, { kind: 'loading' })
    expect(screen.getByText(submitKo['dialog.loading'])).toBeTruthy()
    cleanup()
    dialog(SESSION, { kind: 'failed', message: '못 읽었어요' })
    expect(screen.getByRole('alert').textContent).toBe('못 읽었어요')
  })
})

describe('submit mount', () => {
  it('registers the reflect card, the dock panel per conversation, the dialog and the toast, and removes them on dispose', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const submitLesson = vi.fn(async () => ok({ submission: submission(), omittedMessages: 0 }))
    new TestRemote(ctx, { literacySubmit: { submissionPlan: vi.fn(async () => ok(plan())), submitLesson } })
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: { 'shell.overlay': { kind: 'list', scope: 'root' }, 'conversation.input.dock': { kind: 'list', scope: 'session' } },
    } as never, () => null)
    const views = createLessonViewRegistry()
    const submitted = vi.fn()
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { mountSubmit(scope, { lesson: { views }, submitted }) } })
    await fiber.await()
    await vi.waitFor(() => { expect(slots.entries('conversation.input.dock')).toHaveLength(1) })
    expect(views.views.getSnapshot()).toEqual([REFLECT_VIEW])
    const dock = slots.entries('conversation.input.dock')[0]!
    expect(dock.options).toMatchObject({ id: SUBMIT_PANEL_ID, order: -9 })
    const values = dock.inject as (sessionId: SessionId) => { control: SubmitControl; domainLabel: (domain: 'd1') => string; lessonT: LessonT }
    expect(values(SESSION)).toBe(values(SESSION))
    expect(values(SESSION)).not.toBe(values('session-2' as SessionId))
    expect(values(SESSION).domainLabel('d1')).toBe('domain.d1')
    expect(slots.entries('shell.overlay').map(entry => entry.options)).toMatchObject([{ id: 'moran-literacy.submit' }, { id: 'moran-literacy.submit-toast' }])
    const { control } = values(SESSION)
    submitLesson.mockResolvedValueOnce(fail('literacy/classroom', SERVER_COPY) as never)
    expect(await control.submit(SESSION, [])).toBe(`${submitEn['dialog.failed']} Server error.`)
    await act(async () => { await control.submit(SESSION, []) })
    expect(submitted).toHaveBeenCalledOnce()
    const toast = slots.entries('shell.overlay')[1]?.inject?.() as { hooks: { toast: { getSnapshot(): { text: string } | null } } }
    expect(toast.hooks.toast.getSnapshot()?.text).toBe(submitEn['toast.submitted'])
    const dialogValues = slots.entries('shell.overlay')[0]?.inject?.() as { control: SubmitControl }
    expect(dialogValues.control).toBe(control)
    await fiber.dispose()
    expect(slots.entries('conversation.input.dock')).toHaveLength(0)
    expect(slots.entries('shell.overlay')).toHaveLength(0)
    expect(views.views.getSnapshot()).toEqual([])
  })
})
