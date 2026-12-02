/**
 * Client 시험이 수업 고정물의 초안을 Host 정본 읽기(`readLessonDraft`)로 받는다. Client 컴파일러 얼굴은 Host 모듈을
 * 컴파일하지 않으므로 모듈 경로는 실행 때만 풀고, 값의 타입은 두 얼굴이 함께 읽는 `src/types.ts`에서 가져온다.
 */

import { resolve } from 'node:path'
import type { LessonDraft } from '../src/types.ts'

/** Host 초안 읽기 모듈(파일 경로: jsdom 환경의 `import.meta.url`은 `http:`다). */
const SAVE_MODULE = resolve(import.meta.dirname, '../src/authoring/save.ts')

/** `src/authoring/save.ts`에서 이 도우미가 쓰는 것. */
interface DraftReader {
  readLessonDraft(root: string, id: string): Promise<LessonDraft>
}

/**
 * 수업 폴더 하나를 Host와 같은 규칙으로 읽는다.
 * @param root - 수업 묶음 루트.
 * @param id - 수업 폴더 이름.
 * @returns 읽은 수업과 그 판.
 */
export async function readFixtureDraft(root: string, id: string): Promise<LessonDraft> {
  const loaded: unknown = await import(SAVE_MODULE)
  if (!isDraftReader(loaded)) throw new TypeError(`${SAVE_MODULE} does not export readLessonDraft`)
  return loaded.readLessonDraft(root, id)
}

function isDraftReader(value: unknown): value is DraftReader {
  return typeof value === 'object' && value !== null && 'readLessonDraft' in value && typeof value.readLessonDraft === 'function'
}
