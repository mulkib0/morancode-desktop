/**
 * `main` 화면 `literacy`: 머리 줄과, 계정 역할에 따라 선생님 허브 또는 학생 허브. 역할을 모르면(로그인 없이 연 실행) 선생님 허브다.
 * 연수 코드 계정은 서버가 리터러시 API를 거절하므로 허브 대신 한 줄 안내만 그린다(`hubTraining`).
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ClassHub } from './deploy/class-source.ts'
import type { ClassText } from './deploy/text.ts'
import { feedbackEntries, growthOf } from './growth/model.ts'
import type { GrowthSnapshot } from './growth/source.ts'
import { hubTraining, type HubSnapshot } from './hub-source.ts'
import type { ReviewT } from './review/model.ts'
import type { ReviewInboxSnapshot } from './review/source.ts'
import type { TodayActions } from './receive/TodayCards.tsx'
import css from './Hub.module.css'
import { LiteracyIcon } from './icons.tsx'
import { StudentHub, type StudentHubData } from './StudentHub.tsx'
import { TeacherHub, type TeacherHubActions, type TeacherHubData } from './TeacherHub.tsx'

/** 허브의 동작. 없는 동작의 단추는 잠긴다. */
export interface LiteracyHubActions extends TeacherHubActions, TodayActions {
  /** 학생: 수업 코드로 수업을 더하는 창을 연다. */
  readonly addLesson?: () => void
}

/** `main` 등록이 주입하는 값. */
export interface LiteracyPageInjected {
  /** 허브 스냅숏, 반 데이터(반 배포 · 받은 수업), 학생의 내 제출(성장 지도 · 피드백). */
  readonly hooks: {
    readonly hub: HostObservable<HubSnapshot>
    readonly classes: HostObservable<ClassHub>
    readonly growth: HostObservable<GrowthSnapshot>
    /** 선생님 배포와 그 제출(U6-review, 허브 '검토할 것'). */
    readonly review: HostObservable<ReviewInboxSnapshot>
  }
  /** 실패한 읽기를 다시 한다. */
  readonly onRetry: () => void
  /** 허브 동작. */
  readonly actions: LiteracyHubActions
  /** 반 배포 · 받기 조각의 화면 언어 글. */
  readonly classText: () => ClassText
  /** 검토 · 나누기 조각의 번역 함수(U6-review). */
  readonly reviewText: () => ReviewT
}

/** `main` 화면 속성. */
export type LiteracyPageProps = PropsRuntime<'main'> & InjectFace<LiteracyPageInjected> & PropsLocale<'literacy'>

/**
 * AI 리터러시 화면.
 * @param props - 슬롯 런타임 속성, 주입 값, 번역 함수.
 * @returns 화면.
 */
export function LiteracyPage(props: LiteracyPageProps): ReactNode {
  const { t, actions } = props
  const create = actions.createLesson
  const hub = props.useHub(snapshot => snapshot)
  const classes = props.useClasses(snapshot => snapshot)
  const submissions = props.useGrowth(snapshot => snapshot)
  const review = props.useReview(snapshot => snapshot.kind === 'ready' ? snapshot.inbox : null)
  const classText = props.classText()
  const now = Date.now()
  const student = hub.kind === 'ready' && hub.account.role === 'student'
  const training = hubTraining(hub)
  return (
    <div className={css.page}>
      <header className={css.head}>
        <h3>{t('panel')}</h3>
        {hub.kind !== 'ready' || training ? null : student ? (
          <Button variant="outline" icon={<LiteracyIcon name="plus" size={14} />} disabled={actions.addLesson === undefined} onClick={actions.addLesson}>
            {t('hub.add')}
          </Button>
        ) : (
          <>
            <Button variant="outline" icon={<LiteracyIcon name="share" size={14} />} disabled={actions.openShared === undefined} onClick={actions.openShared}>
              {t('hub.shared')}
            </Button>
            <Button
              variant="primary"
              icon={<LiteracyIcon name="plus" size={14} />}
              disabled={create === undefined}
              onClick={create === undefined ? undefined : () => { create() }}
            >
              {t('hub.create')}
            </Button>
          </>
        )}
      </header>
      {hub.kind === 'loading' ? <p className={css.notice}>{t('hub.loading')}</p> : null}
      {hub.kind === 'failed' ? (
        <p className={css.notice} role="alert">
          {t('hub.failed')}
          <Button variant="outline" size="sm" onClick={props.onRetry}>{t('hub.retry')}</Button>
        </p>
      ) : null}
      {training ? <p className={css.notice}>{t('hub.training')}</p> : null}
      {hub.kind !== 'ready' || training ? null : student
        ? <StudentHub data={{ lessons: hub.listing.lessons, ...growthData(submissions), inbox: classes.kind === 'student' ? classes.inbox : null }} actions={actions} classText={classText} t={t} />
        : (
          <TeacherHub
            data={{ lessons: hub.listing.lessons, submissions: review?.unreviewed ?? null, review, ...teacherClassData(classes), now }}
            actions={actions}
            classText={classText}
            reviewText={props.reviewText()}
            t={t}
          />
        )}
    </div>
  )
}

/**
 * 학생 허브의 성장 지도 · 피드백 칸(U5-submit-growth).
 * @param submissions - 내 제출. 없으면 `null`.
 * @returns 성장 지도와 피드백.
 */
function growthData(submissions: GrowthSnapshot): Pick<StudentHubData, 'growth' | 'feedback'> {
  return submissions === null ? { growth: null, feedback: [] } : { growth: growthOf(submissions), feedback: feedbackEntries(submissions) }
}

/**
 * 허브에 넘길 반 데이터: 반 배포 목록, 열린 반마다 참여 · 도움 요청 수, 도움 요청 합계(반 데이터가 없으면 `null`).
 * @param classes - 반 데이터 스냅숏.
 * @returns 선생님 허브 데이터 칸.
 */
export function teacherClassData(classes: ClassHub): Pick<TeacherHubData, 'classes' | 'pulse' | 'helpRequests'> {
  if (classes.kind !== 'teacher') return { classes: null, pulse: new Map(), helpRequests: null }
  const help = [...classes.pulse.values()].reduce((sum, pulse) => sum + pulse.help, 0)
  return { classes: classes.classes, pulse: classes.pulse, helpRequests: help }
}
