/**
 * `review_lesson` 도구 줄(`tool.call.toolview` key `review_lesson`, 시안 '시험 문장 4개 다시 물음'): 기록된 호출과 결과만으로 그린다.
 * 결과 `meta`(`LessonReviewMeta`)는 선 너머 값이라 여기서 확인하고, 맞지 않으면 개수 없이 '점검함'만 보인다.
 */

import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { LessonReviewMeta } from '@morancode/literacy/types'
import type { LiteracyT } from '../parts.tsx'
import { StudioIcon } from '../studio/icons.tsx'
import studio from '../studio/Studio.module.css'

/** 도구 이름. Host `src/check/tool.ts`의 `REVIEW_LESSON_TOOL`과 같다. */
export const REVIEW_LESSON_TOOL = 'review_lesson'

const STATES: readonly LessonReviewMeta['state'][] = ['unchecked', 'stale', 'warnings', 'tests-pending', 'ready']

/**
 * 결과 `meta`를 확인한다.
 * @param meta - 기록된 값.
 * @returns 요약, 또는 꼴이 맞지 않으면 `null`.
 */
export function readReviewMeta(meta: unknown): LessonReviewMeta | null {
  if (typeof meta !== 'object' || meta === null) return null
  const { state, warnings, tests } = meta as Record<string, unknown>
  if (!STATES.includes(state as LessonReviewMeta['state']) || typeof warnings !== 'number' || typeof tests !== 'number') return null
  return { state: state as LessonReviewMeta['state'], warnings, tests }
}

/**
 * 줄에 보일 상태 글.
 * @param props - 도구 줄 속성.
 * @param t - 번역 함수.
 * @returns 상태 글.
 */
export function reviewRowText(props: ToolCallViewProps, t: LiteracyT): string {
  if (props.phase === 'preparing' || !('kind' in props.block)) return t('tool.review.running')
  const { block } = props
  if (block.isError) return t('tool.review.failed')
  const meta = readReviewMeta(block.meta)
  if (meta === null) return t('tool.review.done')
  const asked = t('tool.review.asked', { count: meta.tests })
  return meta.warnings === 0 ? asked : `${asked} · ${t('tool.review.warnings', { count: meta.warnings })}`
}

/**
 * `review_lesson` 줄.
 * @param props - 도구 줄 속성과 번역 함수.
 * @returns 한 줄.
 */
export function ReviewLessonRow(props: ToolCallViewProps & PropsLocale<'literacy'>): ReactNode {
  return (
    <div className={studio.notice} role="status">
      <StudioIcon name="checkC" size={14} />
      <span>{reviewRowText(props, props.t)}</span>
    </div>
  )
}
