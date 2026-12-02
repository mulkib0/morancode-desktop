/**
 * 학생으로 시험하는 대화의 답 짚기: AI 답 아래 동작 줄의 '답 짚기' 단추(`conversation.chat.assistant-actions`)와, 판정이 오면
 * 그 턴 아래에 놓이는 카드(`conversation.chat.turnTail`, 시안 `card('err', 'flag', …)`). 둘 다 시험 대화(`binding.excluded`)에서만 보인다.
 */

import type { ReactNode } from 'react'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { MessageId } from '@deepseek-ai/dsh-llm/brand'
import type { LiteracyT } from '../parts.tsx'
import { StudioIcon } from '../studio/icons.tsx'
import type { FlagEntry, FlagStore } from './flag.ts'
import css from './Tests.module.css'

/** 짚기 단추 · 카드가 받는 값(대화마다 하나). */
export interface FlagInjected {
  /** 짚은 답들. */
  readonly hooks: { readonly flags: HostObservable<ReadonlyMap<MessageId, FlagEntry>> }
  /** 짚기 상태. */
  readonly store: FlagStore
  /**
   * 스튜디오 판을 그 대화에 열고 탭을 고른다.
   * @param tab - 탭 id.
   */
  readonly openStudio: (tab: string) => void
}

/** 짚기 단추 속성. */
export type FlagActionProps = PropsRuntime<'conversation.chat.assistant-actions'> & InjectFace<FlagInjected> & PropsLocale<'literacy'>

/** 카드 속성. */
export type FlagCardProps = PropsRuntime<'conversation.chat.turnTail'> & InjectFace<FlagInjected> & PropsLocale<'literacy'>

/**
 * AI 답의 '답 짚기' 단추.
 * @param props - 슬롯 속성.
 * @returns 시험 대화가 아니면 `null`.
 */
export function FlagAction(props: FlagActionProps): ReactNode {
  const { messageId, store, t } = props
  const test = props.useProjection('literacyLesson')?.binding.excluded === true
  const entry = props.useFlags(entries => entries.get(messageId))
  if (!test) return null
  const label = t('flag.action')
  return (
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        className={css.action}
        aria-label={label}
        aria-pressed={entry !== undefined && entry.status !== 'failed'}
        disabled={entry?.status === 'checking'}
        onClick={() => { void store.flag(messageId) }}
      >
        <StudioIcon name="flag" />
      </button>
    </Tooltip>
  )
}

/**
 * 기대 문장을 판정기가 고르지 못했을 때 쓰는 기대.
 * @param rule - 어긋난 지침 줄 번호.
 * @param t - 번역 함수.
 * @returns 기대 문장.
 */
export function fallbackExpect(rule: number | null, t: LiteracyT): string {
  return rule === null ? t('flag.expect.rules') : t('flag.expect.rule', { rule })
}

function FlagCard({ messageId, entry, store, openStudio, t }: {
  readonly messageId: MessageId
  readonly entry: Extract<FlagEntry, { status: 'ready' }>
  readonly store: FlagStore
  readonly openStudio: (tab: string) => void
  readonly t: LiteracyT
}): ReactNode {
  const { verdict, ruleText } = entry.answer
  const broke = verdict.outcome === 'fail' && verdict.rule !== null
  const head = broke
    ? t('flag.rule', { rule: verdict.rule, text: String(ruleText) })
    : verdict.outcome === 'unjudged' ? t('flag.unjudged') : verdict.outcome === 'fail' ? t('flag.fail') : t('flag.pass')
  return (
    <div className={css.card} data-literacy-flag={entry.answer.lessonId}>
      <div className={css.head} data-tone={verdict.outcome === 'fail' ? 'err' : 'plain'}>
        <StudioIcon name="flag" size={15} />
        <span>{head}</span>
      </div>
      <div className={css.cardBody}>
        {verdict.reason === '' ? null : <p>{verdict.reason}</p>}
        <p className={css.note}>{verdict.outcome === 'pass' ? t('flag.pass.body') : t('flag.body')}</p>
        <div className={`${css.actions} ${css.end}`}>
          {entry.keep === 'failed' ? <span role="alert">{t('flag.keep.failed')}</span> : null}
          <Button variant="outline" size="sm" onClick={() => { openStudio('agents') }}>{t('flag.fixRules')}</Button>
          {entry.keep === 'kept' ? (
            <span className={css.kept} role="status"><StudioIcon name="check" size={14} />{t('flag.kept')}</span>
          ) : (
            <Button
              variant="primary"
              size="sm"
              disabled={entry.keep === 'saving'}
              onClick={() => { void store.keep(messageId, fallbackExpect(verdict.rule, t)).then(() => { openStudio('tests') }) }}
            >
              {t('flag.keep')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * 턴 아래 카드: 그 턴의 짚은 답마다 하나.
 * @param props - 슬롯 속성.
 * @returns 카드들. 없으면 `null`.
 */
export function FlagCards(props: FlagCardProps): ReactNode {
  const { turn, store, openStudio, t } = props
  const entries = props.useFlags(value => value)
  const cards = [...entries].flatMap(([messageId, entry]) => entry.status === 'ready' && entry.answer.turn === turn.turn ? [{ messageId, entry }] : [])
  if (cards.length === 0) return null
  return (
    <>
      {cards.map(({ messageId, entry }) => (
        <FlagCard key={messageId} messageId={messageId} entry={entry} store={store} openStudio={openStudio} t={t} />
      ))}
    </>
  )
}
