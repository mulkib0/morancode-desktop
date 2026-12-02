/**
 * 반 서비스가 주고받는 불투명 id. 서버(또는 로컬 제공자)가 만든 값이고 소비자는 비교 · 전달만 한다.
 * 서버 계약은 uuid 문자열과 10진 정수 커서 문자열이지만, 소비자는 꼴을 믿지 않는다.
 * @module @morancode/literacy/classroom/ids
 */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** moran.school 반 id. */
export type ClassroomId = Branded<'ClassroomId'>
/** 서버에 올린 수업 id. 수업 폴더 이름(`LessonId`)과 다르다. */
export type ClassLessonId = Branded<'ClassLessonId'>
/** 수업 버전 id. */
export type ClassVersionId = Branded<'ClassVersionId'>
/** 반 배포 id. */
export type DeploymentId = Branded<'DeploymentId'>
/** 수업 대화(중계 단위) id. 데스크톱 세션 id와 다르다. */
export type ClassSessionId = Branded<'ClassSessionId'>
/** 제출 id. */
export type SubmissionId = Branded<'SubmissionId'>
/** 나눔 id. */
export type ShareId = Branded<'ShareId'>
/** moran.school 사용자 id(선생님 · 학생). */
export type ClassUserId = Branded<'ClassUserId'>
/** 학교 id. */
export type OrganizationId = Branded<'OrganizationId'>
/** 중계 커서: 지시 · 알림 · 메시지 · 이정표 id. 받은 값을 그대로 다음 요청에 넘긴다. */
export type RelayCursor = Branded<'RelayCursor'>
/** 나눈 수업 목록의 다음 쪽 커서. 받은 값을 그대로 넘긴다. */
export type ShareCursor = Branded<'ShareCursor'>
