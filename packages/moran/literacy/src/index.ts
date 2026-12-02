/**
 * `@morancode/literacy` Host 얼굴: 수업 파일 형식(`bundle/`), 계정 역할 어댑터, 수업 루트, 그리고 그것을
 * Client에 내놓는 Remote 서비스 `ctx.literacy`. Loader 행 `moran-literacy`가 이 서비스를 올린다.
 * @module @morancode/literacy
 */

import { LiteracyService } from './service.ts'

export type * from './model.ts'
export type * from './bundle/model.ts'
export type { ActivityKindInfo, LessonTemplateInfo } from './bundle/catalog.ts'
export type { Config, LiteracyEnv, LiteracySpec } from './config.ts'
// 반 서비스(P1-providers)
export { LiteracyClassroom, LiteracyClassroomError, LiteracyClassroomRemote } from './classroom/index.ts'
export type * from './classroom/index.ts'
export type * from './classroom/model.ts'
// 수업 만들기 · 수업 제작 프리셋(U1-studio)
export type * from './authoring/model.ts'
export { LiteracyAuthoringRemote } from './authoring/remote.ts'
export type { AuthoringOptions } from './authoring/remote.ts'
// 수업 대화 런타임(R1-runtime)
export type * from './runtime/model.ts'
export type * from './runtime/api.ts'
export type { AlertDetector, AlertSignal, StudentMessage } from './runtime/alerts.ts'
export type { RuntimeConfig } from './runtime/config.ts'
export { LessonRuntime } from './runtime/runtime.ts'
export type { LessonRuntimeSpec } from './runtime/runtime.ts'
// 반 수업 대화 다리(B1-class-bridge)
export type * from './bridge/api.ts'
export { ClassBridge } from './bridge/bridge.ts'
export type { ClassBridgeSpec } from './bridge/config.ts'
// 수업 점검(U3-test-check)
export type * from './check/model.ts'
export type { LessonCheckSpec } from './check/config.ts'
export type { ModelJudgeSpec } from './check/judge.ts'
export { LessonCheck } from './check/service.ts'
// 반 배포 · 받기(U4-deploy-receive)
export type * from './deploy/model.ts'
export type { DeploySpec } from './deploy/config.ts'
export { LiteracyDeploy } from './deploy/service.ts'
// 선생님께 내기(U5-submit-growth)
export type * from './submit/api.ts'
export type { SubmissionInput } from './submit/bundle.ts'
export { LessonSubmit } from './submit/service.ts'
// 검토 · 고치기 · 나누기(U6-review)
export type * from './review/model.ts'
export type { ReviewHost } from './review/changes.ts'
export { LiteracyReview } from './review/service.ts'
export { LiteracyService } from './service.ts'

/** Loader가 올리는 서비스 클래스. */
export default LiteracyService
