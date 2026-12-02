/**
 * `@morancode/literacy` Client 얼굴: 레일 칸 'AI 리터러시'와 그 `main` 화면(선생님 허브 · 학생 허브).
 * 생성된 Remote 정의를 넘겨 `mount.ts`가 붙인다.
 */

import type { Context } from '@deepseek-ai/cordis'
import remote from '@morancode/literacy/remote'
import { mountLive } from './live/mount.ts'
import { mountLiteracy } from './mount.ts'

export { inject, PANEL_ID, PANEL_ORDER } from './mount.ts'
export type { HubRemote, HubSnapshot, HubSource } from './hub-source.ts'
export type { LiteracyHubActions, LiteracyPageInjected, LiteracyPageProps } from './LiteracyPage.tsx'
export type { StudentFeedback, StudentHubData } from './StudentHub.tsx'
export type { TeacherHubActions, TeacherHubData } from './TeacherHub.tsx'
// 수업 만들기 · 오른쪽 판 수업 편집(U1-studio): 다른 작업이 판에 탭과 동작을 더한다.
export { STUDIO_KIND, STUDIO_TAB_ID } from './studio/mount.ts'
export type { StudioContributions } from './studio/mount.ts'
export type { StudioActions, StudioBodyProps, StudioNextStep, StudioTabDefinition, StudioTabRegistry } from './studio/registry.ts'
// 학생 수업 대화 화면(U2-student-cards): 다른 작업이 활동 종류마다 카드를 더한다.
export { DEFAULT_LESSON_VIEWS, LESSON_TAB_KINDS } from './lesson/mount.ts'
export type { LessonContributions } from './lesson/mount.ts'
export type { LessonActions, LessonActivityView, LessonActivityViewProps, LessonTab, LessonViewRegistry } from './lesson/registry.ts'
// 실시간 보기(U7-live): 허브가 진입 서비스 `literacyLive`로 화면을 연다.
export { LIVE_PANEL_ID } from './live/mount.ts'
export type { LiveNavigator } from './live/mount.ts'
export type { LiveTarget } from './live/model.ts'
// 돌아보기 · 선생님께 내기 · 학생 성장 지도(U5-submit-growth).
export { feedbackEntries, feedbackLevel, growthOf, LEVEL_POINTS, PENDING_POINTS } from './growth/model.ts'
export type { FeedbackEntry, GrowthDomain, GrowthView } from './growth/model.ts'
export type { GrowthRemote, GrowthSnapshot, GrowthSource } from './growth/source.ts'
export { REFLECT_VIEW, SUBMIT_PANEL_ID } from './submit/mount.ts'
export type { PlanEntry, SubmitControl, SubmitRemote } from './submit/control.ts'
export { ActivityFrame, ChipField, ResolvedLine, SaveRow, Segmented, StageBar, TextField, ToggleChip, useSave } from './lesson/parts.tsx'

/**
 * Remote `literacy`를 올리고 레일 칸과 화면을 붙인다.
 * @param ctx - Client 플러그인 수명.
 * @returns 붙인 것을 모두 거두는 해제 함수.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const unmount = await mountLiteracy(ctx, remote)
  // 실시간 보기 · 학생 '선생님 힌트' 카드(U7-live).
  mountLive(ctx)
  return unmount
}
