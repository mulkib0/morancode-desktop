/**
 * 수업 편집 판의 탭 목록. 탭은 등록식이라 다른 작업이 판에 탭을 더한다(예: '시험' · '점검' · '바뀐 점').
 * 기본 다섯 탭(수업 · 지침 · 활동 · 허용 범위 · 평가)은 `tabs.tsx`가 순서 10~50으로 등록한다.
 */

import type { ComponentType } from 'react'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { LessonBundle, LessonDiagnostic, LessonDraft } from '@morancode/literacy/types'
import type { LiteracyT } from '../parts.tsx'
import type { StudioIconName } from './icons.tsx'

/** 판 아래 줄 단계 단추의 동작. */
export interface StudioActions {
  /** 학생 자리에서 이 수업을 시험한다. 시험 작업(U3)이 채운다. 없으면 단추가 잠긴다. */
  readonly testAsStudent?: (draft: LessonDraft) => void
}

/** 탭 본문이 받는 값. */
export interface StudioBodyProps {
  /** 읽은 수업과 판. */
  readonly draft: LessonDraft
  /** 판이 보여 주는 묶음. */
  readonly bundle: LessonBundle
  /** 고친 묶음을 넘긴다. 잠시 뒤 파일에 쓴다. */
  readonly edit: (bundle: LessonBundle) => void
  /** 읽은 진단과 저장이 거절된 진단을 합친 것. */
  readonly diagnostics: readonly LessonDiagnostic[]
  /** 판 밖(에이전트)에서 바뀐 지침 줄. */
  readonly agentRules: readonly number[]
  /** 번역 함수. */
  readonly t: LiteracyT
}

/** 판 아래 줄 단계 단추. */
export interface StudioNextStep {
  /** 단추 문구 키. */
  readonly label: (t: LiteracyT) => string
  /**
   * 누를 때.
   * @param go - 다른 탭으로 옮긴다.
   * @param actions - 판 동작.
   * @param draft - 읽은 수업.
   */
  readonly run: (go: (tabId: string) => void, actions: StudioActions, draft: LessonDraft) => void
  /**
   * 단추를 잠글지.
   * @param actions - 판 동작.
   * @returns 잠그면 `true`.
   */
  readonly disabled?: (actions: StudioActions) => boolean
}

/** 탭 하나. */
export interface StudioTabDefinition {
  /** 탭 id. 같은 id는 한 번만 등록한다. */
  readonly id: string
  /** 탭 줄 순서(작을수록 앞). */
  readonly order: number
  /** 탭 아이콘. */
  readonly icon: StudioIconName
  /** 탭 이름. */
  readonly label: (t: LiteracyT) => string
  /** 탭 본문. */
  readonly Body: ComponentType<StudioBodyProps>
  /** 아래 줄 단계 단추. 없으면 '저장됨'만 보인다. */
  readonly next?: StudioNextStep
  /** 아래 줄 왼쪽('저장됨' 자리)을 이 탭이 그린다(예: 점검 탭의 배포 잠금). */
  readonly status?: ComponentType<StudioBodyProps>
}

/** 탭 목록. */
export interface StudioTabRegistry {
  /** 순서대로 정렬한 탭 목록. */
  readonly tabs: SnapshotStore<readonly StudioTabDefinition[]>
  /**
   * 탭을 더한다.
   * @param tab - 탭 정의.
   * @returns 탭을 빼는 함수.
   * @throws `Error` 같은 id가 이미 있을 때.
   */
  register(tab: StudioTabDefinition): () => void
  /** 밖에서 고른 탭. 열린 판이 이 탭으로 옮긴다. `seq`는 같은 탭을 다시 고를 때도 바뀐다. */
  readonly focus: SnapshotStore<{ readonly tab: string; readonly seq: number } | null>
  /**
   * 판이 이 탭을 보이게 한다(판이 열려 있으면 바로, 아니면 다음에 열릴 때).
   * @param tabId - 탭 id.
   */
  select(tabId: string): void
}

/**
 * 빈 탭 목록을 만든다.
 * @returns 탭 목록.
 */
export function createStudioTabRegistry(): StudioTabRegistry {
  const tabs = createSnapshotStore<readonly StudioTabDefinition[]>([], { flush: 'sync' })
  const focus = createSnapshotStore<{ readonly tab: string; readonly seq: number } | null>(null, { flush: 'sync' })
  return {
    tabs,
    focus,
    select(tab) { focus.set({ tab, seq: (focus.getSnapshot()?.seq ?? 0) + 1 }) },
    register(tab) {
      if (tabs.getSnapshot().some(item => item.id === tab.id)) throw new Error(`literacy studio: duplicate tab "${tab.id}"`)
      tabs.set([...tabs.getSnapshot(), tab].sort((a, b) => a.order - b.order))
      return () => { tabs.set(tabs.getSnapshot().filter(item => item !== tab)) }
    },
  }
}
