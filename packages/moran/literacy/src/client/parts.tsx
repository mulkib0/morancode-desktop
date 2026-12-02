/**
 * 허브의 조각: 구획 머리, 빈 상태, 영역 꼬리표, 수업 카드, 숫자 칸. 선생님 허브와 학생 허브가 같이 쓴다.
 * 시안 `lessonCard()` · `dt()` · `.sec-h` · `.stats`를 옮겼다.
 */

import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { DomainId, LessonSummary } from '@morancode/literacy/types'
import css from './Hub.module.css'
import { LiteracyIcon, type LiteracyIconName } from './icons.tsx'

/** 이 패키지 사전의 번역 함수. */
export type LiteracyT = TranslateNS<'literacy'>

/**
 * 구획 하나: 머리와 내용. 빈 상태 글을 주면 내용 대신 그 글을 보인다.
 * @param props - 머리 글, 빈 상태 글(데이터가 없을 때만), 내용.
 * @returns 구획.
 */
export function HubSection(props: {
  readonly title: string
  readonly empty?: string | undefined
  readonly children?: ReactNode
}): ReactNode {
  return (
    <section className={css.col} aria-label={props.title}>
      <h4 className={css.secHead}>{props.title}</h4>
      {props.empty === undefined ? props.children : <p className={css.empty}>{props.empty}</p>}
    </section>
  )
}

/**
 * 영역 꼬리표.
 * @param props - 영역과 번역 함수.
 * @returns 영역 색의 작은 꼬리표.
 */
export function DomainTag({ domain, t }: { readonly domain: DomainId; readonly t: LiteracyT }): ReactNode {
  return <span className={`${css.dtag} ${css[domain]}`}>{t(`domain.${domain}`)}</span>
}

/** 수업 카드의 모양. */
export type LessonCardTone = 'plain' | 'today' | 'live'

/**
 * 수업 카드 하나. 시안 `lessonCard()`처럼 아이콘 · 이름 · 메타 줄 · 꼬리표 · 발 줄로 그린다.
 * @param props - 이름, 메타 글, 영역, 머리 오른쪽 꼬리표, 발 줄 오른쪽 내용, 모양, 아이콘.
 * @returns 카드.
 */
export function LessonCard(props: {
  readonly name: string
  readonly meta: readonly string[]
  readonly domains: readonly DomainId[]
  readonly t: LiteracyT
  readonly badge?: ReactNode
  readonly foot?: ReactNode
  readonly tone?: LessonCardTone
  readonly icon?: LiteracyIconName
  /** 있으면 수업 이름이 그 수업을 여는 단추가 된다. */
  readonly onOpen?: () => void
}): ReactNode {
  const tone = props.tone ?? 'plain'
  return (
    <article className={`${css.lesson} ${tone === 'plain' ? '' : css[tone]}`}>
      <div className={css.lessonTop}>
        <span className={css.lessonIcon}><LiteracyIcon name={props.icon ?? 'cap'} size={18} /></span>
        <div>
          <h4>{props.onOpen === undefined ? props.name : <button type="button" className={css.lessonOpen} onClick={props.onOpen}>{props.name}</button>}</h4>
          <span className={css.meta}>{props.meta.map(item => <span key={item}>{item}</span>)}</span>
        </div>
        {props.badge}
      </div>
      <div className={css.lessonFoot}>
        {props.domains.map(domain => <DomainTag key={domain} domain={domain} t={props.t} />)}
        <span className={css.spacer} />
        {props.foot}
      </div>
    </article>
  )
}

/**
 * 수업 목록 줄의 메타 글: 대상 · 차시 · 버전 가운데 있는 것만.
 * @param lesson - 수업 목록 줄.
 * @param t - 번역 함수.
 * @returns 메타 글 목록.
 */
export function lessonMeta(lesson: LessonSummary, t: LiteracyT): string[] {
  const meta: string[] = []
  if (lesson.grade !== null && lesson.subject !== null) meta.push(t('lesson.target', { grade: lesson.grade, subject: lesson.subject }))
  if (lesson.sessions !== null) meta.push(t('lesson.sessions', { count: lesson.sessions }))
  if (lesson.version !== null) meta.push(t('lesson.version', { version: lesson.version }))
  return meta
}

/**
 * 검증 상태 꼬리표. 쓸 수 있는 수업에는 없다.
 * @param props - 수업 목록 줄과 번역 함수.
 * @returns 오류 · 경고 수 꼬리표, 또는 `null`.
 */
export function LessonStatusBadge({ lesson, t }: { readonly lesson: LessonSummary; readonly t: LiteracyT }): ReactNode {
  if (lesson.status === 'ready') return null
  return lesson.status === 'invalid'
    ? <span className={`${css.status} ${css.invalid}`}>{t('lesson.status.invalid', { count: lesson.errors })}</span>
    : <span className={css.status}>{t('lesson.status.warnings', { count: lesson.warnings })}</span>
}

/**
 * 숫자 칸 묶음. 값을 아직 모르면 `–`를 보인다.
 * @param props - 칸마다 이름과 값.
 * @returns 두 칸 격자.
 */
export function StatTiles({ items }: { readonly items: readonly { readonly label: string; readonly value: number | null }[] }): ReactNode {
  return (
    <div className={css.stats}>
      {items.map(item => (
        <div key={item.label} className={css.stat}>
          <b>{item.value === null ? '–' : item.value}</b>
          <small>{item.label}</small>
        </div>
      ))}
    </div>
  )
}
