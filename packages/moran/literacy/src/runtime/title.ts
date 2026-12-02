/**
 * 수업 대화 제목. 대화를 열 때 `lesson.yml`에서 정하고 세션 제목 서비스에 명시 제목으로 고정한다.
 * 고정한 제목은 자동 제목 생성을 막으므로, 학생이 쓴 말이 제목 생성 모델 요청에 실리지 않는다.
 * 시험 대화는 Client가 화면 언어로 넘긴 제목(시안 '학생으로 시험')을 쓴다.
 * @module @morancode/literacy/runtime/title
 */

import type { LessonManifest } from '../bundle/model.ts'
import type { LessonSessionMode } from './model.ts'

/**
 * 수업 대화 제목을 만든다: `{n}차시 · {차시 이름}`. 차시 이름은 `parts[n - 1]`이고, 없으면 수업 이름이다.
 * 차시가 하나뿐인 수업은 차시 번호를 붙이지 않는다.
 * @param manifest - 수업 `lesson.yml`.
 * @param period - 차시 번호(1부터). `manifest.sessions`보다 크면 마지막 차시로 본다.
 * @returns 대화 제목.
 */
export function lessonTitleOf(manifest: LessonManifest, period: number): string {
  const n = Math.min(Math.max(period, 1), manifest.sessions)
  const name = manifest.parts?.[n - 1] ?? manifest.name
  return manifest.sessions === 1 ? name : `${String(n)}차시 · ${name}`
}

/** 시험 대화 제목의 최대 길이(UTF-16 코드 단위). */
export const TEST_TITLE_MAX = 120

/**
 * 요청 제목을 검사한다.
 * @param mode - 대화 방식.
 * @param title - 요청 제목.
 * @returns 앞뒤 공백을 뺀 제목(없으면 `undefined`), 또는 문제 목록.
 */
export function testTitleOf(
  mode: LessonSessionMode, title: string | undefined,
): { readonly title: string | undefined } | { readonly issues: readonly string[] } {
  if (title === undefined) return { title: undefined }
  if (mode !== 'test') return { issues: ['title: only a test session takes a title'] }
  const trimmed = title.trim()
  if (trimmed === '') return { issues: ['title: empty'] }
  if (trimmed.length > TEST_TITLE_MAX) return { issues: [`title: longer than ${String(TEST_TITLE_MAX)} characters`] }
  return { title: trimmed }
}
