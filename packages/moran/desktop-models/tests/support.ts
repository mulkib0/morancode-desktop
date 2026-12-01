/** 테스트 공용: 임시 MoRan 홈, 모의 게이트웨이, 플러그인 올리기. */
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { BlockAssembler, LlmRuntime } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { vi } from 'vitest'
import contract from './fixtures/server-contract.json' with { type: 'json' }
import * as Models from '../src/index.ts'

/** 비밀로 다뤄야 하는 가짜 토큰. 어디에도 새면 안 된다. */
export const TOKEN = 'mrc_fixture_SECRET_7f3a9c2e1d'
/** 모의 서버 원점. */
export const ORIGIN = 'https://moran.test'

/** 계약 fixture 하나. */
export type ContractName = keyof typeof contract.responses

/**
 * 계약 fixture를 응답으로.
 * @param name - fixture 이름.
 * @returns JSON 응답.
 */
export function contractResponse(name: ContractName): Response {
  const entry = contract.responses[name]
  return new Response(JSON.stringify(entry.body), { status: entry.status, headers: entry.headers })
}

/**
 * 계약 fixture 본문.
 * @param name - fixture 이름.
 * @returns 본문 JSON.
 */
export function contractBody(name: ContractName): unknown {
  return contract.responses[name].body
}

/** 자기 정리를 맡는 임시 폴더들. */
const cleanups: (() => Promise<void>)[] = []

/**
 * 테스트 하나의 정리.
 */
export async function cleanup(): Promise<void> {
  for (const run of cleanups.splice(0).reverse()) await run()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
}

/**
 * 임시 MoRan 홈을 만들고 `credentials.json`을 쓴다.
 * @param credentials - 파일 내용. `null`이면 파일을 쓰지 않는다.
 * @returns 홈 경로.
 */
export async function moranHome(credentials: Record<string, unknown> | null = defaultCredentials()): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'moran-models-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))
  if (credentials !== null) await writeCredentials(home, credentials)
  return home
}

/**
 * `credentials.json`을 (다시) 쓴다.
 * @param home - MoRan 홈.
 * @param credentials - 내용.
 */
export async function writeCredentials(home: string, credentials: Record<string, unknown>): Promise<void> {
  await mkdir(home, { recursive: true })
  await writeFile(join(home, 'credentials.json'), JSON.stringify(credentials), { mode: 0o600 })
}

/**
 * 기본 자격 증명 내용.
 * @param overrides - 바꿀 필드.
 * @returns 내용.
 */
export function defaultCredentials(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { version: 1, token: TOKEN, publicUrl: ORIGIN, username: 'teacher1', role: 'teacher', savedAt: '2026-11-30T00:00:00.000Z', ...overrides }
}

/** 모의 게이트웨이가 받은 요청 하나. */
export interface SeenRequest {
  readonly method: string
  readonly path: string
  readonly headers: Headers
  readonly body: unknown
  readonly signal: AbortSignal | undefined
}

/** 경로별 응답을 정하는 모의 `fetch`. */
export interface Gateway {
  readonly seen: SeenRequest[]
  session: () => Response | Promise<Response>
  chat: (request: SeenRequest) => Response | Promise<Response>
}

/**
 * 전역 `fetch`를 모의 게이트웨이로 바꾼다.
 * @returns 응답을 바꿔 끼울 수 있는 게이트웨이.
 */
export function mockGateway(): Gateway {
  const gateway: Gateway = {
    seen: [],
    session: () => contractResponse('session_200_model_metadata'),
    chat: () => sse([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }]),
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const request: SeenRequest = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init?.signal ?? undefined,
    }
    gateway.seen.push(request)
    if (url.origin !== ORIGIN) throw new TypeError(`unexpected origin ${url.origin}`)
    if (url.pathname === '/api/cli/session') return gateway.session()
    if (url.pathname === '/api/cli/chat/completions') return gateway.chat(request)
    return new Response(null, { status: 404 })
  })
  return gateway
}

/**
 * SSE 응답. 마지막에 `[DONE]`을 붙인다.
 * @param events - `data:` JSON 값.
 * @param done - `[DONE]`을 붙일지.
 * @returns 스트림 응답.
 */
export function sse(events: readonly unknown[], done = true): Response {
  const text = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + (done ? 'data: [DONE]\n\n' : '')
  return new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

/**
 * `LlmRuntime`과 이 플러그인을 올린다. 환경 변수는 부르기 전에 정해 둔다.
 * @param env - `MORAN_HOME`, `DSH_HOME` 등.
 * @param before - 플러그인보다 먼저 할 일(서비스 제공 등).
 * @returns 컨텍스트.
 */
export async function mount(env: Record<string, string | undefined>, before?: (ctx: Context) => void): Promise<Context> {
  for (const [key, value] of Object.entries({ DSH_HOME: undefined, MORAN_MODELS_FIXTURE: undefined, ...env })) vi.stubEnv(key, value)
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose().then(() => {}))
  await ctx.plugin(LlmRuntime)
  before?.(ctx)
  await ctx.plugin(Models)
  return ctx
}

/**
 * 한 번 부르고 조립한다.
 * @param ctx - 컨텍스트.
 * @param options - 요청(프로바이더는 `moran`).
 * @returns 조립기.
 */
export async function run(ctx: Context, options: Partial<GenerateOptions> & { model: string }): Promise<BlockAssembler> {
  const assembler = new BlockAssembler()
  for await (const chunk of ctx.llm.stream({ provider: 'moran', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], ...options })) {
    assembler.push(chunk)
  }
  return assembler
}
