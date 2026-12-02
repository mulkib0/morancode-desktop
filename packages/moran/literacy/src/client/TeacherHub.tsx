/**
 * 선생님 허브(시안 `teacherHub()`): 왼쪽에 지금 열린 수업과 내 수업 플러그인, 오른쪽에 검토할 것과 내 수업이 다루는 영역.
 * 열린 수업 · 검토 수는 반 서비스가 생기기 전까지 빈 상태다. 각 구획은 `TeacherHubData`의 칸 하나를 읽으니,
 * 데이터를 더하는 작업은 그 칸과 구획 하나만 고친다.
 */

import type { ReactNode } from 'react'
import type { LessonId, LessonSummary, LessonTemplateId, ReviewInbox, TeacherClasses } from '@morancode/literacy/types'
import { DeploymentFoot, LiveClassCards, teacherHubView, type TeacherClassActions } from './deploy/HubParts.tsx'
import type { ClassText } from './deploy/text.ts'
import css from './Hub.module.css'
import { TeacherDomainMap } from './DomainMap.tsx'
import { HubSection, LessonCard, lessonMeta, LessonStatusBadge, StatTiles, type LiteracyT } from './parts.tsx'
import { forkedLine, ReviewLines, ShareButton, type ReviewHubCardActions } from './review/HubParts.tsx'
import type { ReviewT } from './review/model.ts'

/** 선생님 허브가 그리는 값. */
export interface TeacherHubData {
  /** 수업 묶음 루트의 수업. */
  readonly lessons: readonly LessonSummary[]
  /** 검토할 제출물 수. 반 서비스가 없으면 `null`. */
  readonly submissions: number | null
  /** 선생님 배포와 그 제출(U6-review). 반 서비스가 없으면 `null`. */
  readonly review: ReviewInbox | null
  /** 답하지 않은 도움 요청 수. 반 서비스가 없으면 `null`. */
  readonly helpRequests: number | null
  /** 반 배포 목록. 반 서비스가 없으면 `null`. */
  readonly classes: TeacherClasses | null
  /** 지금 열린 반(`LiveClassEntry.key`)마다 참여 · 도움 요청 수. 읽지 못한 반은 없다. */
  readonly pulse: ReadonlyMap<string, { readonly joined: number; readonly help: number }>
  /** 지금(밀리초). 열린 수업 · 열리기 전 배포를 가른다. */
  readonly now: number
}

/** 선생님 허브의 동작. 없는 동작의 단추는 잠긴다. */
export interface TeacherHubActions extends TeacherClassActions, ReviewHubCardActions {
  /** 수업 플러그인 만들기 창을 연다. 틀을 주면 그 틀을 골라 둔다. */
  readonly createLesson?: (template?: LessonTemplateId) => void
  /** 다른 선생님이 나눈 수업 목록을 연다. */
  readonly openShared?: () => void
  /** 수업 하나를 연다. */
  readonly openLesson?: (id: LessonId) => void
}

/**
 * 선생님 허브 본문.
 * @param props - 데이터, 동작, 번역 함수.
 * @returns 두 단 허브.
 */
export function TeacherHub(props: {
  readonly data: TeacherHubData
  readonly actions: TeacherHubActions
  readonly classText: ClassText
  readonly reviewText: ReviewT
  readonly t: LiteracyT
}): ReactNode {
  const { data, actions, t, classText, reviewText } = props
  const { openLesson } = actions
  const view = data.classes === null ? null : teacherHubView(data.classes, data.now)
  const live = view === null ? [] : view.live
  const deploymentFoot = (id: LessonId): ReactNode => {
    if (data.classes === null || view === null) return null
    const deployment = view.byFolder.get(id)
    if (deployment === undefined) return <span className={css.meta}>{t('teacher.lessons.undeployed')}</span>
    return <DeploymentFoot deployment={deployment} schedule={data.classes.schedule} now={data.now} text={classText} actions={actions} />
  }
  return (
    <div className={css.hub}>
      <div className={css.col}>
        <HubSection title={t('teacher.live')} empty={live.length === 0 ? t('teacher.live.empty') : undefined}>
          {data.classes === null
            ? null
            : (
              <LiveClassCards entries={live} pulse={data.pulse} schedule={data.classes.schedule} text={classText} t={t} actions={actions} />
            )}
        </HubSection>
        <HubSection title={t('teacher.lessons')} empty={data.lessons.length === 0 ? t('teacher.lessons.empty') : undefined}>
          {data.lessons.map(lesson => (
            <LessonCard
              key={lesson.id}
              name={lesson.name}
              meta={[...lessonMeta(lesson, t), ...[forkedLine(data.classes, lesson.id, reviewText)].filter(line => line !== null)]}
              domains={lesson.domains}
              t={t}
              badge={<LessonStatusBadge lesson={lesson} t={t} />}
              {...openLesson === undefined ? {} : { onOpen: () => { openLesson(lesson.id) } }}
              foot={(
                <>
                  {deploymentFoot(lesson.id)}
                  <ShareButton lessonId={lesson.id} name={lesson.name} actions={actions} t={reviewText} />
                </>
              )}
            />
          ))}
        </HubSection>
      </div>
      <div className={css.col}>
        <HubSection title={t('teacher.review')}>
          <StatTiles items={[
            { label: t('teacher.review.submissions'), value: data.submissions },
            { label: t('teacher.review.help'), value: data.helpRequests },
          ]} />
          <ReviewLines review={data.review} actions={actions} t={reviewText} />
        </HubSection>
        <HubSection title={t('teacher.domains')}>
          <TeacherDomainMap
            lessons={data.lessons}
            t={t}
            {...actions.createLesson === undefined ? {} : { onCreate: actions.createLesson }}
          />
        </HubSection>
      </div>
    </div>
  )
}
