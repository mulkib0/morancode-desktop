/**
 * 선생님 허브의 U6 조각: '검토할 것' 구획의 배포 줄(검토 전 수 · 제출물 검토 · 수업 돌아보기), '내 수업 플러그인' 카드의
 * '나누기' 단추와 '…수업을 고쳐 씀' 표시.
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DeploymentId, LessonId, ReviewInbox, TeacherClasses } from '@morancode/literacy/types'
import hubCss from '../Hub.module.css'
import { classesLabel, type ReviewT } from './model.ts'
import css from './Review.module.css'
import type { ReviewView } from './source.ts'

/** 허브의 검토 · 나누기 동작. 없는 동작의 단추는 잠긴다. */
export interface ReviewHubCardActions {
  /**
   * 검토 화면을 연다.
   * @param deploymentId - 배포.
   * @param view - 보기.
   */
  readonly openReview?: (deploymentId?: DeploymentId, view?: ReviewView) => void
  /**
   * 수업 나누기 창을 연다.
   * @param lessonId - 수업 폴더.
   * @param name - 수업 이름.
   */
  readonly shareLesson?: (lessonId: LessonId, name: string) => void
}

/**
 * '검토할 것' 구획의 배포 줄. 제출이 있는 배포만 보인다.
 * @param props - 검토 데이터, 동작, 번역 함수.
 * @returns 줄 목록. 보일 배포가 없으면 `null`.
 */
export function ReviewLines(props: {
  readonly review: ReviewInbox | null
  readonly actions: ReviewHubCardActions
  readonly t: ReviewT
}): ReactNode {
  const { review, actions, t } = props
  const open = actions.openReview
  const entries = (review?.deployments ?? []).filter(entry => entry.submissions.length > 0)
  if (entries.length === 0) return null
  return (
    <div className={`${css.root} ${css.list}`}>
      {entries.map(entry => (
        <div key={entry.deployment.id} className={css.li}>
          <div>
            <span>{entry.lessonTitle}</span>
            <small>{t('hub.review.line', { classes: classesLabel(entry, t), count: entry.submissions.filter(item => item.feedback === null).length })}</small>
          </div>
          <Button variant="outline" size="sm" disabled={open === undefined} onClick={open === undefined ? undefined : () => { open(entry.deployment.id, 'reflection') }}>
            {t('hub.reflection')}
          </Button>
          <Button variant="primary" size="sm" disabled={open === undefined} onClick={open === undefined ? undefined : () => { open(entry.deployment.id, 'submissions') }}>
            {t('hub.review.open')}
          </Button>
        </div>
      ))}
    </div>
  )
}

/**
 * 수업 폴더가 다른 선생님 수업을 고쳐 쓴 것이면 그 표시 글.
 * @param classes - 반 배포 목록. 없으면 `null`.
 * @param lessonId - 수업 폴더.
 * @param t - 번역 함수.
 * @returns '…수업을 고쳐 씀'. 아니면 `null`.
 */
export function forkedLine(classes: TeacherClasses | null, lessonId: LessonId, t: ReviewT): string | null {
  const forked = classes?.lessons.find(item => item.folder === lessonId)?.lesson.forkedFrom ?? null
  return forked === null ? null : t('hub.forked', { author: forked.authorName })
}

/**
 * '내 수업 플러그인' 카드의 '나누기' 단추.
 * @param props - 수업 폴더 · 이름, 동작, 번역 함수.
 * @returns 단추. 나누기 동작이 없으면 `null`.
 */
export function ShareButton(props: {
  readonly lessonId: LessonId
  readonly name: string
  readonly actions: ReviewHubCardActions
  readonly t: ReviewT
}): ReactNode {
  const share = props.actions.shareLesson
  if (share === undefined) return null
  return (
    <span className={hubCss.meta}>
      <Button variant="outline" size="sm" onClick={() => { share(props.lessonId, props.name) }}>{props.t('hub.share')}</Button>
    </span>
  )
}
