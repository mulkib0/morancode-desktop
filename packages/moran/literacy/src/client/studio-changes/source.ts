/**
 * 스튜디오 '바뀐 점' 탭 데이터: 수업 폴더마다 바뀐 점(`literacyReview.lessonChanges`), 적고 있는 '바뀐 점' 글, 다시 배포 진행 상태.
 * 탭 본문과 아래 줄이 같은 원천을 본다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { LessonChanges, LessonId, RedeployRequest, RedeployResult } from '@morancode/literacy/types'

/** 탭이 부르는 Remote(`ctx.remote.literacyReview`). */
export interface ChangesRemote {
  /**
   * 바뀐 점.
   * @param lessonId - 수업 폴더.
   * @returns 바뀐 점.
   */
  lessonChanges(lessonId: LessonId): Promise<RemoteResult<LessonChanges>>
  /**
   * 고쳐서 다시 배포.
   * @param request - 수업 폴더와 바뀐 점.
   * @returns 새 버전과 옮긴 배포.
   */
  redeployLesson(request: RedeployRequest): Promise<RemoteResult<RedeployResult>>
}

/** 탭 상태. */
export interface ChangesState {
  /** 읽은 바뀐 점. */
  readonly load: { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly changes: LessonChanges }
  /** 적고 있는 '바뀐 점' 글. */
  readonly text: string
  /** 다시 배포 중. */
  readonly busy: boolean
  /** 마지막 다시 배포의 결과: 배포한 버전 이름 · 실패 코드. */
  readonly outcome: { readonly kind: 'deployed'; readonly version: string } | { readonly kind: 'failed'; readonly code: string } | null
}

/** 수업 하나의 원천. */
export interface ChangesSource {
  /** 상태. */
  readonly state: SnapshotStore<ChangesState>
  /** 바뀐 점을 다시 읽는다. 앞선 읽기의 결과는 버린다. */
  refresh(): Promise<void>
  /**
   * '바뀐 점' 글을 바꾼다.
   * @param text - 글.
   */
  setText(text: string): void
  /** 다시 배포한다. 되면 글을 비우고 다시 읽는다. */
  redeploy(): Promise<void>
}

/**
 * 수업 폴더마다 원천을 하나씩 만들어 돌려주는 함수를 만든다.
 * @param remote - 검토 Remote.
 * @param deployed - 다시 배포한 뒤 부른다(허브 다시 읽기).
 * @returns 수업 폴더 → 원천.
 */
export function createChangesSources(remote: ChangesRemote, deployed: () => void): (lessonId: LessonId) => ChangesSource {
  const sources = new Map<LessonId, ChangesSource>()
  return (lessonId) => {
    const known = sources.get(lessonId)
    if (known !== undefined) return known
    const state = createSnapshotStore<ChangesState>({ load: { kind: 'loading' }, text: '', busy: false, outcome: null }, { flush: 'sync' })
    let generation = 0
    const source: ChangesSource = {
      state,
      async refresh() {
        const current = ++generation
        const result = await remote.lessonChanges(lessonId)
        if (current !== generation) return
        state.set({ ...state.getSnapshot(), load: result.ok ? { kind: 'ready', changes: result.value } : { kind: 'failed' } })
      },
      setText(text) { state.set({ ...state.getSnapshot(), text }) },
      async redeploy() {
        state.set({ ...state.getSnapshot(), busy: true, outcome: null })
        const result = await remote.redeployLesson({ lessonId, changes: state.getSnapshot().text })
        if (!result.ok) {
          state.set({ ...state.getSnapshot(), busy: false, outcome: { kind: 'failed', code: result.error.code } })
          return
        }
        state.set({ ...state.getSnapshot(), busy: false, text: '', outcome: { kind: 'deployed', version: result.value.version.label } })
        deployed()
        await source.refresh()
      },
    }
    sources.set(lessonId, source)
    return source
  }
}
