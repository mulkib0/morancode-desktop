/**
 * 수업 루트 안의 수업 폴더를 찾아 읽는다. 루트 바로 아래 폴더 하나가 수업 하나이고, 폴더 이름이 `LessonId`다.
 * @module @morancode/literacy/lessons
 */

import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { LessonId } from './bundle/model.ts'
import { parseLesson } from './bundle/parse.ts'
import { readLessonFiles } from './bundle/read.ts'
import type { LessonDetail, LessonSummary } from './model.ts'
import type {} from './remote-errors.ts'

/**
 * 루트 바로 아래 수업 폴더를 모두 읽는다. 이름이 `.`으로 시작하는 폴더는 건너뛴다.
 * @param root - 수업 루트.
 * @returns 이름 순 목록. 루트가 아직 없으면 빈 목록.
 */
export async function listLessonSummaries(root: string): Promise<readonly LessonSummary[]> {
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error: unknown) {
    // 루트는 첫 수업을 만들 때 생긴다. 아직 없으면 수업이 없는 것이다.
    if (isMissing(error)) return []
    throw error
  }
  const folders = entries.filter(entry => entry.isDirectory() && !entry.name.startsWith('.')).map(entry => entry.name)
  const details = await Promise.all(folders.map(async name => await readLessonDetail(root, name)))
  return details.map(detail => detail.summary).sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * 수업 하나를 읽고 검증한다.
 * @param root - 수업 루트.
 * @param id - 수업 폴더 이름.
 * @returns 목록 줄 · 묶음 · 진단.
 * @throws `RemoteError` `literacy/lesson-id-invalid`(폴더 이름 한 토막이 아닐 때), `literacy/lesson-not-found`(폴더가 없을 때).
 */
export async function readLessonDetail(root: string, id: string): Promise<LessonDetail> {
  assertLessonId(id)
  let files
  try {
    files = await readLessonFiles(join(root, id))
  } catch (error: unknown) {
    if (isMissing(error)) throw new RemoteError('literacy/lesson-not-found', `no lesson folder "${id}"`, { lessonId: id }, { cause: error })
    throw error
  }
  const result = parseLesson(files)
  const errors = result.diagnostics.filter(item => item.severity === 'error').length
  const warnings = result.diagnostics.length - errors
  const manifest = result.bundle?.manifest
  const summary: LessonSummary = {
    id: brandString<LessonId>(id),
    name: manifest?.name ?? id,
    grade: manifest?.grade ?? null,
    subject: manifest?.subject ?? null,
    sessions: manifest?.sessions ?? null,
    version: manifest?.version ?? null,
    author: manifest?.author ?? null,
    domains: manifest?.domains ?? [],
    status: errors > 0 ? 'invalid' : warnings > 0 ? 'warnings' : 'ready',
    errors,
    warnings,
  }
  return { summary, bundle: result.bundle ?? null, diagnostics: result.diagnostics }
}

/**
 * 수업 id가 폴더 이름 한 토막인지 확인한다.
 * @param id - 수업 id.
 * @throws `RemoteError` `literacy/lesson-id-invalid`(빈 이름, 경로 구분자, `.`으로 시작).
 */
export function assertLessonId(id: string): void {
  if (id === '' || /[\\/]/.test(id) || id.startsWith('.')) {
    throw new RemoteError('literacy/lesson-id-invalid', `"${id}" is not a lesson folder name`, { lessonId: id })
  }
}

function isMissing(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}
