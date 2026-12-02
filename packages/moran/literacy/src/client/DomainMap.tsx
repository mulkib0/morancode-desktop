/**
 * 네 영역 막대(시안 `.dmap`). 선생님 허브는 영역마다 다루는 수업 수를, 학생 허브는 영역마다 성장 수준을 그린다.
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DomainId, LessonSummary, LessonTemplateId } from '@morancode/literacy/types'
import type { GrowthView } from './growth/model.ts'
import css from './Hub.module.css'
import { LiteracyIcon } from './icons.tsx'
import type { LiteracyT } from './parts.tsx'

/** 영역 순서. Host `DOMAIN_IDS`와 같다. */
export const DOMAINS: readonly DomainId[] = ['d1', 'd2', 'd3', 'd4']

/** 빈 영역을 채우라고 권하는 틀. 시안은 '바꾸기'에 '규칙 바꿔 보기' 틀을 권한다. */
export const GAP_TEMPLATE: Readonly<Record<DomainId, LessonTemplateId>> = {
  d1: 'verify-answer',
  d2: 'verify-answer',
  d3: 'delegate',
  d4: 'change-rules',
}

/**
 * 영역마다 그 영역을 다루는 수업 수.
 * @param lessons - 수업 목록.
 * @returns 영역 → 수업 수.
 */
export function domainCounts(lessons: readonly LessonSummary[]): Record<DomainId, number> {
  const counts: Record<DomainId, number> = { d1: 0, d2: 0, d3: 0, d4: 0 }
  for (const lesson of lessons) for (const domain of lesson.domains) counts[domain] += 1
  return counts
}

/**
 * 선생님 허브의 '내 수업이 다루는 영역'. 다루는 수업이 없는 첫 영역에는 맞는 틀로 만들기를 권한다.
 * @param props - 수업 목록, 번역 함수, 틀로 만들기 동작(없으면 단추를 잠근다).
 * @returns 영역 막대.
 */
export function TeacherDomainMap(props: {
  readonly lessons: readonly LessonSummary[]
  readonly t: LiteracyT
  readonly onCreate?: (template: LessonTemplateId) => void
}): ReactNode {
  const { t, onCreate } = props
  const counts = domainCounts(props.lessons)
  const scale = Math.max(2, ...DOMAINS.map(domain => counts[domain]))
  const gap = DOMAINS.find(domain => counts[domain] === 0)
  return (
    <div className={css.dmap}>
      {DOMAINS.map(domain => (
        <div key={domain} className={css.drow}>
          <span>{t(`domain.${domain}`)}</span>
          <span className={css.dbar}><i className={css[domain]} style={{ width: `${String(counts[domain] / scale * 100)}%` }} /></span>
          <output>{t('teacher.domains.count', { count: counts[domain] })}</output>
        </div>
      ))}
      {gap === undefined ? null : (
        <div className={css.lockline}>
          <LiteracyIcon name="bulb" size={14} />
          <span className={css.spacer}>{t('teacher.domains.gap', { domain: t(`domain.${gap}`) })}</span>
          <Button variant="outline" size="sm" disabled={onCreate === undefined} onClick={onCreate === undefined ? undefined : () => { onCreate(GAP_TEMPLATE[gap]) }}>
            {t('teacher.domains.gapAction', { name: t(`template.${GAP_TEMPLATE[gap]}`) })}
          </Button>
        </div>
      )}
    </div>
  )
}

/** 성장 수준. */
export type GrowthLevel = 'basic' | 'intermediate' | 'advanced'

/**
 * 0~100 점수의 성장 수준. 시안 `level()`과 같은 경계(34, 67).
 * @param score - 0~100 점수.
 * @returns 수준.
 */
export function growthLevel(score: number): GrowthLevel {
  return score < 34 ? 'basic' : score < 67 ? 'intermediate' : 'advanced'
}

/**
 * 학생 허브의 '내 AI 리터러시' 성장 지도(시안 `smap()`). 막대는 피드백을 받은 바탕 점수와, 피드백을 기다리는 제출이 더한 점수(옅은 칸)다.
 * 더한 영역이 있으면 아래에 '이번 수업으로 …가 늘었어요'를 보인다. 낸 수업이 없으면 빈 막대와 안내를 그린다.
 * 점수 계산은 `growth/model.ts`의 `growthOf`.
 * @param props - 성장 지도 값(없으면 `null`)과 번역 함수.
 * @returns 영역 막대.
 */
export function GrowthMap(props: { readonly growth: GrowthView | null; readonly t: LiteracyT }): ReactNode {
  const { growth, t } = props
  return (
    <div className={css.dmap}>
      {DOMAINS.map(domain => (
        <div key={domain} className={css.drow}>
          <span>{t(`domain.${domain}`)}</span>
          <GrowthBar domain={domain} growth={growth} />
          <output>{growth === null ? '–' : t(`level.${growthLevel(growth.domains[domain].score + growth.domains[domain].added)}`)}</output>
        </div>
      ))}
      {growth === null ? <div className={css.lockline}><span>{t('student.growth.empty')}</span></div> : null}
      {growth === null || growth.added.length === 0 ? null : (
        <div className={css.lockline} data-growth-added="">
          <LiteracyIcon name="arrowUp" size={14} />
          <span>{addedText(growth.added, t)}</span>
        </div>
      )}
    </div>
  )
}

function GrowthBar({ domain, growth }: { readonly domain: DomainId; readonly growth: GrowthView | null }): ReactNode {
  if (growth === null) return <span className={css.dbar} />
  const { score, added } = growth.domains[domain]
  return (
    <span className={css.dbar}>
      <i className={css[domain]} style={{ width: `${String(score)}%` }} />
      {added === 0 ? null : <i className={`${css[domain] as string} ${css.plus as string}`} style={{ width: `${String(added)}%` }} data-growth-plus="" />}
    </span>
  )
}

/**
 * 더한 영역 한 줄. 영역 이름은 모두 '기'로 끝나 조사가 같다.
 * @param added - 더한 영역, 영역 순.
 * @param t - 번역 함수.
 * @returns 글.
 */
export function addedText(added: readonly DomainId[], t: LiteracyT): string {
  const [a, b] = added.map(domain => t(`domain.${domain}`))
  if (added.length === 1) return t('growth.added.one', { a: a as string })
  if (added.length === 2) return t('growth.added.two', { a: a as string, b: b as string })
  return t('growth.added.many', { count: added.length })
}
