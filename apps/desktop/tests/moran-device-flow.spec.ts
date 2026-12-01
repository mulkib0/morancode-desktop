/**
 * MoRan 기기 로그인 클라이언트. 응답 본문은 morancode `packages/cli/src/moran/server-contract.fixtures.json`
 * (moran `6fd1ba51c`에서 기록)의 꼴을 그대로 옮겼다. 토큰 값은 픽스처의 가짜 값이다.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  MoranDeviceFlowError,
  defaultClientName,
  fetchMoranSession,
  pollDeviceToken,
  requestDeviceCode,
  revokeMoranToken,
} from '../src/moran/device-flow.ts'

const ORIGIN = 'http://127.0.0.1:5031'
const FIXTURE_TOKEN = 'mrn_000000000000000000000000000000000000000000000000'

const fixtures = {
  device_code_200: { status: 200, body: {
    device_code: 'dvc_0000000000000000000000000000000000000000000000000000000000000000', user_code: 'SQ6T-8QGK',
    verification_uri: 'http://localhost:5031/cli/connect', verification_uri_complete: 'http://localhost:5031/cli/connect?code=SQ6T-8QGK',
    expires_in: 900, interval: 5,
  } },
  device_token_400_authorization_pending: { status: 400, body: { error: 'authorization_pending' } },
  device_token_400_slow_down: { status: 400, body: { error: 'slow_down' } },
  device_token_400_expired_token: { status: 400, body: { error: 'expired_token' } },
  device_token_400_access_denied: { status: 400, body: { error: 'access_denied' } },
  device_token_400_invalid_grant: { status: 400, body: { error: 'invalid_grant' } },
  device_token_200: { status: 200, body: {
    access_token: FIXTURE_TOKEN, token_type: 'bearer', moran: { username: 'e2e_student1', role: 'student', name: null },
  } },
  session_200: { status: 200, body: {
    user: { id: 'dc7cf79f-796f-481e-92f1-2b72b7e8a104', username: 'e2e_student2', role: 'student' }, classroom: null, harness: null,
    aliases: [{ alias: 'basic', label: '기본' }, { alias: 'ultrafast', label: '빠름' }, { alias: 'fast', label: '보조', purpose: 'aux' }],
    budget: { period: '2026-09', budget_usd: 5, spent_usd: 0, remaining_usd: 5, usage_url: 'http://localhost:5031/account/morancode' },
    policy_digest: '927ccec7ebb3eba7b535cc279bb6227470cccba9f2a2ce7ff52f8fd696bd8ffc',
  } },
  session_401: { status: 401, body: { error: { message: '유효하지 않은 토큰입니다.', type: 'invalid_request_error', code: 'invalid_token' } } },
  tokens_self_200: { status: 200, body: { ok: true } },
  tokens_self_401_invalid_token: { status: 401, body: { error: { message: '유효하지 않은 토큰입니다.', type: 'invalid_request_error', code: 'invalid_token' } } },
} as const

/** 요청 본문(JSON 문자열)을 읽는다. */
function bodyOf(init: RequestInit | undefined): unknown {
  return typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
}

function respond(entry: { status: number; body: unknown }): Response {
  return new Response(JSON.stringify(entry.body), { status: entry.status, headers: { 'content-type': 'application/json' } })
}

/** 차례로 답하는 fetch. 부른 주소와 요청을 남긴다. */
function scripted(...entries: Array<{ status: number; body: unknown } | Error>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetchImpl = vi.fn((url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const next = entries.shift()
    if (next === undefined) throw new Error('unexpected request')
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(respond(next))
  })
  return { fetchImpl, calls }
}

/** 실제로 기다리지 않고 시계만 흘린다. */
function fakeClock() {
  let time = 1_000_000
  const waits: number[] = []
  return {
    now: () => time,
    sleep: (ms: number) => { waits.push(ms); time += ms; return Promise.resolve() },
    waits,
  }
}

describe('requestDeviceCode', () => {
  it('posts the client name and returns the browser code and polling values', async () => {
    const { fetchImpl, calls } = scripted(fixtures.device_code_200)
    const authorization = await requestDeviceCode({ publicUrl: ORIGIN, fetchImpl, clientName: 'Lab-Mac · MoRanCode Desktop' })
    expect(calls[0]?.url).toBe(`${ORIGIN}/api/cli/device/code`)
    expect(calls[0]?.init?.method).toBe('POST')
    expect(bodyOf(calls[0]?.init)).toEqual({ client_name: 'Lab-Mac · MoRanCode Desktop' })
    expect(authorization).toEqual({
      device_code: fixtures.device_code_200.body.device_code,
      user_code: 'SQ6T-8QGK',
      verification_uri: 'http://localhost:5031/cli/connect',
      verification_uri_complete: 'http://localhost:5031/cli/connect?code=SQ6T-8QGK',
      expires_in: 900,
      interval: 5,
    })
  })

  it('builds the complete link and defaults the interval and lifetime when the server omits them', async () => {
    const { fetchImpl } = scripted({ status: 200, body: { device_code: 'd', user_code: 'AB CD', verification_uri: `${ORIGIN}/cli/connect` } })
    const authorization = await requestDeviceCode({ publicUrl: ORIGIN, fetchImpl })
    expect(authorization.verification_uri_complete).toBe(`${ORIGIN}/cli/connect?code=AB%20CD`)
    expect(authorization.interval).toBe(5)
    expect(authorization.expires_in).toBe(900)
  })

  it.each([
    [429, 'rate_limited'],
    [410, 'endpoint_retired'],
    [500, 'server'],
  ] as const)('maps HTTP %i to %s', async (status, code) => {
    const { fetchImpl } = scripted({ status, body: {} })
    await expect(requestDeviceCode({ publicUrl: ORIGIN, fetchImpl })).rejects.toMatchObject({ code })
  })

  it('reports an unreachable server as a network failure', async () => {
    const { fetchImpl } = scripted(new TypeError('fetch failed'))
    await expect(requestDeviceCode({ publicUrl: ORIGIN, fetchImpl })).rejects.toMatchObject({ code: 'network' })
  })

  it('names this computer after its host name, within 100 characters', () => {
    expect(defaultClientName('Lab-Mac')).toBe('Lab-Mac · MoRanCode Desktop')
    expect(defaultClientName('  ')).toBe('unknown-host · MoRanCode Desktop')
    expect(defaultClientName('x'.repeat(200))).toHaveLength(100)
  })
})

describe('pollDeviceToken', () => {
  it('keeps waiting while authorization is pending and returns the token once approved', async () => {
    const clock = fakeClock()
    const { fetchImpl, calls } = scripted(
      fixtures.device_token_400_authorization_pending,
      fixtures.device_token_400_authorization_pending,
      fixtures.device_token_200,
    )
    const token = await pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'dvc_x', intervalSeconds: 5, ...clock })
    expect(token).toEqual({ access_token: FIXTURE_TOKEN, token_type: 'bearer', moran: { username: 'e2e_student1', role: 'student', name: null } })
    expect(clock.waits).toEqual([5000, 5000, 5000])
    expect(calls.map(call => bodyOf(call.init))).toEqual([{ device_code: 'dvc_x' }, { device_code: 'dvc_x' }, { device_code: 'dvc_x' }])
  })

  it('adds five seconds to the interval on slow_down, 429 and 5xx', async () => {
    const clock = fakeClock()
    const { fetchImpl } = scripted(
      fixtures.device_token_400_slow_down,
      { status: 429, body: {} },
      { status: 503, body: {} },
      fixtures.device_token_200,
    )
    await pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', intervalSeconds: 5, ...clock })
    expect(clock.waits).toEqual([5000, 10_000, 15_000, 20_000])
  })

  it('doubles the interval after a connection error', async () => {
    const clock = fakeClock()
    const { fetchImpl } = scripted(new TypeError('offline'), fixtures.device_token_200)
    await pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', intervalSeconds: 5, ...clock })
    expect(clock.waits).toEqual([5000, 10_000])
  })

  it('stops with expired_token when the code lifetime passes without approval', async () => {
    const clock = fakeClock()
    const pending = fixtures.device_token_400_authorization_pending
    const { fetchImpl } = scripted(pending, pending, pending)
    await expect(pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', intervalSeconds: 5, expiresInSeconds: 15, ...clock }))
      .rejects.toMatchObject({ code: 'expired_token' })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['device_token_400_access_denied', 'access_denied'],
    ['device_token_400_expired_token', 'expired_token'],
    ['device_token_400_invalid_grant', 'invalid_grant'],
  ] as const)('stops on %s', async (fixture, code) => {
    const { fetchImpl } = scripted(fixtures[fixture])
    await expect(pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', ...fakeClock() })).rejects.toMatchObject({ code })
  })

  it('stops on an unknown 4xx error code', async () => {
    const { fetchImpl } = scripted({ status: 400, body: { error: 'unsupported_grant_type' } })
    await expect(pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', ...fakeClock() })).rejects.toMatchObject({ code: 'server' })
  })

  it('reports cancellation when the signal aborts', async () => {
    const controller = new AbortController()
    controller.abort()
    const { fetchImpl } = scripted()
    await expect(pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', signal: controller.signal, ...fakeClock() }))
      .rejects.toBeInstanceOf(MoranDeviceFlowError)
    await expect(pollDeviceToken({ publicUrl: ORIGIN, fetchImpl, deviceCode: 'd', signal: controller.signal, ...fakeClock() }))
      .rejects.toMatchObject({ code: 'cancelled' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('fetchMoranSession', () => {
  it('sends the bearer token and reads the user, role and school', async () => {
    const { fetchImpl, calls } = scripted(fixtures.session_200)
    const session = await fetchMoranSession({ publicUrl: ORIGIN, fetchImpl, token: FIXTURE_TOKEN })
    expect(calls[0]?.url).toBe(`${ORIGIN}/api/cli/session`)
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe(`Bearer ${FIXTURE_TOKEN}`)
    expect(session).toEqual({ user: { id: 'dc7cf79f-796f-481e-92f1-2b72b7e8a104', username: 'e2e_student2', role: 'student' }, organization: null })
  })

  it('reads a teacher with a school', async () => {
    const { fetchImpl } = scripted({ status: 200, body: { ...fixtures.session_200.body,
      user: { id: 7, username: 'e2e_teacher1', role: 'teacher' }, organization: { name: '모란중학교' } } })
    expect(await fetchMoranSession({ publicUrl: ORIGIN, fetchImpl, token: 't' }))
      .toEqual({ user: { id: '7', username: 'e2e_teacher1', role: 'teacher' }, organization: { name: '모란중학교' } })
  })

  it('treats an unknown role as a student', async () => {
    const { fetchImpl } = scripted({ status: 200, body: { user: { id: 'x', username: 'u', role: 'admin' } } })
    expect((await fetchMoranSession({ publicUrl: ORIGIN, fetchImpl, token: 't' })).user.role).toBe('student')
  })

  it('maps 401 to invalid_grant and a paused class to classroom_inactive', async () => {
    await expect(fetchMoranSession({ publicUrl: ORIGIN, fetchImpl: scripted(fixtures.session_401).fetchImpl, token: 't' }))
      .rejects.toMatchObject({ code: 'invalid_grant', status: 401 })
    await expect(fetchMoranSession({ publicUrl: ORIGIN, fetchImpl: scripted({ status: 403, body: { error: 'classroom_inactive' } }).fetchImpl, token: 't' }))
      .rejects.toMatchObject({ code: 'classroom_inactive' })
  })

  it('rejects a response without a user', async () => {
    await expect(fetchMoranSession({ publicUrl: ORIGIN, fetchImpl: scripted({ status: 200, body: { aliases: [] } }).fetchImpl, token: 't' }))
      .rejects.toMatchObject({ code: 'server' })
  })
})

describe('revokeMoranToken', () => {
  it('deletes the token it was called with and counts only 2xx as revoked', async () => {
    const ok = scripted(fixtures.tokens_self_200)
    expect(await revokeMoranToken({ publicUrl: ORIGIN, token: FIXTURE_TOKEN, fetchImpl: ok.fetchImpl })).toBe(true)
    expect(ok.calls[0]?.url).toBe(`${ORIGIN}/api/cli/tokens/self`)
    expect(ok.calls[0]?.init?.method).toBe('DELETE')
    expect(new Headers(ok.calls[0]?.init?.headers).get('authorization')).toBe(`Bearer ${FIXTURE_TOKEN}`)
    expect(await revokeMoranToken({ publicUrl: ORIGIN, token: 't', fetchImpl: scripted(fixtures.tokens_self_401_invalid_token).fetchImpl })).toBe(false)
  })

  it('never throws when the server cannot be reached', async () => {
    expect(await revokeMoranToken({ publicUrl: ORIGIN, token: 't', fetchImpl: scripted(new TypeError('offline')).fetchImpl })).toBe(false)
  })
})
