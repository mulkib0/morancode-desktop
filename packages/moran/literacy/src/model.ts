/**
 * 계정 · 수업 목록 값의 타입. Host 서비스와 Client 허브가 함께 읽으므로 런타임 코드를 두지 않는다.
 * @module @morancode/literacy/model
 */

import type { DomainId, LessonBundle, LessonDiagnostic, LessonId } from './bundle/model.ts'

/** moran.school 계정 역할. */
export type LiteracyRole = 'teacher' | 'student'

/** 허브가 읽는 계정 사실. */
export interface LiteracyAccount {
  /** 역할. 로그인하지 않았거나 파일에 역할이 없으면 `null`. */
  readonly role: LiteracyRole | null
  /** 역할을 어디서 정했는지: 계정 파일 / 설정의 `roleOverride` / 정하지 못함. */
  readonly roleSource: 'account' | 'override' | 'none'
  /** 표시 이름. 없으면 `null`. */
  readonly name: string | null
  /** moran.school 아이디. 없으면 `null`. */
  readonly username: string | null
  /** 학교 이름. 없으면 `null`. 연수 코드 계정이면 연수 이름이다. */
  readonly organization: string | null
  /**
   * 연수 코드로 받은 자격(`credentials.json`의 `kind: 'training'`)일 때만 `true`. 서버가 그 토큰의 리터러시 API를 거절하므로
   * 화면은 수업 기능 대신 한 줄 안내를 그린다.
   */
  readonly training?: true
}

/** 수업의 검증 상태: 쓸 수 있음 / 경고가 남음(배포 전에 고칠 것) / 오류로 쓸 수 없음. */
export type LessonStatus = 'ready' | 'warnings' | 'invalid'

/** 수업 목록의 한 줄. 묶음이 오류로 읽히지 않으면 이름은 폴더 이름이고 나머지 칸은 비어 있다. */
export interface LessonSummary {
  /** 폴더 이름. */
  readonly id: LessonId
  /** 수업 이름. */
  readonly name: string
  /** 학년. */
  readonly grade: string | null
  /** 교과. */
  readonly subject: string | null
  /** 차시 수. */
  readonly sessions: number | null
  /** 버전. */
  readonly version: string | null
  /** 만든이. */
  readonly author: string | null
  /** 영역. */
  readonly domains: readonly DomainId[]
  /** 검증 상태. */
  readonly status: LessonStatus
  /** `error` 진단 수. */
  readonly errors: number
  /** `warning` 진단 수. */
  readonly warnings: number
}

/** 수업 하나를 모두 읽은 값. */
export interface LessonDetail {
  /** 목록 줄. */
  readonly summary: LessonSummary
  /** 쓸 수 있는 묶음. 오류가 있으면 `null`. */
  readonly bundle: LessonBundle | null
  /** 진단. */
  readonly diagnostics: readonly LessonDiagnostic[]
}

/** 역할에 맞는 수업 루트의 목록. */
export interface LessonListing {
  /** 목록을 고른 역할. 정하지 못했으면 `null`이고 선생님 루트를 읽는다. */
  readonly role: LiteracyRole | null
  /** 읽은 수업 루트. */
  readonly root: string
  /** 수업 목록, 이름 순. */
  readonly lessons: readonly LessonSummary[]
}
