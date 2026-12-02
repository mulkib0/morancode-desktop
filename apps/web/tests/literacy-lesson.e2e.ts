/**
 * AI 리터러시 수업 대화를 공개 Web Remote로 연다: 시나리오 patch(`literacy-lesson.overlay.yml`)가 `moran-literacy`
 * 행을 올리고, 시험 클라이언트가 `literacyLesson/startLessonSession`으로 학생 수업 대화를 연 뒤 그 세션에 프롬프트를 낸다.
 * 묶기 단계(수업 사건과 잠금 세 사건이 첫 턴 전에 남는다)는 모든 모드에서 모델 호출 없이 돈다. 프롬프트 단계는 기록
 * 세션 `snapshots/web/literacy-lesson/`을 재생하고 저장된 세션을 그 기록과 견준다.
 *
 * Record: `DSH_SNAPSHOT=record pnpm run test:web:built -t literacy`(DEEPSEEK_API_KEY 필요)가 `snapshot.yml`과
 * 현재 세대 세션 JSONL을 쓴다. 이어서 `DSH_SNAPSHOT=refresh pnpm run test:web:built -t literacy`가 시스템 프롬프트 ·
 * 도구 스키마 사이드카를 쓴다. 모든 diff를 검토한 뒤 커밋한다.
 */
import { existsSync, readdirSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseSessionFixtureName } from '@deepseek-ai/dsh-session-snapshot'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  fixtureUserPrompts, launchWebScaffold, readPersistedEvents, recordFixture, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { REPO_ROOT } from './support.ts'

const SCENARIO_DIR = fileURLToPath(new URL('../../../snapshots/web/literacy-lesson/', import.meta.url))
const FIXTURE = join(SCENARIO_DIR, 'session.v4.jsonl')
const OVERLAY = fileURLToPath(new URL('./literacy-lesson.overlay.yml', import.meta.url))
const LESSON_SOURCE = join(REPO_ROOT, 'packages/moran/literacy/tests/fixtures/lessons/AI-답-믿어도-될까')
const LESSON_ID = 'AI-답-믿어도-될까'
const LESSON_MODEL = 'deepseek-v4-flash'
const PROMPT = '내 예측은 "AI 답은 대체로 맞지만 출처를 확인해야 한다"야. 광합성에 필요한 세 가지를 짧게 알려 줘.'
const MODE = webSnapshotMode()
const MANIFEST = [
  'version: 1',
  'scenario: literacy-lesson',
  'profile: web',
  'composition: web-literacy',
  'recording: live',
  'header:',
  '  class: web-literacy',
  '  pin: true',
  '',
].join('\n')

/** 시나리오 폴더에 기록 세션이 하나라도 있는지. */
function recorded(): boolean {
  if (!existsSync(join(SCENARIO_DIR, 'snapshot.yml'))) return false
  return readdirSync(SCENARIO_DIR).some(name => parseSessionFixtureName(name) !== undefined)
}

// FIXME: 녹화 필요: DSH_SNAPSHOT=record pnpm run test:web:built -t literacy (DEEPSEEK_API_KEY 필요).
// 녹화 전에는 replay 모드에서 이 시험의 프롬프트 단계만 건너뛴다. 묶기 단계는 녹화 전에도 돈다.
const PENDING_RECORDING = MODE === 'replay' && !recorded()
const PENDING_REASON = 'literacy-lesson: snapshots/web/literacy-lesson/에 기록 세션이 없어 프롬프트 단계를 건너뜁니다 — '
  + 'DSH_SNAPSHOT=record pnpm run test:web:built -t literacy 로 녹화하세요(DEEPSEEK_API_KEY 필요).'

/** 학생 수업 폴더 루트에 받은 수업 하나를 둔다. 모델은 재생 제공자의 모델로 바꾼다. */
async function installLesson(harnessHome: string): Promise<void> {
  const target = join(harnessHome, 'literacy', 'student', LESSON_ID)
  await mkdir(join(harnessHome, 'literacy', 'teacher'), { recursive: true })
  await cp(LESSON_SOURCE, target, { recursive: true })
  const scopePath = join(target, 'scope.yml')
  const scope = await readFile(scopePath, 'utf8')
  if (!/^model: .+$/mu.test(scope)) throw new Error(`${scopePath}: lesson scope names no model`)
  await writeFile(scopePath, scope.replace(/^model: .+$/mu, `model: ${LESSON_MODEL}`))
}

type RpcResult<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }

/** 생성된 Remote 단항 호출 하나를 인증된 Web 운반으로 보낸다. */
async function remote<T>(target: WebScaffold, endpoint: string, args: Readonly<Record<string, unknown>>): Promise<T> {
  const response = await target.hostFetch(`/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: `literacy-${endpoint}`, method: endpoint, payload: { args } }),
  })
  if (!response.ok) throw new Error(`${endpoint} failed over HTTP ${response.status}: ${await response.text()}`)
  const result = (await response.json() as { result: RpcResult<T> }).result
  if (!result.ok) throw new Error(`${endpoint} failed: ${result.error.code}: ${result.error.message}`)
  return result.value
}

const LOCK_EVENTS = ['sandbox/ceiling', 'model/lock', 'agent-preset/lock'] as const

describe('web e2e: AI literacy lesson session over the Web Remote', () => {
  let scaffold: WebScaffold
  let sessionId: SessionId

  beforeAll(async () => {
    const fixtureReady = MODE === 'record' || PENDING_RECORDING ? undefined : FIXTURE
    scaffold = await launchWebScaffold({
      extraOverlayPath: OVERLAY,
      ...(fixtureReady === undefined ? {} : { replayFixture: fixtureReady, paceMs: 10 }),
    })
    await installLesson(scaffold.harnessHome)
    const opened = await remote<{ sessionId: string }>(scaffold, 'literacyLesson/startLessonSession', {
      request: { lessonId: LESSON_ID, mode: 'student' },
    })
    sessionId = SessionId(opened.sessionId)
  }, 120_000)

  afterAll(async () => {
    await scaffold?.close()
  })

  it('binds the lesson version and its three locks before the first turn (all modes, keyless)', async () => {
    const live = scaffold.ctx.agents.get(sessionId)
    if (live === undefined) throw new Error(`no live agent for ${sessionId}`)
    await scaffold.ctx.sessions.flush(live.session)
    const events = await readPersistedEvents(scaffold, sessionId)
    const types: string[] = events.map(event => event.type)
    const bound = types.indexOf('literacy/lesson-bound')
    expect(bound).toBeGreaterThanOrEqual(0)
    for (const lock of LOCK_EVENTS) expect(types.indexOf(lock), lock).toBeGreaterThan(bound)
    expect(types).not.toContain('turn/start')
    expect(events.find(event => event.type === 'model/lock')?.data).toEqual({ route: { provider: 'deepseek-official', model: LESSON_MODEL } })
  })

  it.skipIf(PENDING_RECORDING)('replays one student prompt in the bound lesson session', async () => {
    if (MODE !== 'record') expect(fixtureUserPrompts(await readFile(FIXTURE, 'utf8'))).toEqual([PROMPT])
    const settled = scaffold.whenTurnSettled()
    await remote<{ accepted: true }>(scaffold, 'session/prompt', {
      request: { requestId: 'literacy-lesson-prompt', sessionId, mode: 'queue', content: [{ type: 'text', text: PROMPT }] },
    })
    expect(await settled).toBe(sessionId)
    if (MODE === 'record') {
      await mkdir(SCENARIO_DIR, { recursive: true })
      if (!existsSync(join(SCENARIO_DIR, 'snapshot.yml'))) await writeFile(join(SCENARIO_DIR, 'snapshot.yml'), MANIFEST)
      await recordFixture(scaffold, sessionId, FIXTURE)
      expect((await readdir(SCENARIO_DIR)).some(name => parseSessionFixtureName(name) !== undefined)).toBe(true)
    }
  })

  it.runIf(PENDING_RECORDING)('reports the missing recording', ({ skip }) => {
    skip(PENDING_REASON)
  })
})
