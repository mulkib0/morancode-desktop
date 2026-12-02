/**
 * 수업 편집 화면이 쓰는 목록. Host의 `src/bundle/catalog.ts`와 같은 값이다(Client는 Host 소스를 가져올 수 없다).
 * 두 곳이 같은지는 `tests/studio.client.spec.tsx`가 확인한다. 화면 이름과 설명은 사전(`activity.<kind>`)이 고른다.
 */

import type { ActivityKind, DomainId, LessonTemplateId, LessonToolId, PermissionCeiling, TeacherView } from '@morancode/literacy/types'

/** 영역 id, 표시 순서대로. */
export const STUDIO_DOMAINS: readonly DomainId[] = ['d1', 'd2', 'd3', 'd4']

/** 활동 종류와 기본 영역, '활동 더하기' 메뉴 순서대로. */
export const STUDIO_ACTIVITY_KINDS: readonly (readonly [kind: ActivityKind, domain: DomainId])[] = [
  ['predict-first', 'd1'],
  ['refine-question', 'd2'],
  ['verify-answer', 'd1'],
  ['find-bias', 'd1'],
  ['divide-work', 'd3'],
  ['criteria-and-plan', 'd3'],
  ['review-agent-work', 'd3'],
  ['change-rules', 'd4'],
  ['reflect', 'd1'],
]

/** 만들기 창의 틀과 그 틀이 미리 넣는 활동 종류, 창 순서대로. */
export const STUDIO_TEMPLATES: readonly (readonly [id: LessonTemplateId, kinds: readonly ActivityKind[]])[] = [
  ['blank', []],
  ['verify-answer', ['predict-first', 'refine-question', 'verify-answer', 'reflect']],
  ['delegate', ['divide-work', 'criteria-and-plan', 'review-agent-work', 'reflect']],
  ['change-rules', ['predict-first', 'change-rules', 'reflect']],
  ['remix', []],
]

/** 권한 선택지. 마지막 `full`은 수업에서 고를 수 없어 늘 잠겨 있다. */
export const STUDIO_PERMISSIONS: readonly (PermissionCeiling | 'full')[] = ['read-only', 'workspace-write', 'full']

/** 도구 줄 순서. */
export const STUDIO_TOOLS: readonly LessonToolId[] = ['read-files', 'write-files', 'preview', 'web-search', 'run-commands']

/** 선생님이 보는 범위, 좁은 것부터. */
export const STUDIO_VIEWS: readonly TeacherView[] = ['submissions', 'milestones', 'conversation']

/** 수업 제작 프리셋 id. Host `src/authoring/preset.ts`의 `LESSON_AUTHORING_PRESET`과 같다. */
export const AUTHORING_PRESET = 'lesson-authoring'

/**
 * 활동 종류의 기본 영역.
 * @param kind - 활동 종류.
 * @returns 기본 영역.
 */
export function kindDomain(kind: ActivityKind): DomainId {
  return (STUDIO_ACTIVITY_KINDS.find(([id]) => id === kind) as readonly [ActivityKind, DomainId])[1]
}
