/**
 * 환영 창 한 개가 쓰는 MoRan 기기 로그인 상태 기계.
 * 순서: 코드 요청 → 브라우저 열기 → 승인 폴링 → 세션 조회 → (학생이면 새 토큰을 끊고 거절) → 이전 토큰 끊기 → `credentials.json` 쓰기.
 * 렌더러에는 `WelcomeLoginView`만 보낸다. 토큰과 `device_code`는 이 모듈 밖으로 나가지 않는다.
 */

import { randomUUID } from 'node:crypto'
import type { SignInAttemptId } from '@deepseek-ai/dsh-deepseek-account/types'
import type { MoranLoginErrorCode, WelcomeLoginAttempt, WelcomeLoginView } from '../welcome-api.ts'
import { decideMoranStartup, type MoranActiveAccount } from './account.ts'
import { readMoranCredentials, writeMoranCredentials } from './credentials.ts'
import {
  MoranDeviceFlowError,
  fetchMoranSession,
  pollDeviceToken,
  requestDeviceCode,
  revokeMoranToken,
  type PollDeviceTokenOptions,
} from './device-flow.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** 바깥 세계와 닿는 곳. 테스트가 바꿔 끼운다. */
export interface MoranLoginControllerOptions {
  readonly publicUrl: string
  readonly credentialsPath: string
  readonly fetchImpl?: FetchLike
  /** 브라우저로 로그인 주소를 연다. 실패해도 대기 화면의 링크 복사로 이어 갈 수 있다. */
  openExternal(url: string): Promise<void>
  /** 로그인 주소를 클립보드에 쓴다. */
  writeClipboard(text: string): void | Promise<void>
  /** 상태가 바뀔 때마다 환영 창에 보낸다. */
  publish(view: WelcomeLoginView): void
  readonly now?: () => number
  readonly sleep?: PollDeviceTokenOptions['sleep']
  readonly clientName?: string
}

interface ActiveAttempt {
  view: WelcomeLoginAttempt
  readonly abort: AbortController
  link?: string
}

function errorCodeOf(error: unknown): MoranLoginErrorCode {
  if (!(error instanceof MoranDeviceFlowError)) return 'server'
  switch (error.code) {
    case 'access_denied': return 'access-denied'
    case 'classroom_inactive': return 'classroom-inactive'
    case 'rate_limited': return 'rate-limited'
    case 'endpoint_retired': return 'outdated'
    case 'network': return 'network'
    case 'expired_token':
    case 'invalid_grant':
    case 'server':
    case 'cancelled':
      return 'server'
  }
}

/** 한 번에 한 시도만 진행한다. 새로 시작하면 앞 시도를 취소한다. */
export class MoranLoginController {
  private attempt: ActiveAttempt | undefined
  private readonly options: MoranLoginControllerOptions
  private resolveSignedIn: (account: MoranActiveAccount) => void = () => {}
  /** 교사 계정 로그인이 `credentials.json`에 저장되면 풀린다. */
  readonly signedIn: Promise<MoranActiveAccount>

  /** @param options - 서버·파일·창과 닿는 함수. */
  constructor(options: MoranLoginControllerOptions) {
    this.options = options
    this.signedIn = new Promise((resolve) => { this.resolveSignedIn = resolve })
  }

  /** @returns 지금 상태. */
  view(): WelcomeLoginView {
    const attempt = this.attempt?.view ?? null
    return { status: attempt?.phase === 'succeeded' ? 'signed-in' : 'signed-out', attempt }
  }

  /** @returns 새 시도를 시작한 직후의 상태. 진행은 `publish`로 이어진다. */
  start(): Promise<WelcomeLoginView> {
    this.attempt?.abort.abort()
    const attempt: ActiveAttempt = {
      view: { id: randomUUID() as SignInAttemptId, phase: 'initializing' },
      abort: new AbortController(),
    }
    this.attempt = attempt
    void this.run(attempt)
    return Promise.resolve(this.view())
  }

  /**
   * @param id - 취소할 시도.
   * @returns 취소 뒤 상태. 저장 중이거나 끝난 시도는 그대로 둔다.
   */
  cancel(id: SignInAttemptId): Promise<WelcomeLoginView> {
    const attempt = this.attempt
    if (attempt?.view.id === id && !['committing', 'succeeded', 'cancelled', 'expired', 'failed'].includes(attempt.view.phase)) {
      attempt.abort.abort()
      this.update(attempt, { phase: 'cancelled' })
    }
    return Promise.resolve(this.view())
  }

  /**
   * @param id - 브라우저를 기다리는 시도.
   * @returns 로그인 주소를 클립보드에 쓴 뒤.
   */
  async copyLink(id: SignInAttemptId): Promise<void> {
    const attempt = this.attempt
    if (attempt?.view.id !== id || attempt.view.phase !== 'waiting-browser' || attempt.link === undefined) {
      throw new Error('moran login: sign-in link is unavailable')
    }
    await this.options.writeClipboard(attempt.link)
  }

  /** 창이 닫힐 때 진행 중인 시도를 멈춘다. */
  dispose(): void {
    this.attempt?.abort.abort()
  }

  private update(attempt: ActiveAttempt, next: Partial<Omit<WelcomeLoginAttempt, 'id'>>): void {
    attempt.view = { ...attempt.view, ...next }
    if (this.attempt === attempt) this.options.publish(this.view())
  }

  private async run(attempt: ActiveAttempt): Promise<void> {
    const { publicUrl, fetchImpl } = this.options
    const signal = attempt.abort.signal
    const now = this.options.now ?? Date.now
    let token: string | undefined
    let stored = false
    try {
      const authorization = await requestDeviceCode({
        publicUrl, signal,
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
        ...(this.options.clientName === undefined ? {} : { clientName: this.options.clientName }),
      })
      attempt.link = authorization.verification_uri_complete
      this.update(attempt, {
        phase: 'waiting-browser',
        userCode: authorization.user_code,
        verificationUrl: authorization.verification_uri_complete,
        expiresAt: now() + authorization.expires_in * 1000,
      })
      void this.options.openExternal(authorization.verification_uri_complete).catch((_error: unknown) => {
        // 브라우저가 열리지 않으면 대기 화면의 링크 복사로 이어 간다.
      })
      const response = await pollDeviceToken({
        publicUrl, signal,
        deviceCode: authorization.device_code,
        intervalSeconds: authorization.interval,
        expiresInSeconds: authorization.expires_in,
        now,
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
        ...(this.options.sleep === undefined ? {} : { sleep: this.options.sleep }),
      })
      token = response.access_token
      this.update(attempt, { phase: 'exchanging' })
      const session = await fetchMoranSession({ publicUrl, token, signal, ...(fetchImpl === undefined ? {} : { fetchImpl }) })
      const account = decideMoranStartup({
        version: 1, token, publicUrl,
        username: session.user.username,
        role: session.user.role,
        ...(response.moran?.name ? { name: response.moran.name } : {}),
        ...(session.organization === null ? {} : { organization: session.organization.name }),
        savedAt: '',
      })
      if (account.kind !== 'ready') {
        // 학생 계정은 새 토큰을 끊고 CLI가 쓰는 기존 credentials.json을 덮지 않는다. 끊은 뒤에 거절 화면을 보인다.
        await revokeMoranToken({ publicUrl, token, ...(fetchImpl === undefined ? {} : { fetchImpl }) })
        token = undefined
        this.update(attempt, { phase: 'failed', errorCode: 'role-denied' })
        return
      }
      if (signal.aborted) return
      this.update(attempt, { phase: 'committing' })
      const previous = readMoranCredentials(this.options.credentialsPath)
      if (previous !== undefined && previous.token !== token) {
        // CLI와 같이 덮이는 이전 토큰을 서버에서도 끊는다. 실패해도 새 로그인은 막지 않는다.
        await revokeMoranToken({ publicUrl: previous.publicUrl, token: previous.token, ...(fetchImpl === undefined ? {} : { fetchImpl }) })
      }
      try {
        writeMoranCredentials({
          token, publicUrl,
          username: account.account.info.username,
          role: account.account.info.role,
          ...(account.account.info.name === null ? {} : { name: account.account.info.name }),
          ...(account.account.info.organization === null ? {} : { organization: account.account.info.organization }),
        }, this.options.credentialsPath)
      } catch (error) {
        console.error('moran login: could not save credentials', error instanceof Error ? error.message : String(error))
        this.update(attempt, { phase: 'failed', errorCode: 'storage' })
        return
      }
      stored = true
      this.update(attempt, { phase: 'succeeded' })
      this.resolveSignedIn(account.account)
    } catch (error) {
      if (signal.aborted || (error instanceof MoranDeviceFlowError && error.code === 'cancelled')) {
        if (attempt.view.phase !== 'cancelled') this.update(attempt, { phase: 'cancelled' })
      } else if (error instanceof MoranDeviceFlowError && error.code === 'expired_token') {
        this.update(attempt, { phase: 'expired' })
      } else {
        console.error('moran login: sign-in failed', error instanceof Error ? error.message : String(error))
        this.update(attempt, { phase: 'failed', errorCode: errorCodeOf(error) })
      }
    } finally {
      if (token !== undefined && !stored) {
        // 저장하지 않은 토큰(학생, 취소, 세션 조회 실패)은 서버에 남기지 않는다.
        await revokeMoranToken({ publicUrl, token, ...(fetchImpl === undefined ? {} : { fetchImpl }) })
      }
    }
  }
}
