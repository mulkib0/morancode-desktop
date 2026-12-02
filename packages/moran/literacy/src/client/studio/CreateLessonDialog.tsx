/**
 * '수업 플러그인 만들기' 창(시안 w2 1단계): 이름 · 학년 · 교과와 틀을 고른다. '만들기'는 Host가 틀로 수업 폴더를 만들고,
 * 그 폴더를 작업 공간으로 열어 수업 제작 프리셋으로 새 대화를 연다(`mount.ts`의 `create`).
 * '다른 선생님 수업 고쳐 쓰기'는 나눈 수업 목록이 생기기 전까지 잠겨 있다.
 */

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { LessonCreateRequest, LessonTemplateId } from '@morancode/literacy/types'
import { STUDIO_TEMPLATES } from './catalog.ts'
import css from './Studio.module.css'

/** 창 상태. */
export interface CreateDialogState {
  /** 열렸는지. */
  readonly open: boolean
  /** 열 때 골라 둔 틀. */
  readonly template: LessonTemplateId
  /** 몇 번째로 열었는지. 열 때마다 입력을 비운다. */
  readonly opened: number
  /** '다른 선생님 수업 고쳐 쓰기' 틀을 고르고 누르면 부른다(나눈 수업 화면, U6-review). 없으면 그 틀이 잠긴다. */
  readonly remix: (() => void) | null
}

/** 창 상태와 여닫기. */
export interface CreateDialogControl {
  /** 관찰할 상태. */
  readonly state: SnapshotStore<CreateDialogState>
  /**
   * 창을 연다.
   * @param template - 골라 둘 틀. 없으면 'AI 답 검증'.
   */
  open(template?: LessonTemplateId): void
  /** 창을 닫는다. */
  close(): void
  /**
   * '다른 선생님 수업 고쳐 쓰기' 틀의 동작을 정한다.
   * @param remix - 동작.
   * @returns 동작을 빼는 함수.
   */
  setRemix(remix: () => void): () => void
}

/**
 * 닫힌 창 상태를 만든다.
 * @returns 여닫기.
 */
export function createDialogControl(): CreateDialogControl {
  const state = createSnapshotStore<CreateDialogState>({ open: false, template: 'verify-answer', opened: 0, remix: null }, { flush: 'sync' })
  return {
    state,
    open(template = 'verify-answer') { state.set({ ...state.getSnapshot(), open: true, template, opened: state.getSnapshot().opened + 1 }) },
    close() { state.set({ ...state.getSnapshot(), open: false }) },
    setRemix(remix) {
      state.set({ ...state.getSnapshot(), remix })
      return () => { state.set({ ...state.getSnapshot(), remix: null }) }
    },
  }
}

/** '만들기'의 결과. 실패면 사전 키 하나. */
export type CreateOutcome = { readonly ok: true } | { readonly ok: false; readonly error: 'create.error.name' | 'create.error.exists' | 'create.error.failed' }

/** 창 등록이 주입하는 값. */
export interface CreateLessonDialogInjected {
  /** 창 상태. */
  readonly hooks: { readonly dialog: HostObservable<CreateDialogState> }
  /** 창을 닫는다. */
  readonly onClose: () => void
  /** 수업을 만들고 대화를 연다. */
  readonly onCreate: (request: Omit<LessonCreateRequest, 'author'>) => Promise<CreateOutcome>
}

/** 창 속성. */
export type CreateLessonDialogProps = InjectFace<CreateLessonDialogInjected> & PropsLocale<'literacy'>

/**
 * 수업 플러그인 만들기 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function CreateLessonDialog(props: CreateLessonDialogProps): ReactNode {
  const { t, onClose, onCreate } = props
  const dialog = props.useDialog(state => state)
  const [name, setName] = useState('')
  const [grade, setGrade] = useState('')
  const [subject, setSubject] = useState('')
  const [template, setTemplate] = useState<LessonTemplateId>(dialog.template)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<CreateOutcome & { ok: false } | null>(null)
  useEffect(() => {
    setName('')
    setGrade('')
    setSubject('')
    setTemplate(dialog.template)
    setError(null)
    setBusy(false)
  }, [dialog.opened, dialog.template])
  if (!dialog.open) return null
  const remix = template === 'remix' ? dialog.remix : null
  const ready = template === 'remix' ? remix !== null : name.trim() !== '' && !busy
  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault()
    if (!ready) return
    if (remix !== null) {
      onClose()
      remix()
      return
    }
    setBusy(true)
    const outcome = await onCreate({ name: name.trim(), grade: grade.trim(), subject: subject.trim(), template })
    setBusy(false)
    if (outcome.ok) onClose()
    else setError(outcome)
  }
  return (
    <Modal
      open
      onClose={onClose}
      className={css.createModal as string}
      title={t('create.title')}
      closeLabel={t('create.close')}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('create.cancel')}</Button>
          <Button variant="primary" disabled={!ready} onClick={() => { void submit() }}>{t('create.submit')}</Button>
        </>
      )}
    >
      <form className={`${css.dialog}`} onSubmit={(event) => { void submit(event) }}>
        <label className={css.field}>
          <span>{t('create.name')}</span>
          <input className={css.box} value={name} placeholder={t('create.name.placeholder')} onChange={(event) => { setName(event.target.value) }} data-modal-autofocus />
        </label>
        <div className={css.split}>
          <label className={css.field}>
            <span>{t('create.grade')}</span>
            <input className={css.box} value={grade} placeholder={t('create.grade.placeholder')} onChange={(event) => { setGrade(event.target.value) }} />
          </label>
          <label className={css.field}>
            <span>{t('create.subject')}</span>
            <input className={css.box} value={subject} placeholder={t('create.subject.placeholder')} onChange={(event) => { setSubject(event.target.value) }} />
          </label>
        </div>
        <fieldset className={css.field}>
          <legend>{t('create.template')}</legend>
          <div className={css.opts}>
            {STUDIO_TEMPLATES.map(([id, kinds]) => (
              <label key={id} className={css.opt}>
                <input type="radio" name="lesson-template" checked={template === id} disabled={id === 'remix' && dialog.remix === null} onChange={() => { setTemplate(id) }} />
                <span>{t(`template.${id}`)}</span>
                <small>
                  {id === 'blank' ? t('create.template.blank') : id === 'remix' ? t('create.template.remix') : kinds.map(kind => t(`activity.${kind}`)).join(' → ')}
                </small>
              </label>
            ))}
          </div>
        </fieldset>
        {error === null ? null : <p className={css.error} role="alert">{t(error.error)}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}
