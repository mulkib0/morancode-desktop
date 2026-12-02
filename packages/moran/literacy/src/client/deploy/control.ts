/**
 * 배포 창 · 여는 때 바꾸기 창의 상태와 동작. 창 컴포넌트는 상태만 그리고, Remote 호출은 여기서 한다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type {
  ClassDeployment,
  ClassDeploymentSummary,
  DeployLessonRequest,
  DeploymentId,
  DeployPlan,
  DeploySchedule,
  DeployUpdate,
  LessonId,
} from '@morancode/literacy/types'

/** 배포 창이 부르는 Remote. */
export interface DeployRemote {
  /** 배포 창 값. */
  prepareDeploy(lessonId: LessonId): Promise<RemoteResult<DeployPlan>>
  /** 배포. */
  deployLesson(request: DeployLessonRequest): Promise<RemoteResult<ClassDeployment>>
  /** 배포 바꾸기(반 서비스 `literacyClassroom.updateDeployment`). */
  updateDeployment(deploymentId: DeploymentId, update: DeployUpdate): Promise<RemoteResult<ClassDeployment>>
}

/** 배포 창 상태. `opened`는 열 때마다 늘어 입력을 비운다. */
export type DeployDialogState =
  | { readonly kind: 'closed'; readonly opened: number }
  /** 배포 창 값을 읽는다. */
  | { readonly kind: 'loading'; readonly opened: number }
  /** 배포 창 값을 읽지 못했다. */
  | { readonly kind: 'load-failed'; readonly opened: number; readonly error: RemoteFailure }
  /** 반 · 여는 때 · 바뀐 점을 고른다. */
  | { readonly kind: 'form'; readonly opened: number; readonly plan: DeployPlan }
  /** 배포했다: 수업 코드를 보인다. */
  | { readonly kind: 'done'; readonly opened: number; readonly plan: DeployPlan; readonly deployment: ClassDeployment }

/** 여는 때 바꾸기 창 상태. */
export type RescheduleState =
  | { readonly kind: 'closed'; readonly opened: number }
  | { readonly kind: 'open'; readonly opened: number; readonly deployment: ClassDeploymentSummary; readonly schedule: DeploySchedule }

/** 배포 창 · 여는 때 바꾸기 창의 상태와 동작. */
export interface DeployControl {
  /** 배포 창 상태. */
  readonly dialog: SnapshotStore<DeployDialogState>
  /** 여는 때 바꾸기 창 상태. */
  readonly reschedule: SnapshotStore<RescheduleState>
  /**
   * 수업 하나의 배포 창을 연다.
   * @param lessonId - 선생님 수업 폴더.
   */
  open(lessonId: LessonId): void
  /**
   * 배포한다. 성공하면 창이 수업 코드를 보인다.
   * @param request - 수업 · 반 · 여는 때 · 바뀐 점.
   * @returns 실패. 성공이면 `null`.
   */
  deploy(request: DeployLessonRequest): Promise<RemoteFailure | null>
  /** 배포 창을 닫는다. */
  close(): void
  /**
   * 여는 때 바꾸기 창을 연다.
   * @param deployment - 배포.
   * @param schedule - 교시 표.
   */
  openReschedule(deployment: ClassDeploymentSummary, schedule: DeploySchedule): void
  /**
   * 여는 때를 바꾼다. 성공하면 창을 닫는다.
   * @param opensAt - 새 여는 때. `null`이면 바로.
   * @returns 실패. 성공이면 `null`.
   */
  saveReschedule(opensAt: string | null): Promise<RemoteFailure | null>
  /** 여는 때 바꾸기 창을 닫는다. */
  closeReschedule(): void
}

/**
 * 배포 창 상태를 만든다.
 * @param remote - 배포 Remote.
 * @param changed - 배포 · 여는 때가 바뀐 뒤 허브를 다시 읽는다.
 * @returns 상태와 동작.
 */
export function createDeployControl(remote: DeployRemote, changed: () => void): DeployControl {
  const dialog = createSnapshotStore<DeployDialogState>({ kind: 'closed', opened: 0 }, { flush: 'sync' })
  const reschedule = createSnapshotStore<RescheduleState>({ kind: 'closed', opened: 0 }, { flush: 'sync' })
  return {
    dialog,
    reschedule,
    open(lessonId) {
      const opened = dialog.getSnapshot().opened + 1
      dialog.set({ kind: 'loading', opened })
      void remote.prepareDeploy(lessonId).then((result) => {
        // 그사이 닫았거나 다른 수업을 열었으면 버린다.
        if (dialog.getSnapshot().opened !== opened || dialog.getSnapshot().kind !== 'loading') return
        dialog.set(result.ok ? { kind: 'form', opened, plan: result.value } : { kind: 'load-failed', opened, error: result.error })
      })
    },
    async deploy(request) {
      const result = await remote.deployLesson(request)
      if (!result.ok) return result.error
      changed()
      const now = dialog.getSnapshot()
      if (now.kind === 'form') dialog.set({ kind: 'done', opened: now.opened, plan: now.plan, deployment: result.value })
      return null
    },
    close() {
      dialog.set({ kind: 'closed', opened: dialog.getSnapshot().opened })
    },
    openReschedule(deployment, schedule) {
      reschedule.set({ kind: 'open', opened: reschedule.getSnapshot().opened + 1, deployment, schedule })
    },
    async saveReschedule(opensAt) {
      const now = reschedule.getSnapshot()
      if (now.kind !== 'open') return null
      const result = await remote.updateDeployment(now.deployment.id, { opensAt })
      if (!result.ok) return result.error
      changed()
      reschedule.set({ kind: 'closed', opened: now.opened })
      return null
    },
    closeReschedule() {
      reschedule.set({ kind: 'closed', opened: reschedule.getSnapshot().opened })
    },
  }
}
