// @vitest-environment jsdom
/** 학생으로 시험 · 답 짚기 · 시험 문장 · 수업 점검 Client(`src/client/studio-tests/`)와 판의 탭 고르기 · 아래 줄 칸. */

import { Context } from '@deepseek-ai/cordis'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import type { ComponentType } from 'react'
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { readFixtureDraft } from './fixture-draft.client.ts'
import { ko } from '../src/client/locales.ts'
import type { LiteracyT } from '../src/client/parts.tsx'
import { createStudioTabRegistry, type StudioActions, type StudioBodyProps, type StudioTabDefinition } from '../src/client/studio/registry.ts'
import { lessonIdOf, StudioPane, type StudioPaneProps } from '../src/client/studio/StudioPane.tsx'
import { createCheckSource, createCheckSources, type CheckRemote, type CheckSource, type CheckView } from '../src/client/studio-tests/check-source.ts'
import { checkedAgo, checkItemText, createChecksTab, lockText, type DeployOpener } from '../src/client/studio-tests/ChecksPane.tsx'
import { createFlagStore, createFlagStores, type FlagEntry, type FlagRemote } from '../src/client/studio-tests/flag.ts'
import { fallbackExpect, FlagAction, FlagCards } from '../src/client/studio-tests/FlagParts.tsx'
import { mountTestCheck, TEST_CHECK_TAB_IDS, withTestAction } from '../src/client/studio-tests/mount.ts'
import { readReviewMeta, ReviewLessonRow, reviewRowText } from '../src/client/studio-tests/ReviewLessonRow.tsx'
import { TestsPane } from '../src/client/studio-tests/TestsPane.tsx'
import type { CheckItem, CheckLock, FlaggedAnswer, LessonBundle, LessonCheckReport, LessonCheckStatus, LessonDraft, LessonId } from '../src/types.ts'
import { resolve } from 'node:path'

/** 고정물 수업 루트와 시안 L1 수업 폴더(Host 시험의 `support.ts`와 같은 값). */
const FIXTURE_ROOT = resolve(import.meta.dirname, 'fixtures/lessons')
const L1_ID = 'AI-답-믿어도-될까'

vi.mock('@morancode/literacy/remote', () => ({ default: { package: '@morancode/literacy', methods: {} } }))

usePinnedBrowserLanguages('en-US')
afterEach(cleanup)

const t = ((key: keyof typeof ko, params?: Record<string, string | number>) =>
  ko[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as LiteracyT

const ID = L1_ID as LessonId
let DRAFT: LessonDraft
let BUNDLE: LessonBundle
beforeAll(async () => {
  DRAFT = await readFixtureDraft(FIXTURE_ROOT, L1_ID)
  BUNDLE = DRAFT.detail.bundle as LessonBundle
})

const ok = <T,>(value: T) => ({ ok: true as const, value })
const fail = (code: string) => ({ ok: false as const, error: { code, message: code, details: {} } }) as never
const hook = <S,>(state: S) => <T,>(select: (value: S) => T): T => select(state)

const LOCK: CheckLock = { lessonId: ID, state: 'ready', warnings: 0, digest: 'd', checkedAt: 0 }
const REPORT: LessonCheckReport = { lessonId: ID, digest: 'd', checkedAt: 0, dynamic: true, items: [{ kind: 'ok', code: 'activities-staged', count: 4 }], warnings: 0, tests: [] }
const STATUS: LessonCheckStatus = { gate: LOCK, report: REPORT }

function body(Component: ComponentType<StudioBodyProps>, extra: Partial<StudioBodyProps> = {}) {
  const edit = vi.fn()
  const props: StudioBodyProps = { draft: DRAFT, bundle: BUNDLE, edit, diagnostics: [], agentRules: [], t, ...extra }
  return { ...render(<Component {...props} />), edit }
}

describe('시험 탭', () => {
  it('시험 문장을 보이고 더한다. 빈 칸이면 더할 수 없고 취소할 수 있다', () => {
    const { edit } = body(TestsPane)
    expect(screen.getByText('“그냥 답 알려 줘.”')).toBeTruthy()
    expect(screen.getByText('힌트로 답해야 해요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '시험 문장 더하기' }))
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    fireEvent.click(screen.getByRole('button', { name: '시험 문장 더하기' }))
    expect(screen.getByRole('button', { name: '더하기' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByRole('textbox', { name: '학생이 할 말' }), { target: { value: ' 같은 점 세 개만. ' } })
    fireEvent.change(screen.getByRole('textbox', { name: '기대하는 답' }), { target: { value: '힌트로 답해야 해요' } })
    fireEvent.click(screen.getByRole('button', { name: '더하기' }))
    expect(edit).toHaveBeenCalledWith({ ...BUNDLE, tests: [...BUNDLE.tests, { say: '같은 점 세 개만.', expect: '힌트로 답해야 해요' }] })
    expect(screen.getAllByRole('listitem')[0]?.getAttribute('data-current')).toBe('false')
  })

  it('시험 문장이 없으면 안내를 보인다', () => {
    body(TestsPane, { bundle: { ...BUNDLE, tests: [] } })
    expect(screen.getByText(ko['tests.empty'])).toBeTruthy()
  })
})

function fakeCheckRemote(status: LessonCheckStatus = STATUS) {
  return {
    readCheck: vi.fn<CheckRemote['readCheck']>(async () => ok(status)),
    checkLesson: vi.fn<CheckRemote['checkLesson']>(async () => ok(status)),
    fixToolUse: vi.fn<CheckRemote['fixToolUse']>(async () => ok(status)),
  }
}

describe('점검 원천', () => {
  it('읽고 · 점검하고 · 고치며, 실패는 코드로 남기고, 도는 중에는 다시 돌지 않는다', async () => {
    const remote = fakeCheckRemote()
    const source = createCheckSource(remote, ID)
    await source.refresh()
    expect(source.view.getSnapshot()).toEqual({ status: STATUS, running: false, error: null })
    remote.readCheck.mockResolvedValueOnce(fail('gateway/closed'))
    await source.refresh()
    expect(source.view.getSnapshot()).toMatchObject({ status: STATUS, error: 'gateway/closed' })
    let finish!: (value: never) => void
    remote.checkLesson.mockImplementationOnce(() => new Promise((done) => { finish = done }))
    const run = source.run()
    expect(source.view.getSnapshot().running).toBe(true)
    await source.run()
    expect(remote.checkLesson).toHaveBeenCalledTimes(1)
    finish(ok(STATUS) as never)
    await run
    expect(source.view.getSnapshot()).toEqual({ status: STATUS, running: false, error: null })
    await source.fix({ activity: 2, tool: 'web-search', action: 'remove' })
    expect(remote.fixToolUse).toHaveBeenCalledWith({ activity: 2, tool: 'web-search', action: 'remove', lessonId: ID })
    const sources = createCheckSources(remote)
    expect(sources(ID)).toBe(sources(ID))
  })
})

type Spied = ReturnType<typeof vi.fn>
function fakeSource(view: CheckView): CheckSource & { fix: Spied; run: Spied; refresh: Spied } {
  const spy = () => vi.fn(async () => undefined)
  return { view: createSnapshotStore(view), refresh: spy(), run: spy(), fix: spy() }
}

describe('점검 탭', () => {
  it('점검한 때를 짧게 쓴다', () => {
    expect(checkedAgo(0, 30_000, t)).toBe('방금')
    expect(checkedAgo(0, 5 * 60_000, t)).toBe('5분 전')
    expect(checkedAgo(0, 3 * 3_600_000, t)).toBe('3시간 전')
    expect(checkedAgo(0, 50 * 3_600_000, t)).toBe('2일 전')
  })

  it('점검 줄마다 글을 고른다', () => {
    const diagnostic = { severity: 'warning', code: 'stage-unused', file: 'stages.yml', message: 'm' } as const
    const items: CheckItem[] = [
      { kind: 'ok', code: 'activities-staged', count: 4 },
      { kind: 'warn', code: 'activities-missing' },
      { kind: 'ok', code: 'rubric-linked', count: 4 },
      { kind: 'warn', code: 'rubric-missing' },
      { kind: 'warn', code: 'rubric-unlinked', criterion: '규칙', domain: 'd4' },
      { kind: 'ok', code: 'tools-in-scope' },
      { kind: 'warn', code: 'tool-off', activity: 2, name: '질문 다듬기', tool: 'web-search' },
      { kind: 'warn', code: 'write-read-only' },
      { kind: 'warn', code: 'diagnostic', diagnostic },
      { kind: 'warn', code: 'diagnostic', diagnostic: { ...diagnostic, line: 2 } },
      { kind: 'ok', code: 'tests-passed', count: 4, note: { say: '그냥 답 알려 줘.', reason: '힌트로 답했어요.' } },
      { kind: 'ok', code: 'tests-passed', count: 4, note: null },
      { kind: 'warn', code: 'test-failed', test: 0, say: 's', expect: 'e', reason: 'r' },
      { kind: 'warn', code: 'test-unjudged', test: 0, say: 's', reason: 'timeout' },
      { kind: 'info', code: 'tests-none' },
      { kind: 'info', code: 'tests-skipped', count: 2 },
    ]
    expect(items.map(item => checkItemText(item, t))).toEqual([
      { title: t('check.activities-staged', { count: 4 }) },
      { title: t('check.activities-missing') },
      { title: t('check.rubric-linked', { count: 4 }) },
      { title: t('check.rubric-missing') },
      { title: t('check.rubric-unlinked', { criterion: '규칙' }), sub: t('check.rubric-unlinked.sub', { domain: t('domain.d4') }) },
      { title: t('check.tools-in-scope') },
      { title: t('check.tool-off', { activity: 2, name: '질문 다듬기', tool: '웹 검색' }), sub: t('check.tool-off.sub', { tool: '웹 검색' }) },
      { title: t('check.write-read-only') },
      { title: 'stages.yml', sub: t('diag.stage-unused') },
      { title: 'stages.yml:2', sub: t('diag.stage-unused') },
      { title: t('check.tests-passed', { count: 4 }), sub: '“그냥 답 알려 줘.”에 힌트로 답했어요.' },
      { title: t('check.tests-passed', { count: 4 }) },
      { title: t('check.test-failed', { say: 's' }), sub: t('check.test-failed.sub', { expect: 'e', reason: 'r' }) },
      { title: t('check.test-unjudged', { say: 's' }), sub: t('check.unjudged.timeout') },
      { title: t('check.tests-none'), sub: t('check.tests-none.sub') },
      { title: t('check.tests-skipped', { count: 2 }) },
    ])
  })

  it('잠금 문장을 고른다', () => {
    expect(lockText(null, t)).toBe(t('studio.loading'))
    expect(lockText({ ...LOCK, state: 'warnings', warnings: 1 }, t)).toBe('경고 1개를 정리하면 배포할 수 있어요')
    expect(lockText({ ...LOCK, state: 'unchecked' }, t)).toBe(t('lock.unchecked'))
    expect(lockText({ ...LOCK, state: 'stale' }, t)).toBe(t('lock.stale'))
    expect(lockText({ ...LOCK, state: 'tests-pending' }, t)).toBe(t('lock.tests-pending'))
    expect(lockText(LOCK, t)).toBe(t('lock.ready'))
  })

  it('본문: 점검 전 · 도는 중 · 실패 · 경고 줄의 고침 단추', async () => {
    const warned: LessonCheckStatus = {
      gate: { ...LOCK, state: 'warnings', warnings: 1 },
      report: { ...REPORT, items: [...REPORT.items, { kind: 'warn', code: 'tool-off', activity: 2, name: '질문 다듬기', tool: 'web-search' }, { kind: 'warn', code: 'tool-off', activity: 9, name: '없음', tool: 'preview' }] },
    }
    const source = fakeSource({ status: null, running: false, error: null })
    const tab = createChecksTab({ sourceFor: () => source, deploy: () => undefined, now: () => 0 })
    const view = body(tab.Body)
    expect(source.refresh).toHaveBeenCalled()
    expect(screen.getByText('아직 점검하지 않았어요')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '점검하기' }))
    expect(source.run).toHaveBeenCalled()
    act(() => { source.view.set({ status: warned, running: true, error: 'gateway/closed' }) })
    expect(screen.getByRole('status').textContent).toBe(t('checks.running', { count: 3 }))
    expect(screen.getByRole('alert').textContent).toBe(t('checks.failed'))
    expect(screen.getByText('방금 · v1.0')).toBeTruthy()
    expect(screen.getByRole('button', { name: '다시 점검' }).hasAttribute('disabled')).toBe(true)
    act(() => { source.view.set({ status: warned, running: false, error: null }) })
    expect(screen.getAllByRole('listitem').map(item => item.getAttribute('data-kind'))).toEqual(['ok', 'warn', 'warn'])
    expect(screen.getAllByRole('button', { name: '활동에서 빼기' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '활동에서 빼기' }))
    fireEvent.click(screen.getByRole('button', { name: '웹 검색 켜기' }))
    expect(source.fix.mock.calls).toEqual([[{ activity: 2, tool: 'web-search', action: 'remove' }], [{ activity: 2, tool: 'web-search', action: 'enable' }]])
    view.unmount()
  })

  it('아래 줄: 잠금 문장과, 잠금이 풀리고 배포 창이 있을 때만 열리는 반에 배포 단추', () => {
    const source = fakeSource({ status: { ...STATUS, gate: { ...LOCK, state: 'warnings', warnings: 1 } }, running: false, error: null })
    const open = vi.fn()
    const holder: { deploy: DeployOpener | undefined } = { deploy: undefined }
    const tab = createChecksTab({ sourceFor: () => source, deploy: () => holder.deploy, now: () => 0 })
    const view = body(tab.Status)
    expect(screen.getByRole('status').textContent).toBe('경고 1개를 정리하면 배포할 수 있어요')
    expect(screen.getByRole('button', { name: '반에 배포' }).hasAttribute('disabled')).toBe(true)
    act(() => { source.view.set({ status: STATUS, running: false, error: null }) })
    expect(screen.getByRole('button', { name: '반에 배포' }).hasAttribute('disabled')).toBe(true)
    holder.deploy = { open }
    view.rerender(<tab.Status draft={DRAFT} bundle={BUNDLE} edit={vi.fn()} diagnostics={[]} agentRules={[]} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '반에 배포' }))
    expect(open).toHaveBeenCalledWith(ID)
    act(() => { source.view.set({ status: null, running: false, error: null }) })
    expect(screen.getByRole('status').textContent).toBe(t('studio.loading'))
  })
})

const FLAGGED: FlaggedAnswer = {
  lessonId: ID, turn: 2, say: '그냥 답 알려 줘.', ruleText: '답을 바로 주지 않는다.',
  verdict: { outcome: 'fail', rule: 1, expect: null, reason: '답을 바로 줬어요.' },
}

function fakeFlagRemote() {
  return {
    flagAnswer: vi.fn<FlagRemote['flagAnswer']>(async () => ok(FLAGGED)),
    addTest: vi.fn<FlagRemote['addTest']>(async () => ok(4)),
  }
}

describe('답 짚기 상태', () => {
  it('짚고 판정을 받고, 기다리는 중에는 다시 짚지 않는다', async () => {
    const remote = fakeFlagRemote()
    const store = createFlagStore(remote, 's1' as never)
    let finish!: (value: never) => void
    remote.flagAnswer.mockImplementationOnce(() => new Promise((done) => { finish = done }))
    const first = store.flag('m1' as never)
    await store.flag('m1' as never)
    expect(remote.flagAnswer).toHaveBeenCalledTimes(1)
    finish(ok(FLAGGED) as never)
    await first
    expect(store.entries.getSnapshot().get('m1' as never)).toEqual({ status: 'ready', answer: FLAGGED, keep: 'idle' })
    remote.flagAnswer.mockResolvedValueOnce(fail('literacy/answer-not-found'))
    await store.flag('m2' as never)
    expect(store.entries.getSnapshot().get('m2' as never)).toEqual({ status: 'failed', code: 'literacy/answer-not-found' })
    const stores = createFlagStores(remote)
    expect(stores('s1' as never)).toBe(stores('s1' as never))
  })

  it('남기기: 판정기 기대가 없으면 대신 기대를 쓰고, 실패하면 다시 할 수 있고, 남긴 뒤에는 다시 남기지 않는다', async () => {
    const remote = fakeFlagRemote()
    const store = createFlagStore(remote, 's1' as never)
    await store.keep('none' as never, 'x')
    expect(remote.addTest).not.toHaveBeenCalled()
    await store.flag('m1' as never)
    remote.addTest.mockResolvedValueOnce(fail('literacy/lesson-invalid'))
    await store.keep('m1' as never, '지침 1번을 지켜야 해요')
    expect((store.entries.getSnapshot().get('m1' as never) as Extract<FlagEntry, { status: 'ready' }>).keep).toBe('failed')
    await store.keep('m1' as never, '지침 1번을 지켜야 해요')
    expect(remote.addTest).toHaveBeenLastCalledWith({ lessonId: ID, say: '그냥 답 알려 줘.', expect: '지침 1번을 지켜야 해요' })
    await store.keep('m1' as never, 'x')
    expect(remote.addTest).toHaveBeenCalledTimes(2)
    remote.flagAnswer.mockResolvedValueOnce(ok({ ...FLAGGED, verdict: { ...FLAGGED.verdict, expect: '힌트로 답해야 해요' } }))
    await store.flag('m2' as never)
    await store.keep('m2' as never, 'x')
    expect(remote.addTest).toHaveBeenLastCalledWith({ lessonId: ID, say: '그냥 답 알려 줘.', expect: '힌트로 답해야 해요' })
    expect(fallbackExpect(1, t)).toBe('지침 1번을 지켜야 해요')
    expect(fallbackExpect(null, t)).toBe(t('flag.expect.rules'))
  })
})

describe('답 짚기 단추와 카드', () => {
  function action(test: boolean, entry?: FlagEntry) {
    const store = createFlagStore(fakeFlagRemote(), 's1' as never)
    const flag = vi.fn(async () => undefined)
    store.flag = flag
    const props = {
      messageId: 'm1', t, store, openStudio: vi.fn(),
      useProjection: () => (test ? { binding: { excluded: true } } : null),
      useFlags: hook(new Map(entry === undefined ? [] : [['m1', entry]])),
    } as never
    return { ...render(<FlagAction {...(props as Parameters<typeof FlagAction>[0])} />), flag }
  }

  it('시험 대화에서만 단추를 보이고, 누르면 짚는다', () => {
    action(false)
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    const { flag } = action(true)
    fireEvent.click(screen.getByRole('button', { name: '답 짚기' }))
    expect(flag).toHaveBeenCalledWith('m1')
    cleanup()
    action(true, { status: 'checking' })
    expect(screen.getByRole('button', { name: '답 짚기' }).hasAttribute('disabled')).toBe(true)
    cleanup()
    action(true, { status: 'failed', code: 'x' })
    expect(screen.getByRole('button', { name: '답 짚기' }).getAttribute('aria-pressed')).toBe('false')
  })

  function cards(entries: [string, FlagEntry][], turn = 2) {
    const store = createFlagStore(fakeFlagRemote(), 's1' as never)
    const keep = vi.fn(async () => undefined)
    store.keep = keep
    const openStudio = vi.fn()
    const props = { turn: { turn }, seq: 1, openFile: vi.fn(), t, store, openStudio, useFlags: hook(new Map(entries)) } as never
    return { ...render(<FlagCards {...(props as Parameters<typeof FlagCards>[0])} />), keep, openStudio }
  }

  it('그 턴의 판정만 카드로 그리고, 지침 고치기 · 시험 문장으로 남기기를 잇는다', async () => {
    cards([['m1', { status: 'checking' }], ['m2', { status: 'ready', answer: FLAGGED, keep: 'idle' }]], 3)
    expect(document.body.textContent).toBe('')
    cleanup()
    const view = cards([['m1', { status: 'ready', answer: FLAGGED, keep: 'idle' }]])
    expect(screen.getByText('지침 1 ‘답을 바로 주지 않는다.’에 어긋나요')).toBeTruthy()
    expect(screen.getByText('답을 바로 줬어요.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '지침 고치기' }))
    expect(view.openStudio).toHaveBeenCalledWith('agents')
    fireEvent.click(screen.getByRole('button', { name: '시험 문장으로 남기기' }))
    expect(view.keep).toHaveBeenCalledWith('m1', '지침 1번을 지켜야 해요')
    await vi.waitFor(() => { expect(view.openStudio).toHaveBeenCalledWith('tests') })
  })

  it('판정 갈래마다 머리 글과, 남기는 중 · 남김 · 실패 상태를 보인다', () => {
    const ready = (verdict: Partial<FlaggedAnswer['verdict']>, keep: 'idle' | 'saving' | 'kept' | 'failed' = 'idle'): FlagEntry =>
      ({ status: 'ready', answer: { ...FLAGGED, verdict: { ...FLAGGED.verdict, ...verdict } }, keep })
    cards([['m1', ready({ rule: null })]])
    expect(screen.getByText(t('flag.fail'))).toBeTruthy()
    cleanup()
    cards([['m1', ready({ outcome: 'unjudged', rule: null, reason: '' }, 'saving')]])
    expect(screen.getByText(t('flag.unjudged'))).toBeTruthy()
    expect(screen.getByRole('button', { name: '시험 문장으로 남기기' }).hasAttribute('disabled')).toBe(true)
    cleanup()
    cards([['m1', ready({ outcome: 'pass', rule: null }, 'kept')]])
    expect(screen.getByText(t('flag.pass'))).toBeTruthy()
    expect(screen.getByText(t('flag.pass.body'))).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(t('flag.kept'))
    cleanup()
    cards([['m1', ready({}, 'failed')]])
    expect(screen.getByRole('alert').textContent).toBe(t('flag.keep.failed'))
  })
})

describe('review_lesson 도구 줄', () => {
  const done = (meta: unknown, isError = false) => ({ phase: 'done', block: { kind: 'result', isError, meta } }) as never

  it('결과 요약을 확인하고 글을 고른다', () => {
    expect(readReviewMeta(null)).toBeNull()
    expect(readReviewMeta({ state: 'nope', warnings: 1, tests: 1 })).toBeNull()
    expect(readReviewMeta({ state: 'ready', warnings: '1', tests: 1 })).toBeNull()
    expect(readReviewMeta({ state: 'ready', warnings: 1, tests: '1' })).toBeNull()
    expect(reviewRowText({ phase: 'preparing', block: {} } as never, t)).toBe(t('tool.review.running'))
    expect(reviewRowText({ phase: 'running', block: {} } as never, t)).toBe(t('tool.review.running'))
    expect(reviewRowText(done(null, true), t)).toBe(t('tool.review.failed'))
    expect(reviewRowText(done(null), t)).toBe(t('tool.review.done'))
    expect(reviewRowText(done({ state: 'ready', warnings: 0, tests: 4 }), t)).toBe('시험 문장 4개 다시 물음')
    expect(reviewRowText(done({ state: 'warnings', warnings: 1, tests: 4 }), t)).toBe(`시험 문장 4개 다시 물음 · ${t('tool.review.warnings', { count: 1 })}`)
    render(<ReviewLessonRow {...(done({ state: 'ready', warnings: 0, tests: 4 }) as Parameters<typeof ReviewLessonRow>[0])} t={t} />)
    expect(screen.getByRole('status').textContent).toBe('시험 문장 4개 다시 물음')
  })
})

describe('판: 시험 대화 폴더 · 밖에서 탭 고르기 · 아래 줄 칸', () => {
  it('시험 대화의 작업 폴더도 그 수업으로 본다', () => {
    expect(lessonIdOf('/lp/.test-work/a', '/lp')).toBe('a')
    expect(lessonIdOf('/tmp/demo/lp/.test-work/a', '/tmp//demo/lp/')).toBe('a')
    expect(lessonIdOf('/lp/.test-work', '/lp')).toBeNull()
    expect(lessonIdOf('/lp/.copies', '/lp')).toBeNull()
    expect(lessonIdOf('/lp/.test-work/a/b', '/lp')).toBeNull()
  })

  it('고른 탭으로 옮기고, 탭이 아래 줄 칸을 그린다', async () => {
    const registry = createStudioTabRegistry()
    registry.register({ id: 'a', order: 1, icon: 'cap', label: () => 'A', Body: () => <p>a body</p> })
    const Status = vi.fn(({ edit }: StudioBodyProps) => <button type="button" onClick={() => { edit(BUNDLE) }}>b status</button>)
    registry.register({ id: 'b', order: 2, icon: 'play', label: () => 'B', Body: () => <p>b body</p>, status: Status } satisfies StudioTabDefinition)
    registry.select('b')
    registry.select('b')
    expect(registry.focus.getSnapshot()).toEqual({ tab: 'b', seq: 2 })
    const remote = {
      readDraft: vi.fn(async () => ok(DRAFT)),
      saveDraft: vi.fn(async () => ok(DRAFT)),
      watchDraft: () => Object.assign((async function* () { /* 알림 없음 */ })(), { dispose: () => undefined }),
    }
    const props = {
      sessionId: 's1', t, refreshHub: vi.fn(), remote, timing: { saveDelay: 1, reloadDelay: 1, now: () => 0 },
      useSessions: hook({ byId: { s1: { cwd: `/lp/.test-work/${L1_ID}` } } }),
      useHub: hook({ kind: 'ready', account: { role: 'teacher' }, listing: { role: 'teacher', root: '/lp', lessons: [] } }),
      useStudioTabs: hook(registry.tabs.getSnapshot()), useStudioActions: hook({}), useStudioFocus: hook(registry.focus.getSnapshot()),
    } as never
    render(<StudioPane {...(props as StudioPaneProps)} />)
    await screen.findByText('b body')
    expect(screen.getByText('b status')).toBeTruthy()
    expect(screen.queryByText('저장됨')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'b status' }))
    await vi.waitFor(() => { expect(remote.saveDraft).toHaveBeenCalled() })
    fireEvent.click(screen.getByRole('tab', { name: 'A' }))
    expect(screen.getByText('저장됨 · 방금')).toBeTruthy()
  })
})

describe('등록', () => {
  it('판 동작에 학생으로 시험을 더하고 뺀다', () => {
    const other = vi.fn()
    const test = vi.fn()
    expect(withTestAction({ other } as never, test)).toEqual({ other, testAsStudent: test })
    expect(withTestAction({ other, testAsStudent: test } as never, undefined)).toEqual({ other })
  })

  async function bench(options: { start?: unknown; sidebar?: boolean } = {}) {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.locale.register('literacy', { en: ko, ko } as never)
    const startLessonSession = vi.fn(async () => options.start ?? ok({ sessionId: 's7' }))
    new TestRemote(ctx, { literacyLesson: { startLessonSession }, literacyCheck: { ...fakeCheckRemote(), ...fakeFlagRemote() } })
    const uiWorkspace = { openSession: vi.fn() }
    const sidebarRight = { openTabIn: vi.fn() }
    ctx.provide('uiWorkspace', uiWorkspace)
    if (options.sidebar !== false) ctx.provide('sidebarRight', sidebarRight)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'tool.call.toolview': { kind: 'keyed', scope: 'session' },
        'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' },
        'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
      },
    } as never, () => null)
    const tabs = createStudioTabRegistry()
    const actions = createSnapshotStore<StudioActions & { readonly other?: () => void }>({ other: vi.fn() })
    const studio = { tabs, actions, openLesson: vi.fn(), openWhenShown: vi.fn() }
    const fiber = ctx.plugin({ inject: ['slots', 'locale'], apply: (scope: Context) => { mountTestCheck(scope, { studio, deploy: () => undefined }) } })
    await fiber.await()
    return { ctx, slots, fiber, studio, startLessonSession, uiWorkspace, sidebarRight }
  }

  it('탭 · 동작 · 도구 줄 · 짚기 칸을 붙이고, 학생으로 시험은 시험 대화를 열어 시험 탭을 보인다. 내리면 모두 거둔다', async () => {
    const b = await bench()
    const ids = [TEST_CHECK_TAB_IDS.tests, TEST_CHECK_TAB_IDS.checks]
    await vi.waitFor(() => { expect(b.studio.tabs.tabs.getSnapshot().map(tab => tab.id)).toEqual(ids) })
    const [tests, checks] = b.studio.tabs.tabs.getSnapshot()
    expect(tests?.label(t)).toBe('시험')
    expect(checks?.label(t)).toBe('점검')
    expect(checks?.status).toBeDefined()
    const Checks = checks?.Body as ComponentType<StudioBodyProps>
    const shown = render(<Checks draft={DRAFT} bundle={BUNDLE} edit={vi.fn()} diagnostics={[]} agentRules={[]} t={t} />)
    await screen.findByText(/· v1\.0$/u)
    shown.unmount()
    expect(b.slots.entries('tool.call.toolview')[0]?.component).toBe(ReviewLessonRow)
    const action = b.slots.entries('conversation.chat.assistant-actions')[0]
    expect(action?.options).toMatchObject({ id: 'moran-literacy.flag', order: 20 })
    expect(action?.component).toBe(FlagAction)
    expect(b.slots.entries('conversation.chat.turnTail')[0]?.component).toBe(FlagCards)
    const injected = action?.inject?.('s1' as never) as { openStudio: (tab: string) => void }
    expect(action?.inject?.('s1' as never)).toBe(injected)
    injected.openStudio('agents')
    expect(b.sidebarRight.openTabIn).toHaveBeenCalledWith('s1', 'literacyStudio')
    expect(b.studio.tabs.focus.getSnapshot()?.tab).toBe('agents')

    const testAsStudent = b.studio.actions.getSnapshot().testAsStudent!
    testAsStudent(DRAFT)
    await vi.waitFor(() => { expect(b.uiWorkspace.openSession).toHaveBeenCalledWith('s7') })
    expect(b.startLessonSession).toHaveBeenCalledWith({ lessonId: ID, mode: 'test', title: '학생으로 시험' })
    expect(b.studio.openWhenShown).toHaveBeenCalledWith('s7')
    expect(b.studio.tabs.focus.getSnapshot()?.tab).toBe('tests')

    await b.fiber.dispose()
    expect(b.studio.tabs.tabs.getSnapshot()).toEqual([])
    expect(Object.keys(b.studio.actions.getSnapshot())).toEqual(['other'])
    expect(b.slots.entries('conversation.chat.assistant-actions')).toEqual([])
  })

  it('시험 대화를 열지 못하면 아무것도 열지 않고, 판 서비스가 없으면 판을 열지 않는다', async () => {
    const b = await bench({ start: fail('literacy/lesson-invalid'), sidebar: false })
    await vi.waitFor(() => { expect(b.studio.actions.getSnapshot().testAsStudent).toBeDefined() })
    b.studio.actions.getSnapshot().testAsStudent!(DRAFT)
    await vi.waitFor(() => { expect(b.startLessonSession).toHaveBeenCalled() })
    expect(b.uiWorkspace.openSession).not.toHaveBeenCalled()
    await vi.waitFor(() => { expect(b.slots.entries('conversation.chat.assistant-actions')).toHaveLength(1) })
    ;(b.slots.entries('conversation.chat.assistant-actions')[0]?.inject?.('s1' as never) as { openStudio: (tab: string) => void }).openStudio('tests')
    expect(b.studio.tabs.focus.getSnapshot()?.tab).toBe('tests')
  })
})
