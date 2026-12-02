/**
 * 활동 카드 등록부: 활동 종류(`ActivityKind`)마다 입력창 위에 놓을 카드 화면을 고른다.
 * 기본 카드(`cards.tsx`)를 이 패키지가 등록하고, 뒤 작업(예: 돌아보기 · 규칙 바꿔 보기)이 같은 종류를 다시 등록하면 나중 것이 이긴다.
 */

import type { ComponentType } from 'react'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ActivityKind, BoundActivity, DomainId, LessonCard, LessonSessionState } from '@morancode/literacy/types'
import type { LessonT, LessonTranscript } from './model.ts'
import type { VerifyDraft } from './verify.ts'

/** 카드가 부르는 동작. 실패하면 `false`를 돌려주고 카드가 실패 줄을 보인다. */
export interface LessonActions {
  /**
   * 지금 활동에 카드를 남긴다(`literacyLesson/submitCard`).
   * @param card - 남길 카드.
   * @returns 남겼으면 `true`.
   */
  submit(card: LessonCard): Promise<boolean>
  /**
   * 지금 활동을 마치고 다음 활동을 시작한다(`literacyLesson/recordActivity`). 마지막 활동이면 마치기만 한다.
   * @returns 둘 다 됐으면 `true`.
   */
  advance(): Promise<boolean>
  /**
   * 활동 하나를 시작한다.
   * @param activity - 1부터 세는 활동 번호.
   * @returns 됐으면 `true`.
   */
  start(activity: number): Promise<boolean>
  /**
   * 오른쪽 판의 수업 탭을 연다.
   * @param tab - 탭 종류.
   */
  openTab(tab: LessonTab): void
  /**
   * 작업 폴더 파일을 오른쪽 판 미리보기로 연다.
   * @param path - 작업 폴더 상대 경로.
   */
  openFile(path: string): void
  /**
   * 입력창에 초안을 넣는다.
   * @param text - 초안 글.
   */
  draft(text: string): void
}

/** 오른쪽 판 수업 탭 종류. */
export type LessonTab = 'verify' | 'record' | 'did'

/** 활동 카드 화면이 받는 값. */
export interface LessonActivityViewProps {
  /** 수업 대화 상태. */
  readonly state: LessonSessionState
  /** 지금 활동. */
  readonly activity: BoundActivity
  /** 대화 기록 요약. */
  readonly transcript: LessonTranscript
  /** 동작. */
  readonly actions: LessonActions
  /** 번역 함수. */
  readonly t: LessonT
  /** 영역 꼬리표 글(허브 사전의 `domain.d1` …). */
  readonly domainLabel: (domain: DomainId) => string
  /** 카드와 오른쪽 판이 같이 쓰는, 남기기 전 초안. */
  readonly drafts: LessonDrafts
}

/** 대화 하나의 초안 저장소. 남기기 전 값이라 세션 기록에 남지 않는다. */
export interface LessonDrafts {
  /** AI 답 검증 초안(w8). */
  readonly verify: SnapshotStore<VerifyDraft | null>
}

/** 활동 카드 화면 하나. */
export interface LessonActivityView {
  /** 화면 id(진단용). */
  readonly id: string
  /** 맡는 활동 종류. */
  readonly kinds: readonly ActivityKind[]
  /** 카드 화면. */
  readonly component: ComponentType<LessonActivityViewProps>
}

/** 활동 카드 등록부. */
export interface LessonViewRegistry {
  /** 등록된 화면, 등록 순. */
  readonly views: SnapshotStore<readonly LessonActivityView[]>
  /**
   * 화면을 등록한다.
   * @param view - 화면.
   * @returns 등록을 거두는 함수.
   */
  register(view: LessonActivityView): () => void
}

/**
 * 빈 등록부를 만든다.
 * @returns 등록부.
 */
export function createLessonViewRegistry(): LessonViewRegistry {
  const views = createSnapshotStore<readonly LessonActivityView[]>([], { flush: 'sync' })
  return {
    views,
    register(view) {
      views.set([...views.getSnapshot(), view])
      return () => { views.set(views.getSnapshot().filter(item => item !== view)) }
    },
  }
}

/**
 * 활동 종류를 맡는 화면 가운데 나중에 등록한 것을 고른다.
 * @param views - 등록된 화면.
 * @param kind - 활동 종류.
 * @returns 화면. 없으면 `undefined`.
 */
export function viewFor(views: readonly LessonActivityView[], kind: ActivityKind): LessonActivityView | undefined {
  return views.findLast(view => view.kinds.includes(kind))
}

/**
 * 빈 초안 저장소를 만든다.
 * @returns 초안 저장소.
 */
export function createLessonDrafts(): LessonDrafts {
  return { verify: createSnapshotStore<VerifyDraft | null>(null, { flush: 'sync' }) }
}
