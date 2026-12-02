/**
 * 제출 하나 검토(시안 `reviewPage()` 오른쪽): 학생 · 수업, 기록 알약(대화 전체 · 예측 · 질문 비교 · 검증 주장 · 배운 점)과 그 기록,
 * 평가 기준 표(기준마다 기초 · 중간 · 심화, '기록에서 채움'은 미리 골라져 있다), 한 줄 피드백, 다음 학생 · 돌려주기.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClassLevel, ClassSubmission, CriterionFill, SubmissionBundle, SubmissionReview } from '@morancode/literacy/types'
import { COMMENT_MAX, conditionLabel, initialLevels, LEVELS, recordCounts, type ReviewT } from './model.ts'
import type { ReviewCalls } from './ReviewPage.tsx'
import css from './Review.module.css'

/** 기록 알약. */
type RecordTab = 'transcript' | 'predictions' | 'questions' | 'claims' | 'reflection'

const VERDICT_TONE = { supported: css.ok, contradicted: css.err, unverifiable: css.warn } as const

/**
 * 제출 하나 검토 판.
 * @param props - 제출 목록 줄, 부를 것, 번역 함수, 돌려준 뒤 · 다음 학생 동작.
 * @returns 판.
 */
export function SubmissionPanel(props: {
  readonly submission: ClassSubmission
  readonly calls: ReviewCalls
  readonly t: ReviewT
  readonly onReturned: () => void
  readonly onNext?: () => void
}): ReactNode {
  const { submission, calls, t } = props
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; review: SubmissionReview }>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setState({ kind: 'loading' })
    void calls.submissionReview(submission.id).then((result) => {
      if (live) setState(result.ok ? { kind: 'ready', review: result.value } : { kind: 'failed' })
    })
    return () => { live = false }
  }, [calls, submission.id, attempt])
  if (state.kind === 'loading') return <section className={css.sec}><p className={css.notice}>{t('loading')}</p></section>
  if (state.kind === 'failed') {
    return (
      <section className={css.sec}>
        <p className={css.notice} role="alert">
          {t('failed')}
          <Button variant="outline" size="sm" onClick={() => { setAttempt(attempt + 1) }}>{t('retry')}</Button>
        </p>
      </section>
    )
  }
  return <Loaded {...props} review={state.review} />
}

function Loaded(props: {
  readonly review: SubmissionReview
  readonly calls: ReviewCalls
  readonly t: ReviewT
  readonly onReturned: () => void
  readonly onNext?: () => void
}): ReactNode {
  const { review, calls, t, onNext } = props
  const detail = review.submission
  const counts = recordCounts(detail.bundle)
  const [tab, setTab] = useState<RecordTab | null>(null)
  const [levels, setLevels] = useState<Record<string, ClassLevel>>(() => initialLevels(review.criteria))
  const [comment, setComment] = useState(detail.feedback?.comment ?? '')
  const [returned, setReturned] = useState(detail.feedback !== null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const complete = review.criteria.every(item => levels[item.criterion.id] !== undefined)
  const ready = complete && comment.trim() !== '' && !busy
  const pills: readonly (readonly [RecordTab, string])[] = [
    ['predictions', t('pill.predictions', { count: counts.predictions })],
    ['questions', t('pill.questions', { count: counts.questions })],
    ['claims', t('pill.claims', { count: counts.claims })],
    ['reflection', t('pill.reflection')],
  ]
  const submit = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const result = await calls.returnReview(detail.id, { levels, comment: comment.trim() })
    setBusy(false)
    if (!result.ok) {
      setError(t('return.failed'))
      return
    }
    setReturned(true)
    props.onReturned()
  }
  return (
    <section className={css.sec} aria-label={detail.student.name}>
      <div className={css.secHead}>
        <b>{t('detail.title', { student: detail.student.name, lesson: detail.lessonTitle })}</b>
        <span className={css.meta}>{t('detail.version', { version: detail.versionLabel })}</span>
        <span className={css.spacer} />
        <Button variant="outline" size="sm" aria-pressed={tab === 'transcript'} onClick={() => { setTab(tab === 'transcript' ? null : 'transcript') }}>
          {t('pill.transcript')}
        </Button>
      </div>
      <div className={css.pills} role="group" aria-label={t('detail.records')}>
        {pills.map(([id, label]) => (
          <button key={id} type="button" className={css.pill} aria-pressed={tab === id} onClick={() => { setTab(tab === id ? null : id) }}>{label}</button>
        ))}
      </div>
      {tab === null ? null : <RecordView tab={tab} bundle={detail.bundle} t={t} />}
      <div className={css.scroll}>
        <table className={css.rub}>
          <thead><tr><th>{t('rubric.criterion')}</th><th className={css.r}>{t('rubric.level')}</th></tr></thead>
          <tbody>
            {review.criteria.map(item => (
              <CriterionRow
                key={item.criterion.id}
                fill={item}
                level={levels[item.criterion.id]}
                domain={calls.domainLabel(item.criterion.domain)}
                t={t}
                onPick={(level) => { setLevels({ ...levels, [item.criterion.id]: level }) }}
              />
            ))}
          </tbody>
        </table>
      </div>
      <label className={css.field}>
        <span>{t('comment')}</span>
        <textarea
          className={css.box}
          rows={2}
          maxLength={COMMENT_MAX}
          value={comment}
          placeholder={t('comment.placeholder')}
          onChange={(event) => { setComment(event.target.value) }}
        />
      </label>
      {complete ? null : <p className={css.meta}>{t('return.levels')}</p>}
      {error === null ? null : <p className={css.error} role="alert">{error}</p>}
      <div className={css.actions}>
        {returned ? <span className={`${css.meta} ${css.spacer}`} role="status">{t('return.done')}</span> : null}
        <Button variant="outline" disabled={onNext === undefined} onClick={onNext}>{t('next')}</Button>
        <Button variant="primary" disabled={!ready} onClick={() => { void submit() }}>{returned ? t('return.again') : t('return')}</Button>
      </div>
    </section>
  )
}

function CriterionRow(props: {
  readonly fill: CriterionFill
  readonly level: ClassLevel | undefined
  readonly domain: string
  readonly t: ReviewT
  readonly onPick: (level: ClassLevel) => void
}): ReactNode {
  const { fill, level, t } = props
  const { criterion } = fill
  const done = fill.evidence.filter(item => item.done).length
  return (
    <tr>
      <td>
        <div className={css.crit}>
          <span>{criterion.title}</span>
          <span className={css.pills}>
            <span className={`${css.dtag} ${css[criterion.domain]}`}>{props.domain}</span>
            {criterion.fromRecord ? <span className={css.auto}><span aria-hidden="true">✓</span>{t('rubric.fromRecord')}</span> : null}
          </span>
          {fill.evidence.length === 0 ? null : (
            <small title={fill.evidence.map(item => `${item.done ? '✓' : '–'} ${item.title}`).join('\n')}>
              {t('rubric.evidence', { done, total: fill.evidence.length })}
            </small>
          )}
          {level === undefined ? null : <small>{criterion.levels[level]}</small>}
        </div>
      </td>
      <td className={css.r}>
        <span className={css.lvl} role="radiogroup" aria-label={criterion.title}>
          {LEVELS.map(item => (
            <button key={item} type="button" role="radio" aria-checked={item === level} onClick={() => { props.onPick(item) }}>{t(`level.${item}`)}</button>
          ))}
        </span>
      </td>
    </tr>
  )
}

function RecordView({ tab, bundle, t }: { readonly tab: RecordTab; readonly bundle: SubmissionBundle; readonly t: ReviewT }): ReactNode {
  switch (tab) {
    case 'transcript':
      return (
        <div className={css.record}>
          {bundle.transcript.length === 0 ? <p className={css.meta}>{t('record.noTranscript')}</p> : bundle.transcript.map((item, index) => (
            <p key={index}><b>{t(`role.${item.role}`)}</b> {item.text}</p>
          ))}
        </div>
      )
    case 'predictions':
      return (
        <div className={css.record}>
          {bundle.predictions.length === 0 ? <Empty t={t} /> : bundle.predictions.map((item, index) => <p key={index}>{item.text}</p>)}
        </div>
      )
    case 'questions':
      return (
        <div className={css.record}>
          {bundle.questionComparisons.length === 0 ? <Empty t={t} /> : bundle.questionComparisons.map((item, index) => (
            <dl key={index}>
              <dt>{t('record.questionA')}</dt><dd>{item.questionA}</dd>
              <dt>{t('record.questionB')}</dt><dd>{item.questionB}</dd>
              <dt>{t('record.conditions')}</dt><dd>{item.conditions.map(condition => conditionLabel(condition, t)).join(', ')}</dd>
              <dt>{t('record.note')}</dt><dd>{item.note}</dd>
            </dl>
          ))}
        </div>
      )
    case 'claims':
      return (
        <div className={css.record}>
          {bundle.verifications.length === 0 ? <Empty t={t} /> : bundle.verifications.map((item, index) => (
            <div key={index} className={css.sec}>
              {item.claims.map((claim, claimIndex) => (
                <p key={claimIndex}>
                  <span className={`${css.vd} ${VERDICT_TONE[claim.verdict]}`}>{t(`verdict.${claim.verdict}`)}</span> {claim.text}
                  {claim.evidence === '' ? null : <small className={css.meta}> · {claim.evidence}</small>}
                </p>
              ))}
              {item.rewritten === '' ? null : <p><b>{t('record.rewritten')}</b> {item.rewritten}</p>}
            </div>
          ))}
        </div>
      )
    case 'reflection':
      return <div className={css.record}>{bundle.reflection.trim() === '' ? <Empty t={t} /> : <p>{bundle.reflection}</p>}</div>
  }
}

function Empty({ t }: { readonly t: ReviewT }): ReactNode {
  return <p className={css.meta}>{t('record.empty')}</p>
}
