/**
 * 제출물 검토(시안 `reviewPage()`): 선생님 배포마다 제출 목록, 제출 하나와 평가 기준 처음 값({@link fillCriteria}).
 * 피드백 돌려주기(`review`)와 수업 돌아보기(`reflection`)는 Client가 반 서비스 Remote를 바로 부른다.
 * @module @morancode/literacy/review/submissions
 */

import { classroomCall } from '../bridge/bridge.ts'
import type { ClassLesson, SubmissionId } from '../classroom/model.ts'
import type { ReviewHost } from './changes.ts'
import { fillCriteria } from './fill.ts'
import type { ReviewDeployment, ReviewInbox, SubmissionReview } from './model.ts'

/**
 * 내 배포와 그 제출. 닫혔고 제출이 없는 배포는 뺀다.
 * @param host - 쓰는 것.
 * @returns 배포(만든 때 최근 순)와 피드백을 돌려주지 않은 제출 수.
 * @throws `RemoteError` `literacy/classroom`.
 */
export async function reviewInbox(host: ReviewHost): Promise<ReviewInbox> {
  const classroom = host.classroom()
  const [lessons, folders] = await Promise.all([classroomCall(() => classroom.listLessons()), host.links.all()])
  const entries = lessons.flatMap(lesson => lesson.deployments.map(deployment => ({ lesson, deployment })))
  const deployments = await Promise.all(entries.map(async ({ lesson, deployment }): Promise<ReviewDeployment> => {
    const submissions = await classroomCall(() => classroom.deploymentSubmissions(deployment.id))
    return {
      deployment,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      folder: folders.get(lesson.id) ?? null,
      submissions: submissions.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    }
  }))
  const shown = deployments
    .filter(entry => entry.deployment.closedAt === null || entry.submissions.length > 0)
    .sort((a, b) => b.deployment.createdAt.localeCompare(a.deployment.createdAt))
  const unreviewed = shown.reduce((sum, entry) => sum + entry.submissions.filter(item => item.feedback === null).length, 0)
  return { deployments: shown, unreviewed }
}

/**
 * 제출 하나와 평가 기준 처음 값.
 * @param host - 쓰는 것.
 * @param submissionId - 제출.
 * @returns 제출 전체와 기준마다 처음 값.
 * @throws `RemoteError` `literacy/classroom`(`details.code` `not_found` …).
 */
export async function submissionReview(host: ReviewHost, submissionId: SubmissionId): Promise<SubmissionReview> {
  const classroom = host.classroom()
  const [submission, lessons] = await Promise.all([
    classroomCall(() => classroom.submission(submissionId)),
    classroomCall(() => classroom.listLessons()),
  ])
  return { submission, criteria: fillCriteria(submission, activitiesOf(lessons, submission.deploymentId, submission.versionLabel)) }
}

/** 제출한 배포의 수업에서 그 버전 요약의 활동. 찾지 못하면 빈 목록. */
function activitiesOf(lessons: readonly ClassLesson[], deploymentId: string, label: string) {
  const lesson = lessons.find(item => item.deployments.some(deployment => deployment.id === deploymentId))
  return lesson?.versions.find(version => version.label === label)?.summary.activities ?? []
}
