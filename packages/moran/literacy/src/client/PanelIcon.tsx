/** 레일 칸 `literacy`의 아이콘: 시안의 학사모(`cap`). 학생에게 아직 추가하지 않은 받은 수업이 있으면 점을 찍는다. */

import type { ReactNode } from 'react'
import type { HostObservable, InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { hasNewLesson, type ClassHub } from './deploy/class-source.ts'
import css from './deploy/Class.module.css'
import { LiteracyIcon } from './icons.tsx'

/** 레일 줄 등록이 주입하는 값. */
export interface LiteracyPanelIconInjected {
  /** 반 데이터(받은 수업). */
  readonly hooks: { readonly classes: HostObservable<ClassHub> }
}

/**
 * 레일 칸 아이콘.
 * @param props - 셸이 정한 크기와 반 데이터.
 * @returns 학사모 아이콘과, 새 수업이 있으면 점.
 */
export function LiteracyPanelIcon(props: PropsRuntime<'sidebar.panellist'> & InjectFace<LiteracyPanelIconInjected>): ReactNode {
  const dot = props.useClasses(hasNewLesson)
  return (
    <span className={css.railIcon}>
      <LiteracyIcon name="cap" size={props.size} />
      {dot ? <i className={css.railDot} aria-hidden="true" /> : null}
    </span>
  )
}
