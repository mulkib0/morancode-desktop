/**
 * 실시간 보기 토스트(시안 '정시우에게 힌트를 보냈어요'). `shell.overlay` 항목 하나가 저장소의 마지막 글을 띄운다.
 */

import type { ReactNode } from 'react'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'

/** 띄울 글. `seq`가 바뀌면 같은 글도 다시 띄운다. */
export interface LiveToastState {
  /** 글. */
  readonly text: string
  /** 차례. */
  readonly seq: number
}

/** 토스트 저장소. */
export interface LiveToastSource {
  /** 지금 글. */
  readonly hooks: { readonly toast: HostObservable<LiveToastState | null> }
  /**
   * 글을 띄운다.
   * @param text - 글.
   */
  readonly show: (text: string) => void
  /** 글을 거둔다. */
  readonly dismiss: () => void
}

/**
 * 토스트 저장소를 만든다.
 * @returns 저장소.
 */
export function createLiveToast(): LiveToastSource {
  const store: SnapshotStore<LiveToastState | null> = createSnapshotStore<LiveToastState | null>(null, { flush: 'sync' })
  let seq = 0
  return {
    hooks: { toast: store },
    show: (text) => { store.set({ text, seq: ++seq }) },
    dismiss: () => { store.set(null) },
  }
}

/** `shell.overlay` 항목 속성. */
export type LiveToastProps = PropsRuntime<'shell.overlay'> & PropsLocale<'literacyLive'> & InjectFace<Omit<LiveToastSource, 'show'>>

/**
 * 지금 글을 성공 토스트로 띄운다.
 * @param props - 글 훅과 거두기.
 * @returns 토스트 또는 없음.
 */
export function LiveToast({ useToast, dismiss }: Pick<LiveToastProps, 'useToast' | 'dismiss'>): ReactNode {
  const toast = useToast(current => current)
  if (toast === null) return null
  return <Toast key={`literacy-live-${String(toast.seq)}`} text={toast.text} tone="success" onDone={dismiss} />
}
