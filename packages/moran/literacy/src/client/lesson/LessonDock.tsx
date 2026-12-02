/**
 * 수업 대화의 지금 활동 카드와 입력창 위 띠(`conversation.input.dock`).
 * 지금 활동 카드는 한 사건이 아니라 수업 상태(projection `literacyLesson`)에 매이고, 늘 대화 본문과 함께 흐른다.
 * 대화 흐름에 행이 없는 동안은 대화 머리 아래 본문 맨 위(`conversation.start.body`, `LessonStart`), 흐름에 행이 생긴 뒤에는 대화 흐름 끝
 * (`conversation.chat.end`, `LessonFlowEnd`): 마지막 AI 답과 남긴 카드 한 줄(`literacy-card`) 아래다. AI가 답하는 동안과
 * 보낸 말이 아직 대화에 닿지 않은 동안은 흐름 끝 카드를 그리지 않는다. 그래야 카드가 흐르는 답 · 진행 줄 · 보낸 말 아래에서
 * 깜박이지 않고, 답이 끝난 뒤 한 번 나타난다.
 * 띠는 카드를 그리지 않고 입력창 잠금 · 시작 화면 맡기 · 시험 자리 글을 건다. 입력창 잠금(`composerLock`)은 대화 서비스의
 * 입력창 막기(`conversation.blocks`)로 건다. 화면 잠금이 걸리기 전 틈에 보낸 말을 Host가 잠금으로 거부하면
 * (`session/prompt-refused`), 그 잠금이 이어지는 동안 띠(입력창 바로 위)에 까닭 한 줄을 띄운다.
 * 보낸 글은 대화 입력창이 실패한 전송의 초안으로 그대로 남긴다.
 * 수업 대화는 첫 말 전에도 대화 머리와 카드를 보여야 하므로, 수업 상태가 있는 동안 대화 서비스의 시작 화면 맡기
 * (`conversation.starts`)로 첫 말 전 환영 화면을 건너뛴다.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { DomainId, LessonSessionState } from '@morancode/literacy/types'
import { GenericCard, StartCard } from './cards-w7.tsx'
import css from './Lesson.module.css'
import type { NS } from './locales.ts'
import { currentActivity, lessonRefusalOf, sameTranscript, type LessonT } from './model.ts'
import { viewFor, type LessonActions, type LessonActivityView, type LessonDrafts } from './registry.ts'
import { startedOf, transcriptOf } from './transcript.ts'

/** 띠 칸이 받는 주입 값. */
export interface LessonDockInjected {
  readonly hooks: {
    /** 활동 카드 등록부. */
    readonly lessonViews: HostObservable<readonly LessonActivityView[]>
  }
  /**
   * 대화 하나의 카드 동작을 만든다.
   * @param state - 부를 때의 수업 상태를 읽는 함수.
   * @returns 카드 동작.
   */
  readonly actionsFor: (state: () => LessonSessionState | null | undefined) => LessonActions
  /**
   * 입력창을 막거나 푼다.
   * @param reason - 막는 까닭(입력창 자리 글). `undefined`면 푼다.
   */
  readonly setLock: (reason: string | undefined) => void
  /**
   * 이 대화의 첫 말 전 화면을 맡는다: 환영 화면 대신 대화 머리와 이 띠가 보인다.
   * @returns 맡기를 푸는 함수.
   */
  readonly claimStart: () => () => void
  /**
   * 입력창 자리 글을 바꾸거나 되돌린다(막지 않음).
   * @param text - 자리 글. `undefined`면 대화 입력창 기본 글로 돌린다.
   */
  readonly setPlaceholder: (text: string | undefined) => void
  /** 영역 꼬리표 글. */
  readonly domainLabel: (domain: DomainId) => string
  /** 이 대화의 초안 저장소. */
  readonly drafts: LessonDrafts
}

/** 띠 칸 전체 props. */
export type LessonDockProps = PropsRuntime<'conversation.input.dock'> & InjectFace<LessonDockInjected> & PropsLocale<typeof NS>

/** 지금 활동 카드가 쓰는 props. */
type LessonCardProps = Pick<LessonDockProps, 'useProjection' | 'useSession' | 'useChat' | 'useLessonViews' | 'actionsFor' | 'domainLabel' | 'drafts' | 't'>

/**
 * 입력창 잠금 이유를 자리 글로 바꾼다.
 * @param state - 수업 상태.
 * @param t - 번역 함수.
 * @returns 자리 글. 잠그지 않으면 `undefined`.
 */
export function lockReason(state: LessonSessionState | null | undefined, t: LessonT): string | undefined {
  if (state === null || state === undefined || state.composerLock === null) return undefined
  return t(state.composerLock === 'predict-first' ? 'lock.predict' : 'lock.paused')
}

/**
 * 지금 활동 카드를 만든다. `place`가 카드가 있어야 할 자리(첫 말 전 `start`, 그 뒤 `end`)가 아니면 만들지 않는다.
 * `end`는 AI가 답하는 동안과 보낸 말이 대화에 닿기 전에도 만들지 않는다.
 * @param props - 카드 props.
 * @param place - 부르는 자리.
 * @returns 카드. 수업 대화가 아니거나, 다른 자리이거나, 답을 기다리는 중이거나, 지금 활동이 끝났으면 `null`.
 */
function useLessonCard(props: LessonCardProps, place: 'start' | 'end'): ReactNode {
  const { t } = props
  const state = props.useProjection('literacyLesson')
  const started = props.useChat(startedOf)
  const waiting = props.useSession(session => session.running || session.pendingSubmissions.length > 0)
  const transcript = props.useChat(transcriptOf, sameTranscript)
  const views = props.useLessonViews(list => list)
  const latest = useRef(state)
  latest.current = state
  const actions = useMemo(() => props.actionsFor(() => latest.current), [props.actionsFor])
  if (state === null || state === undefined || started !== (place === 'end') || (place === 'end' && waiting)) return null
  const activity = currentActivity(state)
  if (activity === null) return <StartCard state={state} actions={actions} t={t} domainLabel={props.domainLabel} drafts={props.drafts} />
  if (state.activities[activity.order - 1] === 'done') return null
  const View = viewFor(views, activity.kind)?.component ?? GenericCard
  return (
    <View
      key={activity.order}
      state={state}
      activity={activity}
      transcript={transcript}
      actions={actions}
      t={t}
      domainLabel={props.domainLabel}
      drafts={props.drafts}
    />
  )
}

/**
 * 첫 말 전 본문 맨 위의 수업 칸(`conversation.start.body`). 흐름에 행이 생기면 흐름 끝 칸(`LessonFlowEnd`)이 카드를 맡는다.
 * @param props - slot props와 주입 값.
 * @returns 지금 활동 카드. 그릴 것이 없으면 `null`.
 */
export function LessonStart(props: LessonCardProps): ReactNode {
  const card = useLessonCard(props, 'start')
  return card === null ? null : <div className={`${css.root} ${css.lead}`} data-literacy-lesson="">{card}</div>
}

/**
 * 활동을 마치고 다음 활동이 아직 시작되지 않은 틈인지 본다. 카드의 '다음 활동'은 끝냄과 다음 시작을 차례로 기록하므로
 * 그 사이에 지금 활동이 끝난 상태가 잠깐 보인다.
 * @param state - 수업 상태.
 * @returns 다음 활동이 남은 채 지금 활동이 끝났으면 `true`.
 */
export function advancing(state: LessonSessionState | null | undefined): boolean {
  if (state === null || state === undefined || state.activity === null) return false
  return state.activities[state.activity - 1] === 'done' && state.activity < state.activities.length
}

/**
 * 첫 말 뒤 대화 흐름 끝의 수업 칸(`conversation.chat.end`): 마지막 AI 답과 남긴 카드 한 줄 아래, 본문과 함께 흐른다.
 * 활동을 넘기는 틈(`advancing`)에는 마지막 카드 높이만큼 빈 칸을 남긴다. 카드가 사라졌다 다시 생기면 본문 끝이 줄었다 늘어
 * 바닥을 따라가던 대화가 그 사이에 위로 밀리기 때문이다.
 * @param props - slot props와 주입 값.
 * @returns 지금 활동 카드, 넘기는 틈의 빈 칸. 그릴 것이 없으면 `null`.
 */
export function LessonFlowEnd(props: LessonCardProps): ReactNode {
  const card = useLessonCard(props, 'end')
  const gap = advancing(props.useProjection('literacyLesson'))
  const seat = useRef<HTMLDivElement>(null)
  const height = useRef(0)
  // 넘기는 틈이 아닌 빈 자리에서는 잊는다: 다음 틈은 그 바로 앞에 보인 카드의 높이만 쓴다.
  useLayoutEffect(() => {
    height.current = seat.current?.offsetHeight ?? (gap ? height.current : 0)
  })
  if (card === null) {
    return gap && height.current > 0
      ? <div className={css.root} style={{ height: height.current }} aria-hidden="true" data-literacy-lesson-gap="" />
      : null
  }
  return <div ref={seat} className={`${css.root} ${css.end}`} data-literacy-lesson="">{card}</div>
}

/**
 * 수업 띠 칸: 입력창 잠금 · 시작 화면 맡기 · 시험 자리 글을 걸고, 거부 까닭 줄을 그린다.
 * 수업 대화가 아니면 아무것도 그리지 않는다.
 * @param props - slot props와 주입 값.
 * @returns 거부 줄. 그릴 것이 없으면 `null`.
 */
export function LessonDock(props: Pick<LessonDockProps, 'useProjection' | 'useSession' | 'setLock' | 'claimStart' | 'setPlaceholder' | 't'>): ReactNode {
  const { t, setLock, claimStart, setPlaceholder } = props
  const state = props.useProjection('literacyLesson')
  const refused = props.useSession(session => lessonRefusalOf(session.promptError))
  const reason = lockReason(state, t)
  useEffect(() => {
    setLock(reason)
    return () => { setLock(undefined) }
  }, [reason, setLock])
  const lesson = state !== null && state !== undefined
  useEffect(() => lesson ? claimStart() : undefined, [lesson, claimStart])
  // 학생으로 시험 대화는 선생님이 학생 말을 흉내 내는 자리다(시안 #w4).
  const placeholder = state?.binding.mode === 'test' ? t('test.placeholder') : undefined
  useEffect(() => {
    setPlaceholder(placeholder)
    return () => { setPlaceholder(undefined) }
  }, [placeholder, setPlaceholder])
  if (!lesson || refused === null || refused !== state.composerLock) return null
  return (
    <div className={`${css.root} ${css.dock}`} data-literacy-lesson="">
      <p className={css.refused} role="status">{t(refused === 'predict-first' ? 'refused.predict' : 'refused.paused')}</p>
    </div>
  )
}
