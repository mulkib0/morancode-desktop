/**
 * Remote `literacy`가 주고받는 값의 타입. Client는 `@morancode/literacy/types`로 이 타입만 가져온다.
 * 이 파일과 이 파일이 다시 내보내는 모듈은 타입만 둔다. Client 컴파일러 얼굴이 이 닫힘을 그대로 컴파일한다.
 * @module @morancode/literacy/types
 */

import type {} from './remote-errors.ts'

export type * from './model.ts'
export type * from './bundle/model.ts'
// 반 서비스(P1-providers)
export type * from './classroom/model.ts'
// 수업 만들기 · 수업 편집(U1-studio)
export type * from './authoring/model.ts'
// 수업 대화 런타임(R1-runtime)
export type * from './runtime/model.ts'
export type * from './runtime/api.ts'
// 반 수업 대화 다리(B1-class-bridge)
export type * from './bridge/api.ts'
// 수업 점검(U3-test-check)
export type {
  AddTestRequest, CheckItem, CheckItemKind, CheckLessonRequest, CheckLock, CheckLockState, FixToolUseRequest,
  FlagAnswerRequest, FlaggedAnswer, JudgeResult, LessonCheckReport, LessonCheckStatus, LessonReviewMeta, TestNote,
  TestVerdict, UnjudgedReason,
} from './check/model.ts'
// 반 배포 · 받기(U4-deploy-receive)
export type * from './deploy/model.ts'
// 선생님께 내기(U5-submit-growth)
export type * from './submit/api.ts'
// 검토 · 고치기 · 나누기(U6-review)
export type * from './review/model.ts'
