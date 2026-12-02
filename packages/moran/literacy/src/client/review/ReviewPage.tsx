/**
 * `main` 화면 `literacy-review`(시안 `reviewPage()` · `insightPage()`): 머리 줄(수업 이름, 배포 고르기, 제출물 · 수업 돌아보기),
 * 제출물 보기는 왼쪽 제출 목록과 오른쪽 제출 하나, 돌아보기 보기는 반 전체 흐름.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type {
  ClassSubmission, DeploymentId, DomainId, LessonId, ReflectionView, ReviewDeployment, ReviewRequest, SubmissionId, SubmissionReview,
} from '@morancode/literacy/types'
import { StudioIcon } from '../studio/icons.tsx'
import { classesLabel, deploymentLabel, nextPending } from './model.ts'
import { ReflectionPanel } from './ReflectionPanel.tsx'
import css from './Review.module.css'
import type { ReviewFocus, ReviewInboxSnapshot, ReviewView } from './source.ts'
import { SubmissionPanel } from './SubmissionPanel.tsx'

/** 검토 화면이 부르는 것. */
export interface ReviewCalls {
  /**
   * 제출 하나와 평가 기준 처음 값.
   * @param submissionId - 제출.
   * @returns 검토 값.
   */
  readonly submissionReview: (submissionId: SubmissionId) => Promise<RemoteResult<SubmissionReview>>
  /**
   * 피드백을 돌려준다.
   * @param submissionId - 제출.
   * @param request - 수준과 한 줄 피드백.
   * @returns 바뀐 제출.
   */
  readonly returnReview: (submissionId: SubmissionId, request: ReviewRequest) => Promise<RemoteResult<ClassSubmission>>
  /**
   * 반 전체 흐름.
   * @param deploymentId - 배포.
   * @returns 돌아보기.
   */
  readonly reflection: (deploymentId: DeploymentId) => Promise<RemoteResult<ReflectionView>>
  /**
   * 영역 이름(허브 사전).
   * @param domain - 영역.
   * @returns 이름.
   */
  readonly domainLabel: (domain: DomainId) => string
}

/** `main` 등록이 주입하는 값. */
export interface ReviewPageInjected extends ReviewCalls {
  /** 배포 · 제출과 화면이 보는 것. */
  readonly hooks: { readonly inbox: HostObservable<ReviewInboxSnapshot>; readonly focus: HostObservable<ReviewFocus> }
  /**
   * 보는 것을 바꾼다.
   * @param focus - 새 값.
   */
  readonly setFocus: (focus: ReviewFocus) => void
  /**
   * 배포 · 제출을 다시 읽는다.
   * @param quiet - 지난 값을 그대로 두고 읽는다.
   */
  readonly refresh: (quiet?: boolean) => void
  /** 그 수업 폴더로 수업 제작 대화를 열고 '바뀐 점' 탭을 고른다. 없으면 단추가 잠긴다. */
  readonly fixLesson?: (folder: LessonId) => void
}

/** `main` 화면 속성. */
export type ReviewPageProps = PropsRuntime<'main'> & InjectFace<ReviewPageInjected> & PropsLocale<'literacyReview'>

/**
 * 검토 화면.
 * @param props - 슬롯 런타임 속성, 주입 값, 번역 함수.
 * @returns 화면.
 */
export function ReviewPage(props: ReviewPageProps): ReactNode {
  const { t, refresh } = props
  const inbox = props.useInbox(snapshot => snapshot)
  const focus = props.useFocus(value => value)
  useEffect(() => { if (inbox.kind === 'none') refresh() }, [inbox.kind, refresh])
  const entry = inbox.kind === 'ready' ? inbox.inbox.deployments.find(item => item.deployment.id === focus.deploymentId) ?? inbox.inbox.deployments[0] : undefined
  return (
    <div className={`${css.root} ${css.page}`} data-literacy-review="">
      {inbox.kind === 'loading' || inbox.kind === 'none' ? <p className={css.notice}>{t('loading')}</p> : null}
      {inbox.kind === 'failed' ? (
        <p className={css.notice} role="alert">
          {t('failed')}
          <Button variant="outline" size="sm" onClick={() => { refresh() }}>{t('retry')}</Button>
        </p>
      ) : null}
      {inbox.kind === 'ready' && entry === undefined ? <p className={css.notice}>{t('review.empty')}</p> : null}
      {inbox.kind === 'ready' && entry !== undefined
        ? <Ready {...props} deployments={inbox.inbox.deployments} entry={entry} focus={focus} />
        : null}
    </div>
  )
}

function Ready(props: ReviewPageProps & {
  readonly deployments: readonly ReviewDeployment[]
  readonly entry: ReviewDeployment
  readonly focus: ReviewFocus
}): ReactNode {
  const { t, entry, focus, setFocus } = props
  const view = focus.view
  const go = (next: Partial<ReviewFocus>): void => { setFocus({ ...focus, deploymentId: entry.deployment.id, ...next }) }
  const fix = props.fixLesson
  const folder = entry.folder
  return (
    <>
      <header className={css.head}>
        <h3>{view === 'submissions' ? t('review.title', { lesson: entry.lessonTitle }) : t('reflection.title', { lesson: entry.lessonTitle })}</h3>
        {props.deployments.length > 1 ? (
          <select
            className={css.select}
            aria-label={t('deployment.pick')}
            value={entry.deployment.id}
            onChange={(event) => {
              setFocus({ ...focus, deploymentId: brandString<DeploymentId>(event.target.value), submissionId: null })
            }}
          >
            {props.deployments.map(item => <option key={item.deployment.id} value={item.deployment.id}>{deploymentLabel(item, t)}</option>)}
          </select>
        ) : <span className={css.meta}>{t('deployment.short', { version: entry.deployment.versionLabel, classes: classesLabel(entry, t) })}</span>}
        <div role="tablist" aria-label={t('view.label')} className={css.pills}>
          {(['submissions', 'reflection'] as const satisfies readonly ReviewView[]).map(item => (
            <button key={item} type="button" role="tab" className={css.chip} aria-selected={view === item} onClick={() => { go({ view: item }) }}>
              {t(`view.${item}`)}
            </button>
          ))}
        </div>
        {view === 'reflection' ? (
          <Button
            variant="primary"
            icon={<StudioIcon name="pencil" size={14} />}
            disabled={fix === undefined || folder === null}
            onClick={fix === undefined || folder === null ? undefined : () => { fix(folder) }}
          >
            {t('reflection.fix')}
          </Button>
        ) : null}
      </header>
      {view === 'submissions'
        ? <Submissions {...props} go={go} />
        : <ReflectionPanel key={entry.deployment.id} deploymentId={entry.deployment.id} load={props.reflection} t={t} />}
    </>
  )
}

function Submissions(props: ReviewPageProps & {
  readonly entry: ReviewDeployment
  readonly focus: ReviewFocus
  readonly go: (next: Partial<ReviewFocus>) => void
}): ReactNode {
  const { t, entry, focus, go } = props
  const [pendingOnly, setPendingOnly] = useState(false)
  const pending = entry.submissions.filter(item => item.feedback === null).length
  const submissions = pendingOnly
    ? entry.submissions.filter(item => item.feedback === null || item.id === focus.submissionId)
    : entry.submissions
  const current = submissions.find(item => item.id === focus.submissionId)
    ?? submissions.find(item => item.feedback === null)
    ?? submissions[0]
  const next = current === undefined ? null : nextPending(submissions, current.id)
  return (
    <div className={css.split}>
      <section className={css.sec} aria-label={t('review.list')}>
        <div className={css.secHead}>
          <b>{t('review.list')}</b>
          <span className={css.num}>{entry.submissions.length}</span>
          <span className={css.spacer} />
          <button type="button" className={css.chip} aria-pressed={pendingOnly} onClick={() => { setPendingOnly(!pendingOnly) }}>
            {t('review.pending', { count: pending })}
          </button>
        </div>
        {submissions.length === 0 ? <p className={css.notice}>{t('review.none')}</p> : (
          <div className={css.list}>
            {submissions.map(item => (
              <button
                key={item.id}
                type="button"
                className={css.li}
                aria-current={item === current}
                onClick={() => { go({ submissionId: item.id }) }}
              >
                <div>
                  <span>{item.student.name}</span>
                  <small>
                    <span className={css.num}>{timeOf(item.submittedAt)}</span>
                    {' · '}
                    {item.feedback !== null ? t('status.returned') : item === current ? t('status.current') : t('status.pending')}
                  </small>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
      {current === undefined ? <span /> : (
        <SubmissionPanel
          key={current.id}
          submission={current}
          calls={props}
          t={t}
          onReturned={() => { props.refresh(true) }}
          {...next === null ? {} : { onNext: () => { go({ submissionId: next }) } }}
        />
      )}
    </div>
  )
}

/**
 * 낸 때를 화면 시각(시:분)으로.
 * @param iso - ISO 시각.
 * @returns `HH:MM`.
 */
export function timeOf(iso: string): string {
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
