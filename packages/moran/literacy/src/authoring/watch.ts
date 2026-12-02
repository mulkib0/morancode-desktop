/**
 * 수업 폴더 하나를 감시해, 에이전트나 다른 편집기가 수업 파일을 고치면 알린다. 오른쪽 판이 이 알림을 받아 수업을 새로 읽는다.
 * 작업 공간 파일 감시(`dsh-api-workspace-files`의 `changes`)는 대상 하나만 깊이 0으로 보므로 `activities/` 아래 파일을 놓친다.
 * 그래서 이 모듈은 폴더 전체를 재귀로 감시한다.
 * @module @morancode/literacy/authoring/watch
 */

import { watch } from 'node:fs/promises'
import { join } from 'node:path'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { LessonWatchFrame } from './model.ts'

/**
 * 수업 폴더를 재귀로 감시한다. 이름이 `.`으로 시작하는 파일 · 폴더의 변경은 건너뛴다.
 * @param root - 선생님 수업 묶음 루트.
 * @param id - 수업 폴더 이름(`readLessonDetail`로 먼저 확인한 값).
 * @param signal - 멈춤 신호. 멈추면 흐름이 끝난다.
 * @returns `ready` 하나 뒤에 변경마다 `changed`.
 * @throws `RemoteError` `literacy/lesson-not-found` 폴더가 없을 때.
 */
export async function* watchLesson(root: string, id: string, signal: AbortSignal): AsyncIterable<LessonWatchFrame> {
  const events = watch(join(root, id), { recursive: true, signal })
  const iterator = events[Symbol.asyncIterator]()
  // 첫 next()가 감시를 연다. 폴더가 없으면 여기서 ENOENT가 난다.
  const first = iterator.next()
  // 실패는 아래 await가 받는다. 'ready'를 내보내는 동안 처리되지 않은 거절로 보이지 않게 한다.
  first.catch(() => undefined)
  yield { kind: 'ready' }
  try {
    for (let step = await first; step.done !== true; step = await iterator.next()) {
      const file = step.value.filename === null ? null : step.value.filename.replaceAll('\\', '/')
      if (file !== null && file.split('/').some(segment => segment.startsWith('.'))) continue
      yield { kind: 'changed', file }
    }
  } catch (error: unknown) {
    const code = (error as { code?: unknown; name?: unknown })
    if (code.name === 'AbortError') return
    if (code.code === 'ENOENT') throw new RemoteError('literacy/lesson-not-found', `no lesson folder "${id}"`, { lessonId: id }, { cause: error })
    throw error
  }
}
