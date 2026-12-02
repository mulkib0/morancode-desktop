/**
 * 수업 편집 판의 기본 탭 다섯(시안 `STUDIO_TABS`). 순서는 10 간격이라 다른 작업이 사이나 뒤에 탭을 넣는다
 * (예: '시험' 60, '점검' 70, '바뀐 점' 80).
 */

import { ActivitiesPane, AgentsPane, LessonPane, RubricPane, ScopePane } from './panes.tsx'
import type { StudioNextStep, StudioTabDefinition } from './registry.ts'

/** '학생으로 시험' 단계 단추. 시험 작업이 `StudioActions.testAsStudent`를 채우기 전에는 잠긴다. */
export const TEST_AS_STUDENT_STEP: StudioNextStep = {
  label: t => t('studio.next.test'),
  run: (_go, actions, draft) => { actions.testAsStudent?.(draft) },
  disabled: actions => actions.testAsStudent === undefined,
}

/** 기본 탭 id. */
export const STUDIO_TAB_IDS = { lesson: 'lesson', agents: 'agents', activities: 'activities', scope: 'scope', rubric: 'rubric' } as const

/** 기본 탭 다섯. */
export const DEFAULT_STUDIO_TABS: readonly StudioTabDefinition[] = [
  { id: STUDIO_TAB_IDS.lesson, order: 10, icon: 'cap', label: t => t('studio.tab.lesson'), Body: LessonPane, next: TEST_AS_STUDENT_STEP },
  {
    id: STUDIO_TAB_IDS.agents,
    order: 20,
    icon: 'book',
    label: t => t('studio.tab.agents'),
    Body: AgentsPane,
    next: { label: t => t('studio.next.scope'), run: (go) => { go(STUDIO_TAB_IDS.scope) } },
  },
  { id: STUDIO_TAB_IDS.activities, order: 30, icon: 'list', label: t => t('studio.tab.activities'), Body: ActivitiesPane },
  { id: STUDIO_TAB_IDS.scope, order: 40, icon: 'shield', label: t => t('studio.tab.scope'), Body: ScopePane },
  { id: STUDIO_TAB_IDS.rubric, order: 50, icon: 'chart', label: t => t('studio.tab.rubric'), Body: RubricPane, next: TEST_AS_STUDENT_STEP },
]
