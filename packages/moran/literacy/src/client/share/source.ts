/**
 * 나눈 수업 목록 데이터: 범위(우리 학교 · 모두)마다 반 서비스 `listShares`를 한 쪽씩 읽어 잇는다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ClassShare, ShareAudience, ShareCursor, ShareId, ShareList, ShareQuery } from '@morancode/literacy/types'

/** 목록 스냅숏. */
export interface SharedSnapshot {
  /** 고른 범위. */
  readonly audience: ShareAudience
  /** 읽기 상태. */
  readonly kind: 'loading' | 'failed' | 'ready'
  /** 읽은 나눔, 최근 순. */
  readonly shares: readonly ClassShare[]
  /** 다음 쪽 커서. 끝이면 `null`. */
  readonly cursor: ShareCursor | null
  /** 다음 쪽을 읽는 중. */
  readonly more: boolean
}

/** 원천이 부르는 반 서비스 Remote. */
export interface SharedRemote {
  /**
   * 나눈 수업 한 쪽.
   * @param query - 범위 · 커서.
   * @returns 한 쪽.
   */
  listShares(query: ShareQuery): Promise<RemoteResult<ShareList>>
}

/** 나눈 수업 목록 원천. */
export interface SharedSource {
  /** 스냅숏. */
  readonly snapshot: SnapshotStore<SharedSnapshot>
  /**
   * 범위를 고르고 첫 쪽부터 다시 읽는다.
   * @param audience - 범위.
   * @returns 반영되거나 버려진 뒤 풀린다.
   */
  open(audience: ShareAudience): Promise<void>
  /** 다음 쪽을 읽어 잇는다. */
  more(): Promise<void>
  /**
   * 거둔 나눔을 목록에서 뺀다.
   * @param shareId - 나눔.
   */
  remove(shareId: ShareId): void
}

/**
 * 원천을 만든다. 처음은 '우리 학교'를 읽는 중이다(`open`을 불러야 읽는다).
 * @param remote - 반 서비스 Remote.
 * @returns 원천.
 */
export function createSharedSource(remote: SharedRemote): SharedSource {
  const snapshot = createSnapshotStore<SharedSnapshot>({ audience: 'school', kind: 'loading', shares: [], cursor: null, more: false }, { flush: 'sync' })
  let generation = 0
  return {
    snapshot,
    async open(audience) {
      const current = ++generation
      snapshot.set({ audience, kind: 'loading', shares: [], cursor: null, more: false })
      const result = await remote.listShares({ audience })
      if (current !== generation) return
      snapshot.set(result.ok
        ? { audience, kind: 'ready', shares: result.value.shares, cursor: result.value.cursor, more: false }
        : { audience, kind: 'failed', shares: [], cursor: null, more: false })
    },
    async more() {
      const now = snapshot.getSnapshot()
      if (now.cursor === null || now.more) return
      const current = generation
      snapshot.set({ ...now, more: true })
      const result = await remote.listShares({ audience: now.audience, cursor: now.cursor })
      if (current !== generation) return
      const latest = snapshot.getSnapshot()
      snapshot.set(result.ok
        ? { ...latest, shares: [...latest.shares, ...result.value.shares], cursor: result.value.cursor, more: false }
        : { ...latest, more: false })
    },
    remove(shareId) {
      const now = snapshot.getSnapshot()
      snapshot.set({ ...now, shares: now.shares.filter(share => share.id !== shareId) })
    },
  }
}
