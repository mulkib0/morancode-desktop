/**
 * 수업 돌아보기(시안 `insightPage()`): 왼쪽에 활동마다 머문 시간(중앙값)과 AI 답 검증 판정 분포, 오른쪽에 질문 다듬기에서 더한 조건과
 * 강조 문장 · 알림 수. 보는 범위가 '제출한 묶음'이면 판정 · 조건은 낸 제출에서만 센다(서버 계약 §7)는 줄을 붙인다.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { DeploymentId, ReflectionView } from '@morancode/literacy/types'
import { conditionBars, insights, timeBars, verdictTotal, type Bar, type ReviewT } from './model.ts'
import css from './Review.module.css'

const VERDICTS = [['supported', css.ok], ['contradicted', css.err], ['unverifiable', css.warn]] as const

/**
 * 수업 돌아보기 판.
 * @param props - 배포, 읽기, 번역 함수.
 * @returns 판.
 */
export function ReflectionPanel(props: {
  readonly deploymentId: DeploymentId
  readonly load: (deploymentId: DeploymentId) => Promise<RemoteResult<ReflectionView>>
  readonly t: ReviewT
}): ReactNode {
  const { deploymentId, load, t } = props
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; view: ReflectionView }>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setState({ kind: 'loading' })
    void load(deploymentId).then((result) => {
      if (live) setState(result.ok ? { kind: 'ready', view: result.value } : { kind: 'failed' })
    })
    return () => { live = false }
  }, [load, deploymentId, attempt])
  if (state.kind === 'loading') return <p className={css.notice}>{t('loading')}</p>
  if (state.kind === 'failed') {
    return (
      <p className={css.notice} role="alert">
        {t('failed')}
        <Button variant="outline" size="sm" onClick={() => { setAttempt(attempt + 1) }}>{t('retry')}</Button>
      </p>
    )
  }
  const { view } = state
  const total = verdictTotal(view)
  const lines = insights(view, t)
  return (
    <>
      <div className={css.pills}>
        <span className={css.meta}>{t('reflection.counts', { students: view.students, started: view.started, submitted: view.submitted })}</span>
      </div>
      <div className={css.halves}>
        <section className={css.sec} aria-label={t('reflection.time')}>
          <div className={css.secHead}><b>{t('reflection.time')}</b></div>
          {view.activities.length === 0 ? <p className={css.notice}>{t('reflection.noData')}</p> : <Bars bars={timeBars(view, t)} color="var(--lit-accent)" />}
          <div className={css.secHead}><b>{t('reflection.verdicts', { count: total })}</b></div>
          {total === 0 ? <p className={css.notice}>{t('reflection.noData')}</p> : (
            <>
              <div className={`${css.track} ${css.stack}`} aria-hidden="true">
                {VERDICTS.map(([kind, tone]) => <i key={kind} className={tone} style={{ width: `${(view.verdicts[kind] / total) * 100}%` }} />)}
              </div>
              <div className={css.pills}>
                {VERDICTS.map(([kind, tone]) => (
                  <span key={kind} className={`${css.vd} ${tone}`}>{t(`verdict.${kind}`)} <span className={css.num}>{view.verdicts[kind]}</span></span>
                ))}
              </div>
            </>
          )}
        </section>
        <section className={css.sec} aria-label={t('reflection.conditions')}>
          <div className={css.secHead}><b>{t('reflection.conditions')}</b></div>
          {view.conditions.length === 0 ? <p className={css.notice}>{t('reflection.noData')}</p> : <Bars bars={conditionBars(view, t)} color="var(--lit-d2)" />}
          {lines.map(line => <p key={line} className={css.insight}>{line}</p>)}
          {view.alerts.length === 0 ? null : (
            <p className={css.meta}>{t('reflection.alerts', { list: view.alerts.map(item => t('alert.count', { kind: t(`alert.${item.kind}`), count: item.count })).join(' · ') })}</p>
          )}
          {view.source === 'submissions' ? <p className={css.meta}>{t('reflection.fromSubmissions')}</p> : null}
        </section>
      </div>
    </>
  )
}

function Bars({ bars, color }: { readonly bars: readonly Bar[]; readonly color: string }): ReactNode {
  return (
    <div className={css.bars}>
      {bars.map(bar => (
        <div key={bar.label} className={css.bar}>
          <span>{bar.label}</span>
          <span className={css.track}><i style={{ width: `${bar.ratio * 100}%`, background: color } satisfies CSSProperties} /></span>
          <output className={css.num}>{bar.value}</output>
        </div>
      ))}
    </div>
  )
}
