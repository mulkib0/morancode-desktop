/**
 * 수업 폴더 파일과 올린 버전 파일의 바뀐 점. 글 파일은 줄 단위 diff(앞뒤 두 줄), 자료는 sha256이 다르면 고친 파일로 센다.
 * @module @morancode/literacy/review/diff
 */

import { createHash } from 'node:crypto'
import { structuredPatch } from 'diff'
import type { VersionContentFile, VersionFile } from '../classroom/model.ts'
import type { DiffLine, FileChange } from './model.ts'

/** 바뀐 곳 앞뒤에 붙이는 그대로 줄 수. */
export const DIFF_CONTEXT = 2

/** 비교할 파일 하나: 글은 본문, 자료는 sha256. */
type Comparable = { readonly kind: 'text'; readonly content: string } | { readonly kind: 'blob'; readonly sha256: string }

function comparableOf(file: VersionFile | VersionContentFile): Comparable {
  if (file.kind === 'text') return { kind: 'text', content: file.content }
  return { kind: 'blob', sha256: 'sha256' in file ? file.sha256 : createHash('sha256').update(file.data).digest('hex') }
}

function same(a: Comparable, b: Comparable): boolean {
  return a.kind === 'text' ? b.kind === 'text' && a.content === b.content : b.kind === 'blob' && a.sha256 === b.sha256
}

/**
 * 글 두 개의 줄 diff.
 * @param before - 앞 글. 없으면 빈 글.
 * @param after - 뒤 글. 없으면 빈 글.
 * @returns 더한 줄 수 · 뺀 줄 수 · 바뀐 곳 묶음.
 */
export function diffText(before: string, after: string): Pick<FileChange, 'added' | 'removed' | 'hunks'> {
  const patch = structuredPatch('a', 'b', before, after, '', '', { context: DIFF_CONTEXT })
  let added = 0
  let removed = 0
  const hunks = patch.hunks.map(hunk => hunk.lines.flatMap((line): DiffLine[] => {
    const mark = line[0]
    const text = line.slice(1)
    if (mark === '+') {
      added += 1
      return [{ kind: 'add', text }]
    }
    if (mark === '-') {
      removed += 1
      return [{ kind: 'del', text }]
    }
    // '\ No newline at end of file' 표시는 줄이 아니다.
    return mark === ' ' ? [{ kind: 'context', text }] : []
  }))
  return { added, removed, hunks }
}

/**
 * 올린 버전에서 수업 폴더로 바뀐 파일.
 * @param before - 올린 버전 파일. 올린 적이 없으면 빈 목록.
 * @param after - 지금 수업 폴더 파일.
 * @returns 바뀐 파일, 경로 순.
 */
export function diffVersionFiles(before: readonly VersionContentFile[], after: readonly VersionFile[]): FileChange[] {
  const old = new Map(before.map(file => [file.path, comparableOf(file)]))
  const now = new Map(after.map(file => [file.path, comparableOf(file)]))
  // 뒤 파일이 앞 파일을 덮은 목록: 종류가 바뀌면(드문 일) 뒤 파일 종류를 따른다.
  const latest = new Map([...old, ...now])
  const changes: FileChange[] = []
  for (const path of [...latest.keys()].sort()) {
    const a = old.get(path)
    const b = now.get(path)
    if (a !== undefined && b !== undefined && same(a, b)) continue
    const status = a === undefined ? 'added' : b === undefined ? 'removed' : 'changed'
    const { kind } = latest.get(path) as Comparable
    if (kind === 'blob') {
      changes.push({ path, status, kind, added: 0, removed: 0, hunks: [] })
      continue
    }
    changes.push({ path, status, kind, ...diffText(a?.kind === 'text' ? a.content : '', b?.kind === 'text' ? b.content : '') })
  }
  return changes
}
