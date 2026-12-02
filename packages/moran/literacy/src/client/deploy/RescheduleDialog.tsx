/**
 * '여는 때 바꾸기' 창(시안 w5 3단계의 단추). 열리기 전 · 뒤 모두 배포의 여는 때를 바꾼다(`PATCH deployments`).
 */

import { useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { ClassDeploymentSummary, DeploySchedule } from '@morancode/literacy/types'
import css from './Class.module.css'
import type { DeployControl, RescheduleState } from './control.ts'
import { nextPeriod, readOpensAt } from './schedule.ts'
import { failureText, type ResolveCopy } from './text.ts'
import { opensAtOfValue, WhenField, type WhenValue } from './WhenField.tsx'

/** 창 등록이 주입하는 값. */
export interface RescheduleDialogInjected {
  /** 창 상태. */
  readonly hooks: { readonly reschedule: HostObservable<RescheduleState> }
  /** 창 동작. */
  readonly control: Pick<DeployControl, 'saveReschedule' | 'closeReschedule'>
  /** 두 언어 문구 고르기. */
  readonly resolve: ResolveCopy
  /** 화면 언어. */
  readonly locale: () => string
  /** 지금(밀리초). */
  readonly now: () => number
}

/** 창 속성. */
export type RescheduleDialogProps = InjectFace<RescheduleDialogInjected> & PropsLocale<'literacyClass'>

/**
 * 배포의 처음 값: 지금 여는 때의 날짜 · 교시. 바로 여는 배포는 '바로', 교시 시작이 아닌 시각은 다음 교시.
 * @param deployment - 배포.
 * @param schedule - 교시 표.
 * @param now - 지금(밀리초).
 * @returns 처음 값.
 */
export function initialWhen(deployment: ClassDeploymentSummary, schedule: DeploySchedule, now: number): WhenValue {
  if (deployment.opensAt === null) return { ...nextPeriod(now, schedule), period: 0 }
  const parts = readOpensAt(deployment.opensAt, schedule)
  return parts.period === null ? nextPeriod(now, schedule) : { date: parts.date, period: parts.period }
}

/**
 * 여는 때 바꾸기 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function RescheduleDialog(props: RescheduleDialogProps): ReactNode {
  const state = props.useReschedule(snapshot => snapshot)
  if (state.kind === 'closed') return null
  return <RescheduleForm key={state.opened} {...props} deployment={state.deployment} schedule={state.schedule} />
}

type RescheduleFormProps = RescheduleDialogProps & { readonly deployment: ClassDeploymentSummary; readonly schedule: DeploySchedule }

function RescheduleForm(props: RescheduleFormProps): ReactNode {
  const { t, control, schedule } = props
  const [when, setWhen] = useState<WhenValue>(() => initialWhen(props.deployment, schedule, props.now()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RemoteFailure | null>(null)
  const save = async (): Promise<void> => {
    setBusy(true)
    setError(await control.saveReschedule(opensAtOfValue(when, schedule)))
    setBusy(false)
  }
  return (
    <Modal
      open
      onClose={control.closeReschedule}
      className={css.modal as string}
      title={t('reschedule.title')}
      closeLabel={t('deploy.close')}
      footer={(
        <>
          <Button variant="outline" onClick={control.closeReschedule}>{t('deploy.cancel')}</Button>
          <Button variant="primary" disabled={busy} onClick={() => { void save() }}>{t('reschedule.save')}</Button>
        </>
      )}
    >
      <div className={css.dialog}>
        <WhenField value={when} onChange={setWhen} schedule={schedule} t={t} />
        {error === null ? null : <p className={css.error} role="alert">{failureText({ t, locale: props.locale(), resolve: props.resolve }, 'reschedule.failed', error)}</p>}
      </div>
    </Modal>
  )
}
