/**
 * 시험용 moran.school: 계약 경로(`/api/cli/literacy/*`)와 R2 presigned 주소를 흉내 낸다. 규칙은 로컬 제공자의 규칙 엔진
 * (`LocalClassroomStore`)에 맡기고, 응답은 계약 wire 이름(영역 `engage` …, 보는 범위 `submission`)으로 바꿔 JSON으로 낸다.
 * 그래서 같은 계약 표를 HTTP 제공자에 돌리면 경로 · 메서드 · 본문 · 응답 꼴 · 오류 본문 · 자료 주고받기를 모두 거친다.
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import { LiteracyClassroomError, type LiteracyRole } from '@morancode/literacy'
import { classroomErrorOf } from '@morancode/literacy/classroom'
import { resolveLocalClassroomSpec } from '@morancode/literacy-local/src/config.ts'
import { emptyLocalState, LocalStateFile } from '@morancode/literacy-local/src/state.ts'
import { LocalClassroomStore, type LocalActor } from '@morancode/literacy-local/src/store.ts'
import { DOMAIN_FROM_WIRE, DOMAIN_TO_WIRE, WATCH_FROM_WIRE, WATCH_TO_WIRE } from '../src/schemas.ts'

/** 시험 원점. */
export const ORIGIN = 'https://www.moran.school'
const R2 = 'https://r2.test'

function mapDeep(value: unknown, map: (key: string, value: unknown) => unknown): unknown {
  if (Array.isArray(value)) return value.map(item => mapDeep(item, map))
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Uint8Array) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, map(key, mapDeep(item, map))]))
}

/** 정의 이름 → wire 이름. */
export function toWire(value: unknown): unknown {
  return mapDeep(value, (key, item) => {
    if (key === 'domains' && Array.isArray(item)) return item.map(d => DOMAIN_TO_WIRE[d as keyof typeof DOMAIN_TO_WIRE])
    if (key === 'domain' && typeof item === 'string') return DOMAIN_TO_WIRE[item as keyof typeof DOMAIN_TO_WIRE]
    if (key === 'watch' && typeof item === 'string') return WATCH_TO_WIRE[item as keyof typeof WATCH_TO_WIRE]
    return item
  })
}

function fromWire(value: unknown): unknown {
  return mapDeep(value, (key, item) => {
    if (key === 'domains' && Array.isArray(item)) return item.map(d => DOMAIN_FROM_WIRE[d as keyof typeof DOMAIN_FROM_WIRE])
    if (key === 'domain' && typeof item === 'string') return DOMAIN_FROM_WIRE[item as keyof typeof DOMAIN_FROM_WIRE]
    if (key === 'watch' && typeof item === 'string') return WATCH_FROM_WIRE[item as keyof typeof WATCH_FROM_WIRE]
    return item
  })
}

const json = (status: number, body: unknown): Response => new Response(status === 204 ? null : JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
})
const failure = (status: number, code: string): Response => json(status, { error: { code, message: '서버 안내문', type: 'invalid_request_error' } })

interface Pending {
  readonly lessonId: string
  readonly body: { bump?: 'minor' | 'major'; changes: string; summary: unknown; files: { path: string; kind: string; content?: string; contentType?: string }[] }
}

/** 시험용 서버 하나. */
export class FakeMoranSchool {
  /** 운영 스위치. 끄면 모든 경로가 404 `literacy_disabled`. */
  enabled = true
  /** 받은 API 요청(메서드 · 경로 · authorization 헤더). */
  readonly requests: { method: string; path: string; authorization: string | null }[] = []
  /** presigned GET 주소 → 바이트. 시험이 바꿔 해시 불일치를 만든다. */
  readonly downloads = new Map<string, Uint8Array>()
  private readonly uploads = new Map<string, Uint8Array>()
  private readonly pending = new Map<string, Pending>()
  private readonly tokens = new Map<string, LocalActor>()
  private readonly store: LocalClassroomStore
  private serial = 0

  /** @param root - 로컬 상태 루트. */
  constructor(root: string) {
    this.store = new LocalClassroomStore(
      new LocalStateFile(root, 5000, () => emptyLocalState({ id: 'org-1', name: '모란중' }, { id: 'class-1', name: '1학년 2반' })),
      resolveLocalClassroomSpec({ root }, {}),
    )
  }

  /**
   * 토큰 하나를 사람에 묶는다.
   * @returns 토큰.
   */
  person(id: string, name: string, role: LiteracyRole): string {
    const token = `mrn_secret_${id}`
    this.tokens.set(token, { id, name, username: id, role })
    return token
  }

  /** 자료 저장소(presigned 주소)용 `fetch`. */
  readonly transfer: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (init?.method === 'PUT' && url.startsWith(`${R2}/put/`)) {
      this.uploads.set(url, new Uint8Array(await new Response(init.body).arrayBuffer()))
      return new Response(null, { status: 200 })
    }
    const data = this.downloads.get(url)
    return data === undefined ? new Response(null, { status: 404 }) : new Response(new Uint8Array(data), { status: 200 })
  }

  /** API 요청 하나에 답한다. */
  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.slice('/api/cli/literacy/'.length)
    const authorization = request.headers.get('authorization')
    this.requests.push({ method: request.method, path: `${path}${url.search}`, authorization })
    if (!this.enabled) return failure(404, 'literacy_disabled')
    const actor = this.tokens.get((authorization ?? '').replace(/^Bearer /, ''))
    if (actor === undefined) return failure(401, 'invalid_token')
    const text = await request.text()
    const body = (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>
    try {
      const result = await this.route(actor, request.method, path.split('/').map(decodeURIComponent), url.searchParams, body)
      return result === undefined ? json(204, null) : json(200, toWire(result))
    } catch (error) {
      const known = classroomErrorOf(error)
      return known?.status ? failure(known.status, known.code) : failure(500, 'server_error')
    }
  }

  private async route(
    actor: LocalActor, method: string, parts: string[], query: URLSearchParams, body: Record<string, unknown>,
  ): Promise<unknown> {
    const s = this.store
    const [a, b, c, d, e] = parts
    const key = `${method} ${parts.map((part, i) => (i % 2 === 1 && !['add', 'versions', 'redeem', 'submissions'].includes(part)) ? ':' : part).join('/')}`
    const q = (name: string) => query.get(name) ?? undefined
    switch (key) {
      case 'GET me': return await s.profile(actor)
      case 'GET me/submissions': return { submissions: await s.mySubmissions(actor) }
      case 'GET lessons': return { lessons: await s.listLessons(actor) }
      case 'POST lessons': return { lesson: await s.createLesson(actor, String(body.title)) }
      case 'POST lessons/:/versions': return await this.prepare(actor, b!, body as never)
      case 'POST lessons/:/versions/:/complete': return await this.complete(actor, d!)
      case 'GET versions/:': return await this.download(actor, b!)
      case 'POST deployments': return await s.deploy(actor, body as never)
      case 'PATCH deployments/:': return await s.updateDeployment(actor, b!, body)
      case 'GET deployments/:/live': return await s.live(actor, b!, { ...q('classroomId') === undefined ? {} : { classroomId: q('classroomId') as never }, alertCursor: (q('alertCursor') ?? null) as never })
      case 'POST deployments/:/controls': return await s.sendControl(actor, b!, body as never)
      case 'GET deployments/:/submissions': return { submissions: await s.deploymentSubmissions(actor, b!) }
      case 'GET deployments/:/reflection': return await s.reflection(actor, b!)
      case 'GET inbox': return await s.inbox(actor)
      case 'POST inbox/redeem': return { item: await s.redeemCode(actor, String(body.code)) }
      case 'POST inbox/:/add': return { item: await s.addLesson(actor, b!) }
      case 'POST sessions': return { session: await s.startSession(actor, body as never) }
      case 'POST sessions/:/sync': return await s.sync(actor, b!, body as never)
      case 'GET sessions/:/messages': {
        const limit = q('limit')
        return await s.sessionMessages(actor, b!, { ...q('before') === undefined ? {} : { before: q('before') as never }, ...limit === undefined ? {} : { limit: Number(limit) } })
      }
      case 'PUT sessions/:/submission': return await s.submit(actor, b!, body.bundle as never)
      case 'GET submissions/:': return await s.submission(actor, b!)
      case 'PUT submissions/:/review': return await s.review(actor, b!, body as never)
      case 'GET shares': return await s.listShares(actor, { ...q('audience') === undefined ? {} : { audience: q('audience') as never }, ...q('cursor') === undefined ? {} : { cursor: q('cursor') as never } })
      case 'POST shares': return { share: await s.share(actor, body as never) }
      case 'DELETE shares/:': {
        await s.withdrawShare(actor, b!)
        return undefined
      }
      case 'POST shares/:/import': return await s.importShare(actor, b!)
      default: throw new Error(`fake server has no route ${key} (${a}/${c}/${e})`)
    }
  }

  private async prepare(actor: LocalActor, lessonId: string, body: Pending['body']): Promise<unknown> {
    const lessons = await this.store.listLessons(actor)
    if (!lessons.some(lesson => lesson.id === lessonId)) throw new LiteracyClassroomError('not_found', { status: 404 })
    const id = `pending-${++this.serial}`
    this.pending.set(id, { lessonId, body })
    const now = new Date().toISOString()
    return {
      version: { id, lessonId, label: '0.0', changes: body.changes, status: 'uploading', createdAt: now, readyAt: null, summary: fromWire(body.summary), totalBytes: 0 },
      uploads: body.files.filter(file => file.kind === 'blob').map(file => ({
        path: file.path, url: `${R2}/put/${id}/${encodeURIComponent(file.path)}?X-Amz-Signature=sig`, method: 'PUT',
        headers: { 'content-type': file.contentType! },
      })),
      expiresAt: now,
    }
  }

  private async complete(actor: LocalActor, id: string): Promise<unknown> {
    const pending = this.pending.get(id)!
    const files = pending.body.files.map((file) => {
      if (file.kind === 'text') return { path: file.path, kind: 'text' as const, content: file.content! }
      const data = this.uploads.get(`${R2}/put/${id}/${encodeURIComponent(file.path)}?X-Amz-Signature=sig`)
      if (data === undefined) throw new LiteracyClassroomError('upload_missing', { status: 422 })
      return { path: file.path, kind: 'blob' as const, contentType: file.contentType!, data }
    })
    const { bump, changes } = pending.body
    return await this.store.publishVersion(actor, pending.lessonId, {
      ...bump === undefined ? {} : { bump }, changes, summary: fromWire(pending.body.summary) as never, files,
    })
  }

  private async download(actor: LocalActor, versionId: string): Promise<unknown> {
    const content = await this.store.downloadVersion(actor, versionId)
    return {
      version: content.version,
      lessonTitle: content.lessonTitle,
      files: content.files.map((file) => {
        if (file.kind === 'text') return file
        const url = `${R2}/get/${++this.serial}?X-Amz-Signature=sig`
        this.downloads.set(url, file.data)
        const { data: _data, ...rest } = file
        return { ...rest, url }
      }),
      urlsExpireAt: new Date().toISOString(),
    }
  }
}

/** 계정 서비스 `moranAccount` 대역: 토큰을 실어 시험 서버로 보낸다. */
export class FakeAccount extends Service {
  constructor(ctx: Context, private readonly options: {
    readonly token?: string
    readonly respond: (request: Request) => Promise<Response>
    readonly origin?: string
    readonly url?: (path: string) => string
  }) {
    super(ctx, 'moranAccount')
  }

  async current() {
    return undefined
  }

  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    if (this.options.token === undefined) throw Object.assign(new Error('로그인이 필요해요.'), { code: 'MORAN_SIGNED_OUT' })
    const origin = this.options.origin ?? ORIGIN
    const headers = new Headers(init.headers)
    headers.set('authorization', `Bearer ${this.options.token}`)
    const response = await this.options.respond(new Request(`${origin}${path}`, { ...init, headers }))
    Object.defineProperty(response, 'url', { value: this.options.url?.(path) ?? `${origin}${path}` })
    return response
  }
}
