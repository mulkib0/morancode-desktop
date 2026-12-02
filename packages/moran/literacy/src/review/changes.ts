/**
 * 고쳐서 다시 배포(시안 `#w12` '바뀐 점'): 지금 버전과 수업 폴더의 바뀐 점, 새 버전 올리기와 닫히지 않은 배포 옮기기.
 * 관문 결과 · 다음 버전 이름(`literacyDeploy.prepareDeploy`)과 올리기(`literacyDeploy.publishLesson`: 관문 확인 · 버전 이름을
 * `lesson.yml`에 찍어 올리기)는 반 배포의 것을 그대로 쓴다. 이미 시작한 학생 대화는
 * 시작할 때 버전에 묶여 있어(서버 계약 §4) 새 버전은 다음 대화부터다.
 * @module @morancode/literacy/review/changes
 */

import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { classroomCall } from '../bridge/bridge.ts'
import type { LessonId } from '../bundle/model.ts'
import { lessonFolderPath, readVersionFolder } from '../classroom/folders.ts'
import type { ClassLesson, ClassVersion } from '../classroom/model.ts'
import { compareVersionLabels } from '../classroom/rules.ts'
import type { LiteracyClassroom } from '../classroom/service.ts'
import type { LessonLinks } from '../deploy/links.ts'
import type { DeployPlan } from '../deploy/model.ts'
import type { PublishedLesson } from '../deploy/teacher.ts'
import { diffVersionFiles } from './diff.ts'
import type { LessonChanges, RedeployRequest, RedeployResult } from './model.ts'
import type {} from '../remote-errors.ts'

/** 바뀐 점 한도(서버 계약 §3.3). */
export const REDEPLOY_CHANGES_MAX = 500

/** 검토 · 고치기 · 나누기가 쓰는 것. */
export interface ReviewHost {
  /** 선생님 수업 묶음 루트. */
  readonly lessonsRoot: string
  /** 수업 폴더 ↔ 서버 수업 기록(반 배포와 같은 폴더). */
  readonly links: LessonLinks
  /** 반 서비스(없으면 `literacy/classroom` 실패를 던진다). */
  readonly classroom: () => LiteracyClassroom
  /** 반 배포 창 값(관문 결과 · 다음 버전 이름). */
  readonly prepare: (lessonId: LessonId) => Promise<DeployPlan>
  /** 관문을 확인하고 새 버전을 올린다(반 배포 `publishLesson`). */
  readonly publish: (lessonId: LessonId, changes: string) => Promise<PublishedLesson>
}

/**
 * 수업 폴더의 서버 수업.
 * @param host - 쓰는 것.
 * @param lessonId - 수업 폴더.
 * @returns 기록한 서버 수업. 기록이 없거나 서버에 없으면 `undefined`.
 */
export async function linkedLesson(host: ReviewHost, lessonId: LessonId): Promise<ClassLesson | undefined> {
  const id = await host.links.read(lessonId)
  if (id === undefined) return undefined
  const classroom = host.classroom()
  return (await classroomCall(() => classroom.listLessons())).find(lesson => lesson.id === id)
}

/**
 * 확정된 가장 큰 버전.
 * @param lesson - 서버 수업. 없으면 `undefined`.
 * @returns 버전. 확정된 버전이 없으면 `undefined`.
 */
export function latestReady(lesson: ClassLesson | undefined): ClassVersion | undefined {
  const ready = (lesson?.versions ?? []).filter(version => version.status === 'ready')
  return ready.sort((a, b) => compareVersionLabels(a.label, b.label)).at(-1)
}

/**
 * 지금 버전과 수업 폴더의 바뀐 점.
 * @param host - 쓰는 것.
 * @param lessonId - 수업 폴더.
 * @returns 바뀐 파일 · 버전 이름 · 닫히지 않은 배포 · 관문 결과.
 * @throws `RemoteError` `literacy/lesson-not-found` · `literacy/lesson-id-invalid` · `literacy/classroom`.
 */
export async function lessonChanges(host: ReviewHost, lessonId: LessonId): Promise<LessonChanges> {
  const [plan, lesson] = await Promise.all([host.prepare(lessonId), linkedLesson(host, lessonId)])
  const current = latestReady(lesson)
  const classroom = host.classroom()
  const [before, after] = await Promise.all([
    current === undefined ? [] : classroomCall(() => classroom.downloadVersion(current.id)).then(content => content.files),
    readVersionFolder(lessonFolderPath(host.lessonsRoot, lessonId)),
  ])
  const manifest = before.find(file => file.path === 'lesson.yml')
  return {
    lessonId,
    from: current?.label ?? null,
    to: plan.version,
    // 찍힌 버전 이름이 다른 것은 바뀐 점이 아니다: 올릴 때 다시 찍는다.
    files: diffVersionFiles(before, manifest?.kind !== 'text' ? after : after.map(file => file.path === 'lesson.yml' && file.kind === 'text'
      ? { ...file, content: restamp(file.content, manifest.content) }
      : file)),
    deployments: (lesson?.deployments ?? []).filter(deployment => deployment.closedAt === null),
    block: plan.block,
  }
}

/**
 * 수업 폴더 `lesson.yml`의 `version:` 줄을 올린 `lesson.yml`의 그 줄로 바꾼다.
 * @param content - 수업 폴더 `lesson.yml`.
 * @param published - 올린 `lesson.yml`.
 * @returns 바꾼 글. 둘 중 하나에 그 줄이 없으면 그대로.
 */
export function restamp(content: string, published: string): string {
  const line = /^version:.*$/m
  const stamped = line.exec(published)
  return stamped === null ? content : content.replace(line, stamped[0])
}

/**
 * 새 버전을 올리고 이 수업의 닫히지 않은 배포를 모두 새 버전으로 옮긴다. 올리기는 반 배포의 `publishLesson`이라 관문이 남으면
 * 아무것도 올리지 않는다.
 * @param host - 쓰는 것.
 * @param request - 수업 폴더와 바뀐 점.
 * @returns 새 버전과 옮긴 배포.
 * @throws `RemoteError` `literacy/deploy-request-invalid`(바뀐 점이 비었거나 500자 넘음) · `literacy/redeploy-unavailable` ·
 *   `literacy/deploy-blocked` · `literacy/deploy-version-mismatch` · `literacy/classroom` · `literacy/lesson-not-found`.
 */
export async function redeployLesson(host: ReviewHost, request: RedeployRequest): Promise<RedeployResult> {
  const { lessonId } = request
  const changes = request.changes.trim()
  if (changes === '' || changes.length > REDEPLOY_CHANGES_MAX) {
    throw new RemoteError('literacy/deploy-request-invalid', `changes must be 1-${REDEPLOY_CHANGES_MAX} characters`, { field: 'changes', value: changes.slice(0, 40) })
  }
  const lesson = await linkedLesson(host, lessonId)
  if (lesson === undefined || latestReady(lesson) === undefined) {
    throw new RemoteError('literacy/redeploy-unavailable', `lesson "${lessonId}" has no published version`, { lessonId, reason: 'not-published' })
  }
  const open = lesson.deployments.filter(deployment => deployment.closedAt === null)
  if (open.length === 0) {
    throw new RemoteError('literacy/redeploy-unavailable', `lesson "${lessonId}" has no open deployment`, { lessonId, reason: 'no-deployment' })
  }
  const { version } = await host.publish(lessonId, changes)
  const classroom = host.classroom()
  const deployments = []
  for (const deployment of open) {
    deployments.push(await classroomCall(() => classroom.updateDeployment(deployment.id, { versionId: version.id })))
  }
  return { version, deployments }
}
