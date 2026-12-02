/**
 * '선생님께 내기' 창(`shell.overlay`, 시안 `#w11` 둘째 단계): 낼 것 확인 목록과 '내기'.
 * 대화 전체는 보는 범위가 `conversation`인 수업에서만 자물쇠와 함께 보이고 뺄 수 없다. 다른 칸은 학생이 뺄 수 있다.
 */

import { useState, type ReactNode } from 'react'
import { Button, Checkbox, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SubmissionPart, SubmissionPlan } from '@morancode/literacy/types'
import { LiteracyIcon } from '../icons.tsx'
import type { PlanEntry, SubmitControl, SubmitT } from './control.ts'
import { checkRows } from './model.ts'
import type { NS } from './locales.ts'
import css from './Submit.module.css'

/** 창 주입 값. */
export interface SubmitDialogInjected {
  /** 열린 창의 대화와 대화별 계획. */
  readonly hooks: {
    readonly dialog: HostObservable<SessionId | null>
    readonly plans: HostObservable<ReadonlyMap<SessionId, PlanEntry>>
  }
  /** 내기 컨트롤. */
  readonly control: SubmitControl
}

/** 창 속성. */
export type SubmitDialogProps = PropsRuntime<'shell.overlay'> & InjectFace<SubmitDialogInjected> & PropsLocale<typeof NS>

/**
 * 선생님께 내기 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function SubmitDialog(props: Pick<SubmitDialogProps, 'useDialog' | 'usePlans' | 'control' | 't'>): ReactNode {
  const { control, t } = props
  const sessionId = props.useDialog(current => current)
  const entry = props.usePlans(plans => sessionId === null ? undefined : plans.get(sessionId))
  if (sessionId === null) return null
  let body: ReactNode
  if (entry === undefined || entry.kind === 'loading') body = <p className={css.note}>{t('dialog.loading')}</p>
  else if (entry.kind === 'failed') body = <p className={css.error} role="alert">{entry.message}</p>
  else body = <SubmitForm key={sessionId} plan={entry.plan} control={control} t={t} />
  return (
    <Modal open onClose={() => { control.close() }} className={css.modal as string} title={t('dialog.title')} closeLabel={t('dialog.close')}>
      <div className={css.dialog}>{body}</div>
    </Modal>
  )
}

/** 대화 전체 줄은 보는 범위가 정한 것이라 학생이 바꿀 수 없다. */
function keepTranscript(): void {}

function SubmitForm(props: { readonly plan: SubmissionPlan; readonly control: SubmitControl; readonly t: SubmitT }): ReactNode {
  const { plan, control, t } = props
  const rows = checkRows(plan.counts)
  const [parts, setParts] = useState<readonly SubmissionPart[]>(() => rows.map(row => row.part))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reviewed = plan.previous?.reviewed === true
  const empty = !plan.transcript && parts.length === 0
  const reason = plan.blocked !== null ? t(`blocked.${plan.blocked}`) : reviewed ? t('dialog.reviewed') : empty ? t('dialog.nothing') : null
  const toggle = (part: SubmissionPart, on: boolean): void => {
    setParts(on ? [...parts, part] : parts.filter(item => item !== part))
  }
  const submit = async (): Promise<void> => {
    setBusy(true)
    setError(await control.submit(plan.sessionId, rows.map(row => row.part).filter(part => parts.includes(part))))
    setBusy(false)
  }
  return (
    <>
      <fieldset className={css.checks} aria-label={t('dialog.title')}>
        {plan.transcript ? (
          <span className={css.row}>
            {/* 뺄 수 없는 줄이라 눌러도 바뀌지 않는다. 흐린 잠금 모양은 빠진 줄로 읽혀 쓰지 않는다(시안: 진한 체크 + 자물쇠). */}
            <Checkbox checked label={t('dialog.transcript')} title={t('dialog.transcriptLocked')} onChange={keepTranscript} />
            <span className={css.lock} aria-hidden="true"><LiteracyIcon name="lock" size={12} /></span>
          </span>
        ) : null}
        {rows.map(row => (
          <Checkbox
            key={row.part}
            checked={parts.includes(row.part)}
            label={t(`dialog.${row.part}`, { count: row.count })}
            onChange={(on) => { toggle(row.part, on) }}
          />
        ))}
      </fieldset>
      {plan.transcript ? <p className={css.note}>{t('dialog.transcriptLocked')}</p> : null}
      {plan.previous !== null && !reviewed ? <p className={css.note}>{t('dialog.resubmit')}</p> : null}
      {reason === null ? null : <p className={css.note}>{reason}</p>}
      <div className={css.actions}>
        {error === null ? null : <span className={css.error} role="alert">{error}</span>}
        <Button variant="outline" onClick={() => { control.close() }}>{t('dialog.cancel')}</Button>
        <Button variant="primary" disabled={reason !== null || busy} onClick={() => { void submit() }}>{t('dialog.submit')}</Button>
      </div>
    </>
  )
}
