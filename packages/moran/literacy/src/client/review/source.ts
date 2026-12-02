/**
 * 검토 데이터: 선생님 배포와 그 제출(`literacyReview.reviewInbox`) 스냅숏과, 검토 화면이 보는 배포 · 보기 · 제출.
 * 허브 '검토할 것'과 검토 화면이 같은 스냅숏을 읽는다. 반 서비스가 없거나 읽지 못하면 허브는 그 구획을 빈 상태로 둔다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { DeploymentId, ReviewInbox, SubmissionId } from '@morancode/literacy/types'

/** 검토 데이터 스냅숏. */
export type ReviewInboxSnapshot =
  /** 읽기 전이거나 반 서비스를 쓸 수 없다. */
  | { readonly kind: 'none' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'ready'; readonly inbox: ReviewInbox }

/** 검토 화면의 보기. */
export type ReviewView = 'submissions' | 'reflection'

/** 검토 화면이 보는 것. */
export interface ReviewFocus {
  /** 배포. `null`이면 목록의 첫 배포. */
  readonly deploymentId: DeploymentId | null
  /** 보기. */
  readonly view: ReviewView
  /** 연 제출. `null`이면 첫 검토 전 제출. */
  readonly submissionId: SubmissionId | null
}

/** 원천이 부르는 Remote(`ctx.remote.literacyReview`). */
export interface ReviewInboxRemote {
  /** 배포와 그 제출. */
  reviewInbox(): Promise<RemoteResult<ReviewInbox>>
}

/** 검토 데이터 원천. */
export interface ReviewSource {
  /** 배포와 제출. */
  readonly inbox: SnapshotStore<ReviewInboxSnapshot>
  /** 검토 화면이 보는 것. */
  readonly focus: SnapshotStore<ReviewFocus>
  /**
   * 다시 읽는다. 앞선 읽기의 결과는 버린다.
   * @param quiet - `true`면 읽는 동안 지난 값을 그대로 둔다(돌려준 뒤 다시 읽기).
   * @returns 반영되거나 버려진 뒤 풀린다.
   */
  refresh(quiet?: boolean): Promise<void>
}

/**
 * 검토 데이터 원천을 만든다. 처음은 `none`이다.
 * @param remote - 검토 Remote. 아직 붙지 않았으면 `undefined`이고 그때 읽기는 `none`이 된다.
 * @param warn - 읽기 실패를 알린다.
 * @returns 원천.
 */
export function createReviewSource(remote: () => ReviewInboxRemote | undefined, warn: (code: string) => void): ReviewSource {
  const inbox = createSnapshotStore<ReviewInboxSnapshot>({ kind: 'none' }, { flush: 'sync' })
  const focus = createSnapshotStore<ReviewFocus>({ deploymentId: null, view: 'submissions', submissionId: null }, { flush: 'sync' })
  let generation = 0
  return {
    inbox,
    focus,
    async refresh(quiet = false) {
      const current = ++generation
      const review = remote()
      if (review === undefined) {
        inbox.set({ kind: 'none' })
        return
      }
      if (!quiet) inbox.set({ kind: 'loading' })
      const result = await review.reviewInbox()
      if (current !== generation) return
      if (!result.ok) warn(result.error.code)
      inbox.set(result.ok ? { kind: 'ready', inbox: result.value } : { kind: 'failed' })
    },
  }
}
