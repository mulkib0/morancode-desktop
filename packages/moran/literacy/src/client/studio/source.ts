/**
 * 수업 하나의 편집 상태. 판이 열린 동안 Host의 수업 폴더를 감시해 에이전트가 고친 파일을 새로 읽고,
 * 판에서 고친 값은 잠시 모아 Remote `literacyAuthoring/saveDraft`로 파일에 쓴다.
 * 판이 읽은 뒤 파일이 바뀌어 저장이 거절되면(`literacy/lesson-changed`) 새로 읽는다. 그때 고치던 값은 버린다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { LessonBundle, LessonDiagnostic, LessonDraft, LessonId, LessonWatchFrame } from '@morancode/literacy/types'
import { changedRules, withoutEmptyRules } from './edit.ts'

/** 원천이 부르는 Remote 메서드. `ctx.remote.literacyAuthoring`가 이 꼴을 채운다. */
export interface StudioRemote {
  /** 수업과 판을 읽는다. */
  readDraft(id: LessonId): Promise<RemoteResult<LessonDraft>>
  /** 고친 묶음을 쓴다. */
  saveDraft(id: LessonId, bundle: LessonBundle, revision: string): Promise<RemoteResult<LessonDraft>>
  /** 수업 폴더 변경을 알린다. */
  watchDraft(id: LessonId, signal?: AbortSignal): AsyncIterable<LessonWatchFrame> & { dispose(): void }
}

/** 저장 상태. */
export type StudioSave =
  /** 파일과 같다. `at`은 마지막으로 쓴 때(이 판에서 쓴 적이 없으면 `null`). */
  | { readonly kind: 'saved'; readonly at: number | null }
  /** 고친 값을 쓰려고 기다리거나 쓰는 중이다. */
  | { readonly kind: 'saving' }
  /** 쓰면 오류가 생겨 쓰지 않았다. */
  | { readonly kind: 'invalid'; readonly diagnostics: readonly LessonDiagnostic[] }
  /** 쓰지 못했다. `code`는 Remote 실패 코드. */
  | { readonly kind: 'failed'; readonly code: string }

/** 편집 스냅숏. */
export type StudioSnapshot =
  /** 첫 읽기를 기다린다. */
  | { readonly kind: 'loading' }
  /** 읽지 못했다. */
  | { readonly kind: 'failed'; readonly code: string }
  /** 읽었다. `bundle`은 판이 보여 주는 값(고치는 중이면 파일보다 앞선다)이고, 묶음에 오류가 있으면 `null`이다. */
  | {
    readonly kind: 'ready'
    readonly draft: LessonDraft
    readonly bundle: LessonBundle | null
    readonly save: StudioSave
    /** 마지막으로 새로 읽을 때 판 밖에서 바뀐 지침 줄. */
    readonly agentRules: readonly number[]
  }

/** 수업 하나의 편집 원천. */
export interface StudioSource {
  /** 관찰할 스냅숏. */
  readonly snapshot: SnapshotStore<StudioSnapshot>
  /**
   * 판에서 고친 값을 받는다. 잠시 뒤 파일에 쓴다.
   * @param bundle - 고친 묶음.
   */
  edit(bundle: LessonBundle): void
  /** 다시 읽는다. */
  reload(): Promise<void>
  /** 감시와 기다리는 저장을 멈춘다. 기다리던 저장은 바로 쓴다. */
  dispose(): Promise<void>
}

/** 원천의 시간 설정. */
export interface StudioTiming {
  /** 마지막으로 고친 뒤 쓰기까지 기다리는 시간(ms). */
  readonly saveDelay: number
  /** 파일 변경 알림을 모으는 시간(ms). */
  readonly reloadDelay: number
  /** 지금 시각(ms). */
  readonly now: () => number
}

/**
 * 원천을 만들고 첫 읽기와 감시를 시작한다.
 * @param remote - Remote 메서드.
 * @param id - 수업 폴더 이름.
 * @param timing - 시간 설정.
 * @returns 원천.
 */
export function createStudioSource(remote: StudioRemote, id: LessonId, timing: StudioTiming): StudioSource {
  const store = createSnapshotStore<StudioSnapshot>({ kind: 'loading' }, { flush: 'sync' })
  let pending: LessonBundle | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let reloadTimer: ReturnType<typeof setTimeout> | undefined
  let writing: Promise<void> = Promise.resolve()
  let disposed = false
  let readGeneration = 0
  // 파일에 쓴 마지막 판. 이어지는 저장은 앞 저장이 끝난 뒤 이 값을 보낸다.
  let revision = ''

  const queuedEdit = (): LessonBundle | undefined => pending
  const ready = (): Extract<StudioSnapshot, { kind: 'ready' }> | undefined => {
    const current = store.getSnapshot()
    return current.kind === 'ready' ? current : undefined
  }

  const reload = async (): Promise<void> => {
    const generation = ++readGeneration
    const result = await remote.readDraft(id)
    if (disposed || generation !== readGeneration || pending !== undefined) return
    if (!result.ok) {
      store.set({ kind: 'failed', code: result.error.code })
      return
    }
    const before = ready()
    if (before?.draft.revision === result.value.revision) return
    const rules = result.value.detail.bundle?.agents.rules ?? []
    revision = result.value.revision
    store.set({
      kind: 'ready',
      draft: result.value,
      bundle: result.value.detail.bundle,
      save: before?.save.kind === 'saved' ? before.save : { kind: 'saved', at: null },
      agentRules: before === undefined ? [] : changedRules(before.draft.detail.bundle?.agents.rules ?? [], rules),
    })
  }

  const write = async (): Promise<void> => {
    const bundle = pending
    if (bundle === undefined) return
    pending = undefined
    const result = await remote.saveDraft(id, withoutEmptyRules(bundle), revision)
    const now = ready()
    if (disposed || now === undefined) return
    // 쓰는 동안 판에서 더 고쳤으면 그 값을 계속 보여 주고, 기다리는 저장이 이어서 쓴다.
    const queued = queuedEdit()
    if (result.ok) {
      revision = result.value.revision
      store.set({
        ...now,
        draft: result.value,
        bundle: queued ?? result.value.detail.bundle,
        save: queued === undefined ? { kind: 'saved', at: timing.now() } : { kind: 'saving' },
        agentRules: [],
      })
    } else if (result.error.code === 'literacy/lesson-changed') {
      pending = undefined
      store.set({ ...now, draft: { ...now.draft, revision: '' } })
      await reload()
    } else if (result.error.code === 'literacy/lesson-invalid') {
      const { diagnostics } = result.error.details as { readonly diagnostics: readonly LessonDiagnostic[] }
      store.set({ ...now, save: { kind: 'invalid', diagnostics } })
    } else {
      store.set({ ...now, save: { kind: 'failed', code: result.error.code } })
    }
  }

  const flush = (): Promise<void> => {
    clearTimeout(saveTimer)
    saveTimer = undefined
    writing = writing.then(write)
    return writing
  }

  const watcher = new AbortController()
  const stream = remote.watchDraft(id, watcher.signal)
  const follow = async (): Promise<void> => {
    try {
      for await (const frame of stream) {
        if (frame.kind === 'ready') continue
        clearTimeout(reloadTimer)
        reloadTimer = setTimeout(() => { void reload() }, timing.reloadDelay)
      }
    } catch {
      // 감시가 끊기면 판은 마지막으로 읽은 값을 보여 준다. 판을 다시 열면 감시도 다시 연다.
    }
  }
  void follow()
  void reload()

  return {
    snapshot: store,
    edit(bundle) {
      const current = ready()
      if (current === undefined || disposed) return
      pending = bundle
      store.set({ ...current, bundle, save: { kind: 'saving' } })
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => { void flush() }, timing.saveDelay)
    },
    reload,
    async dispose() {
      clearTimeout(reloadTimer)
      watcher.abort()
      stream.dispose()
      if (saveTimer !== undefined) await flush()
      disposed = true
    },
  }
}
