/**
 * w8 활동 카드: AI 답 검증. 시안 `act(3, 4, 'AI 답 검증', …)`의 세 단계(주장 나누기 · 근거 찾기 · 고쳐 쓰기)를 옮겼다.
 * 주장 목록은 오른쪽 판 검증 탭(`panes.tsx`)이 보이고, 카드는 고른 주장 하나와 고쳐 쓰기를 맡는다. 둘은 `drafts.verify`를 같이 쓴다.
 */

import { useSyncExternalStore, type ReactNode } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClaimVerdict } from '@morancode/literacy/types'
import { Frame, Intro, type LessonCardProps } from './cards-w7.tsx'
import { LessonIcon } from './icons.tsx'
import css from './Lesson.module.css'
import { activitySince, messagesAfter, VERDICTS, type LessonT } from './model.ts'
import { SaveRow, Segmented, TextField, useSave } from './parts.tsx'
import {
  patchClaim, startVerify, VERDICT_CLASS, verdictCounts, verificationCard, verifyComplete, type ClaimDraft, type VerifyDraft,
} from './verify.ts'

/**
 * 초안 저장소를 읽는 훅.
 * @param store - 초안 저장소.
 * @returns 지금 초안.
 */
export function useDraft(store: SnapshotStore<VerifyDraft | null>): VerifyDraft | null {
  return useSyncExternalStore(listener => store.subscribe(listener), () => store.getSnapshot())
}

/**
 * 판정 꼬리표.
 * @param props - 판정(없으면 '판정 전'), 번역 함수.
 * @returns 꼬리표.
 */
export function VerdictBadge({ verdict, t }: { readonly verdict: ClaimVerdict | null; readonly t: LessonT }): ReactNode {
  return <span className={`${css.vd} ${verdict === null ? '' : css[VERDICT_CLASS[verdict]]}`}>{t(`verdict.${verdict ?? 'none'}`)}</span>
}

/**
 * 근거 자료 · 쪽 글.
 * @param claim - 주장 초안.
 * @param t - 번역 함수.
 * @returns 판정 전이면 빈 글.
 */
export function sourceText(claim: ClaimDraft, t: LessonT): string {
  if (claim.verdict === null) return ''
  if (claim.material === null) return t('verify.noSource')
  return claim.page === null ? claim.material : `${claim.material} · ${String(claim.page)}${t('verify.page')}`
}

/**
 * 주장 하나 고치기: 판정 세 가지, 근거 자료 · 쪽, 판정 이유.
 * @param props - 주장 자리, 초안, 자료 목록, 바꿀 때, 자료 열기, 번역 함수.
 * @returns 편집 칸.
 */
export function ClaimEditor(props: {
  readonly index: number
  readonly claim: ClaimDraft
  readonly materials: readonly string[]
  readonly onChange: (patch: Partial<ClaimDraft>) => void
  readonly onOpen: (material: string) => void
  readonly t: LessonT
}): ReactNode {
  const { claim, t } = props
  const NONE = ''
  return (
    <div className={`${css.claim} ${css.sel}`}>
      <div className={css.claimTop}>
        <span className={css.claimNo}>{t('verify.claim', { n: props.index + 1 })}</span>
        <p className={css.claimText} style={{ margin: 0 }}>{claim.text}</p>
      </div>
      <div className={css.claimFoot}>
        <Segmented
          label={t('verify.claim', { n: props.index + 1 })}
          options={VERDICTS.map(verdict => ({ value: verdict, label: t(`verdict.${verdict}`) }))}
          value={claim.verdict}
          onChange={(verdict) => { props.onChange({ verdict }) }}
        />
        {claim.verdict === null && <span>{t('verify.finding')}</span>}
      </div>
      <div className={css.sourceRow}>
        <select
          className={css.select}
          aria-label={t('verify.source')}
          value={claim.material ?? NONE}
          onChange={(event) => {
            const material = event.target.value === NONE ? null : event.target.value
            props.onChange({ material, page: material === null ? null : claim.page })
            if (material !== null) props.onOpen(material)
          }}
        >
          <option value={NONE}>{t('verify.noSource')}</option>
          {props.materials.map(material => <option key={material} value={material}>{material}</option>)}
        </select>
        <input
          className={css.select}
          type="number"
          min={1}
          aria-label={t('verify.page')}
          placeholder={t('verify.page')}
          disabled={claim.material === null}
          value={claim.page ?? ''}
          onChange={(event) => {
            const page = Number.parseInt(event.target.value, 10)
            props.onChange({ page: Number.isFinite(page) && page > 0 ? page : null })
          }}
        />
      </div>
      <TextField label={t('verify.reason')} value={claim.reason} onChange={(reason) => { props.onChange({ reason }) }} />
    </div>
  )
}

/**
 * AI 답 검증 카드. AI 답이 오면 '검증하기'로 주장을 나누고, 판정을 마치면 고쳐 쓴 답과 함께 검증 기록을 남긴다.
 * @param props - 카드 값.
 * @returns 카드.
 */
export function VerifyAnswerCard(props: LessonCardProps): ReactNode {
  const { t, state, activity, actions, drafts } = props
  const draft = useDraft(drafts.verify)
  const save = useSave()
  const answers = messagesAfter(props.transcript, 'assistant', activitySince(state, activity.order))
  const answer = answers[answers.length - 1]
  const frame = (children: ReactNode): ReactNode => <Frame props={props}>{children}</Frame>
  if (answer === undefined) return frame(<><Intro text={activity.card} /><p className={css.hint}>{t('verify.waiting')}</p></>)
  if (draft === null || draft.answerTime !== answer.time) {
    return frame(
      <>
        <p className={css.intro}>{t('verify.intro')}</p>
        <div className={css.actions}>
          <Button variant="primary" size="sm" onClick={() => { drafts.verify.set(startVerify(answer.text, answer.time)); actions.openTab('verify') }}>
            {t('verify.start')}
          </Button>
        </div>
      </>,
    )
  }
  const update = (next: VerifyDraft): void => { drafts.verify.set(next) }
  if (!verifyComplete(draft)) {
    const claim = draft.claims[draft.selected] as ClaimDraft
    return frame(
      <>
        <ClaimEditor
          index={draft.selected}
          claim={claim}
          materials={state.binding.materials}
          onChange={(patch) => { update(patchClaim(draft, draft.selected, patch)) }}
          onOpen={(material) => { actions.openFile(material) }}
          t={t}
        />
        <div className={css.actions}>
          <Button variant="ghost" size="sm" onClick={() => { actions.openTab('verify') }}><LessonIcon name="list" size={14} />{t('verify.open')}</Button>
          <Button
            variant="outline"
            size="sm"
            disabled={draft.claims.length < 2}
            onClick={() => { update({ ...draft, selected: (draft.selected + 1) % draft.claims.length }) }}
          >
            {t('verify.claim', { n: (draft.selected + 1) % draft.claims.length + 1 })}
          </Button>
        </div>
      </>,
    )
  }
  const counts = verdictCounts(draft.claims)
  const submit = async (): Promise<boolean> => {
    if (!await actions.submit(verificationCard(draft)) || !await actions.advance()) return false
    drafts.verify.set(null)
    // 시안 w8 ③: 검증을 남기면 오른쪽 판이 기록 탭(이정표)으로 바뀐다.
    actions.openTab('record')
    return true
  }
  return frame(
    <>
      <TextField label={t('verify.rewrite')} value={draft.rewrite} onChange={(rewrite) => { update({ ...draft, rewrite }) }} rows={4} />
      <div className={css.rowWrap}>
        {VERDICTS.map(verdict => (
          <span key={verdict} className={`${css.vd} ${css[VERDICT_CLASS[verdict]]}`}>
            {t('verify.count', { verdict: t(`verdict.${verdict}`), count: counts[verdict] })}
          </span>
        ))}
      </div>
      <SaveRow label={t('verify.save')} disabled={draft.rewrite.trim() === ''} save={save} onSave={submit} t={t} />
    </>,
  )
}
