/**
 * 학생 한 명(시안 `studentPanel`): 이름 · 지금 활동 · 몇 분째, 열린 알림 · AI 멈춤, '최근 대화'와 '기록'(이정표),
 * 아래 줄 '대화 열기' · 'AI 잠시 멈추기'(또는 'AI 다시 켜기') · '힌트 보내기'. '힌트 보내기'를 누르면 그 자리에 힌트 글 칸이 열리고,
 * 보낸 힌트는 판에 '선생님 힌트' 카드로 보인다.
 * 대화는 반 서비스 `sessionMessages`로 읽고(최근 쪽, `before`로 더 보기), 보는 범위가 `milestones`면 이정표만,
 * `submissions`면 서버에 묻지 않고 안내만 보인다(서버 계약 §6.3). 부모가 학생마다 `key`를 주어 학생이 바뀌면 상태가 처음부터다.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  ClassLessonSummary, ClassMessage, ClassSessionId, LiveStudent, LiveView, RelayCursor, SessionMessages, TeacherView,
} from '@morancode/literacy/types'
import { ConversationDialog, MessageLine } from './ConversationDialog.tsx'
import { HintCard } from './HintCard.tsx'
import { LiveIcon } from './icons.tsx'
import css from './Live.module.css'
import {
  activityOf, alertText, clockOf, HINT_MAX, mergeById, milestoneText, minutesBetween, say, stageName, studentPauseOf,
  type LiveT, type LiveText, type ReadMessages, type StudentPause,
} from './model.ts'

/**
 * 힌트를 보낸다. 보냈으면 토스트를 띄운다.
 * @param student - 받을 학생.
 * @param text - 힌트.
 * @returns 실패하면 보일 글, 보냈으면 `null`.
 */
export type SendHint = (student: LiveStudent, text: string) => Promise<string | null>

/**
 * 학생 한 명 AI를 멈추거나 다시 켠다. 됐으면 학생 칸을 바로 고치고 토스트를 띄운다.
 * @param student - 학생.
 * @param type - 멈추기 · 다시 켜기.
 * @returns 실패하면 보일 글, 됐으면 `null`.
 */
export type PauseStudent = (student: LiveStudent, type: StudentPause) => Promise<string | null>

/** 학생 판이 부르는 것. 같은 함수 참조를 계속 주어야 대화를 다시 읽지 않는다. */
export interface StudentPanelActions {
  /** 대화 한 쪽 읽기. */
  readonly messages: ReadMessages
  /** 힌트 보내기. */
  readonly sendHint: SendHint
  /** AI 잠시 멈추기 · 다시 켜기. */
  readonly pauseStudent: PauseStudent
}

type Loaded =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | {
    readonly kind: 'ready'
    readonly messages: readonly ClassMessage[]
    readonly milestones: SessionMessages['milestones']
    readonly before: RelayCursor | null
  }

type Tab = 'recent' | 'record'

/**
 * 받은 쪽을 읽은 상태에 합친다.
 * @param now - 지금 상태.
 * @param page - 받은 쪽.
 * @param before - 다음 더 보기 커서.
 * @returns 합친 상태.
 */
function withPage(now: Loaded, page: SessionMessages, before: RelayCursor | null): Loaded {
  const known = now.kind === 'ready' ? now : { messages: [], milestones: [] }
  return { kind: 'ready', messages: mergeById(known.messages, page.messages), milestones: mergeById(known.milestones, page.milestones), before }
}

/**
 * 학생 판 제목 아래 줄('활동 2 · 질문 다듬기 · 14분째').
 * @param student - 학생 칸.
 * @param view - 실시간 보기(서버 시각).
 * @param summary - 수업 요약.
 * @returns 화면 글. 들어오지 않았으면 안내.
 */
export function whereText(student: LiveStudent, view: LiveView, summary: ClassLessonSummary | null): LiveText {
  if (student.stage === null) return { key: 'panel.absent' }
  const minutes = student.stageSince === null ? 0 : minutesBetween(student.stageSince, view.serverTime)
  const activity = activityOf(summary, student.activityId)
  return activity === null
    ? { key: 'panel.whereStage', params: { stage: stageName(summary, student.stage), minutes } }
    : { key: 'panel.where', params: { order: activity.order, name: activity.title, minutes } }
}

/**
 * 학생 한 명 판.
 * @param props - 학생 · 보기 · 요약 · 동작 · 번역 함수.
 * @returns 판.
 */
export function StudentPanel(props: StudentPanelActions & {
  readonly student: LiveStudent
  readonly view: LiveView
  readonly summary: ClassLessonSummary | null
  readonly t: LiveT
  readonly onClose: () => void
}): ReactNode {
  const { student, view, t } = props
  const [tab, setTab] = useState<Tab>('recent')
  const [composing, setComposing] = useState(false)
  const [reading, setReading] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<readonly string[]>([])

  const send = async (): Promise<void> => {
    const text = draft.trim()
    setBusy(true)
    const failure = await props.sendHint(student, text)
    setBusy(false)
    setError(failure)
    if (failure === null) {
      setSent(now => [...now, text])
      setDraft('')
      setComposing(false)
    }
  }
  const togglePause = async (): Promise<void> => {
    setBusy(true)
    const failure = await props.pauseStudent(student, studentPauseOf(student))
    setBusy(false)
    setError(failure)
  }
  const cancel = (): void => {
    setComposing(false)
    setDraft('')
    setError(null)
  }
  const sessionId = student.sessionId

  return (
    <aside className={css.side} aria-label={student.name} data-literacy-student={student.studentId}>
      <div className={css.tabs} role="tablist">
        <button type="button" role="tab" className={css.tab} aria-selected={tab === 'recent'} onClick={() => { setTab('recent') }}>
          <LiveIcon name="users" size={14} />
          {student.number === null ? student.name : `${String(student.number)} ${student.name}`}
        </button>
        <button type="button" role="tab" className={css.tab} aria-selected={tab === 'record'} onClick={() => { setTab('record') }}>
          <LiveIcon name="clock" size={14} />
          {t('panel.record')}
        </button>
        <span className={css.close}>
          <Button variant="ghost" size="sm" icon={<LiveIcon name="x" size={14} />} aria-label={t('panel.close')} onClick={props.onClose} />
        </span>
      </div>
      <div className={css.body}>
        <div className={css.pTitle}>
          <b>{student.name}</b>
          <span>{say(t, whereText(student, view, props.summary))}</span>
        </div>
        {student.openAlerts.length === 0 && !student.aiPaused ? null : (
          <div className={css.rowWrap}>
            {student.aiPaused ? (
              <span className={css.pill}>
                <LiveIcon name="pause" size={12} />
                {t(student.studentPaused ? 'panel.paused' : 'panel.classPaused')}
              </span>
            ) : null}
            {student.openAlerts.map((alert, index) => (
              <span key={`${alert.kind}-${String(index)}`} className={`${css.pill} ${css.rose}`}>
                <LiveIcon name={alert.kind === 'help' ? 'hand' : 'alertC'} size={12} />
                {say(t, alertText(alert))}
              </span>
            ))}
          </div>
        )}
        {view.watch === 'submissions' || sessionId === null
          ? <Unreadable t={t} tab={tab} watch={view.watch} sent={sent} />
          : (
            <Conversation
              t={t}
              tab={tab}
              watch={view.watch}
              sent={sent}
              sessionId={sessionId}
              lastSeenAt={student.lastSeenAt}
              messages={props.messages}
            />
          )}
      </div>
      {composing ? (
        <form className={css.foot} onSubmit={(event) => { event.preventDefault(); void send() }}>
          <textarea
            value={draft}
            maxLength={HINT_MAX}
            placeholder={t('hint.placeholder')}
            aria-label={t('hint.placeholder')}
            autoFocus
            onChange={(event) => { setDraft(event.target.value) }}
          />
          {error === null ? null : <p className={css.error} role="alert">{error}</p>}
          <div className={css.footRow}>
            <span className={css.count}>{`${String(draft.length)}/${String(HINT_MAX)}`}</span>
            <Button variant="outline" onClick={cancel}>{t('apply.cancel')}</Button>
            <Button type="submit" variant="primary" icon={<LiveIcon name="bulb" size={14} />} disabled={draft.trim() === '' || busy}>
              {t('hint.submit')}
            </Button>
          </div>
        </form>
      ) : (
        <div className={css.foot}>
          {error === null ? null : <p className={css.error} role="alert">{error}</p>}
          <div className={`${css.footRow} ${css.footEnd}`}>
            <Button variant="outline" disabled={sessionId === null} onClick={() => { setReading(true) }}>{t('panel.open')}</Button>
            <Button
              variant="outline"
              icon={<LiveIcon name={student.studentPaused ? 'play' : 'pause'} size={14} />}
              disabled={busy}
              onClick={() => { void togglePause() }}
            >
              {t(student.studentPaused ? 'panel.resume' : 'panel.pause')}
            </Button>
            <Button variant="primary" icon={<LiveIcon name="bulb" size={14} />} onClick={() => { setError(null); setComposing(true) }}>
              {t('hint.send')}
            </Button>
          </div>
        </div>
      )}
      {!reading || sessionId === null ? null : (
        <ConversationDialog
          name={student.name}
          sessionId={sessionId}
          watch={view.watch}
          messages={props.messages}
          t={t}
          onClose={() => { setReading(false) }}
        />
      )}
    </aside>
  )
}

function SentHints({ t, texts }: { readonly t: LiveT; readonly texts: readonly string[] }): ReactNode {
  if (texts.length === 0) return null
  return <div className={css.excerpt}>{texts.map((text, index) => <HintCard key={`sent-${String(index)}`} title={t('role.hint')} text={text} />)}</div>
}

/** 대화를 읽지 않는 경우: 보는 범위가 제출 묶음이거나 학생이 아직 대화를 시작하지 않았다. */
function Unreadable(props: {
  readonly t: LiveT
  readonly tab: Tab
  readonly watch: TeacherView
  readonly sent: readonly string[]
}): ReactNode {
  const { t } = props
  const empty = props.tab === 'recent' ? 'panel.empty' : 'panel.milestones.empty'
  const notice = props.watch === 'submissions' ? 'panel.scope.submissions' : empty
  return (
    <>
      <p className={css.notice}>{t(notice)}</p>
      <SentHints t={t} texts={props.sent} />
    </>
  )
}

function Conversation(props: {
  readonly t: LiveT
  readonly tab: Tab
  readonly watch: TeacherView
  readonly sent: readonly string[]
  readonly sessionId: ClassSessionId
  readonly lastSeenAt: string | null
  readonly messages: ReadMessages
}): ReactNode {
  const { t, sessionId, messages } = props
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' })

  // 같은 학생의 새 신호(`lastSeenAt`)마다 최근 쪽을 다시 받아 앞서 받은 것과 합친다. 더 보기 커서는 처음 받은 것을 이어 쓴다.
  useEffect(() => {
    let live = true
    void messages(sessionId, {}).then((result) => {
      if (!live) return
      if (result.ok) setLoaded(now => withPage(now, result.value, now.kind === 'ready' ? now.before : result.value.before))
      else setLoaded(now => now.kind === 'ready' ? now : { kind: 'failed' })
    })
    return () => { live = false }
  }, [messages, sessionId, props.lastSeenAt])

  const loadMore = async (before: RelayCursor): Promise<void> => {
    const result = await messages(sessionId, { before })
    if (result.ok) setLoaded(now => withPage(now, result.value, result.value.before))
  }

  if (loaded.kind === 'failed') return <p className={css.notice} role="alert">{t('panel.failed')}</p>
  if (loaded.kind === 'loading') return <p className={css.notice}>{t('panel.loading')}</p>
  if (props.tab === 'record') return <Milestones t={t} items={loaded.milestones} />
  if (props.watch === 'milestones') {
    return (
      <>
        <p className={css.notice}>{t('panel.scope.milestones')}</p>
        <SentHints t={t} texts={props.sent} />
      </>
    )
  }
  const hinted = new Set(loaded.messages.filter(message => message.role === 'teacher_hint').map(message => message.text))
  const echoes = props.sent.filter(text => !hinted.has(text))
  const before = loaded.before
  return (
    <>
      <div className={css.boxH}>{t('panel.recent')}</div>
      {before === null ? null : (
        <span className={css.more}><Button variant="ghost" size="sm" onClick={() => { void loadMore(before) }}>{t('panel.more')}</Button></span>
      )}
      {loaded.messages.length === 0 && echoes.length === 0 ? <p className={css.notice}>{t('panel.empty')}</p> : (
        <div className={css.excerpt}>
          {loaded.messages.map(message => <MessageLine key={message.id} message={message} t={t} />)}
          {echoes.map((text, index) => <HintCard key={`sent-${String(index)}`} title={t('role.hint')} text={text} />)}
        </div>
      )}
    </>
  )
}

function Milestones({ t, items }: { readonly t: LiveT; readonly items: SessionMessages['milestones'] }): ReactNode {
  if (items.length === 0) return <p className={css.notice}>{t('panel.milestones.empty')}</p>
  return (
    <div className={css.milestones}>
      <ul>
        {items.map(item => (
          <li key={item.id}>
            <time dateTime={item.at}>{clockOf(item.at)}</time>
            <span>{say(t, milestoneText(item.milestone))}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
