/**
 * 허브가 읽는 Host 값(계정과 수업 목록)의 스냅숏 원천. Remote `literacy`를 한 번에 두 번 불러 한 스냅숏으로 묶는다.
 * 다시 읽는 동안에는 앞 스냅숏을 그대로 보여 주고, 늦게 끝난 앞 호출의 결과는 버린다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { LessonListing, LiteracyAccount, LiteracyRole } from '@morancode/literacy/types'

/** 허브 스냅숏. */
export type HubSnapshot =
  /** 첫 읽기를 기다린다. */
  | { readonly kind: 'loading' }
  /** 읽지 못했다. `code`는 Remote 실패 코드. */
  | { readonly kind: 'failed'; readonly code: string }
  /** 계정과 그 역할의 수업 목록. */
  | { readonly kind: 'ready'; readonly account: LiteracyAccount; readonly listing: LessonListing }

/** 원천이 부르는 Remote 메서드. `ctx.remote.literacy`가 이 꼴을 채운다. */
export interface HubRemote {
  /** 계정 역할과 학교. */
  account(): Promise<RemoteResult<LiteracyAccount>>
  /** 역할에 맞는 수업 목록. */
  listLessons(): Promise<RemoteResult<LessonListing>>
}

/** 허브 스냅숏 원천. */
export interface HubSource {
  /** 슬롯 `hooks`에 넘기는 관찰 가능한 스냅숏. */
  readonly snapshot: HostObservable<HubSnapshot>
  /**
   * 계정과 수업 목록을 다시 읽는다.
   * @returns 이 읽기가 스냅숏에 반영되거나 더 새 읽기에 밀려 버려진 뒤 풀린다.
   */
  refresh(): Promise<void>
}

/**
 * 허브 스냅숏 원천을 만든다. 처음 스냅숏은 `loading`이고, `refresh`를 불러야 읽는다.
 * @param remote - Remote `literacy` 메서드.
 * @returns 원천.
 */
export function createHubSource(remote: HubRemote): HubSource {
  const store = createSnapshotStore<HubSnapshot>({ kind: 'loading' }, { flush: 'sync' })
  let generation = 0
  return {
    snapshot: store,
    async refresh() {
      const current = ++generation
      const [account, listing] = await Promise.all([remote.account(), remote.listLessons()])
      if (current !== generation) return
      if (!account.ok) store.set({ kind: 'failed', code: account.error.code })
      else if (!listing.ok) store.set({ kind: 'failed', code: listing.error.code })
      else store.set({ kind: 'ready', account: account.value, listing: listing.value })
    },
  }
}

/**
 * 연수 코드 계정인지. 서버가 그 토큰의 리터러시 API를 거절하므로 반 데이터 · 검토 · 제출을 읽지 않고 화면은 한 줄 안내만 그린다.
 * @param snapshot - 허브 스냅숏.
 * @returns 읽은 계정이 연수 코드 계정이면 true.
 */
export function hubTraining(snapshot: HubSnapshot): boolean {
  return snapshot.kind === 'ready' && snapshot.account.training === true
}

/**
 * 스냅숏의 계정 역할. 반 데이터(반 배포 · 받은 수업)를 고를 때 쓴다.
 * @param snapshot - 허브 스냅숏.
 * @returns 역할. 읽기 전 · 실패 · 로그인 없는 실행이면 `null`.
 */
export function hubRole(snapshot: HubSnapshot): LiteracyRole | null {
  return snapshot.kind === 'ready' ? snapshot.account.role : null
}
