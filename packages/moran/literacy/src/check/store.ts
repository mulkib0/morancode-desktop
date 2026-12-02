/**
 * 마지막 점검 결과를 `<수업 묶음 루트>/.checks/<수업 id>.json`에 두고 읽는다. 점 폴더라 수업 목록에 나오지 않고,
 * 수업 폴더 밖이라 수업 digest에도 들지 않는다. 배포 잠금 상태는 이 결과와 지금 digest로 정한다.
 * @module @morancode/literacy/check/store
 */

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { z } from 'zod'
import type { LessonId } from '../bundle/model.ts'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CheckItem, CheckLock, LessonCheckReport, TestVerdict } from './model.ts'

/** 점검 결과 폴더 이름. */
export const CHECKS_DIR = '.checks'

// 저장한 결과는 이 서비스가 쓴 것이다. 읽을 때는 잠금 판단에 쓰는 칸만 확인한다.
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const storedSchema = z.object({
  lessonId: z.string().transform(value => brandString<LessonId>(value)),
  digest: z.string(),
  checkedAt: z.number(),
  dynamic: z.boolean(),
  items: z.array(z.custom<CheckItem>(value => isRecord(value) && ['ok', 'warn', 'info'].includes(value.kind as string) && typeof value.code === 'string')),
  warnings: z.number().int().nonnegative(),
  tests: z.array(z.custom<TestVerdict>(value => isRecord(value) && typeof value.test === 'number')),
})

/**
 * 점검이 본 수업 내용의 digest. 이름이 `.`으로 시작하지 않는 파일마다 `<경로>\0<sha256>`을 경로 순으로 이어 sha256을 낸다.
 * `lesson.yml`의 `version:` 줄은 빼고 센다: 배포가 버전 이름만 찍어도 점검이 낡지 않는다.
 * @param dir - 수업 폴더.
 * @returns sha256 소문자 hex.
 * @throws 폴더를 읽을 수 없을 때 `readdir`의 오류.
 */
export async function checkDigest(dir: string): Promise<string> {
  const lines: string[] = []
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    const path = relative(dir, join(entry.parentPath, entry.name)).split(/[\\/]/u)
    if (!entry.isFile() || path.some(segment => segment.startsWith('.'))) continue
    let bytes: Buffer | string = await readFile(join(entry.parentPath, entry.name))
    if (path.join('/') === 'lesson.yml') bytes = bytes.toString('utf8').replace(/^version:.*$/mu, 'version:')
    lines.push(`${path.join('/')}\0${createHash('sha256').update(bytes).digest('hex')}`)
  }
  return createHash('sha256').update(lines.sort().join('\n')).digest('hex')
}

/**
 * 점검 결과 파일 경로.
 * @param root - 수업 묶음 루트.
 * @param id - 수업 폴더 이름.
 * @returns 절대 경로.
 */
export function reportPath(root: string, id: LessonId): string {
  return join(root, CHECKS_DIR, `${id}.json`)
}

/**
 * 마지막 점검 결과를 읽는다.
 * @param root - 수업 묶음 루트.
 * @param id - 수업 폴더 이름.
 * @returns 결과. 없거나 읽지 못하면 `null`(점검하지 않은 것으로 본다).
 */
export async function readReport(root: string, id: LessonId): Promise<LessonCheckReport | null> {
  let text: string
  try {
    text = await readFile(reportPath(root, id), 'utf8')
  } catch {
    // 파일이 없으면 아직 점검하지 않은 수업이다.
    return null
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    // 깨진 결과는 점검하지 않은 것과 같다. 다음 점검이 덮어쓴다.
    return null
  }
  const parsed = storedSchema.safeParse(raw)
  return parsed.success && parsed.data.lessonId === id ? parsed.data : null
}

/**
 * 점검 결과를 쓴다. 임시 파일에 쓴 뒤 이름을 바꿔 반쯤 쓴 파일을 남기지 않는다.
 * @param root - 수업 묶음 루트.
 * @param report - 결과.
 */
export async function writeReport(root: string, report: LessonCheckReport): Promise<void> {
  const path = reportPath(root, report.lessonId)
  await mkdir(join(root, CHECKS_DIR), { recursive: true })
  await writeFile(`${path}.tmp`, `${JSON.stringify(report, null, 2)}\n`)
  await rename(`${path}.tmp`, path)
}

/**
 * 배포 잠금 상태를 정한다.
 * @param id - 수업 폴더 이름.
 * @param report - 마지막 점검 결과.
 * @param digest - 지금 수업 파일의 digest.
 * @returns 잠금.
 */
export function checkLockOf(id: LessonId, report: LessonCheckReport | null, digest: string): CheckLock {
  if (report === null) return { lessonId: id, state: 'unchecked', warnings: 0, digest, checkedAt: null }
  const base = { lessonId: id, warnings: report.warnings, digest, checkedAt: report.checkedAt }
  if (report.digest !== digest) return { ...base, state: 'stale' }
  if (report.warnings > 0) return { ...base, state: 'warnings' }
  if (report.items.some(item => item.code === 'tests-skipped')) return { ...base, state: 'tests-pending' }
  return { ...base, state: 'ready' }
}
