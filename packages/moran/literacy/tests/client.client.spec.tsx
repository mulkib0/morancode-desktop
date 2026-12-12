// @vitest-environment jsdom
/** Client 얼굴: 레일 줄과 `main` 화면 등록 · 해제, 허브 원천, 선생님 · 학생 허브 그리기. */

import { Context } from '@deepseek-ai/cordis'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ILayout, PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import { RemoteError, TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { LessonId, LessonListing, LessonSummary, LiteracyAccount } from '../src/types.ts'
import { domainCounts, GrowthMap, growthLevel, TeacherDomainMap } from '../src/client/DomainMap.tsx'
import { createHubSource, hubTraining, type HubRemote, type HubSnapshot } from '../src/client/hub-source.ts'
import { apply, inject, PANEL_ID } from '../src/client/index.ts'
import { LiteracyPage, type LiteracyHubActions, type LiteracyPageProps } from '../src/client/LiteracyPage.tsx'
import { en, ko } from '../src/client/locales.ts'
import type { ClassHub } from '../src/client/deploy/class-source.ts'
import { LiteracyPanelIcon, type LiteracyPanelIconInjected } from '../src/client/PanelIcon.tsx'
import { LessonCard, StatTiles, type LiteracyT } from '../src/client/parts.tsx'
import { StudentHub } from '../src/client/StudentHub.tsx'
import type { GrowthView } from '../src/client/growth/model.ts'
import type { GrowthSnapshot } from '../src/client/growth/source.ts'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

/** 사전 `ko`로 번역하는 함수. 시안 문구로 그려졌는지 보기 위해 쓴다. */
const t = ((key: keyof typeof ko, params?: Record<string, string | number>) =>
  ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as LiteracyT

const TEACHER: LiteracyAccount = { role: 'teacher', roleSource: 'account', name: '김하늘', username: 'kim', organization: '모란중학교' }
const STUDENT: LiteracyAccount = { ...TEACHER, role: 'student', name: '이하린' }

function lesson(id: string, fields: Partial<LessonSummary> = {}): LessonSummary {
  return {
    id: id as LessonId, name: id, grade: '2학년', subject: '정보', sessions: 2, version: '1.0', author: '김하늘 선생님',
    domains: ['d1', 'd2'], status: 'ready', errors: 0, warnings: 0, ...fields,
  }
}

function listing(role: 'teacher' | 'student', lessons: readonly LessonSummary[]): LessonListing {
  return { role, root: '/lessons', lessons }
}

function page(hub: HubSnapshot, actions: LiteracyHubActions = {}, onRetry = vi.fn()) {
  const props = {
    t, actions, onRetry, useHub: <T,>(select: (snapshot: HubSnapshot) => T) => select(hub),
    useClasses: <T,>(select: (snapshot: ClassHub) => T) => select({ kind: 'none' }),
    useGrowth: <T,>(select: (snapshot: GrowthSnapshot) => T) => select(null),
    useReview: <T,>(select: (snapshot: { kind: 'none' }) => T) => select({ kind: 'none' }),
    reviewText: () => (key: string) => key,
    classText: () => ({ t: (key: string) => key, locale: 'ko', resolve: (copy: { ko: string }) => copy.ko }),
  } as LiteracyPageProps
  return { ...render(<LiteracyPage {...props} />), onRetry }
}

describe('LiteracyPage', () => {
  it('draws the teacher hub with the design sections, cards, status badges, and domain counts', () => {
    page({ kind: 'ready', account: TEACHER, listing: listing('teacher', [
      lesson('AI 답, 믿어도 될까?'),
      lesson('깨진 수업', { status: 'invalid', errors: 2, grade: null, sessions: null, version: null, domains: [] }),
      lesson('AI에게 맡겨 웹 도구 만들기', { status: 'warnings', warnings: 1, domains: ['d3', 'd4'], version: '0.3' }),
    ]) })
    expect(screen.getByRole('heading', { name: 'AI 리터러시' })).toBeTruthy()
    for (const heading of ['지금 열린 수업', '내 수업 플러그인', '검토할 것', '내 수업이 다루는 영역']) expect(screen.getByText(heading)).toBeTruthy()
    expect(screen.getByText('지금 열린 수업이 없어요.')).toBeTruthy()
    expect(screen.getAllByText('2학년 · 정보')).toHaveLength(2)
    expect(screen.getByText('v0.3')).toBeTruthy()
    expect(screen.getByText('오류 2개')).toBeTruthy()
    expect(screen.getByText('경고 1개')).toBeTruthy()
    expect(screen.getAllByText('–')).toHaveLength(2)
    expect(screen.queryByText(/다루는 수업이 없어요/)).toBeNull()
    expect(screen.getByRole('button', { name: '수업 플러그인 만들기' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: '나눈 수업' }).hasAttribute('disabled')).toBe(true)
  })

  it('suggests a template for the first empty domain and runs the injected create action', () => {
    const createLesson = vi.fn()
    const openShared = vi.fn()
    const openLesson = vi.fn()
    page({ kind: 'ready', account: { ...TEACHER, role: null, roleSource: 'none' }, listing: listing('teacher', [lesson('a', { domains: ['d1', 'd2', 'd3'] })]) }, { createLesson, openShared, openLesson })
    fireEvent.click(screen.getByRole('button', { name: 'a' }))
    expect(openLesson).toHaveBeenCalledWith('a')
    expect(screen.getByText('AI 바꾸기를 다루는 수업이 없어요.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '‘규칙 바꿔 보기’ 틀로 만들기' }))
    expect(createLesson).toHaveBeenLastCalledWith('change-rules')
    fireEvent.click(screen.getByRole('button', { name: '수업 플러그인 만들기' }))
    expect(createLesson).toHaveBeenLastCalledWith()
    fireEvent.click(screen.getByRole('button', { name: '나눈 수업' }))
    expect(openShared).toHaveBeenCalledOnce()
  })

  it('blocks a training-code account with one line and no hub or actions', () => {
    page({ kind: 'ready', account: { ...TEACHER, training: true }, listing: listing('teacher', [lesson('a')]) }, { createLesson: vi.fn(), openShared: vi.fn() })
    expect(screen.getByRole('heading', { name: 'AI 리터러시' })).toBeTruthy()
    expect(screen.getByText('연수 코드로는 수업 기능을 쓸 수 없어요.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByText('내 수업 플러그인')).toBeNull()
    expect(hubTraining({ kind: 'ready', account: { ...TEACHER, training: true }, listing: listing('teacher', []) })).toBe(true)
    expect(hubTraining({ kind: 'ready', account: TEACHER, listing: listing('teacher', []) })).toBe(false)
    expect(hubTraining({ kind: 'loading' })).toBe(false)
  })

  it('shows the empty teacher state with a locked template button', () => {
    page({ kind: 'ready', account: TEACHER, listing: listing('teacher', []) })
    expect(screen.getByText(/아직 만든 수업 플러그인이 없어요/)).toBeTruthy()
    expect(screen.getByText('AI 살펴보기를 다루는 수업이 없어요.')).toBeTruthy()
    expect(screen.getByRole('button', { name: '‘AI 답 검증’ 틀로 만들기' }).hasAttribute('disabled')).toBe(true)
  })

  it('draws the student hub for a student account', () => {
    const addLesson = vi.fn()
    page({ kind: 'ready', account: STUDENT, listing: listing('student', [lesson('AI에게 맡겨 웹 도구 만들기', { sessions: 3 })]) }, { addLesson })
    for (const heading of ['오늘 할 수업', '내 수업', '내 AI 리터러시', '선생님 피드백']) expect(screen.getByText(heading)).toBeTruthy()
    expect(screen.getByText('2학년 · 정보 · 3차시 · v1.0')).toBeTruthy()
    expect(screen.getByText('첫 수업을 제출하면 성장 지도가 채워져요.')).toBeTruthy()
    expect(screen.getByText('아직 선생님 피드백이 없어요.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '수업 플러그인 만들기' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '수업 추가' }))
    expect(addLesson).toHaveBeenCalledOnce()
  })

  it('shows the empty student list and the locked add button', () => {
    page({ kind: 'ready', account: STUDENT, listing: listing('student', []) })
    expect(screen.getByText(/아직 추가한 수업이 없어요/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '수업 추가' }).hasAttribute('disabled')).toBe(true)
  })

  it('shows loading and a retry on failure', () => {
    page({ kind: 'loading' })
    expect(screen.getByText('수업을 불러오고 있어요.')).toBeTruthy()
    cleanup()
    const { onRetry } = page({ kind: 'failed', code: 'gateway/internal' })
    expect(screen.getByRole('alert').textContent).toContain('수업을 불러오지 못했어요.')
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})

describe('domain maps', () => {
  it('counts lessons per domain and maps scores to the design levels', () => {
    expect(domainCounts([lesson('a'), lesson('b', { domains: ['d1'] })])).toEqual({ d1: 2, d2: 1, d3: 0, d4: 0 })
    expect([0, 33, 34, 66, 67, 100].map(growthLevel)).toEqual(['basic', 'basic', 'intermediate', 'intermediate', 'advanced', 'advanced'])
  })

  it('draws growth levels and feedback once scores exist', () => {
    const growth: GrowthView = {
      domains: { d1: { score: 55, added: 8 }, d2: { score: 30, added: 6 }, d3: { score: 45, added: 0 }, d4: { score: 12, added: 0 } },
      added: ['d1', 'd2'],
      submitted: [],
    }
    const feedback = [
      { id: 's1', comment: '추천 화면 두 개를 나란히 견준 점이 좋았어요.', lesson: '추천은 나를 어떻게 볼까', level: 'mid' as const, returnedAt: '2026-12-01T00:00:00Z', reviewer: '김하늘' },
      { id: 's2', comment: '', lesson: 'AI 답, 믿어도 될까?', level: 'basic' as const, returnedAt: '2026-11-01T00:00:00Z', reviewer: null },
    ]
    render(<StudentHub data={{ lessons: [], growth, feedback, inbox: null }} actions={{}} classText={{ t: key => key, locale: 'ko', resolve: copy => copy.ko }} t={t} />)
    expect(screen.getAllByText('중간')).toHaveLength(3)
    expect(screen.getAllByText('기초')).toHaveLength(1)
    expect(screen.getByText('이번 수업으로 AI 살펴보기와 AI와 만들기가 늘었어요.')).toBeTruthy()
    expect(screen.getByText('“추천 화면 두 개를 나란히 견준 점이 좋았어요.”')).toBeTruthy()
    expect(screen.getByText('추천은 나를 어떻게 볼까 · 김하늘 선생님 · 중간')).toBeTruthy()
    expect(screen.getByText('AI 답, 믿어도 될까? · 기초')).toBeTruthy()
    expect(screen.getByText('선생님이 수준을 돌려줬어요.')).toBeTruthy()
    expect(screen.queryByText('첫 수업을 제출하면 성장 지도가 채워져요.')).toBeNull()
  })

  it('scales bars to the busiest domain and stays quiet when every domain is covered', () => {
    const { container } = render(<TeacherDomainMap lessons={[lesson('a', { domains: ['d1', 'd2', 'd3', 'd4'] }), lesson('b'), lesson('c', { domains: ['d1'] })]} t={t} />)
    const widths = [...container.querySelectorAll('i')].map(bar => bar.style.width)
    expect(widths).toEqual(['100%', '66.66666666666666%', '33.33333333333333%', '33.33333333333333%'])
    expect(container.textContent).not.toContain('다루는 수업이 없어요')
    cleanup()
    const empty = render(<GrowthMap growth={null} t={t} />)
    expect(empty.container.querySelectorAll('output')[0]?.textContent).toBe('–')
  })
})

describe('hub parts', () => {
  it('draws the live card tone with its own icon and known stat values', () => {
    const { container } = render(<LessonCard name="2학년 3반 · AI 답, 믿어도 될까?" meta={['2교시']} domains={[]} t={t} tone="live" icon="users" foot="24/27명 참여" />)
    expect(container.querySelector('article')?.className).toMatch(/live/)
    expect(screen.getByText('24/27명 참여')).toBeTruthy()
    render(<StatTiles items={[{ label: '제출물', value: 12 }, { label: '도움 요청', value: 0 }]} />)
    expect(screen.getByText('12')).toBeTruthy()
    expect(screen.getByText('0')).toBeTruthy()
  })
})

describe('createHubSource', () => {
  function remote(overrides: Partial<HubRemote> = {}): HubRemote {
    return {
      account: vi.fn(() => Promise.resolve({ ok: true as const, value: TEACHER })),
      listLessons: vi.fn(() => Promise.resolve({ ok: true as const, value: listing('teacher', []) })),
      ...overrides,
    }
  }

  it('starts loading and publishes the account with its listing', async () => {
    const source = createHubSource(remote())
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'loading' })
    await source.refresh()
    expect(source.snapshot.getSnapshot()).toEqual({ kind: 'ready', account: TEACHER, listing: listing('teacher', []) })
  })

  it('publishes the failure code of either call', async () => {
    const failed = { ok: false as const, error: new RemoteError('gateway/internal', 'boom', {}) }
    const account = createHubSource(remote({ account: () => Promise.resolve(failed) }))
    await account.refresh()
    expect(account.snapshot.getSnapshot()).toEqual({ kind: 'failed', code: 'gateway/internal' })
    const lessons = createHubSource(remote({ listLessons: () => Promise.resolve(failed) }))
    await lessons.refresh()
    expect(lessons.snapshot.getSnapshot()).toEqual({ kind: 'failed', code: 'gateway/internal' })
  })

  it('drops a slower earlier read', async () => {
    const first = Promise.withResolvers<{ ok: true; value: LiteracyAccount }>()
    const account = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementation(() => Promise.resolve({ ok: true as const, value: STUDENT }))
    const source = createHubSource(remote({ account }))
    const older = source.refresh()
    await source.refresh()
    first.resolve({ ok: true, value: TEACHER })
    await older
    expect(source.snapshot.getSnapshot()).toMatchObject({ kind: 'ready', account: STUDENT })
  })
})

describe('client plugin', () => {
  /** `$mount`를 흉내 내는 TestRemote. 생성된 정의를 받고 해제 함수를 돌려준다. */
  class MountingRemote extends TestRemote {
    readonly unmount = vi.fn(() => Promise.resolve())
    override $mount(): Promise<() => Promise<void>> {
      return Promise.resolve(this.unmount)
    }
  }

  async function bench(panelInfo = createSnapshotStore<PanelInfo>({ activePanelId: null })) {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const account = vi.fn(() => Promise.resolve({ ok: true as const, value: TEACHER }))
    const listLessons = vi.fn(() => Promise.resolve({ ok: true as const, value: listing('teacher', [lesson('a')]) }))
    const remote = new MountingRemote(ctx, { literacy: { account, listLessons } })
    const selectPanel = vi.fn<ILayout['selectPanel']>((activePanelId) => { panelInfo.set({ activePanelId }) })
    ctx.provide('layout', { panelInfo, selectPanel })
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: { 'main': { kind: 'keyed', scope: 'root' }, 'sidebar.panellist': { kind: 'list', scope: 'root' } },
    } as never, () => null)
    return { ctx, slots, remote, account, listLessons, panelInfo }
  }

  it('registers the rail entry and the main page under one id, refreshes on open, and withdraws both before the Remote', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const panel = b.slots.entries('sidebar.panellist')[0]
    expect(panel?.component).toBe(LiteracyPanelIcon)
    expect(panel?.options).toMatchObject({ id: PANEL_ID, order: 20 })
    expect(resolveSlotLabel(panel?.options.label)).toBe(en.panel)
    const main = b.slots.entries('main')[0]
    expect(main?.component).toBe(LiteracyPage)
    expect(main?.options).toMatchObject({ key: PANEL_ID })
    expect(b.account).not.toHaveBeenCalled()
    b.panelInfo.set({ activePanelId: PANEL_ID })
    await vi.waitFor(() => { expect(b.listLessons).toHaveBeenCalledOnce() })
    b.panelInfo.set({ activePanelId: PANEL_ID })
    expect(b.listLessons).toHaveBeenCalledOnce()
    type Injected = { onRetry: () => void; hooks: { hub: { getSnapshot(): HubSnapshot } }; reviewText: () => (key: string) => string }
    const injected = main?.inject?.() as Injected
    await vi.waitFor(() => { expect(injected.hooks.hub.getSnapshot().kind).toBe('ready') })
    expect(injected.reviewText()('hub.share')).toBe('Share')
    injected.onRetry()
    await vi.waitFor(() => { expect(b.listLessons).toHaveBeenCalledTimes(2) })
    // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the injected value type of the registration.
    const read = <T,>(value: unknown): T => value as T
    const icon = read<LiteracyPanelIconInjected>(b.slots.entries('sidebar.panellist')[0]?.inject?.())
    const useClasses = <T,>(select: (hub: ClassHub) => T) => select(icon.hooks.classes.getSnapshot())
    const glyph = render(<LiteracyPanelIcon {...({ size: 18, useClasses } as Parameters<typeof LiteracyPanelIcon>[0])} />)
    expect(glyph.container.querySelector('svg')?.getAttribute('width')).toBe('18')
    await fiber.dispose()
    expect(b.slots.entries('main')).toHaveLength(0)
    expect(b.slots.entries('sidebar.panellist')).toHaveLength(0)
    expect(b.remote.unmount).toHaveBeenCalledOnce()
  })

  it.each([
    ['a teacher', TEACHER, true],
    ['a training-code account', { ...TEACHER, training: true as const }, false],
  ])('reads class data after the hub for %s only when the server serves it', async (_label, value, reads) => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const teacherClasses = vi.fn(() => Promise.resolve({ ok: true as const, value: { lessons: [], classrooms: [], schedule: { periods: [], timeZone: 'Asia/Seoul' } } }))
    new MountingRemote(ctx, {
      literacy: {
        account: () => Promise.resolve({ ok: true as const, value }),
        listLessons: () => Promise.resolve({ ok: true as const, value: listing('teacher', []) }),
      },
      literacyDeploy: { teacherClasses },
      literacyClassroom: {},
    })
    ctx.provide('uiWorkspace', { openSession: vi.fn() })
    ctx.provide('layout', { panelInfo: createSnapshotStore<PanelInfo>({ activePanelId: PANEL_ID }), selectPanel: vi.fn() })
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'main': { kind: 'keyed', scope: 'root' }, 'sidebar.panellist': { kind: 'list', scope: 'root' }, 'shell.overlay': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    await ctx.plugin({ inject: [...inject], apply }).await()
    type Injected = { hooks: { hub: { getSnapshot(): HubSnapshot } } }
    const injected = slots.entries('main')[0]?.inject?.() as Injected
    await vi.waitFor(() => { expect(injected.hooks.hub.getSnapshot().kind).toBe('ready') })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(teacherClasses.mock.calls.length > 0).toBe(reads)
  })

  it('reads at once when the panel is already open, and unmounts the Remote when the UI fails to register', async () => {
    const open = await bench(createSnapshotStore<PanelInfo>({ activePanelId: PANEL_ID }))
    await open.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(open.account).toHaveBeenCalledOnce() })

    const broken = createSnapshotStore<PanelInfo>({ activePanelId: null })
    broken.getSnapshot = () => { throw new Error('layout unavailable') }
    const b = await bench(broken)
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await().catch(() => undefined)
    await vi.waitFor(() => { expect(b.remote.unmount).toHaveBeenCalledOnce() })
    expect(b.slots.entries('main')).toHaveLength(0)
  })
})
