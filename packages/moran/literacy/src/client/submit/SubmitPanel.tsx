/**
 * 입력창 위 내기 칸(`conversation.input.dock`, 수업 칸 바로 아래): 마지막 활동을 마친 수업 대화에 남긴 배운 점과 '선생님께 내기'를 보인다.
 * 이 대화를 보는 동안 마지막 활동을 마치면 '선생님께 내기' 창을 바로 연다(시안 '남기기' → 창).
 * 시험 대화 · 반 대화가 아닌 대화 · 반 서비스를 쓸 수 없을 때는 단추 대신 까닭을 보인다.
 */

import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { BoundActivity, DomainId, LessonSessionState } from '@morancode/literacy/types'
import lessonCss from '../lesson/Lesson.module.css'
import type { LessonT } from '../lesson/model.ts'
import { latestCard } from '../lesson/model.ts'
import { ActivityFrame } from '../lesson/parts.tsx'
import type { PlanEntry, SubmitControl, SubmitT } from './control.ts'
import { lessonFinished } from './model.ts'
import type { NS } from './locales.ts'
import css from './Submit.module.css'

/** 대화 하나의 내기 칸 주입 값. */
export interface SubmitPanelInjected {
  /** 대화별 계획. */
  readonly hooks: { readonly plans: HostObservable<ReadonlyMap<SessionId, PlanEntry>> }
  /** 이 대화. */
  readonly sessionId: SessionId
  /** 내기 컨트롤. */
  readonly control: SubmitControl
  /** 수업 대화 화면 번역 함수(활동 카드 머리). */
  readonly lessonT: LessonT
  /** 영역 꼬리표 글. */
  readonly domainLabel: (domain: DomainId) => string
}

/** 칸 속성. */
export type SubmitPanelProps = PropsRuntime<'conversation.input.dock'> & InjectFace<SubmitPanelInjected> & PropsLocale<typeof NS>

/**
 * 내기 칸.
 * @param props - slot props와 주입 값.
 * @returns 마지막 활동을 마친 수업 대화면 칸, 아니면 `null`.
 */
export function SubmitPanel(props: Pick<SubmitPanelProps, 'useProjection' | 'usePlans' | 'sessionId' | 'control' | 'lessonT' | 'domainLabel' | 't'>): ReactNode {
  const { sessionId, control, t } = props
  const state = props.useProjection('literacyLesson')
  const entry = props.usePlans(plans => plans.get(sessionId))
  const finished = state === null || state === undefined ? null : lessonFinished(state)
  const excluded = state?.binding.excluded === true
  // 처음 본 상태: 마치지 않은 수업이었다가 마치면 창을 연다. 이미 마친 대화를 다시 열면 계획만 읽는다.
  const seen = useRef<boolean | null>(null)
  useEffect(() => {
    if (finished === null) return
    if (!finished) {
      seen.current = false
      return
    }
    if (excluded) return
    if (seen.current === false) control.open(sessionId)
    else void control.load(sessionId)
    seen.current = true
  }, [finished, excluded, control, sessionId])
  if (state === null || state === undefined || finished !== true) return null
  const last = state.binding.activities[state.binding.activities.length - 1] as BoundActivity
  const reflection = latestCard(state, last.order, 'reflection')
  return (
    <div className={`${lessonCss.root as string} ${lessonCss.dock as string}`} data-literacy-submit="">
      <ActivityFrame
        n={last.order}
        total={state.binding.activities.length}
        name={last.name}
        domains={last.domains}
        domainLabel={props.domainLabel}
        t={props.lessonT}
      >
        {reflection === undefined ? null : <p className={css.saved}>{reflection.card.answers.map(answer => answer.text).join('\n\n')}</p>}
        <SubmitRow state={state} entry={entry} sessionId={sessionId} control={control} t={t} />
      </ActivityFrame>
    </div>
  )
}

function SubmitRow(props: {
  readonly state: LessonSessionState
  readonly entry: PlanEntry | undefined
  readonly sessionId: SessionId
  readonly control: SubmitControl
  readonly t: SubmitT
}): ReactNode {
  const { entry, control, sessionId, t } = props
  if (props.state.binding.excluded) return <p className={css.note}>{t('blocked.test')}</p>
  if (entry === undefined || entry.kind === 'loading') return <p className={css.note}>{t('panel.loading')}</p>
  if (entry.kind === 'failed') {
    return (
      <div className={css.actions}>
        <span className={css.error} role="alert">{entry.message}</span>
        <Button variant="outline" size="sm" onClick={() => { void control.load(sessionId) }}>{t('panel.retry')}</Button>
      </div>
    )
  }
  const { plan } = entry
  if (plan.blocked !== null) return <p className={css.note}>{t(`blocked.${plan.blocked}`)}</p>
  if (plan.previous?.reviewed === true) return <p className={css.note}>{t('panel.reviewed')}</p>
  const again = plan.previous !== null
  return (
    <div className={css.actions}>
      {again ? <span className={css.note}>{t('panel.submitted')}</span> : null}
      <Button variant={again ? 'outline' : 'primary'} size="sm" onClick={() => { control.open(sessionId) }}>
        {t(again ? 'panel.resubmit' : 'panel.submit')}
      </Button>
    </div>
  )
}
