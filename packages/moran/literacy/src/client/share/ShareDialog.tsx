/**
 * 수업 나누기 창(시안 `#w12` 넷째 단계): 나눌 곳(우리 학교 선생님 · 모든 MoRanCode 선생님), 나가는 것 · 안 나가는 것, 고쳐 쓰기 허용,
 * 이미 나눈 것과 거두기. 나누는 것은 수업 폴더의 확정된 가장 큰 버전이다. 배포한 적이 없으면 나눌 수 없다고 알린다.
 */

import { useEffect, useState, type ReactNode } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ClassShare, LessonId, LessonShareState, ShareAudience, ShareId, ShareLessonRequest } from '@morancode/literacy/types'
import css from '../review/Review.module.css'

/** 창 상태. */
export interface ShareDialogState {
  /** 연 수업. 닫혔으면 `null`. */
  readonly lesson: { readonly id: LessonId; readonly name: string } | null
  /** 몇 번째로 열었는지. 열 때마다 다시 읽는다. */
  readonly opened: number
}

/** 창 여닫기. */
export interface ShareDialogControl {
  /** 관찰할 상태. */
  readonly state: SnapshotStore<ShareDialogState>
  /**
   * 창을 연다.
   * @param id - 수업 폴더.
   * @param name - 수업 이름.
   */
  open(id: LessonId, name: string): void
  /** 창을 닫는다. */
  close(): void
}

/**
 * 닫힌 창 상태를 만든다.
 * @returns 여닫기.
 */
export function createShareDialogControl(): ShareDialogControl {
  const state = createSnapshotStore<ShareDialogState>({ lesson: null, opened: 0 }, { flush: 'sync' })
  return {
    state,
    open(id, name) { state.set({ lesson: { id, name }, opened: state.getSnapshot().opened + 1 }) },
    close() { state.set({ ...state.getSnapshot(), lesson: null }) },
  }
}

/** 창이 부르는 것. */
export interface ShareCalls {
  /**
   * 나눔 상태.
   * @param lessonId - 수업 폴더.
   * @returns 나눌 버전과 내가 나눈 것.
   */
  readonly lessonShares: (lessonId: LessonId) => Promise<RemoteResult<LessonShareState>>
  /**
   * 나눈다.
   * @param request - 수업 · 범위 · 고쳐 쓰기 허용.
   * @returns 나눔.
   */
  readonly shareLesson: (request: ShareLessonRequest) => Promise<RemoteResult<ClassShare>>
  /**
   * 거둔다.
   * @param shareId - 나눔.
   * @returns 끝.
   */
  readonly withdrawShare: (shareId: ShareId) => Promise<RemoteResult<void>>
}

/** 창 등록이 주입하는 값. */
export interface ShareDialogInjected extends ShareCalls {
  /** 창 상태. */
  readonly hooks: { readonly dialog: HostObservable<ShareDialogState> }
  /** 창을 닫는다. */
  readonly onClose: () => void
}

/** 창 속성. */
export type ShareDialogProps = InjectFace<ShareDialogInjected> & PropsLocale<'literacyReview'>

type Load = { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly state: LessonShareState }

/**
 * 수업 나누기 창.
 * @param props - 주입 값과 번역 함수.
 * @returns 열렸으면 창, 아니면 `null`.
 */
export function ShareDialog(props: ShareDialogProps): ReactNode {
  const { t, onClose } = props
  const dialog = props.useDialog(value => value)
  const lesson = dialog.lesson
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [audience, setAudience] = useState<ShareAudience>('school')
  const [allowRemix, setAllowRemix] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const lessonShares = props.lessonShares
  useEffect(() => {
    if (lesson === null) return
    let live = true
    setLoad({ kind: 'loading' })
    setError(false)
    void lessonShares(lesson.id).then((result) => {
      if (!live) return
      setLoad(result.ok ? { kind: 'ready', state: result.value } : { kind: 'failed' })
      const latest = result.ok ? result.value.shares[0] : undefined
      setAudience(latest?.audience ?? 'school')
      setAllowRemix(latest?.allowRemix ?? true)
    })
    return () => { live = false }
  }, [lesson, dialog.opened, reload, lessonShares])
  if (lesson === null) return null
  const version = load.kind === 'ready' ? load.state.version : null
  const shares = load.kind === 'ready' ? load.state.shares : []
  const run = async (call: () => Promise<RemoteResult<unknown>>, close: boolean): Promise<void> => {
    setBusy(true)
    setError(false)
    const result = await call()
    setBusy(false)
    if (!result.ok) setError(true)
    else if (close) onClose()
    else setReload(reload + 1)
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t('share.title')}
      closeLabel={t('share.close')}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('share.cancel')}</Button>
          <Button
            variant="primary"
            disabled={version === null || busy}
            onClick={() => { void run(() => props.shareLesson({ lessonId: lesson.id, audience, allowRemix }), true) }}
          >
            {shares.length === 0 ? t('share.submit') : t('share.update')}
          </Button>
        </>
      )}
    >
      <div className={`${css.root} ${css.dialog}`}>
        <p>{version === null ? lesson.name : t('share.sub', { lesson: lesson.name, version: version.label })}</p>
        {load.kind === 'loading' ? <p className={css.notice}>{t('loading')}</p> : null}
        {load.kind === 'failed' ? <p className={css.error} role="alert">{t('failed')}</p> : null}
        {load.kind === 'ready' && version === null ? <p className={css.notice}>{t('share.unavailable')}</p> : null}
        <fieldset className={`${css.field} ${css.opts}`}>
          <legend>{t('share.audience')}</legend>
          {(['school', 'all'] as const).map(item => (
            <label key={item} className={css.opt}>
              <input type="radio" name="share-audience" checked={audience === item} onChange={() => { setAudience(item) }} />
              <span>{t(`share.${item}`)}</span>
              <small>{t(`share.${item}.hint`)}</small>
            </label>
          ))}
        </fieldset>
        <ul className={css.scope}>
          <li className={css.yes}><span aria-hidden="true">✓</span>{t('share.yes')}</li>
          <li className={css.meta}><span className={css.no} aria-hidden="true">⊖</span>{t('share.no')}</li>
        </ul>
        <div className={css.setrow}>
          <span>
            {t('share.remix')}
            <small>{t('share.remix.hint')}</small>
          </span>
          <Switch checked={allowRemix} onChange={setAllowRemix} label={t('share.remix')} />
        </div>
        {shares.map(share => (
          <div key={share.id} className={css.setrow}>
            <span>
              {t('share.shared', { audience: t(`share.${share.audience}`), version: share.versionLabel })}
              <small>{share.allowRemix ? t('share.remix.on') : t('share.remix.off')}</small>
            </span>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => { void run(() => props.withdrawShare(share.id), false) }}>
              {t('share.withdraw')}
            </Button>
          </div>
        ))}
        {error ? <p className={css.error} role="alert">{t('share.failed')}</p> : null}
      </div>
    </Modal>
  )
}
