/**
 * 학생 판 '대화 열기': 그 학생 대화 전체를 반 서비스 `sessionMessages`로 한 쪽(50개)씩 읽어 보이는 창.
 * 처음은 최근 쪽이고, '이전 대화 더 보기'가 `before` 커서로 앞 쪽을 받아 위에 붙인다.
 * 보는 범위가 `conversation`이 아니면 서버에 묻지 않고 안내만 보인다(서버 계약 §6.3).
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClassMessage, ClassSessionId, RelayCursor, TeacherView } from '@morancode/literacy/types'
import { HintCard } from './HintCard.tsx'
import css from './Live.module.css'
import { mergeById, type LiveT, type ReadMessages } from './model.ts'

/** 한 쪽에 받는 메시지 수(서버 한도 50). */
export const CONVERSATION_PAGE = 50

type Loaded =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'ready'; readonly messages: readonly ClassMessage[]; readonly before: RelayCursor | null }

/**
 * 대화 메시지 한 줄(학생 말풍선 · AI 답 · 선생님 힌트 카드 · 활동 표시).
 * @param props - 메시지와 번역 함수.
 * @returns 한 줄.
 */
export function MessageLine({ message, t }: { readonly message: ClassMessage; readonly t: LiveT }): ReactNode {
  switch (message.role) {
    case 'student':
      return <span className={css.u}>{message.text}</span>
    case 'assistant':
      return <span className={css.a}>{message.text}</span>
    case 'teacher_hint':
      return <HintCard title={t('role.hint')} text={message.text} />
    case 'activity':
      return <span className={css.act}>{message.text}</span>
  }
}

/**
 * 대화 전체 창.
 * @param props - 학생 이름 · 대화 · 보는 범위 · 읽기 함수 · 번역 함수 · 닫기.
 * @returns 창.
 */
export function ConversationDialog(props: {
  readonly name: string
  readonly sessionId: ClassSessionId
  readonly watch: TeacherView
  readonly messages: ReadMessages
  readonly t: LiveT
  readonly onClose: () => void
}): ReactNode {
  const { t } = props
  return (
    <Modal
      open
      className={String(css.dialog)}
      title={t('conversation.title', { name: props.name })}
      closeLabel={t('panel.close')}
      onClose={props.onClose}
    >
      <div className={`${css.root} ${css.transcript}`}>
        {props.watch === 'conversation'
          ? <Transcript sessionId={props.sessionId} messages={props.messages} t={t} />
          : <p className={css.notice}>{t(props.watch === 'milestones' ? 'panel.scope.milestones' : 'panel.scope.submissions')}</p>}
      </div>
    </Modal>
  )
}

function Transcript(props: { readonly sessionId: ClassSessionId; readonly messages: ReadMessages; readonly t: LiveT }): ReactNode {
  const { sessionId, messages, t } = props
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void messages(sessionId, { limit: CONVERSATION_PAGE }).then((result) => {
      if (!live) return
      setLoaded(result.ok ? { kind: 'ready', messages: result.value.messages, before: result.value.before } : { kind: 'failed' })
    })
    return () => { live = false }
  }, [messages, sessionId])

  if (loaded.kind === 'failed') return <p className={css.notice} role="alert">{t('panel.failed')}</p>
  if (loaded.kind === 'loading') return <p className={css.notice}>{t('panel.loading')}</p>
  if (loaded.messages.length === 0) return <p className={css.notice}>{t('panel.empty')}</p>
  const before = loaded.before
  // 더 보기는 한 번에 하나라(`busy`) 지금 그린 쪽에 받은 쪽을 합친다.
  const loadMore = async (cursor: RelayCursor): Promise<void> => {
    setBusy(true)
    const result = await messages(sessionId, { before: cursor, limit: CONVERSATION_PAGE })
    setBusy(false)
    if (result.ok) setLoaded({ kind: 'ready', messages: mergeById(loaded.messages, result.value.messages), before: result.value.before })
  }
  return (
    <>
      {before === null ? null : (
        <span className={css.more}>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void loadMore(before) }}>{t('panel.more')}</Button>
        </span>
      )}
      <div className={css.excerpt}>
        {loaded.messages.map(message => <MessageLine key={message.id} message={message} t={t} />)}
      </div>
    </>
  )
}
