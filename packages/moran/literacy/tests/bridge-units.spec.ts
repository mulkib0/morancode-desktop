/**
 * 다리 부품 시험: 메시지 모으기 · 묶음 고르기, 묶기 기록 파일, 설정, 중계 고리(가짜 반 서비스와 가짜 런타임 함수).
 * 실제 Loader 조립은 `bridge-composition.spec.ts`가 본다.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { classroomCall } from '../src/bridge/bridge.ts'
import { messageOf, MESSAGE_TEXT_MAX, SYNC_BODY_BYTES_MAX, takeBatch } from '../src/bridge/collect.ts'
import { BridgeConfig, resolveBridgeSpec } from '../src/bridge/config.ts'
import { CLASS_LINK_FORMAT, ClassLinkInvalidError, ClassLinkStore, type ClassLink } from '../src/bridge/store.ts'
import { ClassSessionSync, type ClassSyncHost } from '../src/bridge/sync.ts'
import { LiteracyClassroomError } from '../src/classroom/errors.ts'
import { CLASSROOM_ERROR_COPY } from '../src/classroom/locales.ts'
import type {
  ClassSessionId, ClassState, ClassVersionId, DeploymentId, RelayCursor, RelayEvent,
  SyncRequest, SyncResult, TeacherControl, TeacherControlAction,
} from '../src/classroom/model.ts'
import type { LiteracyClassroom } from '../src/classroom/service.ts'
import type { LessonId } from '../src/bundle/model.ts'
import type {} from '../src/remote-errors.ts'
import type { LessonSessionState } from '../src/runtime/model.ts'

let dir: string
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'literacy-bridge-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

const SESSION = brandString<SessionId>('lesson/1')
const state = { binding: { activities: [{ name: '예측 먼저' }] as readonly { name: string }[] } } as LessonSessionState

function event(seq: number, type: string, data: object): SessionEvent {
  return { seq, time: Date.UTC(2026, 11, 1, 1, 2, seq), type, data } as SessionEvent
}

const stage = (id: string): RelayEvent => ({ clientEventId: id, at: '2026-12-01T00:00:00.000Z', type: 'stage', stage: 0, activityId: null })

function linkOf(patch: Partial<ClassLink> = {}): ClassLink {
  return {
    format: CLASS_LINK_FORMAT,
    sessionId: SESSION,
    lessonId: brandString<LessonId>('L1'),
    classSessionId: brandString<ClassSessionId>('class-1'),
    deploymentId: brandString<DeploymentId>('deploy-1'),
    versionId: brandString<ClassVersionId>('version-1'),
    versionLabel: '1.0',
    watch: 'conversation',
    controlCursor: null,
    activityOverride: null,
    pending: [],
    ...patch,
  }
}

it('turns student, assistant, hint, and activity-start events into relay messages and skips the rest', () => {
  const user = (kind: string, text: string): SessionEvent => event(1, 'user/message', { content: [{ type: 'text', text }, { type: 'image' }], source: { kind } })
  expect(messageOf(state, user('user', '인공 뉴런이 뭐야?'), 's')).toEqual({
    clientEventId: 's:1:m', at: '2026-12-01T01:02:01.000Z', type: 'message', role: 'student', text: '인공 뉴런이 뭐야?',
  })
  expect(messageOf(state, user('runtime-context', 'Lesson progress'), 's')).toBeUndefined()
  expect(messageOf(state, event(2, 'assistant/message', { message: { content: [{ type: 'text', text: '먼저 예측해 볼까?' }] } }), 's')).toMatchObject({ role: 'assistant', text: '먼저 예측해 볼까?' })
  expect(messageOf(state, event(3, 'assistant/message', { message: { content: [{ type: 'tool_call' }] } }), 's')).toBeUndefined()
  expect(messageOf(state, event(4, 'literacy/hint', { text: '58쪽을 봐요' }), 's')).toMatchObject({ clientEventId: 's:4:m', role: 'teacher_hint', text: '58쪽을 봐요' })
  expect(messageOf(state, event(5, 'literacy/activity', { activity: 1, action: 'start' }), 's')).toMatchObject({ role: 'activity', text: '예측 먼저' })
  expect(messageOf(state, event(6, 'literacy/activity', { activity: 1, action: 'complete' }), 's')).toBeUndefined()
  expect(messageOf(state, event(7, 'literacy/stage', { stage: 1 }), 's')).toBeUndefined()
  const long = messageOf(state, user('user', '가'.repeat(MESSAGE_TEXT_MAX + 5)), 's')
  expect(long?.type === 'message' && long.text.length).toBe(MESSAGE_TEXT_MAX)
})

it('takes at most 100 events and stays under the body byte limit, always taking the first event', () => {
  const many = Array.from({ length: 130 }, (_, index) => stage(`e${index}`))
  expect(takeBatch(many)).toHaveLength(100)
  const big = (id: string, length: number): RelayEvent => ({ clientEventId: id, at: '2026-12-01T00:00:00.000Z', type: 'message', role: 'student', text: '가'.repeat(length) })
  const heavy = Array.from({ length: 40 }, (_, index) => big(`m${index}`, MESSAGE_TEXT_MAX))
  const batch = takeBatch(heavy)
  expect(batch.length).toBeGreaterThan(1)
  expect(batch.length).toBeLessThan(40)
  expect(Buffer.byteLength(JSON.stringify(batch))).toBeLessThanOrEqual(SYNC_BODY_BYTES_MAX)
  expect(takeBatch([big('huge', 200_000), stage('next')]).map(item => item.clientEventId)).toEqual(['huge'])
  expect(takeBatch([])).toEqual([])
})

it('writes and reads links atomically and rejects files that are not links', async () => {
  const store = new ClassLinkStore(join(dir, 'links'))
  expect(await store.read(SESSION)).toBeUndefined()
  const link = linkOf({ controlCursor: brandString<RelayCursor>('7'), pending: [stage('a'), { clientEventId: 'b', at: '2026-12-01T00:00:00.000Z', type: 'alert', alert: { kind: 'help' } }] })
  await store.write(link)
  expect(store.pathOf(SESSION)).toBe(join(dir, 'links', 'lesson%2F1.json'))
  expect(await store.read(SESSION)).toEqual(link)
  expect((await readFile(store.pathOf(SESSION), 'utf8')).endsWith('}\n')).toBe(true)

  await writeFile(store.pathOf(SESSION), '{')
  await expect(store.read(SESSION)).rejects.toBeInstanceOf(ClassLinkInvalidError)
  await writeFile(store.pathOf(SESSION), JSON.stringify({ ...link, watch: 'everything' }))
  await expect(store.read(SESSION)).rejects.toMatchObject({ code: 'literacy/class-link-invalid', issues: [expect.stringContaining('watch')] })
  await writeFile(store.pathOf(SESSION), JSON.stringify({ ...link, sessionId: 'other' }))
  await expect(store.read(SESSION)).rejects.toMatchObject({ issues: ['sessionId: expected lesson/1'] })
  await rm(store.pathOf(SESSION))
  await mkdir(store.pathOf(SESSION))
  await expect(store.read(SESSION)).rejects.toMatchObject({ code: 'EISDIR' })
})

it('resolves bridge settings and refuses a retry ceiling below the first wait', () => {
  const literacy = { lessonsRoot: '/t', studentLessonsRoot: '/s', credentialsPath: '/c' }
  expect(resolveBridgeSpec({}, literacy)).toEqual({ studentLessonsRoot: '/s', linksDir: join('/s', '.class-sessions'), retryInitialMs: 2_000, retryMaxMs: 60_000 })
  expect(resolveBridgeSpec({ retryInitialMs: 5, retryMaxMs: 5 }, literacy)).toMatchObject({ retryInitialMs: 5, retryMaxMs: 5 })
  expect(() => resolveBridgeSpec({ retryInitialMs: 10, retryMaxMs: 5 }, literacy)).toThrow(/retryMaxMs/)
  expect(() => BridgeConfig({ retryInitialMs: 0 })).toThrow()
})

/** 가짜 반 서비스 · 런타임으로 고리를 만든다. */
function harness(options: { sync: (request: SyncRequest) => Promise<SyncResult>; local?: LessonSessionState['classControl']; link?: ClassLink; store?: ClassLinkStore }) {
  const local = { current: options.local ?? { paused: false, toolGrants: [] as readonly string[] } }
  const applied: TeacherControlAction[] = []
  const controlIds: (string | undefined)[] = []
  const warnings: string[] = []
  const sync = vi.fn((_id: ClassSessionId, request: SyncRequest) => options.sync(request))
  const store = options.store ?? new ClassLinkStore(dir)
  const host: ClassSyncHost = {
    classroom: () => ({ sync }) as Pick<LiteracyClassroom, 'sync'> as LiteracyClassroom,
    applyControl: vi.fn(async (_id: SessionId, action: TeacherControlAction, controlId?: string) => {
      applied.push(action)
      controlIds.push(controlId)
      local.current = followed(local.current, action)
      if (action.type === 'goto_activity' && action.activityId === 'missing') throw new RemoteError('literacy/activity-unknown', 'no activity', { activity: 'missing', count: 4 })
      if (action.type === 'hint' && action.text === 'boom') throw new Error('runtime broke')
      return state
    }),
    readState: vi.fn(() => Promise.resolve({ classControl: local.current } as LessonSessionState)),
    store,
    warn: (message) => { warnings.push(message) },
    retryInitialMs: 1,
    retryMaxMs: 2,
  }
  const loop = new ClassSessionSync(options.link ?? linkOf(), host)
  return { loop, sync, applied, controlIds, warnings, local, store }
}

/** 가짜 런타임: 지시를 받은 뒤의 반 전체 적용 상태(런타임 projection과 같은 규칙). */
function followed(current: LessonSessionState['classControl'], action: TeacherControlAction): LessonSessionState['classControl'] {
  switch (action.type) {
    case 'pause_ai': return { ...current, paused: true }
    case 'resume_ai': return { ...current, paused: false }
    case 'tool_on': return { ...current, toolGrants: [...current.toolGrants, action.tool] }
    case 'tool_off': return { ...current, toolGrants: current.toolGrants.filter(tool => tool !== action.tool) }
    case 'clear': return { paused: false, toolGrants: [] }
    default: return current
  }
}

const CLEAR: ClassState = { aiPaused: false, activityOverride: null, toolGrants: [] }

function result(patch: Partial<SyncResult> = {}): SyncResult {
  return { accepted: 0, rejected: 0, controls: [], controlCursor: null, state: CLEAR, nextPollMs: 1, ...patch }
}

function control(id: string, action: TeacherControlAction): TeacherControl {
  return { id: brandString<RelayCursor>(id), createdAt: '2026-12-01T00:00:00.000Z', scope: { kind: 'deployment' }, ...action }
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 400 && !check(); i += 1) await new Promise(done => setTimeout(done, 5))
  expect(check()).toBe(true)
}

it('sends queued events, applies received controls in order, advances the cursor, and keeps the link on disk', async () => {
  const replies = [
    result({ accepted: 2, controls: [control('3', { type: 'hint', text: '근거를 찾아 봐요' }), control('4', { type: 'goto_activity', activityId: 'a2' })], controlCursor: brandString<RelayCursor>('5'), state: { ...CLEAR, activityOverride: 'a2' } }),
    result({ controls: [control('6', { type: 'clear' })], controlCursor: brandString<RelayCursor>('6') }),
  ]
  const seen: SyncRequest[] = []
  const h = harness({ sync: (request) => { seen.push(request); return Promise.resolve(replies.shift() ?? result({ controlCursor: brandString<RelayCursor>('6') })) } })
  h.loop.enqueue(stage('s:1'))
  h.loop.enqueue(stage('s:2'))
  expect(h.loop.status()).toEqual({ kind: 'idle', pending: 2 })
  h.loop.start()
  h.loop.start()
  await until(() => seen.length >= 3)
  await h.loop.close()
  expect(seen[0]).toEqual({ events: [stage('s:1'), stage('s:2')], controlCursor: null })
  expect(seen[1]).toEqual({ events: [], controlCursor: '5' })
  expect(seen[2]?.controlCursor).toBe('6')
  expect(h.applied).toEqual([{ ...control('3', { type: 'hint', text: '근거를 찾아 봐요' }) }, { ...control('4', { type: 'goto_activity', activityId: 'a2' }) }, { ...control('6', { type: 'clear' }) }])
  expect(h.controlIds).toEqual(['3', '4', '6'])
  expect(await h.store.read(SESSION)).toMatchObject({ pending: [], controlCursor: '6', activityOverride: null })
  expect(h.loop.status()).toEqual({ kind: 'idle', pending: 0 })
})

it('reconciles the class state: pause, tool grants, and a new activity override, then stays quiet once they match', async () => {
  const target: ClassState = { aiPaused: true, activityOverride: 'a3', toolGrants: ['web-search'] }
  const states: ClassState[] = [
    target,
    target,
    { ...target, aiPaused: false, toolGrants: [] },
    { ...target, toolGrants: ['preview'], aiPaused: false },
    CLEAR,
  ]
  let calls = 0
  const marks: number[] = []
  const h = harness({
    sync: () => {
      calls += 1
      marks.push(h.applied.length)
      return Promise.resolve(result({ state: states[calls - 1] ?? CLEAR }))
    },
    local: { paused: false, toolGrants: ['preview'] },
  })
  h.loop.start()
  await until(() => calls >= states.length + 2)
  await h.loop.close()
  expect(h.applied.slice(0, marks[1])).toEqual([{ type: 'pause_ai' }, { type: 'tool_on', tool: 'web-search' }, { type: 'tool_off', tool: 'preview' }, { type: 'goto_activity', activityId: 'a3' }])
  expect(marks[2]).toBe(marks[1])
  expect(h.applied.slice(marks[2], marks[3])).toEqual([{ type: 'resume_ai' }, { type: 'tool_off', tool: 'web-search' }])
  expect(h.applied.slice(marks[3], marks[4])).toEqual([{ type: 'tool_on', tool: 'preview' }])
  expect(h.applied.slice(marks[4])).toEqual([{ type: 'clear' }])
})

it('warns about controls the lesson refuses and retries after unexpected failures with growing, capped waits', async () => {
  let calls = 0
  const h = harness({
    sync: () => {
      calls += 1
      if (calls === 1) return Promise.resolve(result({ controls: [control('1', { type: 'goto_activity', activityId: 'missing' })], controlCursor: brandString<RelayCursor>('1') }))
      if (calls === 2) return Promise.resolve(result({ controls: [control('2', { type: 'hint', text: 'boom' })], controlCursor: brandString<RelayCursor>('2') }))
      if (calls <= 4) return Promise.reject(new LiteracyClassroomError('network'))
      return Promise.resolve(result({ controlCursor: brandString<RelayCursor>('2') }))
    },
  })
  h.loop.start()
  await until(() => calls >= 6)
  await h.loop.close()
  expect(h.warnings[0]).toMatch(/teacher control goto_activity was not applied \(literacy\/activity-unknown\)/)
  expect(h.warnings.slice(1, 4).map(message => /\((\w+)\), retrying in (\d+)ms/.exec(message)?.slice(1))).toEqual([['unexpected', '1'], ['network', '2'], ['network', '2']])
})

it('reports retrying while it waits and stops on account or class failures until started again', async () => {
  let failure: LiteracyClassroomError | undefined = new LiteracyClassroomError('server_error')
  const h = harness({ sync: () => failure === undefined ? Promise.resolve(result()) : Promise.reject(failure) })
  h.loop.start()
  await until(() => h.loop.status().kind === 'retrying')
  const retrying = h.loop.status()
  expect(retrying).toMatchObject({ kind: 'retrying', failure: 'server_error' })
  expect(retrying.kind === 'retrying' && retrying.attempt >= 1 && Date.parse(retrying.retryAt) > 0).toBe(true)
  failure = new LiteracyClassroomError('classroom_inactive')
  await until(() => h.loop.status().kind === 'stopped')
  expect(h.loop.status()).toEqual({ kind: 'stopped', pending: 0, failure: 'classroom_inactive' })
  expect(h.warnings.at(-1)).toMatch(/relay stopped \(classroom_inactive\)/)
  failure = undefined
  h.loop.start()
  await until(() => h.loop.status().kind === 'syncing' && (h.loop.status() as { lastSyncAt: string | null }).lastSyncAt !== null)
  await h.loop.close()
})

it('drops a reply that arrives after closing and ends a retry wait at once', async () => {
  let release: ((value: SyncResult) => void) | undefined
  const h = harness({ sync: () => new Promise<SyncResult>((done) => { release = done }) })
  h.loop.enqueue(stage('s:1'))
  h.loop.start()
  await until(() => release !== undefined)
  const closing = h.loop.close()
  release?.(result({ controls: [control('9', { type: 'pause_ai' })], controlCursor: brandString<RelayCursor>('9') }))
  await closing
  expect(h.applied).toEqual([])
  expect(h.loop.link).toMatchObject({ pending: [stage('s:1')], controlCursor: null })

  const slow = harness({ sync: () => Promise.reject(new LiteracyClassroomError('network')) })
  slow.loop.start()
  await until(() => slow.loop.status().kind === 'retrying')
  await slow.loop.close()
  expect(slow.loop.status().kind).toBe('idle')
})

it('warns when the queue cannot be saved and fails the sync step so it retries', async () => {
  const blocked = join(dir, 'blocked')
  await writeFile(blocked, 'not a folder')
  const h = harness({ sync: () => Promise.resolve(result()), store: new ClassLinkStore(blocked) })
  h.loop.enqueue(stage('s:1'))
  await until(() => h.warnings.length > 0)
  expect(h.warnings[0]).toMatch(/saving the relay queue failed/)
  h.loop.start()
  await until(() => h.loop.status().kind === 'retrying')
  await h.loop.close()
})

it('turns classroom failures into the literacy/classroom Remote failure and passes other failures through', async () => {
  const failed = await classroomCall(() => Promise.reject(new LiteracyClassroomError('lesson_locked', { status: 403 }))).catch((error: unknown) => error)
  expect(failed).toBeInstanceOf(RemoteError)
  expect(failed).toMatchObject({ code: 'literacy/classroom', details: { code: 'lesson_locked', status: 403, path: null, copy: CLASSROOM_ERROR_COPY.lesson_locked } })
  const other = new Error('disk full')
  await expect(classroomCall(() => Promise.reject(other))).rejects.toBe(other)
  expect(await classroomCall(() => Promise.resolve(7))).toBe(7)
})
