/**
 * `main` 화면 `literacy-shared`: 다른 선생님이 나눈 수업 목록(우리 학교 · 모두). 카드마다 수업 이름, 나눈 선생님 · 학교, 버전, 영역,
 * 활동 수와 '고쳐 쓰기'(허용한 나눔만). 목록은 진입(`openShared`)이 읽는다. 고쳐 쓰기는 내 수업 묶음 폴더로 가져와 수업 제작 대화를 연다. 내가 나눈 것은 거둘 수 있다.
 */

import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ClassShare, DomainId, ShareAudience, ShareId } from '@morancode/literacy/types'
import css from '../review/Review.module.css'
import type { SharedSnapshot, SharedSource } from './source.ts'

/** `main` 등록이 주입하는 값. */
export interface SharedPageInjected {
  /** 목록. */
  readonly hooks: { readonly shared: HostObservable<SharedSnapshot> }
  /** 목록 동작. */
  readonly source: Pick<SharedSource, 'open' | 'more'>
  /**
   * 고쳐 쓰기: 가져와 수업 제작 대화를 연다.
   * @param shareId - 나눔.
   * @returns 실패하면 `false`.
   */
  readonly remix: (shareId: ShareId) => Promise<boolean>
  /**
   * 내 나눔을 거둔다.
   * @param shareId - 나눔.
   * @returns 실패하면 `false`.
   */
  readonly withdraw: (shareId: ShareId) => Promise<boolean>
  /**
   * 영역 이름(허브 사전).
   * @param domain - 영역.
   * @returns 이름.
   */
  readonly domainLabel: (domain: DomainId) => string
}

/** `main` 화면 속성. */
export type SharedPageProps = PropsRuntime<'main'> & InjectFace<SharedPageInjected> & PropsLocale<'literacyReview'>

/**
 * 나눈 수업 화면.
 * @param props - 슬롯 런타임 속성, 주입 값, 번역 함수.
 * @returns 화면.
 */
export function SharedPage(props: SharedPageProps): ReactNode {
  const { t, source } = props
  const shared = props.useShared(snapshot => snapshot)
  const [busy, setBusy] = useState<ShareId | null>(null)
  const [error, setError] = useState<'remix' | 'withdraw' | null>(null)
  const act = async (kind: 'remix' | 'withdraw', share: ClassShare): Promise<void> => {
    setBusy(share.id)
    setError(null)
    const ok = await (kind === 'remix' ? props.remix(share.id) : props.withdraw(share.id))
    setBusy(null)
    if (!ok) setError(kind)
  }
  return (
    <div className={`${css.root} ${css.page}`} data-literacy-shared="">
      <header className={css.head}>
        <h3>{t('shared.title')}</h3>
        <div role="tablist" aria-label={t('shared.audience')} className={css.pills}>
          {(['school', 'all'] as const satisfies readonly ShareAudience[]).map(item => (
            <button key={item} type="button" role="tab" className={css.chip} aria-selected={shared.audience === item} onClick={() => { void source.open(item) }}>
              {t(`shared.tab.${item}`)}
            </button>
          ))}
        </div>
      </header>
      {shared.kind === 'loading' ? <p className={css.notice}>{t('loading')}</p> : null}
      {shared.kind === 'failed' ? (
        <p className={css.notice} role="alert">
          {t('failed')}
          <Button variant="outline" size="sm" onClick={() => { void source.open(shared.audience) }}>{t('retry')}</Button>
        </p>
      ) : null}
      {shared.kind === 'ready' && shared.shares.length === 0 ? <p className={css.notice}>{t('shared.empty')}</p> : null}
      {error === null ? null : <p className={css.error} role="alert">{t(`shared.${error}.failed`)}</p>}
      <div className={css.cards}>
        {shared.shares.map(share => (
          <article key={share.id} className={css.card} aria-label={share.lessonTitle}>
            <h4>{share.lessonTitle}</h4>
            <span className={css.meta}>
              {share.author.schoolName === null ? share.author.name : t('shared.by', { author: share.author.name, school: share.author.schoolName })}
              {' · '}
              {t('shared.meta', { version: share.versionLabel, count: share.summary.activities.length })}
            </span>
            <span className={css.dtags}>
              {share.summary.domains.map(domain => <span key={domain} className={`${css.dtag} ${css[domain]}`}>{props.domainLabel(domain)}</span>)}
            </span>
            <div className={css.cardFoot}>
              {share.author.mine ? (
                <>
                  <span className={`${css.meta} ${css.spacer}`}>{t('shared.mine')}</span>
                  <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => { void act('withdraw', share) }}>{t('share.withdraw')}</Button>
                </>
              ) : (
                <>
                  <span className={`${css.meta} ${css.spacer}`}>{share.allowRemix ? null : t('shared.noRemix')}</span>
                  <Button variant="primary" size="sm" disabled={!share.allowRemix || busy !== null} onClick={() => { void act('remix', share) }}>
                    {busy === share.id ? t('shared.remixing') : t('shared.remix')}
                  </Button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {shared.cursor === null ? null : (
        <Button variant="outline" disabled={shared.more} onClick={() => { void source.more() }}>{t('shared.more')}</Button>
      )}
    </div>
  )
}
