/**
 * 플러그인 화면의 공식 항목 'AI 리터러시'(`plugins.item`, id는 패키지 이름). 카드 한 줄은 'MoRanCode 공식 · 수업 플러그인 N개',
 * 카드를 연 쪽 본문은 선생님이 만든 수업 플러그인 목록이다(시안 w1 3단계 `pluginsPage()`).
 * 이 패키지는 `dsh.bundle`이 아니라 앱 레이어(`moran.patch.yml`) 행으로 늘 켜져 있어 묶음 목록에 오르지 않으므로 공식 항목으로 보인다.
 */

import { useEffect, type ReactNode } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { HubSnapshot } from '../hub-source.ts'
import { PluginLessons } from './PluginLessons.tsx'

/** 이 패키지 이름. 항목 id로 쓴다(플러그인 화면의 MoRan 그림이 이 이름으로 그림을 고른다). */
export const LITERACY_PACKAGE = '@morancode/literacy'

/** 항목 등록이 주입하는 값. */
export interface PluginItemInjected {
  /** 허브 스냅숏(계정과 수업 목록). */
  readonly hooks: { readonly hub: HostObservable<HubSnapshot> }
  /** 수업 목록을 다시 읽는다. */
  readonly refreshHub: () => void
}

/** 항목 속성. */
export type PluginItemProps = PropsRuntime<'plugins.item'> & InjectFace<PluginItemInjected> & PropsLocale<'literacy'>

/**
 * 'AI 리터러시' 항목.
 * @param props - 슬롯 속성.
 * @returns `summary`는 카드 한 줄, `page`는 선생님 수업 플러그인 목록, `value`와 학생 · 읽기 전 `page`는 `null`.
 */
export function PluginItem(props: PluginItemProps): ReactNode {
  const { view, refreshHub, t } = props
  const hub = props.useHub(snapshot => snapshot)
  // 카드 한 줄은 카드와 연 쪽 머리 모두에 그려지므로, 플러그인 화면을 열 때마다 목록을 한 번 새로 읽는다.
  useEffect(() => { if (view === 'summary') refreshHub() }, [view, refreshHub])
  const lessons = hub.kind === 'ready' && hub.account.role !== 'student' ? hub.listing.lessons : null
  if (view === 'summary') return lessons === null ? t('plugins.official') : t('plugins.summary', { count: lessons.length })
  if (view === 'page' && lessons !== null) return <PluginLessons lessons={lessons} t={t} />
  return null
}
