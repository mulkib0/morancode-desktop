/**
 * 플러그인 화면 'AI 리터러시' 쪽 본문: 선생님이 만든 수업 플러그인 목록(시안 w1 3단계 `pluginsPage()`의 `.plug-sub`).
 * 목록 카드 안에 하위 줄을 넣는 확장점이 없어 카드를 연 쪽(`plugins.item`의 `view: 'page'`)에 둔다.
 */

import type { ReactNode } from 'react'
import type { LessonSummary } from '@morancode/literacy/types'
import { lessonMeta, type LiteracyT } from '../parts.tsx'
import { StudioDomainTag } from './panes.tsx'
import own from './PluginLessons.module.css'
import css from './Studio.module.css'

/** 목록 속성. */
export interface PluginLessonsProps {
  /** 선생님 수업 목록. */
  readonly lessons: readonly LessonSummary[]
  /** 이 패키지 사전. */
  readonly t: LiteracyT
}

/**
 * 수업 플러그인 목록.
 * @param props - 수업 목록과 사전.
 * @returns 제목 · 수업 줄, 수업이 없으면 빈 상태 문구.
 */
export function PluginLessons({ lessons, t }: PluginLessonsProps): ReactNode {
  return (
    <div className={css.pluginLessons} role="group" aria-label={t('plugins.lessons', { count: lessons.length })}>
      <h4>{t('plugins.lessons', { count: lessons.length })}</h4>
      {lessons.length === 0 ? <p className={css.notice}>{t('teacher.lessons.empty')}</p> : (
        <div className={own.rows}>
          {lessons.map(lesson => (
            <div key={lesson.id} className={own.row}>
              <div>
                <span>{lesson.name}</span>
                <small>{[lesson.author ?? t('plugins.lessons.mine'), ...lessonMeta(lesson, t)].join(' · ')}</small>
              </div>
              <span className={css.chips}>{lesson.domains.map(domain => <StudioDomainTag key={domain} domain={domain} t={t} />)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
