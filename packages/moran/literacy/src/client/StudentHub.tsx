/**
 * 학생 허브(시안 `studentHub()`): 왼쪽에 오늘 할 수업과 내 수업, 오른쪽에 내 AI 리터러시 성장 지도와 선생님 피드백.
 * 성장 지도 · 피드백은 내 제출(`me/submissions`)에서 만든다. 각 구획은 `StudentHubData`의 칸 하나를 읽는다.
 */

import type { ReactNode } from 'react'
import type { LessonSummary, StudentInbox } from '@morancode/literacy/types'
import type { ClassText } from './deploy/text.ts'
import { DoneCards, doneTodayItems, TodayCards, todayItems, type TodayActions } from './receive/TodayCards.tsx'
import css from './Hub.module.css'
import { GrowthMap, type GrowthLevel } from './DomainMap.tsx'
import type { FeedbackEntry, GrowthView } from './growth/model.ts'
import { LiteracyIcon } from './icons.tsx'
import { HubSection, lessonMeta, type LiteracyT } from './parts.tsx'

/** 선생님 피드백 한 줄(`growth/model.ts`의 `feedbackEntries`). */
export type StudentFeedback = FeedbackEntry

/** 피드백 수준 → 허브 수준 글 키. */
const FEEDBACK_LEVEL: Readonly<Record<StudentFeedback['level'], GrowthLevel>> = { basic: 'basic', mid: 'intermediate', advanced: 'advanced' }

/** 학생 허브가 그리는 값. */
export interface StudentHubData {
  /** 학생 수업 폴더 루트의 수업. */
  readonly lessons: readonly LessonSummary[]
  /** 성장 지도(`growthOf(내 제출)`). 낸 수업이 없거나 반 서비스가 없으면 `null`. */
  readonly growth: GrowthView | null
  /** 돌려받은 선생님 피드백, 최근 것부터. */
  readonly feedback: readonly StudentFeedback[]
  /** 받은 수업(반 배포 · 수업 코드). 반 서비스가 없으면 `null`. */
  readonly inbox: StudentInbox | null
}

/**
 * 학생 허브 본문.
 * @param props - 데이터와 번역 함수.
 * @returns 두 단 허브.
 */
export function StudentHub(props: {
  readonly data: StudentHubData
  readonly actions: TodayActions
  readonly classText: ClassText
  readonly t: LiteracyT
}): ReactNode {
  const { data, t } = props
  const today = data.inbox === null ? [] : todayItems(data.inbox)
  // 할 수업이 없으면 오늘 낸 수업을 '오늘 한 수업'으로 보인다(시안 `studentHub({ state: 'after' })`).
  const done = today.length > 0 || data.inbox === null || data.growth === null
    ? []
    : doneTodayItems(data.inbox, data.growth.submitted, new Date())
  return (
    <div className={css.hub}>
      <div className={css.col}>
        <HubSection
          title={t(done.length > 0 ? 'student.done' : 'student.today')}
          empty={today.length === 0 && done.length === 0 ? t('student.today.empty') : undefined}
        >
          {data.inbox === null ? null : <TodayCards inbox={data.inbox} text={props.classText} t={t} actions={props.actions} />}
          <DoneCards items={done} text={props.classText} t={t} />
        </HubSection>
        <HubSection title={t('student.mine')} empty={data.lessons.length === 0 ? t('student.mine.empty') : undefined}>
          <ul className={css.list}>
            {data.lessons.map(lesson => (
              <li key={lesson.id} className={css.li}>
                <span className={css.lessonIcon}><LiteracyIcon name="cap" size={16} /></span>
                <div>
                  <span>{lesson.name}</span>
                  <small>{lessonMeta(lesson, t).join(' · ')}</small>
                </div>
              </li>
            ))}
          </ul>
        </HubSection>
      </div>
      <div className={css.col}>
        <HubSection title={t('student.growth')}>
          <GrowthMap growth={data.growth} t={t} />
        </HubSection>
        <HubSection title={t('student.feedback')} empty={data.feedback.length === 0 ? t('student.feedback.empty') : undefined}>
          <ul className={css.list}>
            {data.feedback.map(item => (
              <li key={item.id} className={css.li}>
                <div>
                  <span>{item.comment === '' ? t('growth.levelsOnly') : t('growth.quote', { text: item.comment })}</span>
                  <small>
                    {item.reviewer === null
                      ? t('growth.feedbackSource', { lesson: item.lesson, level: t(`level.${FEEDBACK_LEVEL[item.level]}`) })
                      : t('growth.feedbackSourceTeacher', { lesson: item.lesson, teacher: item.reviewer, level: t(`level.${FEEDBACK_LEVEL[item.level]}`) })}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </HubSection>
      </div>
    </div>
  )
}
