/**
 * 선생님께 내기 상태: 대화마다 내기 계획(`literacySubmit.submissionPlan`), 열린 창, 내기(`literacySubmit.submitLesson`).
 * 입력창 위 내기 칸과 '선생님께 내기' 창이 같은 값을 본다. 낸 뒤에는 토스트를 띄우고 성장 지도를 다시 읽는다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { SubmissionPart, SubmissionPlan, SubmissionPlanRequest, SubmitLessonRequest, SubmitLessonResult } from '@morancode/literacy/types'
import type { SubmitKey } from './locales.ts'

/** 이 사전의 번역 함수. */
export type SubmitT = (key: SubmitKey, params?: Readonly<Record<string, string | number>>) => string

/** 컨트롤이 부르는 Remote 메서드. `ctx.remote.literacySubmit`이 이 꼴을 채운다. */
export interface SubmitRemote {
  /** 내기 계획. */
  submissionPlan(request: SubmissionPlanRequest): Promise<RemoteResult<SubmissionPlan>>
  /** 내기. */
  submitLesson(request: SubmitLessonRequest): Promise<RemoteResult<SubmitLessonResult>>
}

/** 대화 하나의 내기 계획 상태. */
export type PlanEntry =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly plan: SubmissionPlan }

/** 컨트롤이 쓰는 화면 서비스. */
export interface SubmitHost {
  /** 번역 함수. */
  readonly t: SubmitT
  /** 두 언어 문구를 화면 언어로 고른다. */
  readonly resolve: (copy: { readonly en: string; readonly ko: string }) => string
  /** 토스트를 띄운다. */
  readonly toast: (text: string) => void
  /** 낸 뒤 성장 지도를 다시 읽는다. */
  readonly submitted: () => Promise<void>
}

/** 선생님께 내기 컨트롤. */
export interface SubmitControl {
  /** 대화별 계획. */
  readonly plans: SnapshotStore<ReadonlyMap<SessionId, PlanEntry>>
  /** 열린 창의 대화. 닫혔으면 `null`. */
  readonly dialog: SnapshotStore<SessionId | null>
  /**
   * 계획을 (다시) 읽는다. 읽는 동안 앞 값은 `loading`으로 바뀐다.
   * @param sessionId - 대화.
   * @returns 읽은 뒤 풀린다.
   */
  load(sessionId: SessionId): Promise<void>
  /**
   * 창을 열고 계획을 다시 읽는다.
   * @param sessionId - 대화.
   */
  open(sessionId: SessionId): void
  /** 창을 닫는다. */
  close(): void
  /**
   * 낸다. 되면 창을 닫고 토스트를 띄운다.
   * @param sessionId - 대화.
   * @param parts - 넣을 칸.
   * @returns 실패 글. 되면 `null`.
   */
  submit(sessionId: SessionId, parts: readonly SubmissionPart[]): Promise<string | null>
}

/**
 * 컨트롤을 만든다.
 * @param remote - Remote `literacySubmit`.
 * @param host - 화면 서비스.
 * @returns 컨트롤.
 */
export function createSubmitControl(remote: SubmitRemote, host: SubmitHost): SubmitControl {
  const plans = createSnapshotStore<ReadonlyMap<SessionId, PlanEntry>>(new Map(), { flush: 'sync' })
  const dialog = createSnapshotStore<SessionId | null>(null, { flush: 'sync' })
  const generations = new Map<SessionId, number>()
  const put = (sessionId: SessionId, entry: PlanEntry): void => {
    plans.set(new Map(plans.getSnapshot()).set(sessionId, entry))
  }
  const load = async (sessionId: SessionId): Promise<void> => {
    const generation = (generations.get(sessionId) ?? 0) + 1
    generations.set(sessionId, generation)
    put(sessionId, { kind: 'loading' })
    const result = await remote.submissionPlan({ sessionId })
    if (generations.get(sessionId) !== generation) return
    put(sessionId, result.ok ? { kind: 'ready', plan: result.value } : { kind: 'failed', message: failureText(result.error, host) })
  }
  return {
    plans,
    dialog,
    load,
    open(sessionId) {
      dialog.set(sessionId)
      void load(sessionId)
    },
    close() {
      dialog.set(null)
    },
    async submit(sessionId, parts) {
      const result = await remote.submitLesson({ sessionId, parts })
      if (!result.ok) {
        // 피드백을 받은 뒤 · 닫힌 수업 같은 실패는 계획에도 반영한다.
        void load(sessionId)
        return failureText(result.error, host)
      }
      dialog.set(null)
      const omitted = result.value.omittedMessages
      host.toast(omitted === 0 ? host.t('toast.submitted') : host.t('toast.trimmed', { count: omitted }))
      void host.submitted()
      void load(sessionId)
      return null
    },
  }
}

/**
 * Remote 실패를 화면 글로.
 * @param error - 실패.
 * @param host - 번역과 두 언어 문구 고르기.
 * @returns 글.
 */
export function failureText(error: RemoteFailure, host: Pick<SubmitHost, 't' | 'resolve'>): string {
  const { t } = host
  switch (error.code) {
    case 'literacy/submit-blocked':
      return t(`blocked.${error.details.reason}`)
    case 'literacy/submission-too-large':
      return t('dialog.tooLarge')
    default:
      return classroomFailureText(error, host)
  }
}

/** 반 서비스 실패(`literacy/classroom`)의 `details`: 서버 코드와 두 언어 문구. 이 실패 코드는 Client 타입에 선언돼 있지 않아 꼴로 확인한다. */
interface ClassroomDetails {
  readonly code: string
  readonly copy: { readonly en: string; readonly ko: string }
}

function isClassroomDetails(details: unknown): details is ClassroomDetails {
  if (typeof details !== 'object' || details === null || !('code' in details) || !('copy' in details)) return false
  const copy: unknown = details.copy
  return typeof copy === 'object' && copy !== null && 'en' in copy && 'ko' in copy
}

function classroomFailureText(error: RemoteFailure, host: Pick<SubmitHost, 't' | 'resolve'>): string {
  const { t } = host
  const details: unknown = error.details
  if ((error.code as string) !== 'literacy/classroom' || !isClassroomDetails(details)) return t('dialog.failed')
  if (details.code === 'submission_reviewed') return t('dialog.reviewed')
  if (details.code === 'too_large') return t('dialog.tooLarge')
  return `${t('dialog.failed')} ${host.resolve(details.copy)}`
}
