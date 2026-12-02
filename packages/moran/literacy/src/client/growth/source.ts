/**
 * 학생 허브의 성장 지도 · 선생님 피드백 원천: 반 서비스 Remote `literacyClassroom.mySubmissions`(`GET me/submissions`)를 읽어 둔다.
 * 다시 읽는 동안에는 앞 값을 그대로 보이고, 늦게 끝난 앞 호출의 결과는 버린다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { ClassSubmission } from '@morancode/literacy/types'

/** 원천이 부르는 Remote 메서드. `ctx.remote.literacyClassroom`이 이 꼴을 채운다. */
export interface GrowthRemote {
  /** 내 제출과 돌려받은 피드백. */
  mySubmissions(): Promise<RemoteResult<ClassSubmission[]>>
}

/** 내 제출. 읽기 전 · 반 서비스가 없음 · 읽지 못함이면 `null`. */
export type GrowthSnapshot = readonly ClassSubmission[] | null

/** 성장 원천. */
export interface GrowthSource {
  /** 슬롯 `hooks`에 넘기는 관찰 가능한 값. */
  readonly snapshot: HostObservable<GrowthSnapshot>
  /**
   * 읽을 Remote를 바꾼다. `null`이면 값을 비운다.
   * @param remote - 반 서비스 Remote. 내려갔으면 `null`.
   */
  setRemote(remote: GrowthRemote | null): void
  /**
   * 내 제출을 다시 읽는다. Remote가 없으면 아무것도 하지 않는다. 읽지 못하면 앞 값을 둔다.
   * @returns 이 읽기가 반영되거나 버려진 뒤 풀린다.
   */
  readonly refresh: () => Promise<void>
}

/**
 * 성장 원천을 만든다. 처음 값은 `null`이다.
 * @returns 원천.
 */
export function createGrowthSource(): GrowthSource {
  const store = createSnapshotStore<GrowthSnapshot>(null, { flush: 'sync' })
  let remote: GrowthRemote | null = null
  let generation = 0
  return {
    snapshot: store,
    setRemote(next) {
      remote = next
      generation += 1
      if (next === null) store.set(null)
    },
    refresh: async () => {
      if (remote === null) return
      const current = ++generation
      const result = await remote.mySubmissions()
      if (current !== generation || !result.ok) return
      store.set(result.value)
    },
  }
}
