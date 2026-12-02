/**
 * w7 활동 카드: 수업 시작 목록, 예측 먼저(예측 → 견주기), 질문 다듬기, 그리고 화면이 없는 활동 종류의 기본 카드.
 * 시안 `predCard()` · 견주기 `.cmp` · 질문 다듬기 `act(2, …)`와 w6 첫 화면 `.start-list`를 옮겼다.
 */

import { useState, type ReactNode } from 'react'
import type { QuestionCondition } from '@morancode/literacy/types'
import { LessonIcon } from './icons.tsx'
import css from './Lesson.module.css'
import {
  activitySince, addedSegments, exchangesAfter, latestCard, messagesAfter, QUESTION_CONDITIONS, splitClaims,
} from './model.ts'
import { ActivityFrame, ChipField, SaveRow, TextField, useSave } from './parts.tsx'
import type { LessonActivityViewProps } from './registry.ts'

/** 기본 카드가 받는 값. */
export type LessonCardProps = LessonActivityViewProps

/**
 * 활동 카드 틀을 지금 활동 값으로 채운다.
 * @param props - 카드 값과 몸.
 * @returns 카드.
 */
export function Frame({ props, children }: { readonly props: LessonCardProps; readonly children: ReactNode }): ReactNode {
  const { activity, state, t, domainLabel } = props
  const total = state.binding.activities.length
  return (
    <ActivityFrame n={activity.order} total={total} name={activity.name} domains={activity.domains} domainLabel={domainLabel} t={t}>
      {children}
    </ActivityFrame>
  )
}

/**
 * 활동 안내 글(`## 안내`).
 * @param props - 안내 글.
 * @returns 문단. 글이 없으면 그리지 않는다.
 */
export function Intro({ text }: { readonly text: string }): ReactNode {
  return text.trim() === '' ? null : <p className={css.intro}>{text.trim()}</p>
}

/**
 * 시작 전: 활동 순서와 '활동 1 시작'(시안 w6 첫 화면).
 * @param props - 수업 상태, 동작, 번역 함수, 영역 글.
 * @returns 활동 목록 카드.
 */
export function StartCard(props: Omit<LessonCardProps, 'activity' | 'transcript'>): ReactNode {
  const { state, actions, t, domainLabel } = props
  const save = useSave()
  return (
    <section className={css.start} aria-label={state.binding.name}>
      <h3 className={css.startHello}><LessonIcon name="cap" size={26} /><span>{state.binding.name}</span></h3>
      <ol className={css.startList} aria-label={t('start.aria')}>
        {state.binding.activities.map(activity => (
          <li key={activity.order} className={css.startRow}>
            <span className={css.startNo}>{activity.order}</span>
            <span>{activity.name}</span>
            <span className={css.rowWrap}>{activity.domains.map(domain => <span key={domain} className={`${css.dtag} ${css[domain]}`}>{domainLabel(domain)}</span>)}</span>
            <small className={css.startNote}>{activity.description}</small>
          </li>
        ))}
      </ol>
      <SaveRow label={t('start.begin', { n: 1 })} disabled={false} save={save} onSave={() => actions.start(1)} t={t} />
    </section>
  )
}

/**
 * 화면이 등록되지 않은 활동 종류: 안내와 '다음 활동'.
 * @param props - 카드 값.
 * @returns 카드.
 */
export function GenericCard(props: LessonCardProps): ReactNode {
  const save = useSave()
  return (
    <Frame props={props}>
      <Intro text={props.activity.card} />
      <SaveRow label={props.t('action.next')} disabled={false} save={save} onSave={() => props.actions.advance()} t={props.t} />
    </Frame>
  )
}

/**
 * 예측 먼저: 예측을 남기기 전에는 예측 칸, 남긴 뒤 AI 답이 오면 견주기 카드.
 * @param props - 카드 값.
 * @returns 카드.
 */
export function PredictFirstCard(props: LessonCardProps): ReactNode {
  const prediction = latestCard(props.state, props.activity.order, 'prediction')
  if (prediction === undefined) return <PredictionForm {...props} />
  const answers = messagesAfter(props.transcript, 'assistant', prediction.time)
  const answer = answers[answers.length - 1]
  if (answer === undefined) {
    return (
      <ActivityFrame n={0} total={0} name="" title={props.t('compare.title')} icon="split" domains={[]} domainLabel={props.domainLabel} t={props.t}>
        <p className={css.hint}>{props.t('compare.waiting')}</p>
      </ActivityFrame>
    )
  }
  return <ComparisonForm {...props} prediction={prediction.card.text} answer={answer.text} key={answer.time} />
}

function PredictionForm(props: LessonCardProps): ReactNode {
  const [text, setText] = useState('')
  const save = useSave()
  return (
    <Frame props={props}>
      <Intro text={props.activity.card} />
      <TextField placeholder={props.t('predict.placeholder')} value={text} onChange={setText} rows={3} />
      <SaveRow
        label={props.t('action.save')}
        disabled={text.trim() === ''}
        save={save}
        onSave={() => props.actions.submit({ kind: 'prediction', text: text.trim() })}
        t={props.t}
      />
    </Frame>
  )
}

function ComparisonForm(props: LessonCardProps & { readonly prediction: string; readonly answer: string }): ReactNode {
  const { t } = props
  const claims = splitClaims(props.answer)
  const [unexpected, setUnexpected] = useState<readonly string[]>([])
  const [toCheck, setToCheck] = useState<readonly string[]>([])
  // 확인할 것은 예측에 없던 것 가운데서 고른다(시안 #w7 ②): 같은 문장 목록을 두 번 늘어놓지 않는다.
  const pickUnexpected = (next: readonly string[]): void => {
    setUnexpected(next)
    setToCheck(current => current.filter(claim => next.includes(claim)))
  }
  const save = useSave()
  const submit = async (): Promise<boolean> =>
    await props.actions.submit({ kind: 'comparison', unexpected, toCheck }) && await props.actions.advance()
  return (
    <ActivityFrame n={0} total={0} name="" title={t('compare.title')} icon="split" domains={[]} domainLabel={props.domainLabel} t={t}>
      <div className={css.cmp}>
        <div><small className={css.cmpHead}><LessonIcon name="pencil" size={13} />{t('compare.mine')}</small><span className={css.cmpText}>{props.prediction}</span></div>
        <div><small className={css.cmpHead}><LessonIcon name="sparkle" size={13} />{t('compare.ai')}</small><span className={css.cmpText}>{props.answer}</span></div>
      </div>
      <ChipField label={t('compare.unexpected')} options={claims} selected={unexpected} onChange={pickUnexpected} />
      {unexpected.length > 0 && (
        <ChipField label={t('compare.toCheck')} options={claims.filter(claim => unexpected.includes(claim))} selected={toCheck} onChange={setToCheck} />
      )}
      <SaveRow label={t('action.next')} disabled={false} save={save} onSave={submit} t={t} />
    </ActivityFrame>
  )
}

/**
 * 질문 다듬기: 이 활동에서 물은 마지막 두 질문(A · B)과 답을 나란히 놓고, 더한 조건과 달라진 점을 받는다.
 * @param props - 카드 값.
 * @returns 카드.
 */
export function RefineQuestionCard(props: LessonCardProps): ReactNode {
  const pairs = exchangesAfter(props.transcript, activitySince(props.state, props.activity.order))
  const a = pairs[pairs.length - 2]
  const b = pairs[pairs.length - 1]
  if (a === undefined || b === undefined) {
    return (
      <Frame props={props}>
        <Intro text={props.activity.card} />
        <p className={css.hint}>{props.t('refine.waiting')}</p>
      </Frame>
    )
  }
  return <RefineForm {...props} a={a} b={b} key={`${a.question}\n${b.question}`} />
}

/**
 * 답 글을 카드에 맞게 줄인다.
 * @param answer - AI 답. 아직 없으면 `null`.
 * @returns 한 문단, 240자까지.
 */
function gist(answer: string | null): string {
  if (answer === null) return ''
  const plain = answer.replace(/\s+/g, ' ').trim()
  return plain.length > 240 ? `${plain.slice(0, 240)}…` : plain
}

type Pair = { readonly question: string; readonly answer: string | null }

function RefineForm(props: LessonCardProps & { readonly a: Pair; readonly b: Pair }): ReactNode {
  const { t, a, b } = props
  const [conditions, setConditions] = useState<readonly QuestionCondition[]>([])
  const [difference, setDifference] = useState('')
  const save = useSave()
  const submit = async (): Promise<boolean> => await props.actions.submit({
    kind: 'question-refine', questionA: a.question, questionB: b.question, conditions, difference: difference.trim(),
  }) && await props.actions.advance()
  return (
    <Frame props={props}>
      <div className={css.cmp}>
        <div>
          <small className={css.cmpHead}>{t('refine.a')}</small>
          <span className={css.q}>{a.question}</span>
          <span className={css.answer}>{gist(a.answer)}</span>
        </div>
        <div>
          <small className={css.cmpHead}>{t('refine.b')}</small>
          <span className={css.q}>
            {addedSegments(a.question, b.question).map((part, index) => (
              part.added ? <mark key={index} className={css.add}>{part.text}</mark> : part.text
            ))}
          </span>
          <span className={css.answer}>{gist(b.answer)}</span>
        </div>
      </div>
      <ChipField
        label={t('refine.conditions')}
        options={QUESTION_CONDITIONS.map(condition => t(`refine.cond.${condition}`))}
        selected={conditions.map(condition => t(`refine.cond.${condition}`))}
        onChange={(next) => { setConditions(QUESTION_CONDITIONS.filter(condition => next.includes(t(`refine.cond.${condition}`)))) }}
      />
      <TextField label={t('refine.difference')} value={difference} onChange={setDifference} />
      <SaveRow label={t('action.save')} disabled={difference.trim() === ''} save={save} onSave={submit} t={t} />
    </Frame>
  )
}
