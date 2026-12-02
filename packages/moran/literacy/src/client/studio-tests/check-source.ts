/**
 * 수업 하나의 점검 상태: 마지막 점검 결과와 배포 잠금(Remote `literacyCheck/readCheck`), 점검을 돌리는 중인지.
 * 스튜디오 '점검' 탭 본문과 아래 줄이 같은 값을 본다. 수업 파일이 바뀌면(판의 `revision`) 다시 읽어 잠금이 `stale`로 바뀐다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { CheckLessonRequest, FixToolUseRequest, LessonCheckStatus, LessonId } from '@morancode/literacy/types'

/** 원천이 부르는 Remote 메서드. `ctx.remote.literacyCheck`가 이 꼴을 채운다. */
export interface CheckRemote {
  /** 마지막 점검 결과와 잠금을 읽는다. */
  readCheck(lessonId: LessonId): Promise<RemoteResult<LessonCheckStatus>>
  /** 점검한다. */
  checkLesson(request: CheckLessonRequest): Promise<RemoteResult<LessonCheckStatus>>
  /** 점검의 고침을 쓴다. */
  fixToolUse(request: FixToolUseRequest): Promise<RemoteResult<LessonCheckStatus>>
}

/** 점검 상태. */
export interface CheckView {
  /** 마지막으로 읽은 결과와 잠금. 처음 읽기 전이면 `null`. */
  readonly status: LessonCheckStatus | null
  /** 점검을 돌리는 중인지. */
  readonly running: boolean
  /** 마지막 읽기 · 점검 · 고침이 실패했으면 Remote 실패 코드. */
  readonly error: string | null
}

/** 수업 하나의 점검 원천. */
export interface CheckSource {
  /** 관찰할 상태. */
  readonly view: SnapshotStore<CheckView>
  /** 다시 읽는다. */
  refresh(): Promise<void>
  /** 정적 점검과 시험 문장 다시 묻기를 돌린다. 돌고 있으면 아무것도 하지 않는다. */
  run(): Promise<void>
  /**
   * 점검의 고침을 쓴다.
   * @param request - 활동 · 도구 · 고침(수업은 이 원천의 것).
   */
  fix(request: Omit<FixToolUseRequest, 'lessonId'>): Promise<void>
}

/**
 * 원천을 만든다. 처음 읽기는 부르는 쪽이 `refresh`로 한다.
 * @param remote - Remote 메서드.
 * @param lessonId - 수업 폴더 이름.
 * @returns 원천.
 */
export function createCheckSource(remote: CheckRemote, lessonId: LessonId): CheckSource {
  const view = createSnapshotStore<CheckView>({ status: null, running: false, error: null }, { flush: 'sync' })
  const settle = (result: RemoteResult<LessonCheckStatus>): void => {
    const current = view.getSnapshot()
    view.set(result.ok ? { ...current, status: result.value, error: null } : { ...current, error: result.error.code })
  }
  return {
    view,
    async refresh() { settle(await remote.readCheck(lessonId)) },
    async run() {
      if (view.getSnapshot().running) return
      view.set({ ...view.getSnapshot(), running: true })
      const result = await remote.checkLesson({ lessonId, dynamic: true })
      view.set({ ...view.getSnapshot(), running: false })
      settle(result)
    },
    async fix(request) { settle(await remote.fixToolUse({ ...request, lessonId })) },
  }
}

/**
 * 수업마다 원천을 하나씩 둔다.
 * @param remote - Remote 메서드.
 * @returns 수업 id로 원천을 꺼내는 함수.
 */
export function createCheckSources(remote: CheckRemote): (lessonId: LessonId) => CheckSource {
  const sources = new Map<LessonId, CheckSource>()
  return (lessonId) => {
    let source = sources.get(lessonId)
    if (source === undefined) {
      source = createCheckSource(remote, lessonId)
      sources.set(lessonId, source)
    }
    return source
  }
}
