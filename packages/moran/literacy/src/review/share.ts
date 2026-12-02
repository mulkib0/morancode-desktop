/**
 * 나누기와 다른 선생님 수업 고쳐 쓰기. 나누는 것은 수업 폴더의 확정된 가장 큰 버전(수업 파일만, 서버 계약 §7)이고,
 * 고쳐 쓰기는 나눈 수업을 내 새 서버 수업으로 가져와(`importShare`) 그 버전을 수업 묶음 루트의 새 폴더에 내려받는다.
 * 내려받기는 반 서비스의 `downloadVersion`(신고된 sha256 · 크기를 대조한 파일만 준다)을 쓰고, 새 폴더 ↔ 서버 수업을
 * 반 배포와 같은 기록(`.class-lessons`)에 남겨 다음 배포가 그 서버 수업에 버전을 더한다.
 * @module @morancode/literacy/review/share
 */

import { readdir } from 'node:fs/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { lessonFolderName } from '../authoring/create.ts'
import { classroomCall } from '../bridge/bridge.ts'
import type { LessonId } from '../bundle/model.ts'
import { lessonFolderPath, writeVersionFolder } from '../classroom/folders.ts'
import type { ClassShare, ShareCursor, ShareId, ShareList, ShareQuery } from '../classroom/model.ts'
import { latestReady, linkedLesson, type ReviewHost } from './changes.ts'
import type { LessonShareState, RemixedLesson, ShareLessonRequest } from './model.ts'
import type {} from '../remote-errors.ts'

/** 내 나눔을 찾을 때 읽는 쪽 수 상한(한 쪽 50개). */
export const SHARE_PAGES_MAX = 20

/** 이름을 고를 수 없을 때 쓰는 폴더 이름. */
const FALLBACK_FOLDER = 'lesson'

/**
 * 수업 하나의 나눔 상태.
 * @param host - 쓰는 것.
 * @param lessonId - 수업 폴더.
 * @returns 나눌 버전과 이 수업에서 내가 나눈 것.
 * @throws `RemoteError` `literacy/classroom`.
 */
export async function lessonShares(host: ReviewHost, lessonId: LessonId): Promise<LessonShareState> {
  const lesson = await linkedLesson(host, lessonId)
  const latest = latestReady(lesson)
  if (lesson === undefined || latest === undefined) return { lessonId, version: null, shares: [] }
  const versions = new Set<string>(lesson.versions.map(version => version.id))
  const mine = await myShares(host)
  return { lessonId, version: { id: latest.id, label: latest.label }, shares: mine.filter(share => versions.has(share.versionId)) }
}

async function myShares(host: ReviewHost): Promise<ClassShare[]> {
  const classroom = host.classroom()
  const found: ClassShare[] = []
  let cursor: ShareCursor | null = null
  for (let page = 0; page < SHARE_PAGES_MAX; page += 1) {
    const query: ShareQuery = cursor === null ? {} : { cursor }
    const list: ShareList = await classroomCall(() => classroom.listShares(query))
    found.push(...list.shares.filter(share => share.author.mine))
    cursor = list.cursor
    if (cursor === null) break
  }
  return found
}

/**
 * 수업 폴더의 확정된 가장 큰 버전을 나눈다. 같은 버전을 다시 나누면 범위 · 허용을 바꾼다.
 * @param host - 쓰는 것.
 * @param request - 수업 폴더 · 범위 · 고쳐 쓰기 허용.
 * @returns 나눔.
 * @throws `RemoteError` `literacy/share-unavailable` · `literacy/classroom`(`details.code` `invalid_request`: 학교 소속이 없는 선생님의 `school`).
 */
export async function shareLesson(host: ReviewHost, request: ShareLessonRequest): Promise<ClassShare> {
  const latest = latestReady(await linkedLesson(host, request.lessonId))
  if (latest === undefined) {
    throw new RemoteError('literacy/share-unavailable', `lesson "${request.lessonId}" has no published version`, { lessonId: request.lessonId })
  }
  const classroom = host.classroom()
  return await classroomCall(() => classroom.share({ versionId: latest.id, audience: request.audience, allowRemix: request.allowRemix }))
}

/**
 * 나눈 수업을 가져와 수업 묶음 루트의 새 폴더에 둔다.
 * @param host - 쓰는 것.
 * @param shareId - 고쳐 쓰기를 허용한 나눔.
 * @returns 새 수업 폴더와 서버 수업.
 * @throws `RemoteError` `literacy/classroom`(`details.code` `remix_not_allowed` · `not_found` · `integrity` …).
 */
export async function remixShare(host: ReviewHost, shareId: ShareId): Promise<RemixedLesson> {
  const classroom = host.classroom()
  const imported = await classroomCall(() => classroom.importShare(shareId))
  const content = await classroomCall(() => classroom.downloadVersion(imported.versionId))
  const folder = await freeFolder(host, content.lessonTitle)
  // 내려받기가 실패해도 다음에 같은 서버 수업을 쓰게 먼저 기록한다.
  await host.links.write(folder, imported.lessonId)
  await writeVersionFolder(lessonFolderPath(host.lessonsRoot, folder), content.files)
  return { lessonId: folder, classLessonId: imported.lessonId, title: content.lessonTitle }
}

/** 수업 이름에서 수업 묶음 루트 · 기록과 겹치지 않는 폴더 이름. */
async function freeFolder(host: ReviewHost, title: string): Promise<LessonId> {
  const taken = new Set<string>([...(await host.links.all()).values(), ...await folderNames(host.lessonsRoot)])
  const base = lessonFolderName(title) || FALLBACK_FOLDER
  let name = base
  for (let n = 2; taken.has(name); n += 1) name = `${base}-${String(n)}`
  return brandString<LessonId>(name)
}

async function folderNames(root: string): Promise<string[]> {
  try {
    return await readdir(root)
  } catch {
    // 수업 묶음 루트는 첫 수업을 만들 때 생긴다.
    return []
  }
}
