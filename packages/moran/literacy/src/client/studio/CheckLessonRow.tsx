/**
 * `check_lesson` 도구 줄(`tool.call.toolview` key `check_lesson`): 기록된 호출과 결과만으로 그린다.
 * 결과 `meta`(`LessonCheckMeta`)는 선 너머 값이라 여기서 확인하고, 맞지 않으면 개수 없이 '점검함'만 보인다.
 */

import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { LessonCheckMeta } from '@morancode/literacy/types'
import type { LiteracyT } from '../parts.tsx'
import { StudioIcon } from './icons.tsx'
import css from './Studio.module.css'

/** 도구 이름. Host `src/authoring/check-tool.ts`의 `CHECK_LESSON_TOOL`과 같다. */
export const CHECK_LESSON_TOOL = 'check_lesson'

/**
 * 결과 `meta`를 확인한다.
 * @param meta - 기록된 값.
 * @returns 요약, 또는 꼴이 맞지 않으면 `null`.
 */
export function readCheckMeta(meta: unknown): LessonCheckMeta | null {
  if (typeof meta !== 'object' || meta === null) return null
  const { status, errors, warnings } = meta as Record<string, unknown>
  if ((status !== 'ready' && status !== 'warnings' && status !== 'invalid') || typeof errors !== 'number' || typeof warnings !== 'number') return null
  return { status, errors, warnings }
}

/**
 * 줄에 보일 상태 글.
 * @param props - 도구 줄 속성.
 * @param t - 번역 함수.
 * @returns 상태 글.
 */
export function checkRowText(props: ToolCallViewProps, t: LiteracyT): string {
  if (props.phase === 'preparing' || !('kind' in props.block)) return t('tool.check.running')
  const { block } = props
  if (block.isError) return t('tool.check.failed')
  const meta = readCheckMeta(block.meta)
  if (meta === null) return t('tool.check.done')
  if (meta.status === 'ready') return t('tool.check.ready')
  return t('tool.check.problems', { errors: meta.errors, warnings: meta.warnings })
}

/**
 * `check_lesson` 줄.
 * @param props - 도구 줄 속성과 번역 함수.
 * @returns 한 줄.
 */
export function CheckLessonRow(props: ToolCallViewProps & PropsLocale<'literacy'>): ReactNode {
  return (
    <div className={css.notice} role="status">
      <StudioIcon name="check" size={14} />
      <span>{checkRowText(props, props.t)}</span>
    </div>
  )
}
