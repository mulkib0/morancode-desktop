// @vitest-environment jsdom
/** 수업 만들기 · 수업 편집 Client(`src/client/studio/`): 편집 함수, 편집 원천, 다섯 탭, 판, 만들기 창, 칩, 플러그인 화면 공식 항목, 도구 줄, 등록. */

import { Context } from '@deepseek-ai/cordis'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi, type Mock } from 'vitest'
import { readFixtureDraft } from './fixture-draft.client.ts'
import type { HubSnapshot } from '../src/client/hub-source.ts'
import { apply, inject } from '../src/client/index.ts'
import { ko } from '../src/client/locales.ts'
import type { LiteracyT } from '../src/client/parts.tsx'
import { AuthoringChip, StudioOpener, type AuthoringChipProps } from '../src/client/studio/AuthoringChip.tsx'
import { AUTHORING_PRESET, kindDomain } from '../src/client/studio/catalog.ts'
import { checkRowText, CheckLessonRow, readCheckMeta } from '../src/client/studio/CheckLessonRow.tsx'
import {
  createDialogControl, CreateLessonDialog, type CreateDialogState, type CreateLessonDialogProps, type CreateOutcome,
} from '../src/client/studio/CreateLessonDialog.tsx'
import {
  addActivity, addCriterion, changedRules, diagnosticsAt, insertRule, moveActivity, removeActivity, removeRule, toggleDomain,
  toggleFromRecord, withAlerts, withManifest, withoutEmptyRules, withPart, withRubricCell, withRule, withScope, withTool,
} from '../src/client/studio/edit.ts'
import { createFailure, mountStudio, STUDIO_KIND, STUDIO_TAB_ID, STUDIO_TIMING } from '../src/client/studio/mount.ts'
import { ActivitiesPane, AgentsPane, LessonPane, RubricPane, ScopePane } from '../src/client/studio/panes.tsx'
import { LITERACY_PACKAGE, PluginItem, type PluginItemProps } from '../src/client/studio/PluginItem.tsx'
import { createStudioTabRegistry, type StudioActions, type StudioBodyProps, type StudioTabDefinition } from '../src/client/studio/registry.ts'
import { createStudioSource, type StudioRemote, type StudioSnapshot } from '../src/client/studio/source.ts'
import { lessonIdOf, StudioPane, type StudioPaneProps } from '../src/client/studio/StudioPane.tsx'
import { DEFAULT_STUDIO_TABS, TEST_AS_STUDENT_STEP } from '../src/client/studio/tabs.ts'
import type { LessonBundle, LessonDiagnostic, LessonDraft, LessonId, LessonWatchFrame, LiteracyAccount } from '../src/types.ts'
import { resolve } from 'node:path'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** 고정물 수업 루트와 시안 L1 수업 폴더(Host 시험의 `support.ts`와 같은 값). */
const FIXTURE_ROOT = resolve(import.meta.dirname, 'fixtures/lessons')
const L1_ID = 'AI-답-믿어도-될까'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

const t = ((key: keyof typeof ko, params?: Record<string, string | number>) =>
  ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as LiteracyT

const TEACHER: LiteracyAccount = { role: 'teacher', roleSource: 'account', name: '김하늘', username: 'kim', organization: '모란중학교' }
const ID = L1_ID as LessonId
let DRAFT: LessonDraft
let BUNDLE: LessonBundle
beforeAll(async () => {
  DRAFT = await readFixtureDraft(FIXTURE_ROOT, L1_ID)
  BUNDLE = DRAFT.detail.bundle as LessonBundle
})

const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code: string, details: unknown = {}) => ({ ok: false as const, error: { code, message: code, details } }) as never
const hook = <S,>(state: S) => <T,>(select: (value: S) => T): T => select(state)
const diag = (fields: Partial<LessonDiagnostic>): LessonDiagnostic => ({ severity: 'error', code: 'field-missing', file: 'lesson.yml', message: 'm', ...fields })

/** 조종하는 감시 흐름. */
function watchStream() {
  const frames: (LessonWatchFrame | Error)[] = []
  let wake: (() => void) | undefined
  let ended = false
  const dispose = vi.fn(() => { ended = true; wake?.() })
  const stream = {
    dispose,
    async* [Symbol.asyncIterator]() {
      while (!ended) {
        const next = frames.shift()
        if (next === undefined) {
          await new Promise<void>((resolve) => { wake = resolve })
          continue
        }
        if (next instanceof Error) throw next
        yield next
      }
    },
  }
  return { stream, dispose, push: (frame: LessonWatchFrame | Error) => { frames.push(frame); wake?.() } }
}

type FakeRemote = {
  readDraft: Mock<StudioRemote['readDraft']>
  saveDraft: Mock<StudioRemote['saveDraft']>
  watchDraft: Mock<StudioRemote['watchDraft']>
}

function fakeRemote(overrides: Partial<FakeRemote> = {}): { remote: FakeRemote; watch: ReturnType<typeof watchStream> } {
  const watch = watchStream()
  const remote: FakeRemote = {
    readDraft: vi.fn<StudioRemote['readDraft']>(async () => ok(DRAFT)),
    saveDraft: vi.fn<StudioRemote['saveDraft']>(async (_id, bundle) => ok({ revision: `r-${String(bundle.agents.rules.length)}`, detail: { ...DRAFT.detail, bundle } })),
    watchDraft: vi.fn<StudioRemote['watchDraft']>(() => watch.stream),
    ...overrides,
  }
  return { remote, watch }
}

/** 풀어 줄 때까지 끝나지 않는 약속. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open!: () => void
  const promise = new Promise<void>((resolve) => { open = resolve })
  return { promise, open }
}

const TIMING = { saveDelay: 0, reloadDelay: 0, now: () => 1_000 }

describe('편집 함수', () => {
  it('lesson.yml · 영역 · 지침을 고친다', () => {
    expect(withManifest(BUNDLE, { name: 'x' }).manifest.name).toBe('x')
    expect(toggleDomain(BUNDLE, 'd2').manifest.domains).toEqual(['d1'])
    expect(toggleDomain(BUNDLE, 'd4').manifest.domains).toEqual(['d1', 'd2', 'd4'])
    const single = withManifest(BUNDLE, { domains: ['d1'] })
    expect(toggleDomain(single, 'd1')).toBe(single)
    expect(withRule(BUNDLE, 0, '새 줄').agents.rules[0]).toBe('새 줄')
    expect(insertRule(BUNDLE, 0).agents.rules[1]).toBe('')
    expect(insertRule(BUNDLE, -1).agents.rules[0]).toBe('')
    expect(removeRule(BUNDLE, 0).agents.rules).toHaveLength(3)
    expect(withoutEmptyRules(BUNDLE)).toBe(BUNDLE)
    expect(withoutEmptyRules(insertRule(BUNDLE, 0)).agents.rules).toEqual(BUNDLE.agents.rules)
  })

  it('차시 이름을 고치고, 끝의 빈 이름은 덜고 가운데 빈 이름은 진단을 위해 남긴다', () => {
    const { parts: _parts, ...noParts } = BUNDLE.manifest
    const none = { ...BUNDLE, manifest: { ...noParts, sessions: 3 } }
    expect(withPart(none, 0, '예측').manifest.parts).toEqual(['예측'])
    expect(withPart(none, 2, '돌아보기').manifest.parts).toEqual(['', '', '돌아보기'])
    expect(withPart(withPart(none, 2, '돌아보기'), 2, ' ').manifest).not.toHaveProperty('parts')
    expect(withPart(withPart(none, 0, '예측'), 1, '').manifest.parts).toEqual(['예측'])
    const two = withPart(withPart(none, 0, '예측'), 1, '검증')
    expect(withPart(two, 0, '').manifest.parts).toEqual(['', '검증'])
  })

  it('활동을 옮기고 · 더하고 · 뺀다', () => {
    const moved = moveActivity(BUNDLE, 0, 2)
    expect(moved.activities.map(activity => [activity.order, activity.name])).toEqual([[1, '질문 다듬기'], [2, 'AI 답 검증'], [3, '예측 먼저'], [4, '돌아보기']])
    expect(moveActivity(BUNDLE, 1, 1)).toBe(BUNDLE)
    expect(moveActivity(BUNDLE, 9, 0)).toBe(BUNDLE)
    const added = addActivity(BUNDLE, 'change-rules', { name: '규칙 바꿔 보기', description: 'd' })
    expect(added.activities[4]).toMatchObject({ order: 5, kind: 'change-rules', stage: '돌아보기', domains: ['d4'], card: 'd', prompt: '' })
    expect(added.manifest.domains).toEqual(['d1', 'd2', 'd4'])
    expect(addActivity(BUNDLE, 'reflect', { name: 'r', description: '' }).manifest.domains).toEqual(['d1', 'd2'])
    const fresh = addActivity({ ...BUNDLE, stages: [], activities: [] }, 'predict-first', { name: '예측 먼저', description: '' })
    expect(fresh.stages).toEqual(['예측 먼저'])
    expect(removeActivity(BUNDLE, 0).activities.map(activity => activity.order)).toEqual([1, 2, 3])
    expect(kindDomain('divide-work')).toBe('d3')
  })

  it('허용 범위 · 평가를 고친다', () => {
    expect(withScope(BUNDLE, { permission: 'read-only' }).scope.permission).toBe('read-only')
    expect(withTool(BUNDLE, 'web-search', true).scope.tools['web-search']).toBe(true)
    expect(withAlerts(BUNDLE, { idleMinutes: null }).scope.alerts.idleMinutes).toBeNull()
    expect(withRubricCell(BUNDLE, 0, 'criterion', 'c').rubric[0]?.criterion).toBe('c')
    expect(withRubricCell(BUNDLE, 1, 2, 'x').rubric[1]?.levels).toEqual(['그대로 물음', '조건 하나 더함', 'x'])
    expect(toggleFromRecord(BUNDLE, 0).rubric.map(row => row.fromRecord)).toEqual([false, false, true, false])
    expect(addCriterion(BUNDLE, '새 기준').rubric[4]).toEqual({ criterion: '새 기준', domain: 'd1', levels: ['', '', ''], fromRecord: false })
  })

  it('바뀐 지침 줄과 칸별 진단을 고른다', () => {
    expect(changedRules(['a', 'b'], ['a', 'c', 'd'])).toEqual([1, 2])
    const items = [diag({ field: 'name' }), diag({ field: 'alerts.idleMinutes', file: 'scope.yml' }), diag({ field: 'levels[2]', file: 'rubric.md' }), diag({ file: 'activities/01-a.md' })]
    expect(diagnosticsAt(items, 'lesson.yml', 'name')).toEqual([items[0]])
    expect(diagnosticsAt(items, 'scope.yml', 'alerts')).toEqual([items[1]])
    expect(diagnosticsAt(items, 'rubric.md', 'levels')).toEqual([items[2]])
    expect(diagnosticsAt(items, 'activities/')).toEqual([items[3]])
    expect(diagnosticsAt(items, 'lesson.yml', 'grade')).toEqual([])
  })
})

describe('탭 목록', () => {
  it('순서대로 정렬하고, 같은 id를 거절하고, 뺄 수 있다', () => {
    const registry = createStudioTabRegistry()
    const offs = DEFAULT_STUDIO_TABS.map(tab => registry.register(tab))
    const extra: StudioTabDefinition = { id: 'check', order: 35, icon: 'check', label: () => '점검', Body: () => null }
    const off = registry.register(extra)
    expect(registry.tabs.getSnapshot().map(tab => tab.id)).toEqual(['lesson', 'agents', 'activities', 'check', 'scope', 'rubric'])
    expect(() => registry.register(extra)).toThrow('duplicate tab "check"')
    off()
    for (const item of offs) item()
    expect(registry.tabs.getSnapshot()).toEqual([])
  })

  it('단계 단추: 학생으로 시험은 동작이 있을 때만, 지침의 다음은 허용 범위 탭', () => {
    expect(TEST_AS_STUDENT_STEP.disabled?.({})).toBe(true)
    const testAsStudent = vi.fn()
    expect(TEST_AS_STUDENT_STEP.disabled?.({ testAsStudent })).toBe(false)
    TEST_AS_STUDENT_STEP.run(vi.fn(), { testAsStudent }, DRAFT)
    expect(testAsStudent).toHaveBeenCalledWith(DRAFT)
    TEST_AS_STUDENT_STEP.run(vi.fn(), {}, DRAFT)
    const go = vi.fn()
    DEFAULT_STUDIO_TABS[1]?.next?.run(go, {}, DRAFT)
    expect(go).toHaveBeenCalledWith('scope')
    expect(DEFAULT_STUDIO_TABS.map(tab => tab.label(t))).toEqual(['수업', '지침', '활동', '허용 범위', '평가'])
    expect([TEST_AS_STUDENT_STEP.label(t), DEFAULT_STUDIO_TABS[1]?.next?.label(t)]).toEqual(['학생으로 시험', '허용 범위 보기'])
  })
})

describe('편집 원천', () => {
  async function ready(source: ReturnType<typeof createStudioSource>): Promise<Extract<StudioSnapshot, { kind: 'ready' }>> {
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot().kind).toBe('ready') })
    return source.snapshot.getSnapshot() as Extract<StudioSnapshot, { kind: 'ready' }>
  }

  it('읽고, 고친 값을 모아 쓰고, 빈 지침 줄을 빼고 보낸다', async () => {
    const { remote } = fakeRemote()
    const source = createStudioSource(remote, ID, TIMING)
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'loading' })
    expect((await ready(source)).save).toEqual({ kind: 'saved', at: null })
    source.edit(insertRule(BUNDLE, 3))
    expect(source.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'saving' } })
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'saved', at: 1_000 } }) })
    expect(remote.saveDraft).toHaveBeenCalledWith(ID, BUNDLE, DRAFT.revision)
    expect((source.snapshot.getSnapshot() as { draft: LessonDraft }).draft.revision).toBe('r-4')
    await source.dispose()
    source.edit(BUNDLE)
    expect(remote.saveDraft).toHaveBeenCalledOnce()
  })

  it('쓰는 동안 더 고치면 이어서 쓰고, 그 저장은 앞 저장의 판을 보낸다', async () => {
    const held = gate()
    const { remote } = fakeRemote()
    const first = remote.saveDraft.getMockImplementation() as StudioRemote['saveDraft']
    remote.saveDraft.mockImplementationOnce(async (...args) => {
      await held.promise
      return await first(...args)
    })
    const source = createStudioSource(remote, ID, TIMING)
    await ready(source)
    source.edit(withRule(BUNDLE, 0, 'a'))
    await vi.waitFor(() => { expect(remote.saveDraft).toHaveBeenCalledOnce() })
    source.edit(insertRule(withRule(BUNDLE, 0, 'b'), 0))
    held.open()
    await vi.waitFor(() => { expect(remote.saveDraft).toHaveBeenCalledTimes(2) })
    expect(remote.saveDraft.mock.calls[1]?.[2]).toBe('r-4')
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'saved' } }) })
    await source.dispose()
  })

  it('저장 거절: 판이 낡으면 새로 읽고, 오류면 진단을, 그 밖은 실패 코드를 보인다', async () => {
    const { remote } = fakeRemote()
    remote.saveDraft
      .mockResolvedValueOnce(fail('literacy/lesson-invalid', { diagnostics: [diag({})] }))
      .mockResolvedValueOnce(fail('gateway/closed'))
    const source = createStudioSource(remote, ID, TIMING)
    await ready(source)
    source.edit(BUNDLE)
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'invalid', diagnostics: [{ code: 'field-missing' }] } }) })
    source.edit(BUNDLE)
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'failed', code: 'gateway/closed' } }) })
    const changed = gate()
    remote.saveDraft.mockImplementationOnce(async () => {
      await changed.promise
      return fail('literacy/lesson-changed')
    })
    remote.readDraft.mockResolvedValueOnce(ok({ ...DRAFT, revision: 'disk', detail: { ...DRAFT.detail, bundle: withRule(BUNDLE, 1, '에이전트가 고침') } }))
    source.edit(withRule(BUNDLE, 0, 'mine'))
    await vi.waitFor(() => { expect(remote.saveDraft).toHaveBeenCalledTimes(3) })
    source.edit(withRule(BUNDLE, 0, 'mine again'))
    changed.open()
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ draft: { revision: 'disk' }, agentRules: [1] }) })
    expect(remote.saveDraft).toHaveBeenCalledTimes(3)
    await source.dispose()
  })

  it('감시가 알리면 새로 읽고, 같은 판 · 고치는 중 · 낡은 읽기는 버린다', async () => {
    const { remote, watch } = fakeRemote()
    const source = createStudioSource(remote, ID, TIMING)
    await ready(source)
    watch.push({ kind: 'ready' })
    watch.push({ kind: 'changed', file: 'AGENTS.md' })
    await vi.waitFor(() => { expect(remote.readDraft).toHaveBeenCalledTimes(2) })
    expect((await ready(source)).draft).toBe(DRAFT)
    const slow = gate()
    remote.readDraft.mockImplementationOnce(async () => {
      await slow.promise
      return ok({ ...DRAFT, revision: 'stale' })
    })
    void source.reload()
    remote.readDraft.mockResolvedValueOnce(ok({ ...DRAFT, revision: 'broken', detail: { ...DRAFT.detail, bundle: null } }))
    await source.reload()
    slow.open()
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toMatchObject({ draft: { revision: 'broken' }, bundle: null }) })
    remote.readDraft.mockResolvedValueOnce(ok(DRAFT))
    await source.reload()
    expect(source.snapshot.getSnapshot()).toMatchObject({ draft: { revision: DRAFT.revision }, agentRules: [0, 1, 2, 3] })
    const hold = gate()
    remote.saveDraft.mockImplementationOnce(async () => {
      await hold.promise
      return ok(DRAFT)
    })
    source.edit(BUNDLE)
    await vi.waitFor(() => { expect(remote.saveDraft).toHaveBeenCalledOnce() })
    source.edit(withRule(BUNDLE, 0, 'x'))
    remote.readDraft.mockResolvedValueOnce(ok({ ...DRAFT, revision: 'ignored' }))
    await source.reload()
    expect(source.snapshot.getSnapshot()).not.toMatchObject({ draft: { revision: 'ignored' } })
    hold.open()
    await source.dispose()
    expect(watch.dispose).toHaveBeenCalled()
  })

  it('읽기 실패 · 감시 끊김 · 쓰는 동안 닫기와 읽기 실패', async () => {
    const { remote, watch } = fakeRemote({ readDraft: vi.fn<StudioRemote['readDraft']>(async () => fail('literacy/lesson-not-found')) })
    const source = createStudioSource(remote, ID, TIMING)
    await vi.waitFor(() => { expect(source.snapshot.getSnapshot()).toEqual({ kind: 'failed', code: 'literacy/lesson-not-found' }) })
    source.edit(BUNDLE)
    watch.push(new Error('closed'))
    await source.dispose()

    const second = fakeRemote()
    const hold = gate()
    second.remote.saveDraft.mockImplementationOnce(async () => {
      await hold.promise
      return ok(DRAFT)
    })
    const other = createStudioSource(second.remote, ID, TIMING)
    await ready(other)
    other.edit(BUNDLE)
    await vi.waitFor(() => { expect(second.remote.saveDraft).toHaveBeenCalledOnce() })
    second.remote.readDraft.mockResolvedValueOnce(fail('gateway/closed'))
    await other.reload()
    hold.open()
    await vi.waitFor(() => { expect(other.snapshot.getSnapshot()).toEqual({ kind: 'failed', code: 'gateway/closed' }) })

    const third = fakeRemote()
    const closing = createStudioSource(third.remote, ID, { ...TIMING, saveDelay: 10_000 })
    await ready(closing)
    closing.edit(BUNDLE)
    await closing.dispose()
    expect(third.remote.saveDraft).toHaveBeenCalledOnce()

    const fourth = fakeRemote()
    const late = gate()
    fourth.remote.saveDraft.mockImplementationOnce(async () => {
      await late.promise
      return ok(DRAFT)
    })
    const inflight = createStudioSource(fourth.remote, ID, TIMING)
    await ready(inflight)
    inflight.edit(BUNDLE)
    await vi.waitFor(() => { expect(fourth.remote.saveDraft).toHaveBeenCalledOnce() })
    await inflight.dispose()
    late.open()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(inflight.snapshot.getSnapshot()).toMatchObject({ save: { kind: 'saving' } })
  })
})

function body(overrides: Partial<StudioBodyProps> = {}): StudioBodyProps & { edit: ReturnType<typeof vi.fn> } {
  const props = { draft: DRAFT, bundle: BUNDLE, edit: vi.fn(), diagnostics: [], agentRules: [], t, ...overrides }
  return props as StudioBodyProps & { edit: ReturnType<typeof vi.fn> }
}

const lastEdit = (props: { edit: ReturnType<typeof vi.fn> }): LessonBundle => props.edit.mock.lastCall?.[0] as LessonBundle

describe('수업 탭', () => {
  it('칸을 그리고 고친 값을 넘긴다', () => {
    const props = body({ diagnostics: [diag({ field: 'name', line: 1 }), diag({ field: 'grade', severity: 'warning' })] })
    render(<LessonPane {...props} />)
    expect(screen.getByText('lesson.yml · v1.0')).toBeTruthy()
    expect(screen.getByText('이 칸이 비었어요. · 1번째 줄').getAttribute('role')).toBe('alert')
    expect(screen.getByText('이 칸이 비었어요.').getAttribute('data-severity')).toBe('warning')
    fireEvent.change(screen.getByDisplayValue('AI 답, 믿어도 될까?'), { target: { value: '새 이름' } })
    expect(lastEdit(props).manifest.name).toBe('새 이름')
    fireEvent.change(screen.getByLabelText('학년'), { target: { value: '3학년' } })
    expect(lastEdit(props).manifest.grade).toBe('3학년')
    fireEvent.change(screen.getByLabelText('교과'), { target: { value: '과학' } })
    expect(lastEdit(props).manifest.subject).toBe('과학')
    fireEvent.change(screen.getByLabelText('차시 수'), { target: { value: '0' } })
    expect(lastEdit(props).manifest.sessions).toBe(1)
    fireEvent.change(screen.getByLabelText('분'), { target: { value: '45' } })
    expect(lastEdit(props).manifest.minutes).toBe(45)
    fireEvent.change(screen.getByLabelText('분'), { target: { value: '' } })
    expect(lastEdit(props).manifest.minutes).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'AI 바꾸기' }))
    expect(lastEdit(props).manifest.domains).toEqual(['d1', 'd2', 'd4'])
    expect(screen.getByRole('button', { name: 'AI 살펴보기' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('활동지.md')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('코드나 문장을 붙여 넣으세요'), { target: { value: '[9정04-01]' } })
    expect(lastEdit(props).manifest.standards).toBe('[9정04-01]')
  })

  it('차시마다 이름 칸을 두고, 차시 수보다 긴 이름과 그 진단도 보인다', () => {
    const manifest = { ...BUNDLE.manifest, sessions: 2, parts: ['예측과 검증'] }
    const props = body({ bundle: { ...BUNDLE, manifest } })
    const { unmount } = render(<LessonPane {...props} />)
    expect(screen.getByText('차시 이름')).toBeTruthy()
    const first = screen.getByLabelText<HTMLInputElement>('1차시')
    const second = screen.getByLabelText<HTMLInputElement>('2차시')
    expect(first.value).toBe('예측과 검증')
    expect(second.value).toBe('')
    expect(second.placeholder).toBe(manifest.name)
    fireEvent.change(second, { target: { value: '고쳐 쓰기' } })
    expect(lastEdit(props).manifest.parts).toEqual(['예측과 검증', '고쳐 쓰기'])
    unmount()

    const over = body({
      bundle: { ...BUNDLE, manifest: { ...manifest, sessions: 1, parts: ['예측', '검증'] } },
      diagnostics: [diag({ field: 'parts[1]', code: 'field-invalid' }), diag({ field: 'parts', severity: 'warning' })],
    })
    const shown = render(<LessonPane {...over} />)
    const overflow = screen.getByLabelText<HTMLInputElement>('2차시')
    expect(overflow.value).toBe('검증')
    expect(overflow.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByLabelText('1차시').hasAttribute('aria-invalid')).toBe(false)
    // 차시 칸의 진단은 그 칸 바로 아래, 목록 전체의 진단은 칸들 아래에 보인다.
    expect(overflow.parentElement?.contains(screen.getByRole('alert'))).toBe(true)
    expect(screen.getByText('이 칸이 비었어요.').getAttribute('data-severity')).toBe('warning')
    shown.unmount()

    const { parts: _parts, ...bare } = manifest
    const none = body({ bundle: { ...BUNDLE, manifest: bare } })
    render(<LessonPane {...none} />)
    fireEvent.change(screen.getByLabelText('1차시'), { target: { value: '예측' } })
    expect(lastEdit(none).manifest.parts).toEqual(['예측'])
  })

  it('자료가 없고 성취기준이 있으면 그에 맞게 그린다', () => {
    const { minutes: _minutes, ...withoutMinutes } = BUNDLE.manifest
    const props = body({ bundle: { ...BUNDLE, materials: [], manifest: { ...withoutMinutes, standards: 's' } } })
    render(<LessonPane {...props} />)
    expect(screen.getByText('자료 폴더에 넣은 파일이 여기 보여요.')).toBeTruthy()
    fireEvent.change(screen.getByDisplayValue('s'), { target: { value: '' } })
    expect(lastEdit(props).manifest.standards).toBeUndefined()
  })
})

describe('지침 탭', () => {
  it('줄 번호와 에이전트가 고친 줄을 그리고, Enter · Backspace로 줄을 넣고 뺀다', () => {
    const props = body({ agentRules: [3] })
    render(<AgentsPane {...props} />)
    expect(screen.getByText('# 지침 · AI 답, 믿어도 될까?')).toBeTruthy()
    const line = screen.getByLabelText('지침 4번째 줄')
    expect(line.closest('[data-agent]')?.getAttribute('data-agent')).toBe('true')
    expect(screen.getByText('6')).toBeTruthy()
    fireEvent.change(line, { target: { value: '고친 줄' } })
    expect(lastEdit(props).agents.rules[3]).toBe('고친 줄')
    fireEvent.keyDown(line, { key: 'Enter' })
    expect(lastEdit(props).agents.rules).toHaveLength(5)
    fireEvent.keyDown(line, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(line, { key: 'Backspace' })
    fireEvent.keyDown(line, { key: 'a' })
    expect(props.edit).toHaveBeenCalledTimes(2)
  })

  it('빈 줄에서 Backspace는 줄을 빼고, 줄이 없으면 빈 첫 줄을 보인다', () => {
    const props = body({ bundle: insertRule(BUNDLE, 0) })
    render(<AgentsPane {...props} />)
    fireEvent.keyDown(screen.getByLabelText('지침 2번째 줄'), { key: 'Backspace' })
    expect(lastEdit(props).agents.rules).toEqual(BUNDLE.agents.rules)
    cleanup()
    const empty = body({ bundle: { ...BUNDLE, agents: { rules: [] } }, diagnostics: [diag({ file: 'AGENTS.md', code: 'agents-empty', severity: 'warning' })] })
    render(<AgentsPane {...empty} />)
    expect(screen.getByText('아직 지침 줄이 없어요.')).toBeTruthy()
    const first = screen.getByLabelText('지침 1번째 줄')
    fireEvent.keyDown(first, { key: 'Backspace' })
    fireEvent.change(first, { target: { value: '첫 줄' } })
    expect(lastEdit(empty).agents.rules).toEqual(['첫 줄'])
  })
})

describe('활동 탭', () => {
  it('끌어서 순서를 바꾸고, 빼고, 메뉴에서 더한다', () => {
    const props = body({ diagnostics: [diag({ file: 'stages.yml', code: 'stage-unused', severity: 'warning' })] })
    render(<ActivitiesPane {...props} />)
    expect(screen.getByText('activities/ · 4개')).toBeTruthy()
    expect(screen.getByText('이 단계를 쓰는 활동이 없어요.')).toBeTruthy()
    const rows = screen.getAllByRole('listitem')
    const dataTransfer = { effectAllowed: '' }
    fireEvent.dragStart(rows[0]!, { dataTransfer })
    expect(rows[0]?.getAttribute('data-dragging')).toBe('true')
    fireEvent.dragOver(rows[2]!)
    expect(rows[2]?.getAttribute('data-over')).toBe('true')
    fireEvent.drop(rows[2]!)
    expect(lastEdit(props).activities.map(activity => activity.name)).toEqual(['질문 다듬기', 'AI 답 검증', '예측 먼저', '돌아보기'])
    fireEvent.drop(rows[1]!)
    fireEvent.dragStart(rows[1]!, { dataTransfer })
    fireEvent.dragEnd(rows[1]!)
    expect(props.edit).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: '‘돌아보기’ 빼기' }))
    expect(lastEdit(props).activities).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '활동 더하기' }))
    const items = screen.getAllByRole('menuitem')
    expect(items).toHaveLength(9)
    expect(items[7]?.textContent).toBe('규칙 바꿔 보기AI 바꾸기내 지침으로 AI의 행동을 바꿔 봐요')
    fireEvent.click(items[7]!)
    expect(lastEdit(props).activities[4]).toMatchObject({ name: '규칙 바꿔 보기', kind: 'change-rules' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('허용 범위 탭', () => {
  it('권한 · 도구 · 모델 · 답 바로 주지 않기 · 보는 것 · 알림을 고친다', () => {
    const props = body()
    render(<ScopePane {...props} />)
    expect(screen.getByText('Deep'.toLowerCase())).toBeTruthy()
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /전체 권한/ }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /읽기 전용/ }))
    expect(lastEdit(props).scope.permission).toBe('read-only')
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    expect(lastEdit(props).scope.tools['web-search']).toBe(true)
    fireEvent.click(screen.getByRole('switch', { name: '답을 바로 주지 않기' }))
    expect(lastEdit(props).scope.holdAnswers).toBe(false)
    fireEvent.click(screen.getByRole('radio', { name: /^제출한 묶음/ }))
    expect(lastEdit(props).scope.teacherView).toBe('submissions')
    expect(screen.getByRole<HTMLInputElement>('switch', { name: '위험 신호' }).disabled).toBe(true)
    expect(screen.getByText('3번째부터')).toBeTruthy()
    fireEvent.change(screen.getByRole('spinbutton', { name: '답만 거듭 요구' }), { target: { value: '5' } })
    expect(lastEdit(props).scope.alerts.repeatedAnswer).toBe(5)
    fireEvent.change(screen.getByRole('spinbutton', { name: '오래 멈춤' }), { target: { value: 'x' } })
    expect(lastEdit(props).scope.alerts.idleMinutes).toBe(1)
    fireEvent.click(screen.getByRole('switch', { name: '오래 멈춤' }))
    expect(lastEdit(props).scope.alerts.idleMinutes).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: '도움 요청' }))
    expect(lastEdit(props).scope.alerts.helpRequest).toBe(false)
  })

  it('꺼진 알림을 켜면 기본 값으로 켠다', () => {
    const props = body({ bundle: withAlerts(BUNDLE, { repeatedAnswer: null, idleMinutes: null }) })
    render(<ScopePane {...props} />)
    expect(screen.getAllByText('꺼짐')).toHaveLength(2)
    fireEvent.click(screen.getByRole('switch', { name: '답만 거듭 요구' }))
    expect(lastEdit(props).scope.alerts.repeatedAnswer).toBe(3)
    fireEvent.click(screen.getByRole('switch', { name: '오래 멈춤' }))
    expect(lastEdit(props).scope.alerts.idleMinutes).toBe(10)
  })
})

describe('평가 탭', () => {
  it('기준 표를 고치고 기록에서 채움을 바꾸고 기준을 더한다', () => {
    const props = body()
    render(<RubricPane {...props} />)
    expect(screen.getAllByText('기록에서 채움')).toHaveLength(4)
    fireEvent.change(screen.getAllByLabelText('기준')[0]!, { target: { value: '고친 기준' } })
    expect(lastEdit(props).rubric[0]?.criterion).toBe('고친 기준')
    fireEvent.change(screen.getAllByLabelText('심화')[1]!, { target: { value: '심화!' } })
    expect(lastEdit(props).rubric[1]?.levels[2]).toBe('심화!')
    fireEvent.click(screen.getAllByRole('button', { name: '기록에서 채움' })[1]!)
    expect(lastEdit(props).rubric[1]?.fromRecord).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '기준 더하기' }))
    expect(lastEdit(props).rubric[4]?.criterion).toBe('새 기준')
  })

  it('기준이 없으면 빈 상태를 보인다', () => {
    render(<RubricPane {...body({ bundle: { ...BUNDLE, rubric: [] } })} />)
    expect(screen.getByText('아직 평가 기준이 없어요.')).toBeTruthy()
  })
})

describe('오른쪽 판', () => {
  it('작업 폴더에서 수업 id를 고른다', () => {
    expect(lessonIdOf('/docs/lesson-plugins/a', '/docs/lesson-plugins/')).toBe('a')
    expect(lessonIdOf('C:\\docs\\lp\\a\\', 'C:\\docs\\lp')).toBe('a')
    expect(lessonIdOf('/docs/lesson-plugins', '/docs/lesson-plugins')).toBeNull()
    expect(lessonIdOf('/docs/lesson-plugins/a/b', '/docs/lesson-plugins')).toBeNull()
    expect(lessonIdOf('/elsewhere/a', '/docs/lesson-plugins')).toBeNull()
  })

  function pane(options: { cwd?: string; hub?: HubSnapshot; remote?: StudioRemote; actions?: StudioActions } = {}) {
    const tabs = createStudioTabRegistry()
    for (const tab of DEFAULT_STUDIO_TABS) tabs.register(tab)
    const refreshHub = vi.fn()
    const hub = options.hub ?? { kind: 'ready', account: TEACHER, listing: { role: 'teacher', root: '/lp', lessons: [] } }
    const sessions = { byId: { s1: options.cwd === undefined ? {} : { cwd: options.cwd } } }
    const props = {
      sessionId: 's1', t, refreshHub, remote: options.remote ?? fakeRemote().remote, timing: TIMING,
      useSessions: hook(sessions),
      useHub: hook(hub),
      useStudioTabs: hook(tabs.tabs.getSnapshot()),
      useStudioActions: hook(options.actions ?? {}),
      useStudioFocus: hook(null),
    } as StudioPaneProps
    return { ...render(<StudioPane {...props} />), refreshHub }
  }

  it('허브를 읽기 전 · 수업 폴더가 아닌 대화는 안내만 보인다', () => {
    const loading = pane({ cwd: '/lp/a', hub: { kind: 'loading' } })
    expect(screen.getByText('수업을 불러오고 있어요.')).toBeTruthy()
    expect(loading.refreshHub).toHaveBeenCalled()
    cleanup()
    pane({ cwd: '/lp/a', hub: { kind: 'ready', account: { ...TEACHER, role: 'student' }, listing: { role: 'student', root: '/lp', lessons: [] } } })
    expect(screen.getByText('수업을 불러오고 있어요.')).toBeTruthy()
    cleanup()
    pane({})
    expect(screen.getByText('이 대화는 수업 플러그인 폴더에서 열리지 않았어요.')).toBeTruthy()
  })

  it('수업 폴더의 대화는 다섯 탭과 저장 상태 · 단계 단추를 보인다', async () => {
    const testAsStudent = vi.fn()
    const { remote } = fakeRemote()
    pane({ cwd: '/lp/AI-답-믿어도-될까', remote, actions: { testAsStudent } })
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['수업', '지침', '활동', '허용 범위', '평가'])
    await screen.findByText('저장됨')
    fireEvent.click(screen.getByRole('button', { name: '학생으로 시험' }))
    expect(testAsStudent).toHaveBeenCalledWith(DRAFT)
    fireEvent.click(screen.getByRole('tab', { name: '지침' }))
    fireEvent.click(screen.getByRole('button', { name: '허용 범위 보기' }))
    expect(screen.getByRole('tab', { name: '허용 범위' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: '학생으로 시험' })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    await screen.findByText('저장됨 · 방금')
    remote.saveDraft.mockResolvedValueOnce(fail('literacy/lesson-invalid', { diagnostics: [diag({ file: 'scope.yml', code: 'field-invalid' })] }))
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    await screen.findByText('오류가 있어 저장하지 않았어요')
    expect(screen.getByText('이 칸에 쓸 수 없는 값이에요.')).toBeTruthy()
    remote.saveDraft.mockResolvedValueOnce(fail('gateway/closed'))
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    await screen.findByText('저장하지 못했어요')
    remote.saveDraft.mockImplementationOnce(() => new Promise(() => undefined))
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    expect(screen.getByText('저장하는 중')).toBeTruthy()
  })

  it('저장한 지 오래되면 저장됨만, 읽지 못하면 다시 시도, 오류 묶음은 진단 목록을 보인다', async () => {
    const old = fakeRemote()
    const props = { cwd: '/lp/AI-답-믿어도-될까', remote: old.remote }
    pane(props)
    await screen.findByText('저장됨')
    cleanup()
    const failing = fakeRemote({ readDraft: vi.fn<StudioRemote['readDraft']>(async () => fail('gateway/closed')) })
    pane({ ...props, remote: failing.remote })
    await screen.findByText('수업을 불러오지 못했어요.')
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await vi.waitFor(() => { expect(failing.remote.readDraft).toHaveBeenCalledTimes(2) })
    cleanup()
    const broken = fakeRemote({ readDraft: vi.fn<StudioRemote['readDraft']>(async () => ok({
      ...DRAFT, detail: { ...DRAFT.detail, bundle: null, diagnostics: [diag({ file: 'rubric.md', code: 'rubric-table-missing' })] },
    })) })
    pane({ ...props, remote: broken.remote })
    await screen.findByText('수업 파일에 오류가 있어 여기서 고칠 수 없어요. 에이전트에게 고쳐 달라고 해 보세요.')
    expect(screen.getByText('rubric.md')).toBeTruthy()
    expect(screen.getByText('rubric.md에 표가 있어야 해요.')).toBeTruthy()
  })

  it('저장 시각이 1분을 넘으면 저장됨만 보인다', async () => {
    let now = 0
    const { remote } = fakeRemote()
    const tabs = createStudioTabRegistry()
    tabs.register(DEFAULT_STUDIO_TABS[3]!)
    const props = {
      sessionId: 's1', t, refreshHub: vi.fn(), remote, timing: { ...TIMING, now: () => now },
      useSessions: hook({ byId: { s1: { cwd: '/lp/x' } } }),
      useHub: hook({ kind: 'ready', account: TEACHER, listing: { role: 'teacher', root: '/lp', lessons: [] } }),
      useStudioTabs: hook(tabs.tabs.getSnapshot()), useStudioActions: hook({}), useStudioFocus: hook(null),
    } as StudioPaneProps
    const view = render(<StudioPane {...props} />)
    await screen.findByText('저장됨')
    fireEvent.click(screen.getByRole('switch', { name: '웹 검색' }))
    await screen.findByText('저장됨 · 방금')
    now = 120_000
    view.rerender(<StudioPane {...props} />)
    expect(screen.getByText('저장됨')).toBeTruthy()
  })
})

describe('만들기 창', () => {
  function dialog(state: CreateDialogState, outcome: CreateOutcome = { ok: true }) {
    const onClose = vi.fn()
    const onCreate = vi.fn(async () => outcome)
    const props = { t, onClose, onCreate, useDialog: hook(state) } as CreateLessonDialogProps
    return { ...render(<CreateLessonDialog {...props} />), onClose, onCreate, props }
  }

  it('여닫기 상태를 바꾼다', () => {
    const control = createDialogControl()
    control.open()
    expect(control.state.getSnapshot()).toEqual({ open: true, template: 'verify-answer', opened: 1, remix: null })
    control.open('change-rules')
    expect(control.state.getSnapshot()).toEqual({ open: true, template: 'change-rules', opened: 2, remix: null })
    control.close()
    expect(control.state.getSnapshot().open).toBe(false)
  })

  it('닫혀 있으면 그리지 않는다', () => {
    const view = dialog({ open: false, template: 'blank', opened: 0, remix: null })
    expect(view.container.innerHTML).toBe('')
  })

  it('이름 · 학년 · 교과 · 틀을 받아 만들고 닫는다. 고쳐 쓰기 틀은 잠겨 있다', async () => {
    const view = dialog({ open: true, template: 'change-rules', opened: 1, remix: null })
    expect(screen.getByRole('heading', { name: '수업 플러그인 만들기' })).toBeTruthy()
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /규칙 바꿔 보기/ }).checked).toBe(true)
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /다른 선생님 수업 고쳐 쓰기/ }).disabled).toBe(true)
    expect(screen.getByText('예측 먼저 → 질문 다듬기 → AI 답 검증 → 돌아보기')).toBeTruthy()
    expect(screen.getByText('활동 없이 시작해요.')).toBeTruthy()
    const create = screen.getByRole('button', { name: '만들기' })
    expect((create as HTMLButtonElement).disabled).toBe(true)
    fireEvent.submit(screen.getByPlaceholderText('AI 답, 믿어도 될까?').closest('form')!)
    expect(view.onCreate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByPlaceholderText('AI 답, 믿어도 될까?'), { target: { value: ' 수업 ' } })
    fireEvent.change(screen.getByPlaceholderText('2학년'), { target: { value: '2학년' } })
    fireEvent.change(screen.getByPlaceholderText('정보'), { target: { value: '정보' } })
    fireEvent.click(screen.getByRole('radio', { name: /AI 답 검증/ }))
    fireEvent.click(create)
    await vi.waitFor(() => { expect(view.onClose).toHaveBeenCalled() })
    expect(view.onCreate).toHaveBeenCalledWith({ name: '수업', grade: '2학년', subject: '정보', template: 'verify-answer' })
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(view.onClose).toHaveBeenCalledTimes(2)
  })

  it('실패하면 이유를 보이고 창을 둔다', async () => {
    const view = dialog({ open: true, template: 'blank', opened: 1, remix: null }, { ok: false, error: 'create.error.exists' })
    fireEvent.change(screen.getByPlaceholderText('AI 답, 믿어도 될까?'), { target: { value: '수업' } })
    fireEvent.submit(screen.getByPlaceholderText('AI 답, 믿어도 될까?').closest('form')!)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('같은 이름의 수업 플러그인이 이미 있어요.')).toBeTruthy()
    expect(view.onClose).not.toHaveBeenCalled()
  })
})

describe('대화 머리 칩', () => {
  function chip(state: unknown, pending = false, hub: HubSnapshot = { kind: 'loading' }) {
    const openStudio = vi.fn()
    const takePendingOpen = vi.fn(() => pending)
    const props = { sessionId: 's1', t, openStudio, takePendingOpen, useSessions: hook(state), useHub: hook(hub) } as AuthoringChipProps
    return { ...render(<AuthoringChip {...props} />), openStudio, takePendingOpen }
  }

  it('수업 제작 대화에서만 보이고 누르면 판을 연다', () => {
    const other = chip({ byId: { s1: { projectionValues: { agentPreset: 'standard' } } } })
    expect(other.container.innerHTML).toBe('')
    cleanup()
    const view = chip({ byId: { s1: { cwd: '/lp/a', projectionValues: { agentPreset: AUTHORING_PRESET } } } })
    expect(view.openStudio).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '수업 제작' }))
    expect(view.openStudio).toHaveBeenCalledWith('s1')
  })

  it('작업 폴더가 허브 목록의 수업이면 그 수업 이름을 칩 앞에 보인다', () => {
    const hub: HubSnapshot = {
      kind: 'ready',
      account: { role: 'teacher', roleSource: 'account', name: null, username: null, organization: null },
      listing: { role: 'teacher', root: '/lp', lessons: [{ id: 'a' as never, name: '수업 A', grade: null, subject: null, sessions: null, version: '0.1', author: null, domains: [], status: 'ready', errors: 0, warnings: 0 }] },
    }
    const authoring = { projectionValues: { agentPreset: AUTHORING_PRESET } }
    chip({ byId: { s1: { cwd: '/lp/a', ...authoring } } }, false, hub)
    expect(screen.getByText('수업 A')).toBeTruthy()
    cleanup()
    const other = chip({ byId: { s1: { cwd: '/lp/b', ...authoring } } }, false, hub)
    expect(other.container.textContent).toBe('수업 제작')
    cleanup()
    const noCwd = chip({ byId: { s1: authoring } }, false, hub)
    expect(noCwd.container.textContent).toBe('수업 제작')
  })

  it('막 연 대화는 대화 머리가 서면 판을 한 번 저절로 연다', () => {
    for (const pending of [true, false]) {
      const openStudio = vi.fn()
      const takePendingOpen = vi.fn(() => pending)
      const props = { sessionId: 's1' as SessionId, openStudio, takePendingOpen } as Partial<Parameters<typeof StudioOpener>[0]> as Parameters<typeof StudioOpener>[0]
      const view = render(<StudioOpener {...props} />)
      expect(view.container.innerHTML).toBe('')
      expect(takePendingOpen).toHaveBeenCalledWith('s1')
      expect(openStudio).toHaveBeenCalledTimes(pending ? 1 : 0)
      cleanup()
    }
  })
})

describe('플러그인 화면 공식 항목', () => {
  function item(view: 'summary' | 'value' | 'page', hub: HubSnapshot) {
    const refreshHub = vi.fn()
    const props = { view, t, refreshHub, useHub: hook(hub) } as PluginItemProps
    return { ...render(<PluginItem {...props} />), refreshHub }
  }
  const lessons = [
    { id: 'a', name: 'AI 답, 믿어도 될까?', grade: '2학년', subject: '정보', sessions: 2, version: '1.0', author: '김하늘', domains: ['d1', 'd2'], status: 'ready', errors: 0, warnings: 0 },
    { id: 'b', name: '깨진 수업', grade: null, subject: null, sessions: null, version: null, author: null, domains: [], status: 'invalid', errors: 1, warnings: 0 },
  ]

  it('카드 한 줄은 공식 표시와 수업 플러그인 수이고 열 때마다 목록을 새로 읽는다', () => {
    const ready: HubSnapshot = { kind: 'ready', account: TEACHER, listing: { role: 'teacher', root: '/lp', lessons: lessons as never } }
    const view = item('summary', ready)
    expect(view.refreshHub).toHaveBeenCalledTimes(1)
    expect(view.container.textContent).toBe('MoRanCode 공식 · 수업 플러그인 2개')
    cleanup()
    expect(item('summary', { ...ready, account: { ...TEACHER, role: 'student' } }).container.textContent).toBe('MoRanCode 공식')
    cleanup()
    expect(item('summary', { kind: 'loading' }).container.textContent).toBe('MoRanCode 공식')
  })

  it('연 쪽 본문에 선생님 수업 플러그인을 붙인다', () => {
    const ready: HubSnapshot = { kind: 'ready', account: TEACHER, listing: { role: 'teacher', root: '/lp', lessons: lessons as never } }
    const view = item('page', ready)
    expect(view.refreshHub).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: '수업 플러그인 2개' })).toBeTruthy()
    expect(screen.getByText('김하늘 · 2학년 · 정보 · 2차시 · v1.0')).toBeTruthy()
    expect(screen.getByText('내가 만듦')).toBeTruthy()
    expect(screen.getByText('AI 살펴보기')).toBeTruthy()
    cleanup()
    item('page', { ...ready, listing: { ...ready.listing, lessons: [] } })
    expect(screen.getByText('아직 만든 수업 플러그인이 없어요. ‘수업 플러그인 만들기’를 눌러 시작해 보세요.')).toBeTruthy()
  })

  it('설정 문구 자리 · 학생 · 읽기 전 본문은 그리지 않는다', () => {
    const ready: HubSnapshot = { kind: 'ready', account: TEACHER, listing: { role: 'teacher', root: '/lp', lessons: [] } }
    const value = item('value', ready)
    expect(value.container.innerHTML).toBe('')
    expect(value.refreshHub).not.toHaveBeenCalled()
    expect(item('page', { ...ready, account: { ...TEACHER, role: 'student' } }).container.innerHTML).toBe('')
    expect(item('page', { kind: 'loading' }).container.innerHTML).toBe('')
  })
})

describe('check_lesson 도구 줄', () => {
  const settled = (fields: object) => ({ phase: 'settled', block: { kind: 'tool-call', isError: false, meta: undefined, ...fields } }) as never

  it('결과 요약을 확인한다', () => {
    expect(readCheckMeta({ status: 'ready', errors: 0, warnings: 0 })).toEqual({ status: 'ready', errors: 0, warnings: 0 })
    for (const bad of [null, 'x', { status: 'x', errors: 0, warnings: 0 }, { status: 'ready', errors: '0', warnings: 0 }, { status: 'warnings', errors: 0 }]) expect(readCheckMeta(bad)).toBeNull()
  })

  it('준비 · 실행 · 실패 · 요약 없음 · 문제 없음 · 문제 있음을 가른다', () => {
    expect(checkRowText({ phase: 'preparing' } as never, t)).toBe('수업 파일 점검 중')
    expect(checkRowText({ phase: 'running', block: { callId: 'c' } } as never, t)).toBe('수업 파일 점검 중')
    expect(checkRowText(settled({ isError: true }), t)).toBe('수업 파일을 점검하지 못했어요')
    expect(checkRowText(settled({}), t)).toBe('수업 파일을 점검했어요')
    expect(checkRowText(settled({ meta: { status: 'ready', errors: 0, warnings: 0 } }), t)).toBe('수업 점검: 문제 없음')
    expect(checkRowText(settled({ meta: { status: 'invalid', errors: 2, warnings: 1 } }), t)).toBe('수업 점검: 오류 2 · 경고 1')
    render(<CheckLessonRow {...({ phase: 'settled', block: { kind: 'tool-call', isError: false, meta: undefined }, t } as Parameters<typeof CheckLessonRow>[0])} />)
    expect(screen.getByRole('status').textContent).toBe('수업 파일을 점검했어요')
  })
})

describe('등록', () => {
  it('실패 코드와 경로를 바꾸고 시각을 읽는다', () => {
    expect(createFailure('literacy/lesson-name-invalid')).toEqual({ ok: false, error: 'create.error.name' })
    expect(createFailure('literacy/lesson-exists')).toEqual({ ok: false, error: 'create.error.exists' })
    expect(createFailure('other')).toEqual({ ok: false, error: 'create.error.failed' })
    expect(STUDIO_TIMING.now()).toBeGreaterThan(0)
  })

  async function bench(services: { uiWorkspace?: object; sidebar?: boolean } = {}) {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.locale.register('literacy', { en: ko, ko } as never)
    const createLesson = vi.fn(async () => ok({ id: 'a', path: '/lp/a' }))
    const openAuthoringSession = vi.fn(async () => ok({ sessionId: 's9', workspaceId: 'w1' }))
    new TestRemote(ctx, { literacyAuthoring: { createLesson, openAuthoringSession, ...fakeRemote().remote } })
    const uiWorkspace = { openSession: vi.fn() }
    const sidebarRightTabs = { register: vi.fn((_definition: { title: () => string }) => () => undefined) }
    const sidebarRight = { openTabIn: vi.fn() }
    ctx.provide('uiWorkspace', services.uiWorkspace ?? uiWorkspace)
    if (services.sidebar !== false) {
      ctx.provide('sidebarRightTabs', sidebarRightTabs)
      ctx.provide('sidebarRight', sidebarRight)
    }
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'tool.call.toolview': { kind: 'keyed', scope: 'session' },
        'plugins.item': { kind: 'list', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
        'conversation.session.header.actions': { kind: 'list', scope: 'session' },
      },
    } as never, () => null)
    const refresh = vi.fn()
    const dialog = createDialogControl()
    const hub = createSnapshotStore<HubSnapshot>({ kind: 'loading' })
    let contributions!: ReturnType<typeof mountStudio>
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { contributions = mountStudio(scope, { snapshot: hub, refresh, dialog }) } })
    await fiber.await()
    return {
      ctx, slots, fiber, contributions, createLesson, openAuthoringSession, uiWorkspace, sidebarRightTabs, sidebarRight, refresh, dialog,
    }
  }

  it('창 · 판 탭 · 칩 · 도구 줄 · 플러그인 공식 항목을 붙이고, 만들기는 작업 공간을 열고 제작 프리셋으로 대화를 연다', async () => {
    const b = await bench()
    expect(b.contributions.tabs.tabs.getSnapshot().map(tab => tab.id)).toEqual(['lesson', 'agents', 'activities', 'scope', 'rubric'])
    expect(b.contributions.actions.getSnapshot()).toEqual({})
    await vi.waitFor(() => { expect(b.sidebarRightTabs.register).toHaveBeenCalled() })
    expect(b.sidebarRightTabs.register).toHaveBeenCalledWith(expect.objectContaining({ id: STUDIO_TAB_ID, kind: STUDIO_KIND, priority: 'builtin' }))
    const definition = b.sidebarRightTabs.register.mock.calls[0]![0]
    expect(definition.title()).toBe('수업 편집')
    expect(b.slots.entries('tool.call.toolview')[0]?.component).toBe(CheckLessonRow)
    expect(b.slots.entries('sidebar.right.pane.tab')[0]?.component).toBe(StudioPane)
    expect((b.slots.entries('sidebar.right.pane.tab')[0]?.inject?.() as { timing: unknown }).timing).toBe(STUDIO_TIMING)
    const pluginItem = b.slots.entries('plugins.item')[0]
    expect(pluginItem?.component).toBe(PluginItem)
    expect(pluginItem?.options).toMatchObject({ id: LITERACY_PACKAGE, order: 10 })
    expect((pluginItem?.options as { label: () => string }).label()).toBe('AI 리터러시')
    expect((pluginItem?.inject?.() as { refreshHub: unknown }).refreshHub).toBe(b.refresh)
    const headers = b.slots.entries('conversation.session.header.actions')
    const chip = headers.find(entry => entry.component === AuthoringChip)
    expect(chip?.options).toMatchObject({ id: 'moran-literacy.authoring', order: -5 })
    const opener = headers.find(entry => entry.component === StudioOpener)
    expect(opener?.options).toMatchObject({ id: 'moran-literacy.studio-open', order: -6 })
    expect(opener?.inject?.()).toBe(chip?.inject?.())
    b.contributions.openWhenShown('s3' as never)
    const chipInjected = chip?.inject?.() as { openStudio: (id: string) => void; takePendingOpen: (sessionId: string) => boolean }
    chipInjected.openStudio('s1')
    expect(b.sidebarRight.openTabIn).toHaveBeenCalledWith('s1', STUDIO_KIND)
    const overlay = b.slots.entries('shell.overlay')[0]
    expect(overlay?.component).toBe(CreateLessonDialog)
    const injected = overlay?.inject?.() as { onClose: () => void; onCreate: (request: object) => Promise<CreateOutcome> }
    b.dialog.open()
    injected.onClose()
    expect(b.dialog.state.getSnapshot().open).toBe(false)
    expect(await injected.onCreate({ name: '수업', grade: '2학년', subject: '정보', template: 'blank' })).toEqual({ ok: true })
    expect(b.createLesson).toHaveBeenCalledWith({ name: '수업', grade: '2학년', subject: '정보', template: 'blank', author: '선생님' })
    expect(b.openAuthoringSession).toHaveBeenCalledWith('a')
    expect(b.uiWorkspace.openSession).toHaveBeenCalledWith('s9')
    expect(b.refresh).toHaveBeenCalled()
    expect(chipInjected.takePendingOpen('s9')).toBe(true)
    expect(chipInjected.takePendingOpen('s9')).toBe(false)
    expect(chipInjected.takePendingOpen('s3')).toBe(true)
    b.createLesson.mockResolvedValueOnce(fail('literacy/lesson-exists'))
    expect(await injected.onCreate({ name: '수업' })).toEqual({ ok: false, error: 'create.error.exists' })
    b.openAuthoringSession.mockResolvedValueOnce(fail('literacy/authoring-unavailable'))
    expect(await injected.onCreate({ name: '수업' })).toEqual({ ok: false, error: 'create.error.failed' })
    expect(b.uiWorkspace.openSession).toHaveBeenCalledTimes(1)
    // 허브 카드: 만든 수업의 제작 대화를 새로 연다. 실패하면 대화를 열지 않는다.
    b.contributions.openLesson('a' as never)
    await vi.waitFor(() => { expect(b.uiWorkspace.openSession).toHaveBeenCalledTimes(2) })
    expect(chipInjected.takePendingOpen('s9')).toBe(true)
    b.openAuthoringSession.mockResolvedValueOnce(fail('literacy/lesson-not-found'))
    b.contributions.openLesson('gone' as never)
    await vi.waitFor(() => { expect(b.openAuthoringSession).toHaveBeenCalledWith('gone') })
    expect(b.uiWorkspace.openSession).toHaveBeenCalledTimes(2)
    await b.fiber.dispose()
    expect(b.slots.entries('shell.overlay')).toHaveLength(0)
    expect(b.slots.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(b.contributions.tabs.tabs.getSnapshot()).toEqual([])
    // 해제 뒤에는 열 서비스가 없어 아무것도 하지 않는다.
    b.contributions.openLesson('a' as never)
    expect(b.openAuthoringSession).toHaveBeenCalledTimes(4)
  })

  it('허브의 만들기 단추가 만들기 창을 연다', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const remote = new TestRemote(ctx, { literacy: { account: vi.fn(), listLessons: vi.fn() } })
    Object.assign(remote, { $mount: () => Promise.resolve(() => Promise.resolve()) })
    ctx.provide('layout', { panelInfo: createSnapshotStore<PanelInfo>({ activePanelId: null }), selectPanel: vi.fn() })
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'main': { kind: 'keyed', scope: 'root' }, 'sidebar.panellist': { kind: 'list', scope: 'root' } } } as never, () => null)
    await ctx.plugin({ inject: [...inject], apply }).await()
    const main = slots.entries('main')[0]
    const injected = main?.inject?.() as { actions: { createLesson: (template?: string) => void } }
    injected.actions.createLesson('change-rules')
    expect(slots.entries('main')).toHaveLength(1)
  })

  it('오른쪽 판 서비스가 없으면 판 탭과 칩을 붙이지 않는다', async () => {
    const b = await bench({ sidebar: false })
    await act(async () => { await Promise.resolve() })
    expect(b.slots.entries('sidebar.right.pane.tab')).toHaveLength(0)
    expect(b.slots.entries('conversation.session.header.actions')).toHaveLength(0)
    expect(b.slots.entries('shell.overlay')).toHaveLength(1)
  })
})

/** 테스트 안에서 쓰지 않는 React 반환 타입을 묶어 둔다. */
export type Unused = ReactNode
