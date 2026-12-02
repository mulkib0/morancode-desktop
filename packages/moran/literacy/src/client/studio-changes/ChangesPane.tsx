/**
 * 스튜디오 '바뀐 점' 탭(시안 `studio('바뀐 점', …)`): 지금 버전 → 새 버전, 파일마다 +/− 줄 diff, '바뀐 점' 글, 이미 시작한 학생 대화는
 * 이전 버전이라는 안내. 아래 줄은 '학생으로 시험'과 'vX.Y 배포'(닫히지 않은 배포를 모두 새 버전으로 옮긴다).
 */

import { useEffect, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { FileChange } from '@morancode/literacy/types'
import type { ReviewT } from '../review/model.ts'
import css from '../review/Review.module.css'
import type { StudioActions, StudioBodyProps } from '../studio/registry.ts'
import type { ChangesSource, ChangesState } from './source.ts'

/** 바뀐 점 한도(서버 계약 §3.3). */
export const CHANGES_TEXT_MAX = 500

/** 탭이 쓰는 것. */
export interface ChangesTabDeps {
  /** 수업 폴더 → 원천. */
  readonly sourceFor: (lessonId: StudioBodyProps['draft']['detail']['summary']['id']) => ChangesSource
  /** 판 동작('학생으로 시험'). */
  readonly actions: SnapshotStore<StudioActions>
  /** 화면 언어 번역 함수. */
  readonly t: () => ReviewT
}

function useStore<T>(store: SnapshotStore<T>): T {
  return useSyncExternalStore(listener => store.subscribe(listener), () => store.getSnapshot())
}

/**
 * 다시 배포를 막는 까닭. 없으면 `null`.
 * @param state - 탭 상태.
 * @param t - 번역 함수.
 * @returns 아래 줄에 보일 글.
 */
export function redeployBlock(state: ChangesState, t: ReviewT): string | null {
  if (state.load.kind !== 'ready') return null
  const { changes } = state.load
  if (changes.from === null) return t('changes.first')
  if (changes.deployments.length === 0) return t('changes.noDeployment')
  const left = changes.block.reasons.length
  if (left > 0) return t('changes.blocked', { count: left })
  if (changes.files.length === 0) return t('changes.none')
  if (state.text.trim() === '') return t('changes.needText')
  return null
}

/**
 * '바뀐 점' 탭의 본문과 아래 줄을 만든다.
 * @param deps - 원천 · 판 동작 · 번역 함수.
 * @returns 본문과 아래 줄 컴포넌트.
 */
export function createChangesTab(deps: ChangesTabDeps): {
  readonly Body: ComponentType<StudioBodyProps>
  readonly Status: ComponentType<StudioBodyProps>
} {
  function ChangesBody({ draft }: StudioBodyProps): ReactNode {
    const t = deps.t()
    const source = deps.sourceFor(draft.detail.summary.id)
    // 수업 파일이 바뀔 때마다 다시 읽는다.
    useEffect(() => { void source.refresh() }, [source, draft.revision])
    const state = useStore(source.state)
    const { load, outcome } = state
    if (load.kind === 'loading') return <p className={css.notice}>{t('loading')}</p>
    if (load.kind === 'failed') {
      return (
        <p className={css.notice} role="alert">
          {t('changes.loadFailed')}
          <Button variant="outline" size="sm" onClick={() => { void source.refresh() }}>{t('retry')}</Button>
        </p>
      )
    }
    const { changes } = load
    return (
      <div className={`${css.root} ${css.pane}`}>
        <div className={css.paneTitle}>
          <b>{changes.from === null ? t('changes.titleFirst', { to: changes.to }) : t('changes.title', { from: changes.from, to: changes.to })}</b>
          <span>{t('changes.files', { count: changes.files.length })}</span>
        </div>
        {changes.files.map(file => <FileDiff key={file.path} file={file} t={t} />)}
        <label className={css.field}>
          <span>{t('changes.field')}</span>
          <textarea
            className={`${css.box} ${css.oneLine}`}
            rows={1}
            maxLength={CHANGES_TEXT_MAX}
            value={state.text}
            placeholder={t('changes.placeholder')}
            onChange={(event) => { source.setText(event.target.value) }}
          />
        </label>
        {changes.from !== null && changes.deployments.length > 0 ? <p className={css.meta}>{t('changes.started', { from: changes.from })}</p> : null}
        {outcome?.kind === 'deployed' ? <p className={css.meta} role="status">{t('changes.deployed', { version: outcome.version })}</p> : null}
        {outcome?.kind === 'failed' ? <p className={css.error} role="alert">{t('changes.failed')}</p> : null}
      </div>
    )
  }

  function ChangesStatus({ draft }: StudioBodyProps): ReactNode {
    const t = deps.t()
    const source = deps.sourceFor(draft.detail.summary.id)
    const state = useStore(source.state)
    const actions = useStore(deps.actions)
    const test = actions.testAsStudent
    const block = redeployBlock(state, t)
    const to = state.load.kind === 'ready' ? state.load.changes.to : null
    return (
      <>
        <span className={css.foot} role="status">{block}</span>
        <Button variant="outline" size="sm" disabled={test === undefined} onClick={test === undefined ? undefined : () => { test(draft) }}>
          {t('changes.test')}
        </Button>
        <Button variant="primary" size="sm" disabled={to === null || block !== null || state.busy} onClick={() => { void source.redeploy() }}>
          {to === null ? t('changes.deployPlain') : t('changes.deploy', { version: to })}
        </Button>
      </>
    )
  }

  return { Body: ChangesBody, Status: ChangesStatus }
}

function FileDiff({ file, t }: { readonly file: FileChange; readonly t: ReviewT }): ReactNode {
  return (
    <div className={css.diff}>
      <div className={css.diffHead}>
        <span>{file.path}</span>
        {file.kind === 'blob'
          ? <span>{t(`changes.status.${file.status}`)}</span>
          : (
            <>
              <span className={css.add}>+{file.added}</span>
              <span className={css.del}>−{file.removed}</span>
            </>
          )}
      </div>
      {file.hunks.map((hunk, index) => (
        <div key={index}>
          {index === 0 ? null : <div className={css.gap} />}
          {hunk.map((line, lineIndex) => (
            <div key={lineIndex} className={`${css.line} ${line.kind === 'add' ? css.add : line.kind === 'del' ? css.del : ''}`}>
              {line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '} {line.text}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
