/** moran.school 반 제공자: 계약 표(시험 서버 위), 오류 코드 옮기기, 원점 · 로그인, 자료 주고받기와 해시 대조, 설정. */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { LiteracyClassroom, type ClassroomErrorCode, type LiteracyRole } from '@morancode/literacy'
import { CLASSROOM_SERVER_ERROR_CODES, classroomErrorOf, readClassroomAvailability } from '@morancode/literacy/classroom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { classroomContract, expectCode, LESSON_FILES, lessonSummary, type ClassroomWorld } from '../../literacy-local/tests/contract.ts'
import { MORAN_SCHOOL_ORIGIN, resolveMoranSchoolSpec, type Config } from '../src/config.ts'
import MoranSchoolClassroom from '../src/index.ts'
import { FakeAccount, FakeMoranSchool, ORIGIN } from './fake-server.ts'

const roots: string[] = []
const contexts: Context[] = []

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function server(): Promise<FakeMoranSchool> {
  const root = await mkdtemp(join(tmpdir(), 'literacy-moran-school-'))
  roots.push(root)
  return new FakeMoranSchool(root)
}

type AccountOptions = ConstructorParameters<typeof FakeAccount>[1]

async function provider(account: AccountOptions | undefined, transfer: typeof fetch, config: Config = {}): Promise<LiteracyClassroom> {
  const ctx = new Context()
  contexts.push(ctx)
  if (account !== undefined) await ctx.plugin(FakeAccount, account)
  class Provider extends MoranSchoolClassroom {
    constructor(context: Context, value: Config) {
      super(context, value, transfer)
    }
  }
  await ctx.plugin(Provider, MoranSchoolClassroom.Config(config))
  return ctx.get('literacyClassroom')!
}

async function person(fake: FakeMoranSchool, id: string, name: string, role: LiteracyRole): Promise<LiteracyClassroom> {
  const token = fake.person(id, name, role)
  return await provider({ token, respond: request => fake.handle(request) }, fake.transfer)
}

async function httpWorld(fake: FakeMoranSchool): Promise<ClassroomWorld> {
  const world = {
    teacher: await person(fake, 't1', '김선생', 'teacher'),
    teacher2: await person(fake, 't2', '이선생', 'teacher'),
    student: await person(fake, 's1', '학생 하나', 'student'),
    student2: await person(fake, 's2', '학생 둘', 'student'),
    dispose: async () => {},
  }
  for (const who of [world.teacher, world.teacher2, world.student, world.student2]) await who.profile()
  return world
}

describe('moran.school provider contract', () => {
  classroomContract(async () => await httpWorld(await server()))
})

/** 늘 같은 응답을 주는 제공자. */
async function canned(response: () => Response, options: Partial<AccountOptions> = {}): Promise<LiteracyClassroom> {
  return await provider({ token: 'mrn_secret_token', respond: async () => response(), ...options }, async () => new Response(null, { status: 500 }))
}

const errorBody = (status: number, code: string): Response =>
  new Response(JSON.stringify({ error: { code, message: 'mrn_secret_token 이 담긴 서버 글', type: 'api_error' } }), { status })

async function failureOf(promise: Promise<unknown>) {
  const error = await promise.then(() => undefined, (failure: unknown) => failure)
  const known = classroomErrorOf(error)
  if (known === undefined) throw new Error(`not a classroom failure: ${String(error)}`)
  return known
}

describe('server failures', () => {
  it('keeps every contract error code and its status, and never carries the token or server text', async () => {
    for (const code of CLASSROOM_SERVER_ERROR_CODES) {
      const classroom = await canned(() => errorBody(409, code))
      const error = await failureOf(classroom.inbox())
      expect([error.code, error.status]).toEqual([code, 409])
      expect(`${error.message} ${JSON.stringify(error)}`).not.toMatch(/mrn_secret|서버 글/)
    }
  })

  it('picks a code from the status when the body has no contract code', async () => {
    const cases: [Response, ClassroomErrorCode][] = [
      [new Response('nope', { status: 401 }), 'invalid_token'],
      [new Response(JSON.stringify({ error: { code: 'brand_new' } }), { status: 404 }), 'not_found'],
      [new Response(JSON.stringify({ error: 'flat' }), { status: 429 }), 'rate_limited'],
      [new Response(JSON.stringify({ error: null }), { status: 503 }), 'server_error'],
      [new Response(JSON.stringify([]), { status: 418 }), 'invalid_response'],
      [new Response(JSON.stringify({ error: { code: 7 } }), { status: 400 }), 'invalid_response'],
    ]
    for (const [response, code] of cases) expect((await failureOf((await canned(() => response)).profile())).code).toBe(code)
  })

  it('rejects success bodies that do not match the contract', async () => {
    expect((await failureOf((await canned(() => new Response('<html>', { status: 200 }))).inbox())).code).toBe('invalid_response')
    expect((await failureOf((await canned(() => new Response(JSON.stringify({ items: [{}] }), { status: 200 }))).inbox())).code).toBe('invalid_response')
  })

  it('reports a switched-off server as not available yet and a rejected token as signed out', async () => {
    const fake = await server()
    const world = await httpWorld(fake)
    fake.enabled = false
    expect(await readClassroomAvailability(world.teacher)).toEqual({ kind: 'disabled', provider: 'moran-school' })
    await expectCode(world.student.inbox(), 'literacy_disabled', 404)
    expect(await readClassroomAvailability(await canned(() => errorBody(401, 'invalid_token')))).toEqual({ kind: 'signed-out', provider: 'moran-school' })
    fake.enabled = true
    expect(await readClassroomAvailability(world.teacher)).toMatchObject({ kind: 'ready', provider: 'moran-school', profile: { user: { role: 'teacher' } } })
  })
})

describe('account and origin', () => {
  it('needs the MoRan account service and maps its failures', async () => {
    await expectCode((await provider(undefined, fetch)).profile(), 'signed_out')
    await expectCode((await provider({ respond: async () => new Response() }, fetch)).profile(), 'signed_out')
    for (const [code, expected] of [['MORAN_ACCOUNT_CHANGED', 'account_changed'], ['MORAN_NETWORK', 'network']] as const) {
      const classroom = await canned(() => {
        throw Object.assign(new Error('x'), { code })
      })
      await expectCode(classroom.profile(), expected)
    }
    const aborted = await canned(() => {
      throw new DOMException('stop', 'AbortError')
    })
    await expect(aborted.profile()).rejects.toThrow('stop')
    const odd = await canned(() => {
      throw Object.assign(new Error('odd'), { code: 'MORAN_INVALID_PATH' })
    })
    await expect(odd.profile()).rejects.toThrow('odd')
    const thrown = await canned(() => {
      throw 'plain'
    })
    await expect(thrown.profile()).rejects.toBe('plain')
  })

  it('refuses answers that come from another origin', async () => {
    const fake = await server()
    const token = fake.person('t', 'T', 'teacher')
    const elsewhere = await provider({ token, respond: request => fake.handle(request), url: path => `https://evil.test${path}` }, fake.transfer)
    await expectCode(elsewhere.profile(), 'origin_mismatch')
    const blank = await provider({ token, respond: request => fake.handle(request), url: () => '' }, fake.transfer)
    await expectCode(blank.profile(), 'origin_mismatch')
    const configured = await provider({ token, respond: request => fake.handle(request), origin: 'http://localhost:3000' }, fake.transfer, { origin: 'http://localhost:3000/x' })
    expect((await configured.profile()).user.role).toBe('teacher')
  })

  it('sends the contract paths, methods, and query strings', async () => {
    const fake = await server()
    const world = await httpWorld(fake)
    const id = 'a b' as never
    await world.teacher.live(id, { alertCursor: null }).catch(() => undefined)
    await world.teacher.live(id, { classroomId: 'c' as never, alertCursor: '7' as never }).catch(() => undefined)
    await world.teacher.sessionMessages(id, { before: '3' as never, limit: 10 }).catch(() => undefined)
    await world.teacher.listShares({ audience: 'school', cursor: 'x_y' as never })
    await world.teacher.withdrawShare(id).catch(() => undefined)
    expect(fake.requests.slice(-5).map(item => `${item.method} ${item.path}`)).toEqual([
      'GET deployments/a%20b/live',
      'GET deployments/a%20b/live?classroomId=c&alertCursor=7',
      'GET sessions/a%20b/messages?before=3&limit=10',
      'GET shares?audience=school&cursor=x_y',
      'DELETE shares/a%20b',
    ])
    expect(new Set(fake.requests.map(item => item.authorization))).toEqual(new Set(['t1', 't2', 's1', 's2'].map(who => `Bearer mrn_secret_${who}`)))
  })
})

describe('materials', () => {
  async function published(fake: FakeMoranSchool) {
    const world = await httpWorld(fake)
    const lesson = await world.teacher.createLesson('L')
    const version = await world.teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] })
    return { world, lesson, version }
  }

  it('refuses a downloaded material or text whose hash or size differs', async () => {
    const fake = await server()
    const { world, version } = await published(fake)
    const original = fake.handle.bind(fake)
    fake.downloads.clear()
    const tamper = async (request: Request): Promise<Response> => {
      const response = await original(request)
      const body = await response.json() as { files: { kind: string; url?: string; content?: string }[] }
      for (const [url] of fake.downloads) fake.downloads.set(url, new TextEncoder().encode('tampered'))
      return new Response(JSON.stringify(body), { status: response.status })
    }
    const teacher = await provider({ token: 'mrn_secret_t1', respond: tamper }, fake.transfer)
    const error = await failureOf(teacher.downloadVersion(version.id))
    expect([error.code, error.path]).toEqual(['download_integrity', '자료/교과서.pdf'])
    expect(error.message).not.toContain('X-Amz-Signature')
    const textTamper = async (request: Request): Promise<Response> => {
      const response = await original(request)
      const body = await response.json() as { files: { kind: string; content?: string }[] }
      body.files[0]!.content = '바뀐 글'
      return new Response(JSON.stringify(body), { status: response.status })
    }
    const reader = await provider({ token: 'mrn_secret_t1', respond: textTamper }, fake.transfer)
    await expectCode(reader.downloadVersion(version.id), 'download_integrity')
    expect((await world.teacher.downloadVersion(version.id)).files).toHaveLength(3)
  })

  it('fails transfers without leaking presigned addresses', async () => {
    const fake = await server()
    const { version, lesson } = await published(fake)
    const token = 'mrn_secret_t1'
    const respond = (request: Request) => fake.handle(request)
    const refused = await provider({ token, respond }, async () => new Response(null, { status: 403 }))
    const put = await failureOf(refused.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] }))
    expect([put.code, put.status]).toEqual(['transfer_failed', 403])
    const offline = await provider({ token, respond }, async () => Promise.reject(new TypeError('fetch failed https://r2.test/?X-Amz-Signature=sig')))
    const down = await failureOf(offline.downloadVersion(version.id))
    expect([down.code, down.status, down.path]).toEqual(['transfer_failed', null, '자료/교과서.pdf'])
    expect(JSON.stringify(down) + down.message).not.toContain('Signature')
    await expectCode(offline.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] }), 'transfer_failed')
    const missing = await provider({ token, respond }, async () => new Response(null, { status: 404 }))
    const gone = await failureOf(missing.downloadVersion(version.id))
    expect([gone.code, gone.status]).toEqual(['transfer_failed', 404])
  })

  it('refuses an upload slot for a file it did not offer', async () => {
    const fake = await server()
    const { lesson } = await published(fake)
    const original = fake.handle.bind(fake)
    const strange = async (request: Request): Promise<Response> => {
      const response = await original(request)
      if (!request.url.endsWith('/versions')) return response
      const body = await response.json() as { uploads: { path: string }[] }
      body.uploads[0]!.path = 'lesson.yml'
      return new Response(JSON.stringify(body), { status: 201 })
    }
    const teacher = await provider({ token: 'mrn_secret_t1', respond: strange }, fake.transfer)
    await expectCode(teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] }), 'invalid_response')
  })

  it('checks files against the server limits before preparing', async () => {
    const fake = await server()
    const { world, lesson } = await published(fake)
    const before = fake.requests.length
    await expectCode(world.teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [{ path: 'lesson.yml', kind: 'text', content: 'x'.repeat(300 * 1024) }] }), 'too_large')
    expect(fake.requests.slice(before).map(item => item.path)).toEqual(['me'])
  })
})

describe('configuration', () => {
  it('resolves the origin like the Desktop sign-in', () => {
    expect(resolveMoranSchoolSpec({}, {})).toEqual({ origin: MORAN_SCHOOL_ORIGIN })
    expect(resolveMoranSchoolSpec({}, { MORAN_PUBLIC_URL: ' http://localhost:3000/path ' })).toEqual({ origin: 'http://localhost:3000' })
    expect(resolveMoranSchoolSpec({}, { MORAN_PUBLIC_URL: 'ftp://x' })).toEqual({ origin: MORAN_SCHOOL_ORIGIN })
    expect(resolveMoranSchoolSpec({}, { MORAN_PUBLIC_URL: 'not a url' })).toEqual({ origin: MORAN_SCHOOL_ORIGIN })
    expect(resolveMoranSchoolSpec({ origin: 'https://staging.moran.school/' }, { MORAN_PUBLIC_URL: 'http://x' })).toEqual({ origin: 'https://staging.moran.school' })
    expect(() => resolveMoranSchoolSpec({ origin: 'moran.school' }, {})).toThrow(/http\(s\) URL/)
  })

  it('uses the global fetch for transfers by default', async () => {
    const fake = await server()
    const world = await httpWorld(fake)
    const lesson = await world.teacher.createLesson('L')
    const version = await world.teacher.publishVersion(lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] })
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(FakeAccount, { token: 'mrn_secret_t1', respond: request => fake.handle(request) })
    await ctx.plugin(MoranSchoolClassroom, MoranSchoolClassroom.Config({}))
    const classroom = ctx.get('literacyClassroom')!
    expect(classroom.provider).toBe('moran-school')
    vi.stubGlobal('fetch', fake.transfer)
    try {
      expect((await classroom.downloadVersion(version.id)).files).toHaveLength(LESSON_FILES.length)
    } finally {
      vi.unstubAllGlobals()
    }
    expect(ORIGIN).toBe(MORAN_SCHOOL_ORIGIN)
  })
})
