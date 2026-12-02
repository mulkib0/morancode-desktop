/**
 * 수업 버전 파일 규칙(서버 계약 §3.1과 moran.school `lib/literacy/{config,validation}.ts`): 확장자로 글 · 자료를 가르고,
 * 경로 · 개수 · 크기 · `lesson.yml`을 올리기 전에 먼저 거른다. 내려받은 경로를 디스크에 쓰기 전에도 같은 경로 규칙으로 막는다.
 * @module @morancode/literacy/classroom/files
 */

import { createHash } from 'node:crypto'
import { LiteracyClassroomError } from './errors.ts'
import type { ClassroomLimits, VersionFile } from './model.ts'

/** 글로 올리는 확장자. */
export const TEXT_EXTENSIONS: readonly string[] = ['.yml', '.yaml', '.md', '.txt', '.json']

/** 자료 확장자 → 올릴 때 서명하는 Content-Type. 서버는 신고한 형식이 이 값과 다르면 거절한다. */
export const BLOB_CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.pdf': 'application/pdf',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/** 서버 계약의 기본 한도(§3.1, §6.2, §7). 로컬 제공자의 기본값이고, moran.school 제공자는 서버가 준 값을 쓴다. */
export const CONTRACT_LIMITS: Readonly<ClassroomLimits> = {
  maxFiles: 200,
  maxTextFileBytes: 256 * 1024,
  maxTextTotalBytes: 1024 * 1024,
  maxBlobFileBytes: 20 * 1024 * 1024,
  maxBlobTotalBytes: 50 * 1024 * 1024,
  textExtensions: [...TEXT_EXTENSIONS],
  blobExtensions: Object.keys(BLOB_CONTENT_TYPES),
  maxEventsPerSync: 100,
  maxSubmissionBytes: 3 * 1024 * 1024,
}

/** 수업 뿌리의 매니페스트 파일. */
export const LESSON_MANIFEST = 'lesson.yml'

/** 크기 · 해시를 잰 올릴 파일. */
export type MeasuredVersionFile = VersionFile & { readonly bytes: number; readonly sha256: string }

/**
 * 경로의 확장자(소문자, 점 포함).
 * @param path - 상대 경로.
 * @returns 확장자. 없으면 빈 글.
 */
export function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot).toLowerCase()
}

/**
 * 확장자로 파일 종류를 고른다.
 * @param path - 상대 경로.
 * @returns 글 · 자료(자료면 Content-Type), 받지 않는 확장자면 `null`.
 */
export function lessonFileKind(path: string): { kind: 'text' } | { kind: 'blob'; contentType: string } | null {
  const extension = extensionOf(path)
  if (TEXT_EXTENSIONS.includes(extension)) return { kind: 'text' }
  const contentType = BLOB_CONTENT_TYPES[extension]
  return contentType === undefined ? null : { kind: 'blob', contentType }
}

/**
 * 수업 파일 경로가 계약 규칙에 맞는지 본다: `/`로 나눈 상대 경로, 조각 1~80자 · 전체 200자, `.` · `..` · 빈 조각 ·
 * `\` · NUL · 앞 `/` · 숨김 조각 · `<>:"|?*` 금지. 경로는 NFC로 맞춘 뒤 본다.
 * @param path - 상대 경로.
 * @returns 맞으면 NFC 경로, 아니면 `null`.
 */
export function normalizeLessonPath(path: string): string | null {
  const normalized = path.normalize('NFC')
  if (normalized.length === 0 || normalized.length > 200 || /[\\\0<>:"|?*]/.test(normalized)) return null
  const segments = normalized.split('/')
  return segments.every(segment => segment.length >= 1 && segment.length <= 80 && !segment.startsWith('.')) ? normalized : null
}

/**
 * 글 · 자료의 크기와 sha256(소문자 hex)을 잰다.
 * @param data - 바이트.
 * @returns 바이트 수와 해시.
 */
export function measureBytes(data: Uint8Array): { bytes: number; sha256: string } {
  return { bytes: data.byteLength, sha256: createHash('sha256').update(data).digest('hex') }
}

/**
 * 올릴 파일의 크기 · 해시를 재고 한도로 거른다. 서버에 보내기 전에 부른다.
 * @param files - 올릴 파일.
 * @param limits - 한도.
 * @returns 경로를 NFC로 맞추고 크기 · 해시를 붙인 파일, 들어온 순서.
 * @throws {LiteracyClassroomError} `too_many_files` · `invalid_path`(경로 규칙, 대소문자 무시 겹침) · `file_type_blocked`
 *   (확장자, 종류 · Content-Type 불일치) · `invalid_request`(빈 자료) · `too_large`(파일 · 합계) · `lesson_manifest_missing`.
 *   파일 실패는 `path`에 그 경로를 싣는다.
 */
export function checkVersionFiles(files: readonly VersionFile[], limits: ClassroomLimits): MeasuredVersionFile[] {
  if (files.length > limits.maxFiles) throw new LiteracyClassroomError('too_many_files')
  const seen = new Set<string>()
  let textTotal = 0
  let blobTotal = 0
  const measured = files.map((file): MeasuredVersionFile => {
    const path = normalizeLessonPath(file.path)
    if (path === null || seen.has(path.toLowerCase())) throw new LiteracyClassroomError('invalid_path', { path: file.path })
    seen.add(path.toLowerCase())
    const extension = extensionOf(path)
    const expected = lessonFileKind(path)
    const allowed = file.kind === 'text' ? limits.textExtensions : limits.blobExtensions
    if (expected?.kind !== file.kind || !allowed.includes(extension)) throw new LiteracyClassroomError('file_type_blocked', { path })
    if (file.kind === 'text') {
      const size = measureBytes(new TextEncoder().encode(file.content))
      textTotal += size.bytes
      if (size.bytes > limits.maxTextFileBytes || textTotal > limits.maxTextTotalBytes) throw new LiteracyClassroomError('too_large', { path })
      return { ...file, path, ...size }
    }
    if (BLOB_CONTENT_TYPES[extension] !== file.contentType) throw new LiteracyClassroomError('file_type_blocked', { path })
    const size = measureBytes(file.data)
    if (size.bytes === 0) throw new LiteracyClassroomError('invalid_request', { path })
    blobTotal += size.bytes
    if (size.bytes > limits.maxBlobFileBytes || blobTotal > limits.maxBlobTotalBytes) throw new LiteracyClassroomError('too_large', { path })
    return { ...file, path, ...size }
  })
  if (!measured.some(file => file.path === LESSON_MANIFEST && file.kind === 'text')) throw new LiteracyClassroomError('lesson_manifest_missing')
  return measured
}
