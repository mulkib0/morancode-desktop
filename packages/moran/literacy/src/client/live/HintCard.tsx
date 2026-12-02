/**
 * 학생 수업 대화의 '선생님 힌트' 카드(시안 `#w10` 3단계 `.hint-card`). 런타임 사건 `literacy/hint`마다 Chat 노드
 * `literacy-hint` 하나를 만든다. 사건은 반 서비스가 받은 선생님 지시를 런타임(`applyControl`)이 남긴 것이라 다시 열어도 그대로 보인다.
 */

import type { ReactNode } from 'react'
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { LiveIcon } from './icons.tsx'
import css from './Live.module.css'
import type { NS } from './locales.ts'

/** Chat 노드 `literacy-hint`의 값. */
export interface HintCardData {
  /** 힌트 글. */
  readonly text: string
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** 선생님이 보낸 힌트 한 장. */
    'literacy-hint': HintCardData
  }
}

/** 노드 이름. */
export const HINT_CARD_NODE = 'literacy-hint'

interface HintCardState extends HintCardData {
  readonly seq: number
}

/** `literacy/hint` 사건 하나 → 카드 노드 하나. */
export const hintCardDefinition: ConversationNodeDefinition<HintCardState> = {
  kind: HINT_CARD_NODE,
  target: 'chat',
  match: event => event.type === 'literacy/hint' ? { id: `literacy-hint:${String(event.seq)}`, role: 'start' } : null,
  start: (_context, match) => {
    if (match.event.type !== 'literacy/hint') throw new Error('literacy-hint start requires literacy/hint')
    return { seq: match.event.seq, text: match.event.data.text }
  },
  update: context => context.state,
  buildViewNode: (context) => {
    if (context.state === undefined) return null
    return {
      key: context.key,
      kind: HINT_CARD_NODE,
      id: context.id,
      target: 'chat',
      anchorSeq: context.state.seq,
      location: context.start?.location ?? { kind: 'unresolved' },
      visibility: 'visible',
      data: { text: context.state.text },
    }
  },
}

/**
 * 힌트 카드 한 장. 선생님 판의 대화 발췌도 같은 카드를 쓴다.
 * @param props - 제목과 글.
 * @returns 카드.
 */
export function HintCard({ title, text }: { readonly title: string; readonly text: string }): ReactNode {
  return (
    <div className={css.hintCard} data-literacy-hint="">
      <LiveIcon name="bulb" size={16} />
      <div>
        <b>{title}</b>
        {text}
      </div>
    </div>
  )
}

/**
 * 대화 흐름 속 '선생님 힌트' 카드.
 * @param props - 노드와 번역 함수.
 * @returns 카드.
 */
export function HintCardNode({ node, t }: Pick<PropsRuntime<'conversation.chat.node', 'literacy-hint'> & PropsLocale<typeof NS>, 'node' | 't'>): ReactNode {
  return <div className={css.root}><HintCard title={t('role.hint')} text={node.data.text} /></div>
}
