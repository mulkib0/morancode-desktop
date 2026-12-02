/**
 * 검토 · 고치기 · 나누기(Remote 네임스페이스 `literacyReview`)가 주고받는 값. 타입만 둔다.
 * @module @morancode/literacy/review/model
 */

import type { LessonId } from '../bundle/model.ts'
import type {
  ClassDeployment, ClassDeploymentSummary, ClassLessonId, ClassLevel, ClassRubricCriterion, ClassShare, ClassSubmission,
  ClassSubmissionDetail, ClassVersion, ClassVersionId, ShareAudience,
} from '../classroom/model.ts'
import type { DeployBlock } from '../deploy/model.ts'

/** diff 한 줄. */
export interface DiffLine {
  /** 그대로 · 더한 줄 · 뺀 줄. */
  readonly kind: 'context' | 'add' | 'del'
  /** 줄 글(줄바꿈 없이). */
  readonly text: string
}

/** 파일 하나의 바뀐 점. */
export interface FileChange {
  /** 수업 묶음 상대 경로. */
  readonly path: string
  /** 새 파일 · 지운 파일 · 고친 파일. */
  readonly status: 'added' | 'removed' | 'changed'
  /** 글 파일 · 자료. 자료는 줄을 내지 않는다. */
  readonly kind: 'text' | 'blob'
  /** 더한 줄 수(자료는 0). */
  readonly added: number
  /** 뺀 줄 수(자료는 0). */
  readonly removed: number
  /** 바뀐 곳 묶음. 앞뒤 두 줄까지 그대로 줄을 붙인다. 자료는 빈 목록. */
  readonly hunks: readonly (readonly DiffLine[])[]
}

/** 수업 폴더와 지금 버전 사이의 바뀐 점(스튜디오 '바뀐 점' 탭). */
export interface LessonChanges {
  /** 수업 폴더. */
  readonly lessonId: LessonId
  /** 지금 버전(확정된 가장 큰 버전) 이름. 올린 적이 없으면 `null`. */
  readonly from: string | null
  /** 다시 배포하면 붙을 버전 이름. */
  readonly to: string
  /** 바뀐 파일, 경로 순. */
  readonly files: readonly FileChange[]
  /** 이 수업의 닫히지 않은 배포. 다시 배포하면 모두 새 버전으로 옮긴다. */
  readonly deployments: readonly ClassDeploymentSummary[]
  /** 배포 관문 결과. 하나라도 남으면 다시 배포를 막는다. */
  readonly block: DeployBlock
}

/** 고쳐서 다시 배포. */
export interface RedeployRequest {
  /** 수업 폴더. */
  readonly lessonId: LessonId
  /** 바뀐 점(1~500자). 학생 받은 수업 목록에 보인다. */
  readonly changes: string
}

/** 다시 배포한 결과. */
export interface RedeployResult {
  /** 올린 새 버전. */
  readonly version: ClassVersion
  /** 새 버전으로 옮긴 배포. */
  readonly deployments: readonly ClassDeployment[]
}

/** 검토할 배포 하나. */
export interface ReviewDeployment {
  /** 배포. */
  readonly deployment: ClassDeploymentSummary
  /** 서버 수업. */
  readonly lessonId: ClassLessonId
  /** 수업 이름. */
  readonly lessonTitle: string
  /** 이 컴퓨터의 수업 폴더. 기록이 없으면 `null`. */
  readonly folder: LessonId | null
  /** 제출, 낸 때 최근 순. */
  readonly submissions: readonly ClassSubmission[]
}

/** 선생님 허브 '검토할 것'과 검토 화면의 배포 목록. */
export interface ReviewInbox {
  /** 배포, 만든 때 최근 순. 제출이 없고 닫힌 배포는 빠진다. */
  readonly deployments: readonly ReviewDeployment[]
  /** 피드백을 아직 돌려주지 않은 제출 수. */
  readonly unreviewed: number
}

/** 평가 기준 하나의 처음 값. */
export interface CriterionFill {
  /** 기준. */
  readonly criterion: ClassRubricCriterion
  /** 미리 고른 수준. 고를 근거가 없으면 `null`. */
  readonly level: ClassLevel | null
  /** 미리 고른 까닭: 돌려준 피드백 · 기록에서 채움 · 없음. */
  readonly filled: 'feedback' | 'record' | null
  /** 기록에서 채우는 기준의 근거: 그 영역을 기르는 활동과 제출 묶음에 그 활동의 기록이 있는지. */
  readonly evidence: readonly { readonly activityId: string; readonly title: string; readonly done: boolean }[]
}

/** 제출 하나 검토 화면 값. */
export interface SubmissionReview {
  /** 제출 전체. */
  readonly submission: ClassSubmissionDetail
  /** 기준마다 처음 값. rubric 순서. */
  readonly criteria: readonly CriterionFill[]
}

/** 수업 하나의 나눔 상태(나누기 창). */
export interface LessonShareState {
  /** 수업 폴더. */
  readonly lessonId: LessonId
  /** 나눌 버전(확정된 가장 큰 버전). 배포한 적이 없으면 `null`이고 나눌 수 없다. */
  readonly version: { readonly id: ClassVersionId; readonly label: string } | null
  /** 이 수업에서 내가 나눈 것, 최근 순. */
  readonly shares: readonly ClassShare[]
}

/** 수업 나누기. */
export interface ShareLessonRequest {
  /** 수업 폴더. */
  readonly lessonId: LessonId
  /** 범위. */
  readonly audience: ShareAudience
  /** 고쳐 쓰기 허용. */
  readonly allowRemix: boolean
}

/** 나눈 수업을 고쳐 쓰려고 가져온 결과. */
export interface RemixedLesson {
  /** 만든 수업 폴더. */
  readonly lessonId: LessonId
  /** 서버에 만든 내 새 수업. */
  readonly classLessonId: ClassLessonId
  /** 수업 이름. */
  readonly title: string
}
