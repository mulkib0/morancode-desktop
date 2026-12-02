/**
 * 학생 받기 창(시안 w6 2단계 '살펴보고 추가'): 수업 이름 · 만든 선생님 · 대상 · 차시, 영역, '이 수업에서 AI는'(하는 일 · 하지 않는 일),
 * '선생님이 보는 것'(보는 범위 세 단계마다 정확한 줄 + 늘 올라가는 단계와 알림), 잠긴 모델. 같은 자리에 수업 코드 창과
 * 열기 실패 알림을 그린다.
 */

import { useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { ClassLessonSummary, DeploySchedule, InboxItem, TeacherView } from '@morancode/literacy/types'
import { LiteracyIcon } from '../icons.tsx'
import css from '../deploy/Class.module.css'
import local from './Receive.module.css'
import { ClassIcon } from '../deploy/icons.tsx'
import type { ClassKey } from '../deploy/locales.ts'
import { failureText, whenText, type ClassT, type ClassText, type ResolveCopy } from '../deploy/text.ts'
import type { ReceiveControl, ReceiveState } from './control.ts'

/** 창 등록이 주입하는 값. */
export interface ReceiveDialogInjected {
  /** 창 상태. */
  readonly hooks: { readonly receive: HostObservable<ReceiveState> }
  /** 창 동작. */
  readonly control: Pick<ReceiveControl, 'add' | 'redeem' | 'close'>
  /** 두 언어 문구 고르기. */
  readonly resolve: ResolveCopy
  /** 화면 언어. */
  readonly locale: () => string
}

/** 창 속성. */
export type ReceiveDialogProps = InjectFace<ReceiveDialogInjected> & PropsLocale<'literacyClass'>

/** 확인 창 한 줄. */
export interface ScopeLine {
  /** 모양: 하는 일 · 하지 않는 일 · 선생님이 봄. */
  readonly kind: 'yes' | 'no' | 'eye'
  /** 글. */
  readonly text: string
  /** 아랫줄. */
  readonly sub?: string
}

const AI_KEYS: Readonly<Record<string, ClassKey>> = {
  'read-files': 'confirm.ai.read-files',
  'write-files': 'confirm.ai.write-files',
  'preview': 'confirm.ai.preview',
  'web-search': 'confirm.ai.web-search',
  'run-commands': 'confirm.ai.run-commands',
  'answer-directly': 'confirm.ai.answer-directly',
}

/**
 * '이 수업에서 AI는' 줄. 파일 읽기 · 만들기가 둘 다 켜졌으면 한 줄로 합친다. 모르는 표시 키는 그 키를 그대로 쓴다.
 * @param summary - 수업 요약.
 * @param t - 번역 함수.
 * @returns 하는 일 다음에 하지 않는 일.
 */
export function aiLines(summary: Pick<ClassLessonSummary, 'aiDoes' | 'aiDoesNot'>, t: ClassT): ScopeLine[] {
  const label = (key: string): string => key in AI_KEYS ? t(AI_KEYS[key] as ClassKey) : key
  const files = summary.aiDoes.includes('read-files') && summary.aiDoes.includes('write-files')
  const does = files ? ['files', ...summary.aiDoes.filter(key => key !== 'read-files' && key !== 'write-files')] : summary.aiDoes
  return [
    ...does.map((key): ScopeLine => ({ kind: 'yes', text: key === 'files' ? t('confirm.ai.files') : label(key) })),
    ...summary.aiDoesNot.map((key): ScopeLine => key === 'answer-directly'
      ? { kind: 'no', text: label(key), sub: t('confirm.ai.answer-directly.sub') }
      : { kind: 'no', text: label(key) }),
  ]
}

/** 보는 범위마다 선생님이 보는 것. 단계와 알림은 어느 범위든 늘 올라간다. */
const WATCH_KEYS: Readonly<Record<TeacherView, readonly ClassKey[]>> = {
  conversation: ['confirm.watch.conversation', 'confirm.watch.submissions'],
  milestones: ['confirm.watch.milestones', 'confirm.watch.submissions'],
  submissions: ['confirm.watch.submissions'],
}

/**
 * '선생님이 보는 것' 줄.
 * @param watch - 보는 범위.
 * @param t - 번역 함수.
 * @returns 줄 목록. 마지막은 늘 '단계와 알림'.
 */
export function watchLines(watch: TeacherView, t: ClassT): ScopeLine[] {
  return [...WATCH_KEYS[watch], 'confirm.watch.always' as const].map(key => ({ kind: 'eye', text: t(key) }))
}

/**
 * 표시용 모델 이름: 첫 글자를 대문자로(`deep` → `Deep`).
 * @param model - 수업 요약의 모델.
 * @returns 표시 이름.
 */
export function modelLabel(model: string): string {
  return model.charAt(0).toUpperCase() + model.slice(1)
}

function Line({ line }: { readonly line: ScopeLine }): ReactNode {
  return (
    <div className={css.sc} data-kind={line.kind}>
      <ClassIcon name={line.kind === 'yes' ? 'checkC' : line.kind === 'no' ? 'minusC' : 'eye'} />
      <span>{line.text}</span>
      {line.sub === undefined ? null : <small>{line.sub}</small>}
    </div>
  )
}

/**
 * 받기 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function ReceiveDialog(props: ReceiveDialogProps): ReactNode {
  const state = props.useReceive(snapshot => snapshot)
  const text: ClassText = { t: props.t, locale: props.locale(), resolve: props.resolve }
  if (state.kind === 'closed') return null
  if (state.kind === 'code') return <CodeForm key={state.opened} text={text} control={props.control} />
  if (state.kind === 'failed') {
    return (
      <Modal
        open
        onClose={props.control.close}
        className={css.modal as string}
        title={props.t('receive.failed')}
        closeLabel={props.t('deploy.close')}
        footer={<Button variant="primary" onClick={props.control.close}>{props.t('done.close')}</Button>}
      >
        <div className={css.dialog}><p className={css.error} role="alert">{failureText(text, 'receive.failed', state.error)}</p></div>
      </Modal>
    )
  }
  return <ConfirmForm key={state.opened} item={state.item} schedule={state.schedule} text={text} control={props.control} />
}

function ConfirmForm(props: {
  readonly item: InboxItem
  readonly schedule: DeploySchedule
  readonly text: ClassText
  readonly control: ReceiveDialogInjected['control']
}): ReactNode {
  const { item, text, control } = props
  const { t } = text
  const { summary } = item
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RemoteFailure | null>(null)
  const add = async (): Promise<void> => {
    setBusy(true)
    const failure = await control.add(item)
    setError(failure)
    setBusy(false)
  }
  const meta = [
    item.teacherName,
    ...summary.grade !== null && summary.subject !== null ? [t('receive.target', { grade: summary.grade, subject: summary.subject })] : [],
    ...summary.periods === null ? [] : [t('receive.sessions', { count: summary.periods })],
  ]
  return (
    // 시안처럼 머리 줄이 수업 아이콘 · 이름 · 메타 하나다(닫기 ×는 없고, Escape · 바깥 누르기 · '나중에'로 닫는다).
    <Modal open headless onClose={control.close} className={css.wide as string} title={summary.title}>
      <div className={`${css.dialog} ${local.sheet}`}>
        <div className={`${css.head} ${local.head}`}>
          <span className={css.icon}><LiteracyIcon name="cap" size={18} /></span>
          <div>
            <h3>{summary.title}</h3>
            <span className={css.meta}>{meta.map(entry => <span key={entry}>{entry}</span>)}</span>
          </div>
        </div>
        <div className={css.chips}>
          {summary.domains.map(domain => <span key={domain} className={`${css.dtag} ${css[domain]}`}>{t(`domain.${domain}`)}</span>)}
        </div>
        <div className={css.split}>
          <section className={css.scope} aria-label={t('confirm.ai')}>
            <h4 className={css.boxHead}>{t('confirm.ai')}</h4>
            {aiLines(summary, t).map(line => <Line key={line.text} line={line} />)}
          </section>
          <section className={css.scope} aria-label={t('confirm.watch')}>
            <h4 className={css.boxHead}>{t('confirm.watch')}</h4>
            {watchLines(summary.watch, t).map(line => <Line key={line.text} line={line} />)}
            {summary.model === null ? null : (
              <>
                <h4 className={css.boxHead}>{t('confirm.model')}</h4>
                <span className={css.lockline}><ClassIcon name="lock" size={13} />{modelLabel(summary.model)}</span>
              </>
            )}
          </section>
        </div>
        {item.locked && item.opensAt !== null ? <p className={css.note}>{t('confirm.locked', { when: whenText(text, item.opensAt, props.schedule) })}</p> : null}
        {error === null ? null : <p className={css.error} role="alert">{failureText(text, 'confirm.failed', error)}</p>}
        <div className={local.footer}>
          <Button variant="outline" onClick={control.close}>{t('confirm.later')}</Button>
          <Button variant="primary" disabled={busy} onClick={() => { void add() }}>{t('confirm.add')}</Button>
        </div>
      </div>
    </Modal>
  )
}

function CodeForm(props: { readonly text: ClassText; readonly control: ReceiveDialogInjected['control'] }): ReactNode {
  const { text, control } = props
  const { t } = text
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RemoteFailure | null>(null)
  // 서버가 대소문자 · 하이픈 · 공백을 무시하므로 여기서는 여섯 글자인지만 본다.
  const ready = code.replace(/[\s-]/g, '').length === 6 && !busy
  const submit = async (): Promise<void> => {
    if (!ready) return
    setBusy(true)
    setError(await control.redeem(code))
    setBusy(false)
  }
  return (
    <Modal
      open
      onClose={control.close}
      className={css.modal as string}
      title={t('code.title')}
      closeLabel={t('deploy.close')}
      footer={(
        <>
          <Button variant="outline" onClick={control.close}>{t('code.cancel')}</Button>
          <Button variant="primary" disabled={!ready} onClick={() => { void submit() }}>{t('code.submit')}</Button>
        </>
      )}
    >
      <form className={css.dialog} onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <label className={css.field}>
          <span>{t('code.label')}</span>
          <input
            className={`${css.box} ${css.codeInput}`}
            value={code}
            placeholder={t('code.placeholder')}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => { setCode(event.target.value.toUpperCase()) }}
            data-modal-autofocus
          />
        </label>
        <p className={css.note}>{t('code.hint')}</p>
        {error === null ? null : <p className={css.error} role="alert">{failureText(text, 'code.failed', error)}</p>}
      </form>
    </Modal>
  )
}
