/**
 * 대화 흐름 속 수업 조각: 학생이 남긴 카드마다 한 줄(시안 `done()`), 대화 머리 칩 '선생님이 볼 수 있어요'.
 * 한 줄은 `literacy/card` 사건에서 파생한 Chat 노드 `literacy-card`이고, 칩은 projection `literacyLesson`의 보는 범위를 읽는다.
 */

import type { ReactNode } from 'react'
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { LessonCard } from '@morancode/literacy/types'
import { LessonIcon } from './icons.tsx'
import css from './Lesson.module.css'
import type { NS } from './locales.ts'
import { resolvedKey, seeKeys } from './model.ts'
import { ResolvedLine, StageBar } from './parts.tsx'

/** Chat 노드 `literacy-card`의 값. */
export interface LessonCardLineData {
  /** 활동 번호. */
  readonly activity: number
  /** 남긴 카드. */
  readonly card: LessonCard
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** 학생이 수업 활동 카드에 남긴 값 한 줄. */
    'literacy-card': LessonCardLineData
  }
}

/** 노드 이름. */
export const LESSON_CARD_NODE = 'literacy-card'

interface LessonCardLineState extends LessonCardLineData {
  readonly seq: number
}

/** `literacy/card` 사건 하나 → 한 줄 노드. 같은 활동 · 종류를 다시 남기면 줄이 하나 더 생긴다(기록 그대로). */
export const lessonCardDefinition: ConversationNodeDefinition<LessonCardLineState> = {
  kind: 'literacy-card',
  target: 'chat',
  match: event => event.type === 'literacy/card' ? { id: `literacy-card:${String(event.seq)}`, role: 'start' } : null,
  start: (_context, match) => {
    if (match.event.type !== 'literacy/card') throw new Error('literacy-card start requires literacy/card')
    return { seq: match.event.seq, activity: match.event.data.activity, card: match.event.data.card }
  },
  update: context => context.state,
  buildViewNode: (context) => {
    if (context.state === undefined) return null
    return {
      key: context.key,
      kind: LESSON_CARD_NODE,
      id: context.id,
      target: 'chat',
      anchorSeq: context.state.seq,
      location: context.start?.location ?? { kind: 'unresolved' },
      visibility: 'visible',
      data: { activity: context.state.activity, card: context.state.card },
    }
  },
}

/**
 * 남긴 카드 한 줄.
 * @param props - 노드와 번역 함수.
 * @returns 한 줄.
 */
export function LessonCardLine({ node, t }: Pick<PropsRuntime<'conversation.chat.node', 'literacy-card'> & PropsLocale<typeof NS>, 'node' | 't'>): ReactNode {
  return <div className={css.root}><ResolvedLine text={t(resolvedKey(node.data.card))} /></div>
}

/**
 * 대화 머리 칩: 선생님이 보는 범위. 시험 대화는 '기록에 남지 않아요'. 수업 대화가 아니면 그리지 않는다.
 * @param props - projection 훅과 번역 함수.
 * @returns 칩.
 */
export function LessonSeeChip({ useProjection, t }: Pick<PropsRuntime<'conversation.session.header.actions'> & PropsLocale<typeof NS>, 'useProjection' | 't'>): ReactNode {
  const state = useProjection('literacyLesson')
  if (state === null || state === undefined) return null
  const keys = seeKeys(state)
  return (
    <span className={`${css.root} ${css.see}`} title={t(keys.scope)} aria-label={`${t(keys.label)} · ${t(keys.scope)}`} data-literacy-see="">
      <LessonIcon name="eye" size={12} />
      {t(keys.label)}
    </span>
  )
}

/**
 * 대화 머리 아래 줄의 단계 표시줄(시안 `stagebar()`: 제목 줄 바로 아래 둘째 줄, 본문과 함께 흐르지 않음).
 * 수업 대화가 아니면 그리지 않는다.
 * @param props - projection 훅과 번역 함수.
 * @returns 단계 표시줄.
 */
export function LessonStageHeader({ useProjection, t }: Pick<PropsRuntime<'conversation.session.header.below'> & PropsLocale<typeof NS>, 'useProjection' | 't'>): ReactNode {
  const state = useProjection('literacyLesson')
  if (state === null || state === undefined) return null
  return (
    <div className={`${css.root} ${css.headerStages}`} data-literacy-stages="">
      <StageBar stages={state.binding.stages} current={state.stage} t={t} />
    </div>
  )
}
