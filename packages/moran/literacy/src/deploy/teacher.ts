/**
 * 선생님 반 배포 흐름: 배포 창 값 만들기(`prepareDeploy`), 배포(`deployLesson`), 허브의 반 배포 목록(`teacherClasses`).
 * 배포 = 관문 확인 → 서버 수업(없으면 만들고 기록) → 버전 이름을 `lesson.yml`에 찍어 묶음 버전 올리기(텍스트 + 자료)와
 * 확정 → 반 배포. 받은 학생의 수업 대화는 `lesson.yml` 버전과 서버 대화 버전이 같아야 열리므로 버전을 찍어 올린다.
 * @module @morancode/literacy/deploy/teacher
 */

import { rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { classroomCall } from '../bridge/bridge.ts'
import { lessonSummaryOf } from '../bridge/summary.ts'
import type { LessonBundle, LessonId } from '../bundle/model.ts'
import { serializeLesson } from '../bundle/serialize.ts'
import { readVersionFolder } from '../classroom/folders.ts'
import type { ClassDeployment, ClassLesson, ClassLessonId, ClassVersion } from '../classroom/model.ts'
import { compareVersionLabels, nextVersionLabel } from '../classroom/rules.ts'
import type { LiteracyClassroom } from '../classroom/service.ts'
import { readLessonDetail } from '../lessons.ts'
import type { DeploySpec } from './config.ts'
import type { DeployGates } from './gates.ts'
import type { LessonLinks } from './links.ts'
import type { DeployBlock, DeployLessonRequest, DeployPlan, TeacherClasses } from './model.ts'
import type {} from '../remote-errors.ts'

/** 배포 흐름이 쓰는 것. */
export interface TeacherDeployHost {
  /** 풀린 설정. */
  readonly spec: DeploySpec
  /** 관문. */
  readonly gates: DeployGates
  /** 수업 폴더 ↔ 서버 수업 기록. */
  readonly links: LessonLinks
  /** 반 서비스(없으면 `literacy/classroom` 실패를 던진다). */
  readonly classroom: () => LiteracyClassroom
}

/** 바뀐 점 한도(서버 계약). */
export const CHANGES_MAX = 500

/**
 * 배포 창 값을 만든다.
 * @param host - 배포 흐름이 쓰는 것.
 * @param lessonId - 선생님 수업 폴더.
 * @returns 수업 이름 · 올라갈 버전 · 맡은 반 · 교시 표 · 관문 결과.
 * @throws `RemoteError` `literacy/lesson-not-found` · `literacy/lesson-id-invalid` · `literacy/classroom`.
 */
export async function prepareDeploy(host: TeacherDeployHost, lessonId: LessonId): Promise<DeployPlan> {
  const { detail, block } = await readAndCheck(host, lessonId)
  const classroom = host.classroom()
  const [profile, current] = await Promise.all([classroomCall(() => classroom.profile()), currentLesson(host, lessonId)])
  return {
    lessonId,
    name: detail.summary.name,
    version: nextLabel(current),
    firstDeploy: readyLabel(current) === null,
    classrooms: profile.classrooms ?? [],
    schedule: host.spec.schedule,
    block,
  }
}

/**
 * 수업을 반에 배포한다. 관문이 하나라도 남으면 아무것도 올리지 않는다.
 * @param host - 배포 흐름이 쓰는 것.
 * @param request - 수업 · 반 · 여는 때 · 바뀐 점.
 * @returns 배포(수업 코드 포함).
 * @throws `RemoteError` `literacy/deploy-blocked` · `literacy/deploy-request-invalid` · `literacy/deploy-version-mismatch` ·
 *   `literacy/classroom`(반 서비스 실패) · `literacy/lesson-not-found`.
 */
export async function deployLesson(host: TeacherDeployHost, request: DeployLessonRequest): Promise<ClassDeployment> {
  if (request.opensAt !== null && Number.isNaN(Date.parse(request.opensAt))) {
    throw new RemoteError('literacy/deploy-request-invalid', `opensAt "${request.opensAt}" is not a date-time`, { field: 'opensAt', value: request.opensAt })
  }
  const { version } = await publishLesson(host, request.lessonId, request.changes)
  const classroom = host.classroom()
  const classroomIds = [...request.classroomIds]
  return await classroomCall(() => classroom.deploy({ versionId: version.id, classroomIds, opensAt: request.opensAt }))
}

/** 올린 새 버전과 그 서버 수업. */
export interface PublishedLesson {
  /** 확정된 새 버전. */
  readonly version: ClassVersion
  /** 서버 수업(기록이 없으면 이번에 만들어 기록한 것). */
  readonly classLessonId: ClassLessonId
}

/**
 * 관문을 확인하고 수업 폴더를 새 버전으로 올린다: 서버 수업(없으면 만들고 기록) → 다음 버전 이름을 `lesson.yml`에 찍어
 * 묶음 버전 올리기와 확정 → 선생님 폴더에도 찍은 `lesson.yml`. 관문이 하나라도 남으면 아무것도 올리지 않는다.
 * 반 배포(`deployLesson`)와 고쳐서 다시 배포(`literacyReview`)가 함께 쓴다.
 * @param host - 배포 흐름이 쓰는 것.
 * @param lessonId - 선생님 수업 폴더.
 * @param changes - 바뀐 점(500자 이하).
 * @returns 새 버전과 서버 수업.
 * @throws `RemoteError` `literacy/deploy-blocked` · `literacy/deploy-request-invalid`(`changes`) · `literacy/deploy-version-mismatch` ·
 *   `literacy/classroom` · `literacy/lesson-not-found`.
 */
export async function publishLesson(host: TeacherDeployHost, lessonId: LessonId, changes: string): Promise<PublishedLesson> {
  if (changes.length > CHANGES_MAX) {
    throw new RemoteError('literacy/deploy-request-invalid', `changes is longer than ${CHANGES_MAX} characters`, { field: 'changes', value: changes.slice(0, 40) })
  }
  const { detail, block, dir } = await readAndCheck(host, lessonId)
  if (block.reasons.length > 0) {
    throw new RemoteError('literacy/deploy-blocked', `lesson "${lessonId}" has ${block.errors} error(s) and ${block.warnings} warning(s) left`, {
      lessonId, errors: block.errors, warnings: block.warnings,
    })
  }
  // 묶음 관문이 비었으니 묶음 오류가 없고 묶음이 있다.
  const bundle = detail.bundle as LessonBundle
  const classroom = host.classroom()
  const current = await currentLesson(host, lessonId)
  const classLessonId = current?.id ?? await createLesson(host, lessonId, bundle.manifest.name)
  const label = nextLabel(current)
  const stamped: LessonBundle = { ...bundle, manifest: { ...bundle.manifest, version: label } }
  const manifest = serializeLesson(stamped).get('lesson.yml') as string
  const files = (await readVersionFolder(dir)).map(file => file.path === 'lesson.yml' ? { path: file.path, kind: 'text' as const, content: manifest } : file)
  const summary = lessonSummaryOf(stamped).summary
  const version = await classroomCall(() => classroom.publishVersion(classLessonId, { changes, summary, files }))
  if (version.label !== label) {
    throw new RemoteError('literacy/deploy-version-mismatch', `the server named the version ${version.label}, not ${label}`, { lessonId, stamped: label, published: version.label })
  }
  if (bundle.manifest.version !== label) await writeAtomic(join(dir, 'lesson.yml'), manifest)
  return { version, classLessonId }
}

/**
 * 선생님 허브의 반 배포 목록.
 * @param host - 배포 흐름이 쓰는 것.
 * @returns 서버 수업마다 수업 폴더, 맡은 반, 교시 표.
 * @throws `RemoteError` `literacy/classroom`.
 */
export async function teacherClasses(host: TeacherDeployHost): Promise<TeacherClasses> {
  const classroom = host.classroom()
  const [profile, lessons, links] = await Promise.all([
    classroomCall(() => classroom.profile()),
    classroomCall(() => classroom.listLessons()),
    host.links.all(),
  ])
  return {
    lessons: lessons.map(lesson => ({ folder: links.get(lesson.id) ?? null, lesson })),
    classrooms: profile.classrooms ?? [],
    schedule: host.spec.schedule,
  }
}

async function readAndCheck(host: TeacherDeployHost, lessonId: LessonId) {
  const detail = await readLessonDetail(host.spec.lessonsRoot, lessonId)
  const dir = join(host.spec.lessonsRoot, lessonId)
  const block: DeployBlock = await host.gates.run({ lessonId, dir, bundle: detail.bundle, diagnostics: detail.diagnostics })
  return { detail, block, dir }
}

/** 기록한 서버 수업. 기록이 없거나 서버에 없으면 `undefined`(새로 만든다). */
async function currentLesson(host: TeacherDeployHost, lessonId: LessonId): Promise<ClassLesson | undefined> {
  const id = await host.links.read(lessonId)
  if (id === undefined) return undefined
  const classroom = host.classroom()
  const lessons = await classroomCall(() => classroom.listLessons())
  return lessons.find(lesson => lesson.id === id)
}

async function createLesson(host: TeacherDeployHost, lessonId: LessonId, title: string): Promise<ClassLessonId> {
  const classroom = host.classroom()
  const lesson = await classroomCall(() => classroom.createLesson(title))
  // 올리기가 실패해도 다음 배포가 같은 서버 수업을 다시 쓰게 먼저 기록한다.
  await host.links.write(lessonId, lesson.id)
  return lesson.id
}

/** 확정된 가장 큰 버전 이름. 확정된 버전이 없으면 `null`. */
function readyLabel(lesson: ClassLesson | undefined): string | null {
  const labels = (lesson?.versions ?? []).filter(version => version.status === 'ready').map(version => version.label)
  return labels.sort(compareVersionLabels).at(-1) ?? null
}

/** 서버가 정할 다음 버전 이름: 첫 버전 `1.0`, 그다음은 `minor`. */
function nextLabel(lesson: ClassLesson | undefined): string {
  return nextVersionLabel(readyLabel(lesson), 'minor')
}

async function writeAtomic(path: string, content: string): Promise<void> {
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, content)
  await rename(temp, path)
}
