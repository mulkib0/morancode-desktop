/**
 * 학생 허브 '오늘 할 수업' 카드(시안 `studentHub({ state: 'new' })` · `lessonCard()`): 받은 수업 가운데 아직 이 컴퓨터에서 대화를
 * 시작하지 않은 것. 새 수업은 '새 수업' 꼬리표와 '살펴보기', 추가한 수업은 '시작', 열리기 전 수업은 여는 때를 보인다.
 * 할 수업이 없고 오늘 낸 수업이 있으면 허브는 '오늘 한 수업'(시안 `studentHub({ state: 'after' })`) 카드에 '냈어요'를 보인다.
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DeploymentId, InboxItem, StudentInbox } from '@morancode/literacy/types'
import type { SubmittedLesson } from '../growth/model.ts'
import { LessonCard, type LiteracyT } from '../parts.tsx'
import css from '../deploy/Class.module.css'
import hubCss from '../Hub.module.css'
import { whenText, type ClassText } from '../deploy/text.ts'

/** 카드 동작. 없으면 단추가 잠긴다. */
export interface TodayActions {
  /** 수업 추가 확인 창을 연다. */
  readonly review?: (item: InboxItem) => void
  /** 추가한 수업의 새 대화를 연다. */
  readonly start?: (deploymentId: DeploymentId) => void
}

/**
 * 오늘 할 수업: 이 컴퓨터에서 대화를 시작하지 않은 받은 수업.
 * @param inbox - 받은 수업.
 * @returns 카드에 올릴 수업, 받은 순서.
 */
export function todayItems(inbox: StudentInbox): readonly InboxItem[] {
  return inbox.items.filter(item => !item.started)
}

/**
 * 오늘 한 수업: 이 컴퓨터에서 대화를 시작했고, 오늘(이 컴퓨터의 날짜) 낸 받은 수업.
 * @param inbox - 받은 수업.
 * @param submitted - 낸 제출.
 * @param now - 지금.
 * @returns 카드에 올릴 수업, 받은 순서.
 */
export function doneTodayItems(inbox: StudentInbox, submitted: readonly SubmittedLesson[], now: Date): readonly InboxItem[] {
  const today = now.toDateString()
  const done = new Set(submitted.filter(entry => new Date(entry.submittedAt).toDateString() === today).map(entry => entry.deploymentId))
  return inbox.items.filter(item => item.started && done.has(item.deploymentId))
}

function metaOf(item: InboxItem, t: ClassText['t']): string[] {
  const { summary } = item
  return [
    item.teacherName,
    ...summary.grade !== null && summary.subject !== null ? [t('receive.target', { grade: summary.grade, subject: summary.subject })] : [],
    ...summary.periods === null ? [] : [t('receive.sessions', { count: summary.periods })],
  ]
}

/**
 * 오늘 한 수업 카드들: 꼬리에 '냈어요'.
 * @param props - 수업, 글, 허브 번역.
 * @returns 카드 목록.
 */
export function DoneCards(props: { readonly items: readonly InboxItem[]; readonly text: ClassText; readonly t: LiteracyT }): ReactNode {
  return props.items.map(item => (
    <LessonCard
      key={item.deploymentId}
      name={item.lessonTitle}
      meta={metaOf(item, props.text.t)}
      domains={item.summary.domains}
      t={props.t}
      foot={<span className={hubCss.meta}>{props.t('student.submitted')}</span>}
    />
  ))
}

/**
 * 오늘 할 수업 카드들.
 * @param props - 받은 수업, 글, 허브 번역, 동작.
 * @returns 카드 목록.
 */
export function TodayCards(props: {
  readonly inbox: StudentInbox
  readonly text: ClassText
  readonly t: LiteracyT
  readonly actions: TodayActions
}): ReactNode {
  const { inbox, text, actions } = props
  const { t } = text
  return todayItems(inbox).map((item) => {
    const { summary } = item
    const meta = metaOf(item, t)
    const badge = item.isNew
      ? <span className={`${css.pill} ${css.rose}`}>{t('receive.new')}</span>
      : item.hasNewVersion ? <span className={css.pill}>{t('receive.newVersion')}</span> : null
    const review = actions.review
    const start = actions.start
    const button = item.isNew ? (
      <Button variant="primary" size="sm" disabled={review === undefined} onClick={review === undefined ? undefined : () => { review(item) }}>
        {t('receive.review')}
      </Button>
    ) : item.locked ? null : (
      <Button variant="primary" size="sm" disabled={start === undefined} onClick={start === undefined ? undefined : () => { start(item.deploymentId) }}>
        {t('receive.start')}
      </Button>
    )
    return (
      <LessonCard
        key={item.deploymentId}
        tone="today"
        name={item.lessonTitle}
        meta={meta}
        domains={summary.domains}
        t={props.t}
        badge={badge}
        foot={(
          <>
            {item.locked && item.opensAt !== null ? <span className={`${css.when} ${hubCss.meta}`}>{t('receive.locked', { when: whenText(text, item.opensAt, inbox.schedule) })}</span> : null}
            {button}
          </>
        )}
      />
    )
  })
}
