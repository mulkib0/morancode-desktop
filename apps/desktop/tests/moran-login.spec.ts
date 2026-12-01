/**
 * 환영 창의 MoRan 로그인 흐름: 교사 저장, 학생 거절(새 토큰을 끊고 파일을 그대로 둠), 만료, 취소, 링크 복사.
 * 서버는 픽스처 꼴로 답하는 모의 fetch이고 파일은 임시 폴더에만 쓴다.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WelcomeLoginView } from '../src/welcome-api.ts'
import { moranCredentialsPath, readMoranCredentials, writeMoranCredentials } from '../src/moran/credentials.ts'
import { MoranLoginController } from '../src/moran/login-controller.ts'

const ORIGIN = 'http://127.0.0.1:5031'
const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

type Reply = { status: number; body: unknown }
const deviceCode: Reply = { status: 200, body: {
  device_code: 'dvc_secret', user_code: 'WDJB-MJHT', verification_uri: `${ORIGIN}/cli/connect`,
  verification_uri_complete: `${ORIGIN}/cli/connect?code=WDJB-MJHT`, expires_in: 900, interval: 5,
} }
const pending: Reply = { status: 400, body: { error: 'authorization_pending' } }
const token = (value: string): Reply => ({ status: 200, body: { access_token: value, token_type: 'bearer', moran: { username: 'u', role: 'teacher', name: '모란 선생님' } } })
const session = (username: string, role: 'teacher' | 'student'): Reply => ({ status: 200, body: {
  user: { id: '1', username, role }, organization: role === 'teacher' ? { name: '모란중학교' } : null, aliases: [{ alias: 'basic', label: '기본' }],
} })

/** 경로별로 차례로 답한다. 토큰 끊기는 늘 200이고 어떤 토큰을 끊었는지 남긴다. */
function server(routes: Record<string, Reply[]>) {
  const revoked: string[] = []
  const fetchImpl = vi.fn((url: string, init?: RequestInit) => {
    const path = new URL(url).pathname
    if (path === '/api/cli/tokens/self') {
      revoked.push(new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '')
      return Promise.resolve(Response.json({ ok: true }))
    }
    const next = routes[path]?.shift()
    if (next === undefined) return Promise.reject(new Error(`unexpected ${path}`))
    return Promise.resolve(Response.json(next.body, { status: next.status }))
  })
  return { fetchImpl, revoked }
}

function setup(routes: Record<string, Reply[]>, hold = false) {
  const root = mkdtempSync(join(tmpdir(), 'moran-login-'))
  roots.push(root)
  const credentialsPath = moranCredentialsPath(join(root, 'home'))
  const { fetchImpl, revoked } = server(routes)
  const views: WelcomeLoginView[] = []
  const opened: string[] = []
  const clipboard: string[] = []
  let time = 0
  let settle: () => void = () => {}
  const settled = new Promise<void>((resolve) => { settle = resolve })
  const controller = new MoranLoginController({
    publicUrl: ORIGIN, credentialsPath, fetchImpl,
    openExternal: (url) => { opened.push(url); return Promise.resolve() },
    writeClipboard: (text) => { clipboard.push(text) },
    publish: (view) => {
      views.push(view)
      if (view.attempt !== null && ['succeeded', 'failed', 'expired', 'cancelled'].includes(view.attempt.phase)) settle()
    },
    now: () => time,
    // hold: 승인을 기다리는 동안 멈춰 두고 취소(abort)로만 풀린다.
    sleep: (ms, signal) => {
      if (hold) return new Promise<void>((_resolve, reject) => { signal?.addEventListener('abort', () => { reject(new Error('aborted')) }) })
      time += ms
      return Promise.resolve()
    },
    clientName: 'test',
  })
  return { controller, credentialsPath, revoked, views, opened, clipboard, settled, phases: () => views.map(view => view.attempt?.phase) }
}

describe('MoRan login controller', () => {
  it('stores a teacher sign-in, revokes the token it replaces, and resolves the account', async () => {
    const flow = setup({
      '/api/cli/device/code': [deviceCode],
      '/api/cli/device/token': [pending, token('mrn_new')],
      '/api/cli/session': [session('teacher1', 'teacher')],
    })
    writeMoranCredentials({ token: 'mrn_old', publicUrl: ORIGIN, username: 'cli-user', role: 'student' }, flow.credentialsPath)
    const first = await flow.controller.start()
    expect(first.attempt?.phase).toBe('initializing')
    const account = await flow.controller.signedIn
    expect(account).toEqual({ publicUrl: ORIGIN, info: { name: '모란 선생님', role: 'teacher', username: 'teacher1', organization: '모란중학교' } })
    expect(flow.phases()).toEqual(['waiting-browser', 'exchanging', 'committing', 'succeeded'])
    expect(flow.views.at(-1)?.status).toBe('signed-in')
    expect(flow.opened).toEqual([`${ORIGIN}/cli/connect?code=WDJB-MJHT`])
    expect(flow.revoked).toEqual(['mrn_old'])
    expect(readMoranCredentials(flow.credentialsPath)).toMatchObject({
      version: 1, token: 'mrn_new', publicUrl: ORIGIN, username: 'teacher1', role: 'teacher', name: '모란 선생님', organization: '모란중학교',
    })
  })

  it('shows the device code and link but never the device code secret or token', async () => {
    const flow = setup({
      '/api/cli/device/code': [deviceCode],
      '/api/cli/device/token': [token('mrn_new')],
      '/api/cli/session': [session('teacher1', 'teacher')],
    })
    await flow.controller.start()
    await flow.controller.signedIn
    const waiting = flow.views.find(view => view.attempt?.phase === 'waiting-browser')
    expect(waiting?.attempt).toMatchObject({ userCode: 'WDJB-MJHT', verificationUrl: `${ORIGIN}/cli/connect?code=WDJB-MJHT`, expiresAt: 900_000 })
    expect(JSON.stringify(flow.views)).not.toMatch(/dvc_secret|mrn_new/)
  })

  it('revokes a student token, keeps the existing credentials.json, and shows the teacher-only page', async () => {
    const flow = setup({
      '/api/cli/device/code': [deviceCode],
      '/api/cli/device/token': [token('mrn_student')],
      '/api/cli/session': [session('student1', 'student')],
    })
    writeMoranCredentials({ token: 'mrn_cli', publicUrl: ORIGIN, username: 'cli-user', role: 'teacher' }, flow.credentialsPath)
    const before = readFileSync(flow.credentialsPath, 'utf8')
    await flow.controller.start()
    await flow.settled
    expect(flow.views.at(-1)?.attempt).toMatchObject({ phase: 'failed', errorCode: 'role-denied' })
    expect(flow.revoked).toEqual(['mrn_student'])
    expect(readFileSync(flow.credentialsPath, 'utf8')).toBe(before)
  })

  it('reports an expired code as expired and revokes nothing', async () => {
    const flow = setup({
      '/api/cli/device/code': [{ status: 200, body: { ...(deviceCode.body as object), expires_in: 10 } }],
      '/api/cli/device/token': [pending, pending],
    })
    await flow.controller.start()
    await flow.settled
    expect(flow.views.at(-1)?.attempt?.phase).toBe('expired')
    expect(flow.revoked).toEqual([])
  })

  it('maps a browser refusal and an unreachable server to failure codes', async () => {
    const denied = setup({ '/api/cli/device/code': [deviceCode], '/api/cli/device/token': [{ status: 400, body: { error: 'access_denied' } }] })
    await denied.controller.start()
    await denied.settled
    expect(denied.views.at(-1)?.attempt).toMatchObject({ phase: 'failed', errorCode: 'access-denied' })
    const offline = setup({})
    await offline.controller.start()
    await offline.settled
    expect(offline.views.at(-1)?.attempt).toMatchObject({ phase: 'failed', errorCode: 'network' })
  })

  it('cancels a waiting attempt and copies only the current link', async () => {
    const flow = setup({ '/api/cli/device/code': [deviceCode] }, true)
    const started = await flow.controller.start()
    await vi.waitFor(() => { expect(flow.controller.view().attempt?.phase).toBe('waiting-browser') })
    const id = started.attempt?.id
    if (id === undefined) throw new Error('missing attempt')
    await flow.controller.copyLink(id)
    expect(flow.clipboard).toEqual([`${ORIGIN}/cli/connect?code=WDJB-MJHT`])
    const cancelled = await flow.controller.cancel(id)
    expect(cancelled.attempt?.phase).toBe('cancelled')
    await expect(flow.controller.copyLink(id)).rejects.toThrow()
    expect(readMoranCredentials(flow.credentialsPath)).toBeUndefined()
  })
})
