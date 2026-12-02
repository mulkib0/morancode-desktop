/**
 * 허브 · 레일 칸이 읽는 반 데이터 스냅숏: 선생님은 반 배포 목록(`teacherClasses`)과 지금 열린 반마다 참여 · 도움 요청 수(`live` 한 번),
 * 학생은 받은 수업(`studentInbox`).
 * 반 서비스가 없거나(로그인 없음 · 제공자 없음) 읽지 못하면 `none`이고 허브는 그 구획을 빈 상태로 둔다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { DeploymentId, LiteracyRole, LiveQuery, LiveView, StudentInbox, TeacherClasses } from '@morancode/literacy/types'
import { teacherHubView } from './HubParts.tsx'

/** 지금 열린 반 하나의 참여 · 도움 요청 수. */
export interface ClassPulse {
  /** 수업에 들어온 학생 수. */
  readonly joined: number
  /** 도움 요청 알림이 열려 있는 학생 수. */
  readonly help: number
}

/** 반 데이터 스냅숏. */
export type ClassHub =
  /** 읽기 전이거나 반 서비스를 쓸 수 없다. */
  | { readonly kind: 'none' }
  /** 선생님 반 배포 목록. */
  | { readonly kind: 'teacher'; readonly classes: TeacherClasses; readonly pulse: ReadonlyMap<string, ClassPulse> }
  /** 학생 받은 수업. */
  | { readonly kind: 'student'; readonly inbox: StudentInbox }

/** 원천이 부르는 Remote(`ctx.remote.literacyDeploy`). */
export interface ClassRemote {
  /** 선생님 반 배포 목록. */
  teacherClasses(): Promise<RemoteResult<TeacherClasses>>
  /** 학생 받은 수업. */
  studentInbox(): Promise<RemoteResult<StudentInbox>>
  /**
   * 반 전체 실시간 보기(`literacyClassroom.live`).
   * @param deploymentId - 배포.
   * @param query - 반 하나만 볼 때 그 반.
   */
  live(deploymentId: DeploymentId, query: LiveQuery): Promise<RemoteResult<LiveView>>
}

/**
 * 실시간 보기 한 번에서 참여 · 도움 요청 수를 센다.
 * @param view - 실시간 보기.
 * @returns 참여 · 도움 요청 수.
 */
export function pulseOf(view: LiveView): ClassPulse {
  return {
    joined: view.students.filter(student => student.stage !== null).length,
    help: view.students.filter(student => student.openAlerts.some(alert => alert.kind === 'help')).length,
  }
}

/** 반 데이터 원천. */
export interface ClassSource {
  /** 관찰할 스냅숏. */
  readonly snapshot: HostObservable<ClassHub>
  /**
   * 역할에 맞는 반 데이터를 다시 읽는다. 역할을 모르면 선생님으로 읽는다.
   * @param role - 계정 역할.
   * @returns 반영되거나 더 새 읽기에 밀려 버려진 뒤 풀린다.
   */
  refresh(role: LiteracyRole | null): Promise<void>
}

/**
 * 반 데이터 원천을 만든다. 처음은 `none`이다.
 * @param remote - 배포 Remote. 아직 붙지 않았으면 `undefined`이고 그때 읽기는 `none`이 된다.
 * @param warn - 읽기 실패를 알린다.
 * @returns 원천.
 */
export function createClassSource(remote: () => ClassRemote | undefined, warn: (code: string) => void): ClassSource {
  const store = createSnapshotStore<ClassHub>({ kind: 'none' }, { flush: 'sync' })
  let generation = 0
  return {
    snapshot: store,
    async refresh(role) {
      const current = ++generation
      const classes = remote()
      if (classes === undefined) {
        store.set({ kind: 'none' })
        return
      }
      if (role === 'student') {
        const result = await classes.studentInbox()
        if (current !== generation) return
        if (!result.ok) warn(result.error.code)
        store.set(result.ok ? { kind: 'student', inbox: result.value } : { kind: 'none' })
        return
      }
      const result = await classes.teacherClasses()
      if (!result.ok) {
        if (current !== generation) return
        warn(result.error.code)
        store.set({ kind: 'none' })
        return
      }
      const pulse = new Map<string, ClassPulse>()
      await Promise.all(teacherHubView(result.value, Date.now()).live.map(async (entry) => {
        const view = await classes.live(entry.deployment.id, entry.classroom === null ? {} : { classroomId: entry.classroom.id })
        if (view.ok) pulse.set(entry.key, pulseOf(view.value))
        else warn(view.error.code)
      }))
      if (current !== generation) return
      store.set({ kind: 'teacher', classes: result.value, pulse })
    },
  }
}

/**
 * 레일 칸에 점을 찍을지: 학생에게 아직 '수업 추가'를 하지 않은 받은 수업이 있다.
 * @param hub - 반 데이터.
 * @returns 점을 찍으면 `true`.
 */
export function hasNewLesson(hub: ClassHub): boolean {
  return hub.kind === 'student' && hub.inbox.items.some(item => item.isNew)
}
