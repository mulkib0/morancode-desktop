/**
 * 반 배포 · 받기 Remote(`literacyDeploy`)가 주고받는 값과, 배포 관문 등록식의 타입.
 * @module @morancode/literacy/deploy/model
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { LessonBundle, LessonDiagnostic, LessonId } from '../bundle/model.ts'
import type { ClassLesson, ClassroomId, ClassroomInfo, InboxItem, IsoDateTime } from '../classroom/model.ts'

/** 교시 표. 배포 창과 허브가 여는 때를 교시로 보이고 교시를 시각으로 바꾸는 데 쓴다. */
export interface DeploySchedule {
  /** 학교 시간대(IANA 이름). */
  readonly timeZone: string
  /** 교시마다 시작 시각(`HH:MM`), 1교시부터. */
  readonly periods: readonly string[]
}

/** 두 언어 문구. 화면이 화면 언어로 고른다. */
export interface DeployCopy {
  /** 영어. */
  readonly en: string
  /** 한국어. */
  readonly ko: string
}

/** 관문이 찾은 것 하나. 하나라도 있으면 배포를 막는다. */
export interface DeployFinding {
  /** 무게. 둘 다 배포를 막는다. */
  readonly severity: 'error' | 'warning'
  /** 어느 점검인지 짧은 이름. */
  readonly title: DeployCopy
  /** 고칠 곳(파일 · 칸 경로 같은 언어 없는 글). 없으면 `null`. */
  readonly detail: string | null
}

/** 관문 결과의 한 줄: 찾은 것과 그것을 낸 관문. */
export interface DeployBlockReason extends DeployFinding {
  /** 관문 id. */
  readonly gate: string
}

/** 관문을 모두 돌린 결과. `reasons`가 비어 있어야 배포한다. */
export interface DeployBlock {
  /** `error` 수. */
  readonly errors: number
  /** `warning` 수. */
  readonly warnings: number
  /** 관문 등록 순서 · 찾은 순서. */
  readonly reasons: readonly DeployBlockReason[]
}

/** 관문이 받는 수업. */
export interface DeployGateInput {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 수업 폴더 절대 경로. */
  readonly dir: string
  /** 읽은 묶음. 묶음 오류가 있으면 `null`. */
  readonly bundle: LessonBundle | null
  /** 묶음 진단. */
  readonly diagnostics: readonly LessonDiagnostic[]
}

/** 배포 관문. 배포 창이 열릴 때와 배포하는 순간에 돈다. */
export interface DeployGateDefinition {
  /** 관문 id. 같은 id는 한 번만 등록한다. */
  readonly id: string
  /**
   * 수업을 점검한다. 던지면 그 관문이 `error` 하나를 낸 것으로 본다.
   * @param input - 수업.
   * @returns 찾은 것. 비면 통과.
   */
  check(input: DeployGateInput): Promise<readonly DeployFinding[]> | readonly DeployFinding[]
}

/** 배포 창이 그리는 값(Remote `prepareDeploy`). */
export interface DeployPlan {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 수업 이름. */
  readonly name: string
  /** 이번 배포로 올라갈 버전 이름(`1.0`). */
  readonly version: string
  /** 이 수업의 첫 배포인지(바뀐 점이 '첫 배포'). */
  readonly firstDeploy: boolean
  /** 맡은 반. */
  readonly classrooms: readonly ClassroomInfo[]
  /** 교시 표. */
  readonly schedule: DeploySchedule
  /** 관문 결과. */
  readonly block: DeployBlock
}

/** Remote `deployLesson` 요청. */
export interface DeployLessonRequest {
  /** 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 고른 반. 비면 코드로만 받는다. */
  readonly classroomIds: readonly ClassroomId[]
  /** 여는 때. `null`이면 바로. */
  readonly opensAt: IsoDateTime | null
  /** 바뀐 점. 첫 배포는 비운다. */
  readonly changes: string
}

/** 선생님 수업 하나와 그 수업 폴더. */
export interface DeployedLesson {
  /** 이 컴퓨터의 수업 폴더. 기록이 없으면 `null`. */
  readonly folder: LessonId | null
  /** 서버 수업(배포 포함). */
  readonly lesson: ClassLesson
}

/** 선생님 허브가 그리는 반 배포(Remote `teacherClasses`). */
export interface TeacherClasses {
  /** 서버 수업. */
  readonly lessons: readonly DeployedLesson[]
  /** 맡은 반. */
  readonly classrooms: readonly ClassroomInfo[]
  /** 교시 표. */
  readonly schedule: DeploySchedule
}

/** 받은 수업 한 줄과 이 컴퓨터의 상태. */
export interface ReceivedLesson extends InboxItem {
  /** 받아 둔 학생 수업 폴더. 아직 받지 않았으면 `null`. */
  readonly folder: LessonId | null
  /** 이 컴퓨터에서 이 배포로 수업 대화를 시작한 적이 있는지. */
  readonly started: boolean
}

/** 학생 허브가 그리는 받은 수업(Remote `studentInbox`). */
export interface StudentInbox {
  /** 받은 수업. */
  readonly items: readonly ReceivedLesson[]
  /** 서버 시각. */
  readonly serverTime: IsoDateTime
  /** 교시 표. */
  readonly schedule: DeploySchedule
}

/** Remote `openReceivedLesson` 결과. */
export interface ReceivedLessonOpened {
  /** 수업 대화. */
  readonly sessionId: SessionId
  /** 학생 수업 폴더. */
  readonly lessonId: LessonId
}
