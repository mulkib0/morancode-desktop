/**
 * 수업 만들기 · 수업 편집 Remote가 주고받는 값의 타입. Host 서비스와 Client 스튜디오가 함께 읽으므로 런타임 코드를 두지 않는다.
 * @module @morancode/literacy/authoring/model
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { LessonId, LessonTemplateId } from '../bundle/model.ts'
import type { LessonDetail, LessonStatus } from '../model.ts'

/** '수업 플러그인 만들기' 창이 보내는 값. */
export interface LessonCreateRequest {
  /** 수업 이름. 폴더 이름도 여기서 만든다. */
  readonly name: string
  /** 학년(예: `2학년`). */
  readonly grade: string
  /** 교과(예: `정보`). */
  readonly subject: string
  /** 수업 틀. */
  readonly template: LessonTemplateId
  /** 계정에 이름이 없을 때 쓸 만든이 표시(화면 언어의 '선생님'). */
  readonly author: string
}

/** 새로 만든 수업 폴더. */
export interface LessonCreated {
  /** 수업 폴더 이름. */
  readonly id: LessonId
  /** 수업 폴더의 절대 경로. 작업 공간으로 연다. */
  readonly path: string
}

/** 편집할 수업: 읽은 값과 그 판. */
export interface LessonDraft {
  /** 읽은 수업. */
  readonly detail: LessonDetail
  /** 읽은 글 파일들의 해시. 저장할 때 돌려보낸다. */
  readonly revision: string
}

/** 연 수업 제작 대화. */
export interface AuthoringSessionOpened {
  /** 만든 세션. */
  readonly sessionId: SessionId
  /** 수업 폴더 작업 공간. */
  readonly workspaceId: string
}

/** 감시 흐름의 한 항목: 감시를 시작했다 / 수업 폴더 안 파일이 바뀌었다. */
export type LessonWatchFrame =
  /** 감시를 시작했다. 이 뒤의 변경은 빠짐없이 알린다. */
  | { readonly kind: 'ready' }
  /** 수업 폴더 안 파일이 바뀌었다. */
  | { readonly kind: 'changed'; readonly file: string | null }

/** 카드가 다시 그릴 때 쓰는 결과 요약(`tool/result`의 `meta`). */
export type LessonCheckMeta = {
  /** 상태. */
  status: LessonStatus
  /** `error` 진단 수. */
  errors: number
  /** `warning` 진단 수. */
  warnings: number
}
