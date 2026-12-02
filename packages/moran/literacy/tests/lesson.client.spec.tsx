// @vitest-environment jsdom
/** 학생 수업 대화 화면(`src/client/lesson/`): 순수 함수, 대화 기록 요약, 등록부, 동작, 카드(w7 · w8 · w9), 띠 칸, 대화 조각, 판 탭, 붙이기. */

import { Context } from '@deepseek-ai/cordis'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, onTestFinished, vi, type Mock } from 'vitest'
import { createLessonActions, type LessonRemote } from '../src/client/lesson/actions.ts'
import { GenericCard, PredictFirstCard, RefineQuestionCard, StartCard } from '../src/client/lesson/cards-w7.tsx'
import { sourceText, VerdictBadge, VerifyAnswerCard } from '../src/client/lesson/cards-w8.tsx'
import { CriteriaCheckCard, CriteriaList, CriteriaPlanCardView, DivideWorkCard } from '../src/client/lesson/cards-w9.tsx'
import { advancing, LessonDock, LessonFlowEnd, LessonStart, lockReason } from '../src/client/lesson/LessonDock.tsx'
import { ko, NS } from '../src/client/lesson/locales.ts'
import {
  activitySince, addedSegments, approvedPlanAfter, clockOf, currentActivity, didLine, exchangesAfter, latestCard, messagesAfter,
  lessonRefusalOf, resolvedKey, sameTranscript, seeKeys, splitClaims, timelineLine, type LessonT, type LessonTranscript, type PromptFailure,
} from '../src/client/lesson/model.ts'
import { DEFAULT_LESSON_VIEWS, isClientSessions, LESSON_TAB_IDS, LESSON_TAB_KINDS, mountLesson } from '../src/client/lesson/mount.ts'
import { DidPane, RecordPane, VerifyPane } from '../src/client/lesson/panes.tsx'
import { ActivityFrame, SaveRow, useSave } from '../src/client/lesson/parts.tsx'
import {
  createLessonDrafts, createLessonViewRegistry, viewFor, type LessonActions, type LessonActivityViewProps, type LessonDrafts,
} from '../src/client/lesson/registry.ts'
import { LessonCardLine, lessonCardDefinition, LessonSeeChip, LessonStageHeader } from '../src/client/lesson/thread.tsx'
import { transcriptOf } from '../src/client/lesson/transcript.ts'
import { patchClaim, startVerify, verdictCounts, verificationCard, verifyComplete } from '../src/client/lesson/verify.ts'
import type { ActivityKind, BoundActivity, LessonCard, LessonMilestone, LessonSessionState } from '../src/types.ts'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

const lessonT: LessonT = (key, params) => ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))
/** 수업 문구만 쓰는 화면에 넘기는 번역 함수. 공통 키는 부르지 않는다. */
const t = lessonT as TranslateNS<'literacyLesson'>
/** 대화마다 값을 주는 칸의 `inject`(등록부는 인자를 `never`로 지운다). */
const injectFor = (entry: { readonly inject?: ((...args: never[]) => Record<string, unknown>) | undefined } | undefined) =>
  entry?.inject as ((sessionId: SessionId) => Record<string, unknown>) | undefined
const domainLabel = (domain: string): string => `영역 ${domain}`
const SID = 's1' as SessionId

function activityOf(order: number, kind: ActivityKind, stage = order - 1): BoundActivity {
  return { order, id: `0${String(order)}`, name: `활동${String(order)}`, description: '설명', kind, domains: ['d1'], stage, card: `안내 ${String(order)}`, prompt: '' }
}

const L1_KINDS: ActivityKind[] = ['predict-first', 'refine-question', 'verify-answer', 'reflect']
const L2_KINDS: ActivityKind[] = ['divide-work', 'criteria-and-plan', 'review-agent-work', 'reflect']

function stateOf(fields: Partial<LessonSessionState> & { kinds?: ActivityKind[]; excluded?: boolean } = {}): LessonSessionState {
  const kinds = fields.kinds ?? L1_KINDS
  return {
    binding: {
      lessonId: 'L' as never,
      version: '1.0',
      digest: 'd',
      mode: fields.excluded === true ? 'test' : 'student',
      excluded: fields.excluded === true,
      name: '수업',
      grade: '2학년',
      subject: '정보',
      rules: [],
      stages: ['예측하기', '시도하기', '설명하기', '돌아보기'],
      activities: kinds.map((kind, index) => activityOf(index + 1, kind)),
      materials: ['자료/활동지.md'],
      scope: {} as never,
      locks: {} as never,
    },
    stage: 0,
    activity: 1,
    activities: kinds.map(() => 'pending'),
    cards: [],
    milestones: [],
    alerts: [],
    hints: [],
    classControl: { paused: false, toolGrants: [] },
    composerLock: null,
    teacherView: 'conversation',
    ...fields,
  }
}

type FakeActions = { readonly [K in keyof LessonActions]: Mock<LessonActions[K]> }

function fakeActions(): FakeActions {
  return {
    submit: vi.fn<LessonActions['submit']>(async () => true),
    advance: vi.fn<LessonActions['advance']>(async () => true),
    start: vi.fn<LessonActions['start']>(async () => true),
    openTab: vi.fn<LessonActions['openTab']>(),
    openFile: vi.fn<LessonActions['openFile']>(),
    draft: vi.fn<LessonActions['draft']>(),
  }
}

const EMPTY: LessonTranscript = { messages: [], tools: [] }
const EMPTY_CHAT: ChatSnapshot = { order: [], nodes: { get: () => undefined } } as never
/** 학생이 첫 말을 보낸 대화(본문 없는 학생 말 노드 하나). */
const STARTED_CHAT: ChatSnapshot = { order: ['u'], nodes: { get: () => ({ kind: 'user', data: { content: [], time: 1 } }) } } as never

function cardProps(state: LessonSessionState, transcript: LessonTranscript = EMPTY, drafts: LessonDrafts = createLessonDrafts()) {
  const actions = fakeActions()
  const activity = currentActivity(state) as BoundActivity
  const props: LessonActivityViewProps = { state, activity, transcript, actions, t, domainLabel, drafts }
  return { props, actions, drafts }
}

const card = (activity: number, time: number, value: LessonCard) => ({ activity, time, card: value })
const user = (text: string, time: number) => ({ role: 'user' as const, text, time })
const ai = (text: string, time: number) => ({ role: 'assistant' as const, text, time })
const tool = (name: string, args: object | string, time: number, result = '') =>
  ({ name, args: typeof args === 'string' ? args : JSON.stringify(args), result, time })

const flush = async (): Promise<void> => { await act(async () => { await Promise.resolve() }) }

describe('순수 함수', () => {
  it('지금 활동 · 마지막 카드 · 한 줄 키 · 머리 칩 키를 고른다', () => {
    const state = stateOf({ cards: [card(1, 5, { kind: 'prediction', text: 'a' }), card(2, 6, { kind: 'prediction', text: 'x' }), card(1, 9, { kind: 'prediction', text: 'b' })] })
    expect(currentActivity(state)?.order).toBe(1)
    expect(currentActivity(stateOf({ activity: null }))).toBeNull()
    expect(currentActivity(stateOf({ activity: 9 }))).toBeNull()
    expect(latestCard(state, 1, 'prediction')?.card.text).toBe('b')
    expect(latestCard(state, 1, 'comparison')).toBeUndefined()
    expect(activitySince(state, 2)).toBe(9)
    expect(activitySince(state, 1)).toBe(0)
    expect(resolvedKey({ kind: 'criteria-plan', criteria: [], plan: [], approved: true })).toBe('done.criteria-plan.approved')
    expect(resolvedKey({ kind: 'criteria-plan', criteria: [], plan: [], approved: false })).toBe('done.criteria-plan')
    expect(resolvedKey({ kind: 'prediction', text: 'a' })).toBe('done.prediction')
    expect(seeKeys(state)).toEqual({ label: 'see.label', scope: 'see.scope.conversation' })
    expect(seeKeys(stateOf({ teacherView: 'submissions' })).scope).toBe('see.scope.submissions')
    expect(seeKeys(stateOf({ excluded: true }))).toEqual({ label: 'see.test', scope: 'see.scope.test' })
  })

  it('대화 기록을 견주고 거른다', () => {
    const a: LessonTranscript = { messages: [user('q', 1), ai('a', 2)], tools: [tool('read', {}, 3)] }
    expect(sameTranscript(a, { messages: [...a.messages], tools: [...a.tools] })).toBe(true)
    expect(sameTranscript(a, { messages: [user('q', 1)], tools: a.tools })).toBe(false)
    expect(sameTranscript(a, { messages: [user('q', 1), ai('b', 2)], tools: a.tools })).toBe(false)
    expect(sameTranscript(a, { messages: a.messages, tools: [tool('read', {}, 4)] })).toBe(false)
    expect(messagesAfter(a, 'assistant', 1)).toEqual([ai('a', 2)])
    expect(exchangesAfter({ messages: [ai('먼저', 1), user('q1', 2), ai('a1', 3), user('q2', 4)], tools: [] }, 0))
      .toEqual([{ question: 'q1', answer: 'a1' }, { question: 'q2', answer: null }])
    expect(exchangesAfter(a, 5)).toEqual([])
  })

  it('AI 답을 주장으로 나누고 질문 B에서 더한 낱말을 찾는다', () => {
    expect(splitClaims('① 하나다. ② **둘**이다. ③ 셋')).toEqual(['하나다.', '둘 이다.', '셋'])
    expect(splitClaims('하나다. 둘이다! 셋?  ')).toEqual(['하나다.', '둘이다!', '셋?'])
    expect(addedSegments('설명해 줘', '세 문장으로 설명해 줘')).toEqual([
      { text: '세', added: true }, { text: ' ', added: false }, { text: '문장으로', added: true }, { text: ' ', added: false },
      { text: '설명해', added: false }, { text: ' ', added: false }, { text: '줘', added: false },
    ])
  })

  it('이정표 여덟 종류를 한 줄로 쓴다', () => {
    const lines = ([
      { kind: 'prediction', time: 0, activity: 1, text: '예' },
      { kind: 'comparison', time: 0, activity: 1, unexpected: 3, toCheck: 1 },
      { kind: 'question-refine', time: 0, activity: 2, conditions: ['target', 'evidence'] },
      { kind: 'verification', time: 0, activity: 3, counts: { 'supported': 1, 'wrong': 1, 'check-source': 1 } },
      { kind: 'work-division', time: 0, activity: 1, tasks: 4 },
      { kind: 'criteria-plan', time: 0, activity: 2, criteria: 3 },
      { kind: 'criteria-check', time: 0, activity: 3, met: 2, total: 3 },
      { kind: 'reflection', time: 0, activity: 4, text: '배움' },
    ] satisfies LessonMilestone[]).map(milestone => timelineLine(milestone, t))
    expect(lines.map(line => [line.title, line.detail])).toEqual([
      ['예측을 남김', '“예”'],
      ['AI 답과 견줌', '처음 본 것 3개'],
      ['질문을 고쳐 물음', '더한 조건: 대상 · 근거'],
      ['AI 답 3문장을 검증함', '근거 있음 1 · 틀림 1 · 출처 확인 1'],
      ['맡길 일 4개를 나눔', ''],
      ['완료 기준 3개를 씀', ''],
      ['기준으로 확인함', '3개 가운데 2개 맞음'],
      ['배운 점을 씀', '“배움”'],
    ])
    expect(clockOf(new Date(2026, 11, 1, 9, 5).getTime())).toBe('09:05')
  })

  it('도구 호출을 쉬운 말 갈래와 계획 밖 표시로 바꾸고, 승인된 계획을 찾는다', () => {
    expect(didLine(tool('write', { path: '결과물/index.html' }, 1), '결과물/index.html')).toMatchObject({ category: 'write', target: '결과물/index.html', unplanned: false })
    expect(didLine(tool('edit', { file_path: '결과물/style.css' }, 1), 'index.html').unplanned).toBe(true)
    expect(didLine(tool('write', { path: 'a.css' }, 1), null).unplanned).toBe(false)
    expect(didLine(tool('read', { path: 'x.md' }, 1), 'p').unplanned).toBe(false)
    expect(didLine(tool('write', {}, 1), 'p')).toMatchObject({ target: '', unplanned: false })
    expect(didLine(tool('present', { files: [{ path: '결과물/index.html' }] }, 1), null)).toMatchObject({ category: 'preview', target: '결과물/index.html' })
    expect(didLine(tool('present', { files: [] }, 1), null).target).toBe('')
    expect(didLine(tool('present', { files: 'x' }, 1), null).target).toBe('')
    expect(didLine(tool('mystery', '{not json', 1), null)).toMatchObject({ category: 'other', target: '' })
    const plan = '# 계획\n\n- 숫자 칸 만들기\n1. 다시 계산'
    const transcript: LessonTranscript = {
      messages: [],
      tools: [
        tool('exit_plan_mode', { plan }, 5, 'Plan approved — plan mode exited; carry out the plan starting with your next step.'),
        tool('exit_plan_mode', { plan: '# 옛 계획' }, 1, 'Plan approved'),
        tool('exit_plan_mode', '{bad', 6, '{"approved": true}'),
        tool('exit_plan_mode', { plan }, 7, 'Keep planning'),
        tool('read', {}, 8),
      ],
    }
    expect(approvedPlanAfter(transcript, 5)).toEqual([])
    expect(approvedPlanAfter({ ...transcript, tools: transcript.tools.slice(0, 2) }, 2)).toEqual(['계획', '숫자 칸 만들기', '다시 계산'])
    expect(approvedPlanAfter({ ...transcript, tools: transcript.tools.slice(0, 2) }, 9)).toBeNull()
  })

  it('검증 초안을 만들고 고치고 카드로 바꾼다', () => {
    let draft = startVerify('① 가. ② 나.', 7)
    expect(draft).toMatchObject({ answerTime: 7, selected: 0, rewrite: '① 가. ② 나.' })
    expect(verifyComplete(draft)).toBe(false)
    expect(verifyComplete({ ...draft, claims: [] })).toBe(false)
    draft = patchClaim(draft, 0, { verdict: 'supported', material: '자료/활동지.md', page: 2, reason: ' 2쪽 ' })
    draft = patchClaim(draft, 1, { verdict: 'check-source', reason: '없음' })
    expect(verifyComplete(draft)).toBe(true)
    expect(verdictCounts(draft.claims)).toEqual({ 'supported': 1, 'wrong': 0, 'check-source': 1 })
    expect(verdictCounts(startVerify('하나.', 1).claims)).toEqual({ 'supported': 0, 'wrong': 0, 'check-source': 0 })
    expect(verificationCard({ ...draft, rewrite: ' 고침 ' })).toEqual({
      kind: 'verification',
      claims: [
        { text: '가.', verdict: 'supported', source: { material: '자료/활동지.md', page: 2 }, reason: '2쪽' },
        { text: '나.', verdict: 'check-source', source: null, reason: '없음' },
      ],
      rewrite: '고침',
    })
    expect(sourceText(draft.claims[0] as never, t)).toBe('자료/활동지.md · 2쪽')
    expect(sourceText({ ...(draft.claims[0] as never as object), page: null } as never, t)).toBe('자료/활동지.md')
    expect(sourceText(draft.claims[1] as never, t)).toBe('자료에 없음')
    expect(sourceText({ text: '', verdict: null, material: null, page: null, reason: '' }, t)).toBe('')
  })
})

describe('대화 기록 요약', () => {
  it('Chat 노드에서 학생 말 · 끝난 AI 답 · 결과가 온 도구 호출만 뽑는다', () => {
    const nodes: Record<string, object> = {
      u: { kind: 'user', visibility: 'visible', data: { time: 1, content: [{ type: 'text', text: ' 질문 ' }, { type: 'image' }] } },
      empty: { kind: 'user', visibility: 'visible', data: { time: 2, content: [] } },
      hidden: { kind: 'user', visibility: 'hidden', data: { time: 2, content: [{ type: 'text', text: '숨김' }] } },
      run: { kind: 'assistant-step', visibility: 'visible', data: { status: 'running', time: 3, blocks: [{ kind: 'text', text: '흐름' }] } },
      a: { kind: 'assistant-step', visibility: 'visible', data: { status: 'settled', time: 4, blocks: [{ kind: 'text', text: '답' }, { kind: 'tool-call' }] } },
      silent: { kind: 'assistant-step', visibility: 'visible', data: { status: 'settled', time: 4, blocks: [{ kind: 'reasoning', text: '생각' }] } },
      prep: { kind: 'tool-call', visibility: 'visible', data: { root: { phase: 'start', name: 'read' } } },
      r1: { kind: 'tool-call', visibility: 'visible', data: { root: { kind: 'tool-result', name: 'write', call: { name: 'write', argsRaw: '{"path":"a"}' }, callTime: 5, time: 6, content: [{ type: 'text', text: 'ok' }, { type: 'image' }] } } },
      r2: { kind: 'tool-call', visibility: 'visible', data: { root: { kind: 'tool-result', name: 'read', call: null, callTime: null, time: 7, content: [] } } },
      r0: { kind: 'tool-call', visibility: 'visible', data: { root: { kind: 'tool-result', name: 'present', call: { name: 'present', argsRaw: '{}' }, callTime: 3, time: 8, content: [] } } },
      other: { kind: 'turn-error', visibility: 'visible', data: {} },
    }
    const chat: ChatSnapshot = { order: [...Object.keys(nodes), 'missing'], nodes: { get: (key: string) => nodes[key] } } as never
    expect(transcriptOf(chat)).toEqual({
      messages: [user('질문', 1), ai('답', 4)],
      tools: [{ name: 'present', args: '{}', result: '', time: 3 }, { name: 'write', args: '{"path":"a"}', result: 'ok', time: 5 }, { name: 'read', args: '{}', result: '', time: 7 }],
    })
  })
})

describe('등록부 · 동작', () => {
  it('나중에 등록한 화면이 이기고, 거두면 빠진다', () => {
    const registry = createLessonViewRegistry()
    const first = { id: 'a', kinds: ['reflect'] as ActivityKind[], component: () => null }
    const second = { id: 'b', kinds: ['reflect'] as ActivityKind[], component: () => null }
    const off = registry.register(first)
    const offSecond = registry.register(second)
    expect(viewFor(registry.views.getSnapshot(), 'reflect')).toBe(second)
    offSecond()
    expect(viewFor(registry.views.getSnapshot(), 'reflect')).toBe(first)
    off()
    expect(viewFor(registry.views.getSnapshot(), 'reflect')).toBeUndefined()
    expect(DEFAULT_LESSON_VIEWS.map(view => view.id)).toEqual(['predict-first', 'refine-question', 'verify-answer', 'divide-work', 'criteria-and-plan', 'review-agent-work'])
  })

  it('카드 동작이 Remote를 지금 활동으로 부르고, 마지막 활동은 마치기만 한다', async () => {
    const ok = { ok: true as const, value: {} as never }
    const remote = { submitCard: vi.fn(async () => ok), recordActivity: vi.fn(async () => ok) } satisfies LessonRemote
    let state: LessonSessionState | null | undefined = stateOf({ activity: 1 })
    const host = { remote, sessionId: SID, state: () => state, openTab: vi.fn(), openFile: vi.fn(), draft: vi.fn() }
    const actions = createLessonActions(host)
    expect(await actions.submit({ kind: 'prediction', text: 'p' })).toBe(true)
    expect(remote.submitCard).toHaveBeenCalledWith({ sessionId: SID, activity: 1, card: { kind: 'prediction', text: 'p' } })
    expect(await actions.advance()).toBe(true)
    expect(remote.recordActivity.mock.calls).toEqual([[{ sessionId: SID, activity: 1, action: 'complete' }], [{ sessionId: SID, activity: 2, action: 'start' }]])
    state = stateOf({ activity: 4 })
    remote.recordActivity.mockClear()
    expect(await actions.advance()).toBe(true)
    expect(remote.recordActivity).toHaveBeenCalledTimes(1)
    remote.recordActivity.mockResolvedValueOnce({ ok: false, error: { code: 'x', message: 'x' } } as never)
    expect(await actions.advance()).toBe(false)
    expect(await actions.start(2)).toBe(true)
    state = stateOf({ activity: null })
    expect(await actions.submit({ kind: 'prediction', text: 'p' })).toBe(false)
    expect(await actions.advance()).toBe(false)
    state = null
    expect(await actions.submit({ kind: 'prediction', text: 'p' })).toBe(false)
    expect(await actions.advance()).toBe(false)
    state = undefined
    expect(await actions.advance()).toBe(false)
    actions.openTab('did')
    actions.openFile('a.md')
    actions.draft('초안')
    expect([host.openTab.mock.calls, host.openFile.mock.calls, host.draft.mock.calls]).toEqual([[['did']], [['a.md']], [['초안']]])
  })
})

describe('조각', () => {
  it('남기기 줄은 실패를 알리고, 남기는 중에는 다시 부르지 않는다', async () => {
    let release!: (ok: boolean) => void
    const onSave = vi.fn(() => new Promise<boolean>((resolve) => { release = resolve }))
    function Bench(): ReactNode {
      const save = useSave()
      return <><SaveRow label="남기기" disabled={false} save={save} onSave={onSave} t={t} /><button type="button" onClick={() => { save.run(onSave) }}>again</button></>
    }
    render(<Bench />)
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    fireEvent.click(screen.getByRole('button', { name: 'again' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    await act(async () => { release(false) })
    expect(screen.getByRole('alert').textContent).toBe('남기지 못했어요. 다시 해 보세요.')
  })

  it('활동 카드 틀은 활동 번호와 영역을 머리에 쓴다', () => {
    render(<ActivityFrame n={2} total={4} name="질문 다듬기" domains={['d2']} domainLabel={domainLabel} t={t}>몸</ActivityFrame>)
    expect(screen.getByRole('heading').textContent).toBe('활동 2/4 · 질문 다듬기영역 d2')
  })
})

describe('w7 카드', () => {
  it('시작 목록은 활동을 늘어놓고 활동 1을 시작한다', () => {
    const { props, actions } = cardProps(stateOf())
    render(<StartCard state={props.state} actions={actions} t={t} domainLabel={domainLabel} drafts={props.drafts} />)
    expect(screen.getByRole('list', { name: '수업 활동' }).children).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: '활동 1 시작' }))
    expect(actions.start).toHaveBeenCalledWith(1)
  })

  it('기본 카드는 안내와 다음 활동을 보인다', () => {
    const { props, actions } = cardProps(stateOf({ kinds: ['reflect'] }))
    render(<GenericCard {...props} />)
    expect(screen.getByText('안내 1')).toBeTruthy()
    cleanup()
    const blank = cardProps(stateOf({ kinds: ['reflect'] }))
    render(<GenericCard {...blank.props} activity={{ ...blank.props.activity, card: '  ' }} />)
    expect(document.querySelector('p')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '다음 활동' }))
    expect(blank.actions.advance).toHaveBeenCalled()
    expect(actions.advance).not.toHaveBeenCalled()
  })

  it('예측은 글을 써야 남기고, 남긴 뒤 AI 답을 기다리고, 답이 오면 견주기 칩을 골라 다음 활동으로 간다', async () => {
    const first = cardProps(stateOf({ composerLock: 'predict-first' }))
    const { rerender } = render(<PredictFirstCard {...first.props} />)
    const save = screen.getByRole('button', { name: '남기기' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByRole('textbox', { name: '내 생각' }), { target: { value: ' 신호를 넘긴다 ' } })
    fireEvent.click(save)
    await flush()
    expect(first.actions.submit).toHaveBeenCalledWith({ kind: 'prediction', text: '신호를 넘긴다' })

    const saved = stateOf({ cards: [card(1, 10, { kind: 'prediction', text: '신호를 넘긴다' })] })
    const waiting = cardProps(saved, { messages: [ai('옛 답', 5)], tools: [] })
    rerender(<PredictFirstCard {...waiting.props} />)
    expect(screen.getByText('AI에게 물어보면 답이 내 예측 옆에 놓여요.')).toBeTruthy()

    const answered = cardProps(saved, { messages: [user('q', 11), ai('같다. 다르다.', 12)], tools: [] })
    rerender(<PredictFirstCard {...answered.props} />)
    expect(screen.getByRole('heading').textContent).toBe('견주기')
    const unexpected = screen.getByRole('group', { name: '내 예측에 없던 것' })
    const toCheck = () => screen.queryByRole('group', { name: '확인이 필요한 것' })
    // 확인할 것은 예측에 없던 것으로 고른 문장만 보인다.
    expect(toCheck()).toBeNull()
    fireEvent.click(unexpected.querySelectorAll('button')[0] as HTMLElement)
    fireEvent.click(unexpected.querySelectorAll('button')[1] as HTMLElement)
    expect(toCheck()?.querySelectorAll('button')).toHaveLength(2)
    fireEvent.click(toCheck()?.querySelectorAll('button')[0] as HTMLElement)
    fireEvent.click(toCheck()?.querySelectorAll('button')[1] as HTMLElement)
    // 예측에 없던 것에서 빼면 확인할 것에서도 빠진다.
    fireEvent.click(unexpected.querySelectorAll('button')[0] as HTMLElement)
    expect(toCheck()?.querySelectorAll('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '다음 활동' }))
    await flush()
    expect(answered.actions.submit).toHaveBeenCalledWith({ kind: 'comparison', unexpected: ['다르다.'], toCheck: ['다르다.'] })
    expect(answered.actions.advance).toHaveBeenCalled()
  })

  it('질문 다듬기는 두 질문이 오기 전에는 안내를, 오면 A · B를 나란히 놓고 조건과 달라진 점을 남긴다', async () => {
    const state = stateOf({ activity: 2, cards: [card(1, 10, { kind: 'comparison', unexpected: [], toCheck: [] })] })
    const waiting = cardProps(state, { messages: [user('옛 질문', 5), user('설명해 줘', 11)], tools: [] })
    const { rerender } = render(<RefineQuestionCard {...waiting.props} />)
    expect(screen.getByText('같은 질문을 조건만 더해 두 번 물어보면 여기에 나란히 놓여요.')).toBeTruthy()
    const long = '가'.repeat(300)
    const ready = cardProps(state, { messages: [user('설명해 줘', 11), ai(long, 12), user('세 문장으로 설명해 줘', 13)], tools: [] })
    rerender(<RefineQuestionCard {...ready.props} />)
    expect(screen.getByText(`${'가'.repeat(240)}…`)).toBeTruthy()
    expect(screen.getByText('세').tagName).toBe('MARK')
    const conditions = screen.getByRole('group', { name: '더한 조건' })
    fireEvent.click(conditions.querySelectorAll('button')[1] as HTMLElement)
    fireEvent.click(conditions.querySelectorAll('button')[0] as HTMLElement)
    fireEvent.change(screen.getByRole('textbox', { name: '무엇이 달라졌나요' }), { target: { value: ' 짧아졌다 ' } })
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    await flush()
    expect(ready.actions.submit).toHaveBeenCalledWith({
      kind: 'question-refine', questionA: '설명해 줘', questionB: '세 문장으로 설명해 줘', conditions: ['target', 'length'], difference: '짧아졌다',
    })
    const short = cardProps(state, { messages: [user('A', 11), ai('짧은 답', 12), user('B', 13), ai('B 답', 14)], tools: [] })
    rerender(<RefineQuestionCard {...short.props} />)
    expect(screen.getByText('짧은 답')).toBeTruthy()
  })
})

describe('w8 카드 · 검증 탭', () => {
  const state = stateOf({ activity: 3, cards: [card(2, 10, { kind: 'question-refine', questionA: 'a', questionB: 'b', conditions: [], difference: 'd' })] })
  const answered: LessonTranscript = { messages: [user('q', 11), ai('① 가. ② 나.', 12)], tools: [] }

  it('답이 없으면 기다리고, 검증하기로 주장을 나눠 판정 · 근거 · 이유를 받은 뒤 고쳐 쓴 답과 함께 남긴다', async () => {
    const drafts = createLessonDrafts()
    const waiting = cardProps(state, EMPTY, drafts)
    const { rerender } = render(<VerifyAnswerCard {...waiting.props} />)
    expect(screen.getByText('AI 답이 오면 검증할 수 있어요.')).toBeTruthy()

    const live = cardProps(state, answered, drafts)
    rerender(<VerifyAnswerCard {...live.props} />)
    fireEvent.click(screen.getByRole('button', { name: '검증하기' }))
    expect(live.actions.openTab).toHaveBeenCalledWith('verify')
    expect(screen.getByText('근거를 찾는 중')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '근거 있음' }))
    fireEvent.change(screen.getByRole('combobox', { name: '근거 자료' }), { target: { value: '자료/활동지.md' } })
    expect(live.actions.openFile).toHaveBeenCalledWith('자료/활동지.md')
    fireEvent.change(screen.getByRole('spinbutton', { name: '쪽' }), { target: { value: '2' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: '쪽' }), { target: { value: 'x' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: '쪽' }), { target: { value: '2' } })
    fireEvent.change(screen.getByRole('textbox', { name: '판정 이유' }), { target: { value: '2쪽' } })
    fireEvent.click(screen.getByRole('button', { name: '검증 탭에서 보기' }))
    fireEvent.click(screen.getByRole('button', { name: '주장 2' }))
    fireEvent.click(screen.getByRole('button', { name: '틀림' }))
    fireEvent.change(screen.getByRole('combobox', { name: '근거 자료' }), { target: { value: '자료/활동지.md' } })
    fireEvent.change(screen.getByRole('combobox', { name: '근거 자료' }), { target: { value: '' } })
    fireEvent.change(screen.getByRole('textbox', { name: '판정 이유' }), { target: { value: '자료와 다름' } })
    expect(screen.getByText('근거 있음 1')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: '고쳐 쓴 답' }), { target: { value: '고친 답' } })
    fireEvent.click(screen.getByRole('button', { name: '검증 기록 남기기' }))
    await flush()
    expect(live.actions.submit).toHaveBeenCalledWith({
      kind: 'verification',
      claims: [
        { text: '가.', verdict: 'supported', source: { material: '자료/활동지.md', page: 2 }, reason: '2쪽' },
        { text: '나.', verdict: 'wrong', source: null, reason: '자료와 다름' },
      ],
      rewrite: '고친 답',
    })
    expect(drafts.verify.getSnapshot()).toBeNull()
    expect(live.actions.openTab).toHaveBeenLastCalledWith('record')
  })

  it('남기기가 실패하면 초안을 두고, 주장이 하나면 다음 주장 단추를 잠근다', async () => {
    const drafts = createLessonDrafts()
    drafts.verify.set(patchClaim(startVerify('하나.', 12), 0, { verdict: 'wrong', reason: 'r' }))
    const live = cardProps(state, { messages: [ai('하나.', 12)], tools: [] }, drafts)
    live.actions.submit.mockResolvedValueOnce(false)
    const { rerender } = render(<VerifyAnswerCard {...live.props} />)
    fireEvent.click(screen.getByRole('button', { name: '검증 기록 남기기' }))
    await flush()
    expect(drafts.verify.getSnapshot()).not.toBeNull()
    drafts.verify.set(startVerify('하나.', 12))
    rerender(<VerifyAnswerCard {...live.props} />)
    expect(screen.getByRole('button', { name: '주장 1' }).hasAttribute('disabled')).toBe(true)
  })

  it('검증 탭은 주장을 늘어놓고, 고르면 근거 자료를 연다', () => {
    const drafts = createLessonDrafts()
    const openFile = vi.fn()
    const pane = (value: LessonSessionState | null) => (
      <VerifyPane sessionId={SID} useProjection={() => value} t={t} draftsFor={() => drafts} openFile={openFile} />
    )
    const { rerender } = render(pane(null))
    expect(screen.getByText('수업 대화를 열면 여기에 보여요.')).toBeTruthy()
    rerender(pane(state))
    expect(screen.getByText('AI 답이 오면 검증할 수 있어요.')).toBeTruthy()
    let draft = startVerify('① 가. ② 나. ③ 다.', 12)
    draft = patchClaim(draft, 1, { verdict: 'supported', material: '자료/활동지.md', page: 2, reason: 'r' })
    act(() => { drafts.verify.set(draft) })
    rerender(pane(state))
    expect(screen.getAllByText('판정 전')).toHaveLength(2)
    expect(screen.getByText('근거를 찾는 중')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: '판정 이유' })).toBeNull()
    fireEvent.click(screen.getByText('나.'))
    expect(openFile).toHaveBeenCalledWith(SID, '자료/활동지.md')
    expect(screen.queryByText('근거를 찾는 중')).toBeNull()
    expect(screen.getByRole('button', { pressed: true }).textContent).toContain('나.')
    fireEvent.click(screen.getByText('다.'))
    expect(openFile).toHaveBeenCalledTimes(1)
    expect(drafts.verify.getSnapshot()?.selected).toBe(2)
    expect(screen.getByText('근거를 찾는 중')).toBeTruthy()
    render(<VerdictBadge verdict="check-source" t={t} />)
    expect(screen.getAllByText('출처 확인').length).toBeGreaterThan(0)
  })

  it('기록 탭은 이정표를 시간 순으로 잇는다', () => {
    const pane = (value: LessonSessionState | null) => <RecordPane sessionId={SID} useProjection={() => value} t={t} />
    const { rerender } = render(pane(null))
    expect(screen.getByText('수업 대화를 열면 여기에 보여요.')).toBeTruthy()
    rerender(pane(stateOf()))
    expect(screen.getByText('아직 남긴 기록이 없어요.')).toBeTruthy()
    rerender(pane(stateOf({ milestones: [{ kind: 'prediction', time: 1, activity: 1, text: '예' }, { kind: 'work-division', time: 2, activity: 1, tasks: 2 }] })))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('“예”')).toBeTruthy()
    expect(screen.getByText('2개')).toBeTruthy()
    rerender(pane(stateOf({ milestones: [{ kind: 'prediction', time: 1, activity: 1, text: '예' }], hints: [{ time: 3, value: { text: '58쪽을 봐요', activity: 1 } }] })))
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual([expect.stringContaining('예측'), expect.stringContaining('선생님 힌트“58쪽을 봐요”')])
  })
})

describe('w9 카드 · AI가 한 일 탭', () => {
  it('맡길 일은 일마다 주인을 고르고 이유를 써야 남긴다', async () => {
    const { props, actions } = cardProps(stateOf({ kinds: L2_KINDS }))
    render(<DivideWorkCard {...props} />)
    const save = screen.getByRole('button', { name: '남기기' }) as HTMLButtonElement
    fireEvent.change(screen.getAllByRole('textbox', { name: '할 일' })[0] as HTMLElement, { target: { value: '화면 코드 쓰기' } })
    fireEvent.click(screen.getByRole('button', { name: '일 더하기' }))
    fireEvent.click(screen.getByRole('button', { name: '일 더하기' }))
    fireEvent.change(screen.getAllByRole('textbox', { name: '할 일' })[1] as HTMLElement, { target: { value: '확인하기' } })
    fireEvent.click(screen.getAllByRole('button', { name: '일 빼기 · 할 일' })[2] as HTMLElement)
    fireEvent.click(screen.getAllByRole('button', { name: 'AI' })[0] as HTMLElement)
    fireEvent.change(screen.getByRole('textbox', { name: '이유' }), { target: { value: ' 확인은 내가 ' } })
    expect(save.disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: '나' })[1] as HTMLElement)
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await flush()
    expect(actions.submit).toHaveBeenCalledWith({
      kind: 'work-division',
      tasks: [{ task: '화면 코드 쓰기', owner: 'ai', reason: '확인은 내가' }, { task: '확인하기', owner: 'me', reason: '확인은 내가' }],
    })
  })

  it('완료 기준을 남기면 /plan 초안을 넣고, 승인된 계획이 오면 계획 줄과 함께 승인을 남긴다', async () => {
    const base = stateOf({ kinds: L2_KINDS, activity: 2 })
    const form = cardProps(base)
    const { rerender } = render(<CriteriaPlanCardView {...form.props} />)
    fireEvent.change(screen.getByRole('textbox', { name: '기준 1' }), { target: { value: ' 칸을 비워도 된다 ' } })
    fireEvent.click(screen.getByRole('button', { name: '기준 더하기' }))
    expect(screen.getAllByRole('textbox')).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    await flush()
    expect(form.actions.submit).toHaveBeenCalledWith({ kind: 'criteria-plan', criteria: ['칸을 비워도 된다'], plan: [], approved: false })
    expect(form.actions.draft).toHaveBeenCalledWith('/plan 완료 기준을 지키는 계획을 세워 줘.')
    form.actions.submit.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    await flush()
    expect(form.actions.draft).toHaveBeenCalledTimes(1)

    const saved = stateOf({ kinds: L2_KINDS, activity: 2, cards: [card(2, 10, { kind: 'criteria-plan', criteria: ['칸을 비워도 된다'], plan: [], approved: false })] })
    const waiting = cardProps(saved)
    rerender(<CriteriaPlanCardView {...waiting.props} />)
    fireEvent.click(screen.getByRole('button', { name: '계획 세우기' }))
    expect(waiting.actions.draft).toHaveBeenCalledWith('/plan 완료 기준을 지키는 계획을 세워 줘.')
    const approved = cardProps(saved, { messages: [], tools: [tool('exit_plan_mode', { plan: '# 계획\n- index.html 만들기' }, 11, 'Plan approved')] })
    rerender(<CriteriaPlanCardView {...approved.props} />)
    fireEvent.click(screen.getByRole('button', { name: '다음 활동' }))
    await flush()
    expect(approved.actions.submit).toHaveBeenCalledWith({ kind: 'criteria-plan', criteria: ['칸을 비워도 된다'], plan: ['계획', 'index.html 만들기'], approved: true })
    expect(approved.actions.advance).toHaveBeenCalled()
  })

  it('기준으로 확인은 맞음 · 틀림을 고르고, 틀린 기준을 고쳐 달라는 초안으로 넣고, 만든 화면을 연다', async () => {
    const state = stateOf({
      kinds: L2_KINDS,
      activity: 3,
      cards: [card(2, 10, { kind: 'criteria-plan', criteria: ['바로 바뀐다', '비워도 된다'], plan: ['p'], approved: true })],
    })
    const transcript: LessonTranscript = { messages: [], tools: [tool('write', { path: '결과물/index.html' }, 11), tool('write', { path: '결과물/style.css' }, 12)] }
    const { props, actions } = cardProps(state, transcript)
    render(<CriteriaCheckCard {...props} />)
    const fix = screen.getByRole('button', { name: '고쳐 달라고 하기' }) as HTMLButtonElement
    expect(fix.disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: '맞음' })[0] as HTMLElement)
    fireEvent.click(screen.getAllByRole('button', { name: '틀림' })[1] as HTMLElement)
    fireEvent.click(fix)
    expect(actions.draft).toHaveBeenCalledWith('‘비워도 된다’ 기준이 안 돼. 고쳐 줘.')
    fireEvent.click(screen.getByRole('button', { name: '결과물/index.html' }))
    expect(actions.openFile).toHaveBeenCalledWith('결과물/index.html')
    fireEvent.click(screen.getByRole('button', { name: 'AI가 한 일' }))
    expect(actions.openTab).toHaveBeenCalledWith('did')
    fireEvent.click(screen.getByRole('button', { name: '남기기' }))
    await flush()
    expect(actions.submit).toHaveBeenCalledWith({ kind: 'criteria-check', results: [{ criterion: '바로 바뀐다', met: true }, { criterion: '비워도 된다', met: false }] })
    render(<CriteriaList criteria={['a']} t={t} />)
    expect(screen.getByText('기준 1')).toBeTruthy()
  })

  it('AI가 한 일 탭은 도구 호출을 쉬운 말로 쓰고 승인한 계획에 없던 파일을 표시한다', () => {
    const openFile = vi.fn()
    const chat = (tools: LessonTranscript['tools']) => (selector: (chat: ChatSnapshot) => unknown) => selector({
      order: tools.map((_, index) => String(index)),
      nodes: { get: (key: string) => ({ kind: 'tool-call', visibility: 'visible', data: { root: { ...tools[Number(key)], kind: 'tool-result', call: { argsRaw: tools[Number(key)]?.args }, callTime: tools[Number(key)]?.time, content: [] } } }) },
    } as never)
    const pane = (value: LessonSessionState | null, tools: LessonTranscript['tools'] = []) => (
      <DidPane sessionId={SID} useProjection={() => value} useChat={chat(tools) as never} t={t} openFile={openFile} />
    )
    const { rerender } = render(pane(null))
    expect(screen.getByText('수업 대화를 열면 여기에 보여요.')).toBeTruthy()
    rerender(pane(stateOf({ kinds: L2_KINDS })))
    expect(screen.getByText('아직 AI가 한 일이 없어요.')).toBeTruthy()
    const approved = stateOf({ kinds: L2_KINDS, cards: [card(2, 1, { kind: 'criteria-plan', criteria: ['c'], plan: ['결과물/index.html 만들기'], approved: true })] })
    rerender(pane(approved, [
      tool('read', { path: '자료/평균-설명.md' }, 2),
      tool('write', { path: '결과물/index.html' }, 3),
      tool('edit', { path: '결과물/style.css' }, 4),
      tool('present', {}, 5),
      tool('mystery', {}, 6),
    ]))
    expect(screen.getByText('도구 호출 5번')).toBeTruthy()
    expect(screen.getByText('파일 만들기 2')).toBeTruthy()
    expect(screen.getAllByText('계획에 없음')).toHaveLength(1)
    expect(screen.getByText('mystery 도구를 썼어요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '자료/평균-설명.md' }))
    expect(openFile).toHaveBeenCalledWith(SID, '자료/평균-설명.md')
    rerender(pane(stateOf({ kinds: L2_KINDS, cards: [card(2, 1, { kind: 'criteria-plan', criteria: ['c'], plan: [], approved: false })] }), [tool('write', { path: 'x.css' }, 3)]))
    expect(screen.queryByText('계획에 없음')).toBeNull()
  })
})

describe('띠 칸 · 대화 조각', () => {
  interface DockExtra {
    setLock?: (reason: string | undefined) => void
    claimStart?: () => () => void
    setPlaceholder?: (text: string | undefined) => void
    promptError?: PromptFailure | null
  }

  function dock(state: LessonSessionState | null | undefined, extra: DockExtra = {}) {
    const setLock = extra.setLock ?? vi.fn()
    const claimStart = extra.claimStart ?? (() => () => {})
    const element = (value: LessonSessionState | null | undefined, promptError: PromptFailure | null = extra.promptError ?? null) => (
      <LessonDock
        useProjection={() => value}
        useSession={((selector: (session: { promptError: PromptFailure | null }) => unknown) => selector({ promptError })) as never}
        setLock={setLock}
        claimStart={claimStart}
        setPlaceholder={extra.setPlaceholder ?? vi.fn()}
        t={t}
      />
    )
    return { setLock, element, view: render(element(state)) }
  }

  interface CardSeat {
    chat?: ChatSnapshot
    running?: boolean
    pending?: number
    views?: object[]
  }

  /** 지금 활동 카드 자리(첫 말 전 본문 맨 위 · 첫 말 뒤 흐름 끝)를 같은 props로 그린다. */
  function seat(Component: typeof LessonStart | typeof LessonFlowEnd, value: LessonSessionState | null | undefined, extra: CardSeat = {}) {
    const session = { running: extra.running ?? false, pendingSubmissions: Array.from({ length: extra.pending ?? 0 }) }
    return (
      <Component
        useProjection={() => value}
        useSession={((selector: (snapshot: typeof session) => unknown) => selector(session)) as never}
        useChat={((selector: (snapshot: ChatSnapshot) => unknown) => selector(extra.chat ?? STARTED_CHAT)) as never}
        useLessonViews={((selector: (views: unknown) => unknown) => selector(extra.views ?? DEFAULT_LESSON_VIEWS)) as never}
        actionsFor={(read) => { read(); return fakeActions() }}
        domainLabel={domainLabel}
        drafts={createLessonDrafts()}
        t={t}
      />
    )
  }

  it('수업 대화가 아니면 그리지 않고, 시작 전 · 등록된 화면 · 기본 카드 · 끝난 활동을 고른다', () => {
    const end = (value: LessonSessionState | null | undefined) => seat(LessonFlowEnd, value)
    const none = render(end(null))
    expect(none.container.innerHTML).toBe('')
    none.rerender(end(undefined))
    expect(none.container.innerHTML).toBe('')
    none.rerender(end(stateOf({ activity: null })))
    expect(screen.getByRole('button', { name: '활동 1 시작' })).toBeTruthy()
    expect(screen.queryByRole('list', { name: '생각 단계' })).toBeNull()
    none.rerender(end(stateOf({ activity: 1, stage: 1 })))
    expect(screen.getByRole('textbox', { name: '내 생각' })).toBeTruthy()
    none.rerender(end(stateOf({ activity: 4 })))
    expect(screen.getByRole('button', { name: '다음 활동' })).toBeTruthy()
    none.rerender(end(stateOf({ activity: 4, activities: ['done', 'done', 'done', 'done'] })))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('첫 말 전에는 본문 맨 위 칸이, 첫 말 뒤에는 흐름 끝 칸이 카드를 그리고 띠는 카드를 그리지 않는다', () => {
    const state = stateOf({ activity: null })
    const places = (chat: ChatSnapshot) => (
      <>
        <div data-testid="start">{seat(LessonStart, state, { chat })}</div>
        <div data-testid="end">{seat(LessonFlowEnd, state, { chat })}</div>
      </>
    )
    const before = render(places(EMPTY_CHAT))
    expect(screen.getByTestId('start').querySelector('[data-literacy-lesson]')).not.toBeNull()
    expect(screen.getByTestId('end').innerHTML).toBe('')
    expect(screen.getByRole('button', { name: '활동 1 시작' })).toBeTruthy()
    before.rerender(places(STARTED_CHAT))
    expect(screen.getByTestId('start').innerHTML).toBe('')
    expect(screen.getByTestId('end').querySelector('[data-literacy-lesson]')).not.toBeNull()
    // 숨은 노드만 있으면 아직 시작 전이고, 남긴 카드 한 줄 · 명령처럼 보이는 노드가 있으면 시작이다.
    const only = (node: object | undefined): ChatSnapshot => ({ order: ['n'], nodes: { get: () => node } }) as never
    before.rerender(places(only({ kind: 'user', visibility: 'hidden' })))
    expect(screen.getByTestId('end').innerHTML).toBe('')
    before.rerender(places(only(undefined)))
    expect(screen.getByTestId('end').innerHTML).toBe('')
    before.rerender(places(only({ kind: 'literacy-card', visibility: 'visible' })))
    expect(screen.getByTestId('start').innerHTML).toBe('')
    expect(screen.getByTestId('end').querySelector('[data-literacy-lesson]')).not.toBeNull()
    before.rerender(seat(LessonStart, null, { chat: EMPTY_CHAT }))
    expect(before.container.innerHTML).toBe('')
    before.unmount()
    const band = dock(stateOf({ activity: 1 }))
    expect(band.view.container.innerHTML).toBe('')
  })

  it('활동을 넘기는 틈에는 마지막 카드 높이만큼 빈 칸을 남기고, 틈이 아닌 빈 자리에서는 높이를 잊는다', () => {
    expect(advancing(null)).toBe(false)
    expect(advancing(undefined)).toBe(false)
    expect(advancing(stateOf({ activity: null }))).toBe(false)
    expect(advancing(stateOf({ activity: 2, activities: ['done', 'active', 'pending', 'pending'] }))).toBe(false)
    const gap = stateOf({ activity: 2, activities: ['done', 'done', 'pending', 'pending'] })
    expect(advancing(gap)).toBe(true)
    expect(advancing(stateOf({ activity: 4, activities: ['done', 'done', 'done', 'done'] }))).toBe(false)
    const offset = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(240)
    onTestFinished(() => { offset.mockRestore() })
    const view = render(seat(LessonFlowEnd, stateOf({ activity: 2, activities: ['done', 'active', 'pending', 'pending'] })))
    view.rerender(seat(LessonFlowEnd, gap))
    const hold = view.container.querySelector<HTMLElement>('[data-literacy-lesson-gap]')
    expect(hold?.style.height).toBe('240px')
    expect(hold?.getAttribute('aria-hidden')).toBe('true')
    view.rerender(seat(LessonFlowEnd, stateOf({ activity: 3, stage: 2 })))
    expect(view.container.querySelector('[data-literacy-lesson-gap]')).toBeNull()
    expect(view.container.querySelector('[data-literacy-lesson]')).not.toBeNull()
    // 답을 기다려 비운 뒤 곧바로 틈이 오면 남길 높이가 없다.
    view.rerender(seat(LessonFlowEnd, stateOf({ activity: 2 }), { running: true }))
    view.rerender(seat(LessonFlowEnd, gap))
    expect(view.container.innerHTML).toBe('')
  })

  it('AI가 답하는 동안과 보낸 말이 대화에 닿기 전에는 흐름 끝 카드를 그리지 않는다', () => {
    const state = stateOf({ activity: 1, stage: 1 })
    const view = render(seat(LessonFlowEnd, state, { running: true }))
    expect(view.container.innerHTML).toBe('')
    view.rerender(seat(LessonFlowEnd, state, { pending: 1 }))
    expect(view.container.innerHTML).toBe('')
    view.rerender(seat(LessonFlowEnd, state))
    expect(screen.getByRole('textbox', { name: '내 생각' })).toBeTruthy()
    // 첫 말 전 자리는 답을 기다릴 일이 없어 그대로 그린다.
    view.rerender(seat(LessonStart, state, { chat: EMPTY_CHAT, running: true }))
    expect(screen.getByRole('textbox', { name: '내 생각' })).toBeTruthy()
  })

  it('입력창 잠금 이유를 걸고, 바뀌면 다시 걸고, 내리면 푼다', () => {
    expect(lockReason(null, t)).toBeUndefined()
    expect(lockReason(undefined, t)).toBeUndefined()
    const setLock = vi.fn()
    const bench = dock(stateOf({ composerLock: 'predict-first' }), { setLock })
    expect(setLock).toHaveBeenLastCalledWith('예측을 남기면 AI에게 물을 수 있어요')
    bench.view.rerender(bench.element(stateOf({ composerLock: 'class-paused' })))
    expect(setLock).toHaveBeenLastCalledWith('선생님을 보세요')
    bench.view.rerender(bench.element(stateOf({ composerLock: null })))
    expect(setLock).toHaveBeenLastCalledWith(undefined)
    bench.view.unmount()
    expect(setLock).toHaveBeenLastCalledWith(undefined)
  })

  it('수업 상태가 있는 동안 첫 말 전 화면을 맡고, 수업이 아니게 되거나 내리면 푼다', () => {
    const release = vi.fn()
    const claimStart = vi.fn(() => release)
    const bench = dock(null, { claimStart })
    expect(claimStart).not.toHaveBeenCalled()
    bench.view.rerender(bench.element(stateOf({ activity: null })))
    bench.view.rerender(bench.element(stateOf({ activity: 1 })))
    expect(claimStart).toHaveBeenCalledTimes(1)
    bench.view.rerender(bench.element(null))
    expect(release).toHaveBeenCalledTimes(1)
    bench.view.rerender(bench.element(stateOf({ activity: null })))
    bench.view.unmount()
    expect(claimStart).toHaveBeenCalledTimes(2)
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('학생으로 시험 대화에서만 입력창 자리 글을 바꾸고, 내리면 되돌린다', () => {
    const setPlaceholder = vi.fn()
    const bench = dock(stateOf({}), { setPlaceholder })
    expect(setPlaceholder).toHaveBeenLastCalledWith(undefined)
    const test = stateOf({})
    bench.view.rerender(bench.element({ ...test, binding: { ...test.binding, mode: 'test' } }))
    expect(setPlaceholder).toHaveBeenLastCalledWith('학생이 할 법한 말을 적어 보세요')
    bench.view.unmount()
    expect(setPlaceholder).toHaveBeenLastCalledWith(undefined)
  })

  it('잠금 틈에 보낸 말을 Host가 잠금으로 거부하면 그 잠금이 이어지는 동안 까닭 한 줄을 띄운다', () => {
    const refusal = (reason: unknown): PromptFailure => ({ error: { code: 'session/prompt-refused', details: { sessionId: SID, reason } } })
    const bench = dock(stateOf({ composerLock: 'predict-first' }), { promptError: refusal('literacy/predict-first') })
    expect(screen.getByRole('status').textContent).toBe(ko['refused.predict'])
    bench.view.rerender(bench.element(stateOf({ composerLock: 'class-paused' }), refusal('literacy/class-paused')))
    expect(screen.getByRole('status').textContent).toBe(ko['refused.paused'])
    // 잠금이 바뀌거나 풀리면, 또는 다른 실패면 띄우지 않는다.
    bench.view.rerender(bench.element(stateOf({ composerLock: 'predict-first' }), refusal('literacy/class-paused')))
    expect(screen.queryByRole('status')).toBeNull()
    bench.view.rerender(bench.element(stateOf({ composerLock: null }), refusal('literacy/predict-first')))
    expect(screen.queryByRole('status')).toBeNull()
    bench.view.rerender(bench.element(stateOf({ composerLock: 'predict-first' }), { error: { code: 'session/writer-held' } }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('거부 까닭을 잠금 종류로 읽는다', () => {
    const refused = (details: unknown) => lessonRefusalOf({ error: { code: 'session/prompt-refused', details } })
    expect(lessonRefusalOf(null)).toBeNull()
    expect(lessonRefusalOf(undefined)).toBeNull()
    expect(refused({ reason: 'literacy/predict-first' })).toBe('predict-first')
    expect(refused({ reason: 'literacy/class-paused' })).toBe('class-paused')
    expect(refused({ reason: 'other/lock' })).toBeNull()
    expect(refused({ reason: 3 })).toBeNull()
    expect(refused({})).toBeNull()
    expect(refused(null)).toBeNull()
    expect(refused('literacy/predict-first')).toBeNull()
  })

  it('literacy/card 사건 하나가 한 줄 노드가 된다', () => {
    const event = { type: 'literacy/card', seq: 7, data: { activity: 1, card: { kind: 'prediction', text: 'p' } } }
    expect(lessonCardDefinition.match(event as never)).toEqual({ id: 'literacy-card:7', role: 'start' })
    expect(lessonCardDefinition.match({ type: 'literacy/stage', seq: 8, data: {} } as never)).toBeNull()
    const state = lessonCardDefinition.start({} as never, { event, location: { kind: 'unresolved' } } as never, {} as never)
    expect(state).toEqual({ seq: 7, activity: 1, card: { kind: 'prediction', text: 'p' } })
    expect(() => lessonCardDefinition.start({} as never, { event: { type: 'literacy/stage' } } as never, {} as never)).toThrow()
    expect(lessonCardDefinition.update({ state } as never, {} as never)).toBe(state)
    const build = (context: object): unknown => lessonCardDefinition.buildViewNode?.(context as never)
    expect(build({ state: undefined })).toBeNull()
    expect(build({ key: 'k', id: 'i', state, start: { location: { kind: 'turn' } } })).toMatchObject({ kind: 'literacy-card', anchorSeq: 7, location: { kind: 'turn' } })
    expect(build({ key: 'k', id: 'i', state })).toMatchObject({ location: { kind: 'unresolved' } })
    render(<LessonCardLine node={{ data: { activity: 1, card: { kind: 'criteria-plan', criteria: [], plan: [], approved: true } } } as never} t={t} />)
    expect(screen.getByRole('note').textContent).toBe('계획을 승인했어요')
  })

  it('대화 머리 칩은 보는 범위를 도움말로, 시험 대화는 기록에 남지 않음을 보인다', () => {
    const chip = (value: LessonSessionState | null) => <LessonSeeChip useProjection={() => value} t={t} />
    const { container, rerender } = render(chip(null))
    expect(container.innerHTML).toBe('')
    rerender(chip(stateOf({ teacherView: 'milestones' })))
    const see = container.querySelector('[data-literacy-see]') as HTMLElement
    expect(see.textContent).toBe('선생님이 볼 수 있어요')
    expect(see.title).toBe('선생님이 보는 것: 예측 · 승인 · 검증 같은 순간 · 내가 낸 묶음 · 단계와 알림')
    rerender(chip(stateOf({ excluded: true })))
    expect((container.querySelector('[data-literacy-see]') as HTMLElement).textContent).toBe('기록에 남지 않아요')
  })

  it('대화 머리의 단계 표시줄은 지금 단계를 보이고, 수업 대화가 아니면 그리지 않는다', () => {
    const bar = (value: LessonSessionState | null | undefined) => <LessonStageHeader useProjection={() => value} t={t} />
    const { container, rerender } = render(bar(null))
    expect(container.innerHTML).toBe('')
    rerender(bar(undefined))
    expect(container.innerHTML).toBe('')
    rerender(bar(stateOf({ stage: 1 })))
    expect(screen.getByRole('list', { name: '생각 단계' }).querySelector('[aria-current="step"]')?.textContent).toBe('시도하기')
  })
})

describe('붙이기', () => {
  it('사전 · 카드 · 띠 칸 · 노드 · 칩 · 판 탭을 붙이고, 동작을 Remote와 서비스에 잇고, 내리면 거둔다', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.locale.register('literacy', { en: { 'domain.d1': 'D1' }, ko: { 'domain.d1': 'AI 살펴보기' } } as never)
    const ok = { ok: true, value: {} }
    const remote = { submitCard: vi.fn(async () => ok), recordActivity: vi.fn(async () => ok) }
    new TestRemote(ctx, { literacyLesson: remote })
    const register = vi.fn()
    const blocks = { set: vi.fn() }
    const requestDraftInitialization = vi.fn()
    const binding = { id: 'b' }
    const sessions = { binding: vi.fn((id: string) => id === 's1' ? binding : undefined) }
    const tabs = { register: vi.fn((_definition: { id: string; kind: string; title: () => string }) => () => undefined) }
    const sidebarRight = { openTabIn: vi.fn(), openResource: vi.fn() }
    ctx.provide('uiConversation', { events: { register } })
    const releaseRefusal = vi.fn()
    ctx.provide('conversation', { blocks, refusals: { claim: vi.fn(() => releaseRefusal) }, input: { requestDraftInitialization } })
    ctx.provide('sessions', sessions)
    ctx.provide('sidebarRightTabs', tabs)
    ctx.provide('sidebarRight', sidebarRight)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'conversation.chat.node': { kind: 'keyed', scope: 'session' },
        'conversation.input.dock': { kind: 'list', scope: 'session' },
        'conversation.start.body': { kind: 'list', scope: 'session' },
        'conversation.chat.end': { kind: 'list', scope: 'session' },
        'conversation.session.header.actions': { kind: 'list', scope: 'session' },
        'conversation.session.header.below': { kind: 'list', scope: 'session' },
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
      },
    } as never, () => null)
    let contributions!: ReturnType<typeof mountLesson>
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { contributions = mountLesson(scope) } })
    await fiber.await()
    await vi.waitFor(() => { expect(tabs.register).toHaveBeenCalledTimes(3) })
    expect(contributions.views.views.getSnapshot()).toHaveLength(DEFAULT_LESSON_VIEWS.length)
    expect(register).toHaveBeenCalledWith(lessonCardDefinition)
    expect(slots.entries('conversation.chat.node')[0]?.component).toBe(LessonCardLine)
    expect(slots.entries('conversation.session.header.actions').map(entry => entry.options)).toMatchObject([{ id: 'moran-literacy.lesson-see', order: -4 }])
    expect(slots.entries('conversation.session.header.below').map(entry => [entry.options, entry.component])).toMatchObject([[{ id: 'moran-literacy.lesson-stages' }, LessonStageHeader]])
    const titles = tabs.register.mock.calls.map(([definition]) => [definition.id, definition.kind, definition.title()])
    expect(titles).toEqual([
      [LESSON_TAB_IDS.verify, LESSON_TAB_KINDS.verify, 'Verify'],
      [LESSON_TAB_IDS.record, LESSON_TAB_KINDS.record, 'Record'],
      [LESSON_TAB_IDS.did, LESSON_TAB_KINDS.did, 'What AI did'],
    ])
    const pane = slots.entries('sidebar.right.pane.tab')[0]?.inject?.() as { draftsFor: (id: SessionId) => LessonDrafts; openFile: (id: SessionId, path: string) => void }
    expect(pane.draftsFor(SID)).toBe(pane.draftsFor(SID))
    pane.openFile(SID, '자료/a.md')
    expect(sidebarRight.openResource).toHaveBeenCalledWith(expect.stringContaining('session/s1/'))

    const entry = slots.entries('conversation.input.dock')[0]
    expect(entry?.options).toMatchObject({ id: 'moran-literacy.lesson', order: -10 })
    const injected = injectFor(entry)?.(SID) as {
      actionsFor: (state: () => LessonSessionState) => LessonActions
      setLock: (reason: string | undefined) => void
      domainLabel: (domain: string) => string
      drafts: LessonDrafts
    }
    expect(injectFor(entry)?.(SID)).toBe(injected)
    const start = slots.entries('conversation.start.body')[0]
    expect(start?.options).toMatchObject({ id: 'moran-literacy.lesson' })
    expect(start?.component).toBe(LessonStart)
    const end = slots.entries('conversation.chat.end')[0]
    expect(end?.options).toMatchObject({ id: 'moran-literacy.lesson' })
    expect(end?.component).toBe(LessonFlowEnd)
    // 본문 맨 위 칸 · 흐름 끝 칸 · 띠 칸은 대화마다 같은 값(초안 · 동작)을 본다.
    expect(injectFor(start)?.(SID)).toBe(injected)
    expect(injectFor(end)?.(SID)).toBe(injected)
    expect(injected.drafts).toBe(pane.draftsFor(SID))
    expect(['en', 'D1']).toContain(injected.domainLabel('d1') === 'AI 살펴보기' ? 'D1' : injected.domainLabel('d1'))
    injected.setLock('잠금')
    injected.setLock(undefined)
    expect(blocks.set.mock.calls).toEqual([[SID, { reason: '잠금' }], [SID, undefined]])
    const actions = injected.actionsFor(() => stateOf())
    expect(await actions.submit({ kind: 'prediction', text: 'p' })).toBe(true)
    expect(remote.submitCard).toHaveBeenCalledWith({ sessionId: SID, activity: 1, card: { kind: 'prediction', text: 'p' } })
    actions.openTab('record')
    expect(sidebarRight.openTabIn).toHaveBeenCalledWith(SID, LESSON_TAB_KINDS.record)
    actions.openFile('결과물/index.html')
    expect(sidebarRight.openResource).toHaveBeenCalledTimes(2)
    actions.draft('초안')
    expect(requestDraftInitialization).toHaveBeenCalledWith(binding, { prompt: '초안', whenDraftExists: 'replace' })
    const other = (injectFor(entry)?.('s2' as SessionId) as typeof injected).actionsFor(() => stateOf())
    other.draft('초안')
    expect(requestDraftInitialization).toHaveBeenCalledTimes(1)
    expect(isClientSessions(null)).toBe(false)
    expect(isClientSessions({ binding: 1 })).toBe(false)

    await fiber.dispose()
    expect(releaseRefusal).toHaveBeenCalledTimes(2)
    expect(slots.entries('conversation.input.dock')).toHaveLength(0)
    expect(slots.entries('conversation.start.body')).toHaveLength(0)
    expect(slots.entries('conversation.chat.end')).toHaveLength(0)
    expect(slots.entries('conversation.session.header.below')).toHaveLength(0)
    expect(slots.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(contributions.views.views.getSnapshot()).toEqual([])
  })

  it('옆 판 서비스가 없으면 탭 열기 · 파일 열기는 아무것도 하지 않는다', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { literacyLesson: {} })
    ctx.provide('uiConversation', { events: { register: vi.fn() } })
    const claim = vi.fn(() => () => {})
    const placeholders = { set: vi.fn() }
    const released = vi.fn()
    const refusals = { claim: vi.fn((_reason: string) => released) }
    ctx.provide('conversation', { blocks: { set: vi.fn() }, starts: { claim }, placeholders, refusals, input: {} })
    ctx.provide('sessions', {})
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'conversation.input.dock': { kind: 'list', scope: 'session' } } } as never, () => null)
    await ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { mountLesson(scope) } }).await()
    await vi.waitFor(() => { expect(slots.entries('conversation.input.dock')).toHaveLength(1) })
    const injected = injectFor(slots.entries('conversation.input.dock')[0])?.(SID) as {
      actionsFor: (state: () => null) => LessonActions
      claimStart: () => () => void
      setPlaceholder: (text: string | undefined) => void
    }
    injected.claimStart()
    expect(claim).toHaveBeenCalledWith(SID)
    injected.setPlaceholder('자리 글')
    expect(placeholders.set).toHaveBeenCalledWith(SID, '자리 글')
    expect(refusals.claim.mock.calls.map(([reason]) => reason)).toEqual(['literacy/predict-first', 'literacy/class-paused'])
    const actions = injected.actionsFor(() => null)
    actions.openTab('verify')
    actions.openFile('a')
    actions.draft('초안')
    expect(NS).toBe('literacyLesson')
  })
})
