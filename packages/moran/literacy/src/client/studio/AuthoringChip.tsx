/**
 * 대화 머리 칩 '수업 제작'(시안 w2 2단계의 장밋빛 pill): 수업 제작 프리셋으로 연 대화에서만 보인다.
 * 누르면 오른쪽 판의 수업 편집을 연다. 만들기 창이 막 연 대화이면 처음 한 번 저절로 연다.
 */

import { useEffect, type ReactNode } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HubSnapshot } from '../hub-source.ts'
import { AUTHORING_PRESET } from './catalog.ts'
import { lessonIdOf } from './StudioPane.tsx'
import { StudioIcon } from './icons.tsx'
import css from './Studio.module.css'

/** 칩 등록이 주입하는 값. */
export interface AuthoringChipInjected {
  /** 허브 스냅숏: 대화 작업 폴더의 수업 이름을 찾는다. */
  readonly hooks: { readonly hub: HostObservable<HubSnapshot> }
  /**
   * 이 대화의 오른쪽 판에 수업 편집을 연다.
   * @param sessionId - 대화.
   */
  readonly openStudio: (sessionId: SessionId) => void
  /**
   * `openWhenShown`으로 표시한 대화이면 그 표시를 지우고 `true`.
   * @param sessionId - 대화.
   */
  readonly takePendingOpen: (sessionId: SessionId) => boolean
}

/** 칩 속성. */
export type AuthoringChipProps = PropsRuntime<'conversation.session.header.actions'> & InjectFace<AuthoringChipInjected> & PropsLocale<'literacy'>

/**
 * 수업 제작 대화 머리: 수업 이름(허브 목록에 있을 때)과 '수업 제작' 칩.
 * @param props - 슬롯 속성.
 * @returns 수업 제작 대화이면 수업 이름과 칩, 아니면 `null`.
 */
export function AuthoringChip(props: AuthoringChipProps): ReactNode {
  const { sessionId, openStudio, t } = props
  const authoring = props.useSessions(state => state.byId[sessionId]?.projectionValues?.agentPreset === AUTHORING_PRESET)
  const cwd = props.useSessions(state => state.byId[sessionId]?.cwd)
  const name = props.useHub((hub) => {
    if (hub.kind !== 'ready' || cwd === undefined) return null
    const id = lessonIdOf(cwd, hub.listing.root)
    return hub.listing.lessons.find(lesson => lesson.id === id)?.name ?? null
  })
  if (!authoring) return null
  return (
    <>
      {name === null ? null : <span className={css.crumb}>{name}</span>}
      <button type="button" className={css.chip} title={t('chip.open')} onClick={() => { openStudio(sessionId) }}>
        <StudioIcon name="puzzle" size={12} />{t('chip.authoring')}
      </button>
    </>
  )
}

/**
 * 대화 머리가 서면(빈 대화는 첫 말 뒤) `openWhenShown`으로 표시한 대화의 오른쪽 판에 수업 편집을 한 번 연다. 그리는 것은 없다.
 * @param props - 대화 id와 판 열기 동작.
 * @returns 늘 `null`.
 */
export function StudioOpener(props: PropsRuntime<'conversation.session.header.actions'> & InjectFace<AuthoringChipInjected>): ReactNode {
  const { sessionId, openStudio, takePendingOpen } = props
  useEffect(() => {
    if (takePendingOpen(sessionId)) openStudio(sessionId)
  }, [sessionId, openStudio, takePendingOpen])
  return null
}
