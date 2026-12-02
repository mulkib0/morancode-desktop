/**
 * 오른쪽 판의 수업 편집이 고친 묶음을 수업 파일로 다시 쓴다. 판은 읽은 판(`revision`)과 함께 보내고,
 * 그 사이 에이전트나 다른 편집기가 파일을 고쳤으면 쓰지 않고 `literacy/lesson-changed`로 거절해 판이 새로 읽게 한다.
 * @module @morancode/literacy/authoring/save
 */

import { createHash } from 'node:crypto'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { LessonBundle, LessonFiles } from '../bundle/model.ts'
import { parseLesson } from '../bundle/parse.ts'
import { readLessonFiles } from '../bundle/read.ts'
import { activityFileName, serializeLesson } from '../bundle/serialize.ts'
import { readLessonDetail } from '../lessons.ts'
import type { LessonDraft } from './model.ts'
import type {} from '../remote-errors.ts'

/**
 * 글 파일들의 판을 셈한다. 경로 순으로 경로와 글을 모두 해시한다.
 * @param files - 수업 폴더 파일.
 * @returns SHA-256 hex.
 */
export function lessonRevision(files: LessonFiles): string {
  const hash = createHash('sha256')
  for (const path of [...files.texts.keys()].sort()) hash.update(`${path}\0${files.texts.get(path) as string}\0`)
  return hash.digest('hex')
}

/**
 * 편집할 수업을 판과 함께 읽는다.
 * @param root - 선생님 수업 묶음 루트.
 * @param id - 수업 폴더 이름.
 * @returns 수업과 판.
 * @throws `readLessonDetail`과 같은 `RemoteError`.
 */
export async function readLessonDraft(root: string, id: string): Promise<LessonDraft> {
  const detail = await readLessonDetail(root, id)
  return { detail, revision: lessonRevision(await readLessonFiles(join(root, id))) }
}

/**
 * 고친 묶음을 수업 파일로 쓴다. 활동 파일 이름은 받은 `file`을 믿지 않고 순서와 이름으로 다시 만들며,
 * 묶음에 없는 옛 활동 파일은 지운다. 바뀌지 않은 파일은 다시 쓰지 않는다.
 * @param root - 선생님 수업 묶음 루트.
 * @param id - 수업 폴더 이름.
 * @param bundle - 고친 묶음(Remote로 받은 값).
 * @param revision - 판이 읽은 판.
 * @returns 쓴 뒤 새로 읽은 수업과 판.
 * @throws `RemoteError` `literacy/lesson-changed`(판이 낡았을 때), `literacy/lesson-invalid`(오류 진단이 생길 때), 그리고 `readLessonDetail`의 오류.
 */
export async function saveLessonDraft(root: string, id: string, bundle: LessonBundle, revision: string): Promise<LessonDraft> {
  const before = await readLessonDraft(root, id)
  if (before.revision !== revision) throw new RemoteError('literacy/lesson-changed', `lesson "${id}" changed since it was read`, { lessonId: id })
  const dir = join(root, id)
  const current = await readLessonFiles(dir)
  const activities = bundle.activities.map((activity, index) => ({
    ...activity,
    order: index + 1,
    file: activityFileName(index + 1, activity.name),
  }))
  let texts: ReadonlyMap<string, string>
  try {
    texts = serializeLesson({ ...bundle, activities })
  } catch (error: unknown) {
    throw new RemoteError('literacy/lesson-invalid', `lesson "${id}" cannot be written: ${String(error)}`, { lessonId: id, diagnostics: [] }, { cause: error })
  }
  const errors = parseLesson({ texts, others: current.others }).diagnostics.filter(item => item.severity === 'error')
  if (errors.length > 0) throw new RemoteError('literacy/lesson-invalid', `lesson "${id}" would have ${String(errors.length)} error(s)`, { lessonId: id, diagnostics: errors })
  await mkdir(join(dir, 'activities'), { recursive: true })
  for (const [file, text] of texts) {
    if (current.texts.get(file) !== text) await writeFile(join(dir, file), text)
  }
  const stale = (await readdir(join(dir, 'activities'))).map(name => `activities/${name}`).filter(file => file.endsWith('.md') && !texts.has(file))
  for (const file of stale) await rm(join(dir, file))
  return await readLessonDraft(root, id)
}
