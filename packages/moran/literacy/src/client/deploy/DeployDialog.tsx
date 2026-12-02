/**
 * '반에 배포' 창(시안 w5 1단계)과 '배포했어요' 창(2단계). 반 · 여는 때 · 바뀐 점을 고르고, 관문 결과가 남으면 배포를 잠근다.
 * 배포하면 수업 코드를 크게 보이고 링크 · 코드를 복사한다.
 */

import { useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { ClassDeployment, ClassroomId, DeployPlan } from '@morancode/literacy/types'
import css from './Class.module.css'
import type { DeployControl, DeployDialogState } from './control.ts'
import { ClassIcon } from './icons.tsx'
import { nextPeriod } from './schedule.ts'
import { classesText, failureText, whenText, type ClassText, type ResolveCopy } from './text.ts'
import { opensAtOfValue, WhenField, type WhenValue } from './WhenField.tsx'

/** 창 등록이 주입하는 값. */
export interface DeployDialogInjected {
  /** 창 상태. */
  readonly hooks: { readonly deployDialog: HostObservable<DeployDialogState> }
  /** 창 동작. */
  readonly control: Pick<DeployControl, 'deploy' | 'close'>
  /** 두 언어 문구 고르기. */
  readonly resolve: ResolveCopy
  /** 화면 언어. */
  readonly locale: () => string
  /** 지금(밀리초). */
  readonly now: () => number
  /** 글을 클립보드에 쓴다. */
  readonly copy: (text: string) => Promise<void>
}

/** 창 속성. */
export type DeployDialogProps = InjectFace<DeployDialogInjected> & PropsLocale<'literacyClass'>

/**
 * 배포 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function DeployDialog(props: DeployDialogProps): ReactNode {
  const state = props.useDeployDialog(snapshot => snapshot)
  const text: ClassText = { t: props.t, locale: props.locale(), resolve: props.resolve }
  const { t, control } = props
  if (state.kind === 'closed') return null
  const shell = (body: ReactNode): ReactNode => (
    <Modal open onClose={control.close} className={css.modal as string} title={t('deploy.title')} closeLabel={t('deploy.close')}>
      <div className={css.dialog}>{body}</div>
    </Modal>
  )
  if (state.kind === 'loading') return shell(<p className={css.sub}>{t('deploy.loading')}</p>)
  if (state.kind === 'load-failed') return shell(<p className={css.error} role="alert">{failureText(text, 'deploy.loadFailed', state.error)}</p>)
  if (state.kind === 'done') return <DeployedView deployment={state.deployment} plan={state.plan} text={text} onClose={control.close} copy={props.copy} />
  return <DeployForm key={state.opened} plan={state.plan} text={text} control={control} now={props.now} />
}

function DeployForm(props: {
  readonly plan: DeployPlan
  readonly text: ClassText
  readonly control: DeployDialogInjected['control']
  readonly now: () => number
}): ReactNode {
  const { plan, text, control } = props
  const { t } = text
  const [classes, setClasses] = useState<readonly ClassroomId[]>([])
  const [when, setWhen] = useState<WhenValue>(() => nextPeriod(props.now(), plan.schedule))
  const [changes, setChanges] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RemoteFailure | null>(null)
  const blocked = plan.block.reasons.length > 0
  const toggle = (id: ClassroomId): void => {
    setClasses(classes.includes(id) ? classes.filter(item => item !== id) : [...classes, id])
  }
  const submit = async (): Promise<void> => {
    setBusy(true)
    const opensAt = opensAtOfValue(when, plan.schedule)
    setError(await control.deploy({ lessonId: plan.lessonId, classroomIds: classes, opensAt, changes: changes.trim() }))
    setBusy(false)
  }
  return (
    <Modal
      open
      onClose={control.close}
      className={css.modal as string}
      title={t('deploy.title')}
      closeLabel={t('deploy.close')}
      footer={(
        <>
          <Button variant="outline" onClick={control.close}>{t('deploy.cancel')}</Button>
          <Button variant="primary" disabled={blocked || busy} onClick={() => { void submit() }}>{t('deploy.submit')}</Button>
        </>
      )}
    >
      <div className={css.dialog}>
        <p className={css.sub}>{t('deploy.lesson', { name: plan.name, version: plan.version })}</p>
        <fieldset className={css.field}>
          <legend>{t('deploy.classes')}</legend>
          {plan.classrooms.length === 0 ? <p className={css.note}>{t('deploy.classes.none')}</p> : (
            <div className={css.chips}>
              {plan.classrooms.map(classroom => (
                <button key={classroom.id} type="button" className={css.cx} aria-pressed={classes.includes(classroom.id)} onClick={() => { toggle(classroom.id) }}>
                  {classes.includes(classroom.id) ? <ClassIcon name="check" size={12} /> : null}
                  {classroom.name}
                </button>
              ))}
            </div>
          )}
        </fieldset>
        <WhenField value={when} onChange={setWhen} schedule={plan.schedule} t={t} />
        <label className={css.field}>
          <span>{t('deploy.changes')}</span>
          {plan.firstDeploy
            ? <input className={css.box} value={t('deploy.changes.first')} readOnly />
            : <textarea className={css.box} rows={2} value={changes} placeholder={t('deploy.changes.placeholder')} onChange={(event) => { setChanges(event.target.value) }} />}
        </label>
        {blocked ? (
          <div className={css.blocked} role="status">
            <span>{t('deploy.blocked', { count: plan.block.reasons.length })}</span>
            <ul>
              {plan.block.reasons.map((reason, index) => (
                <li key={`${reason.gate}-${String(index)}`}>{text.resolve(reason.title)}{reason.detail === null ? null : ` · ${reason.detail}`}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {error === null ? null : <p className={css.error} role="alert">{failureText(text, 'deploy.failed', error)}</p>}
      </div>
    </Modal>
  )
}

function DeployedView(props: {
  readonly deployment: ClassDeployment
  readonly plan: DeployPlan
  readonly text: ClassText
  readonly onClose: () => void
  readonly copy: (text: string) => Promise<void>
}): ReactNode {
  const { deployment, plan, text, onClose } = props
  const { t } = text
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const classes = deployment.classrooms.length === 0 ? t('done.codeOnly') : classesText(deployment.classrooms)
  const summary = deployment.opensAt === null
    ? t('done.opensNow', { classes })
    : t('done.opens', { classes, when: whenText(text, deployment.opensAt, plan.schedule) })
  const copy = (kind: 'link' | 'code', value: string): void => {
    void props.copy(value).then(() => { setCopied(kind) })
  }
  return (
    <Modal
      open
      onClose={onClose}
      className={css.modal as string}
      title={t('done.title')}
      closeLabel={t('deploy.close')}
      footer={(
        <>
          <Button variant="outline" icon={<ClassIcon name="link" size={14} />} onClick={() => { copy('link', deployment.joinUrl) }}>
            {copied === 'link' ? t('done.copied') : t('done.copyLink')}
          </Button>
          <Button variant="outline" icon={<ClassIcon name="copy" size={14} />} onClick={() => { copy('code', deployment.code) }}>
            {copied === 'code' ? t('done.copied') : t('done.copyCode')}
          </Button>
          <Button variant="primary" onClick={onClose}>{t('done.close')}</Button>
        </>
      )}
    >
      <div className={css.dialog}>
        <div className={css.codebox} aria-label={t('code.label')}>{deployment.code}</div>
        <p className={css.center}>{summary}</p>
      </div>
    </Modal>
  )
}
