/**
 * 실시간 보기 데이터: 수업 목록(배포 · 버전 요약)을 한 번 읽고, 반 서비스 `live`를 응답의 `nextPollMs`마다 다시 읽는다.
 * 폴링은 화면이 붙어 있고(`attach`) 창이 보일 때만 돈다. 창이 숨으면 다음 읽기를 거두고, 다시 보이면 바로 읽는다.
 * 알림 커서(`alertCursor`)는 같은 배포 · 반을 보는 동안 이어 넘긴다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  ClassLesson, ClassroomId, ClassState, ClassUserId, DeploymentId, LiveQuery, LiveStudent, LiveView, RelayCursor,
} from '@morancode/literacy/types'
import { openDeployments, pickDeployment, type LiveLesson, type LiveTarget } from './model.ts'

/** 실시간 보기가 부르는 반 서비스 Remote. */
export interface LiveRemote {
  /**
   * 선생님 수업 목록.
   * @returns 수업.
   */
  listLessons(): Promise<RemoteResult<ClassLesson[]>>
  /**
   * 반 전체 실시간 보기.
   * @param deploymentId - 배포.
   * @param query - 반과 알림 커서.
   * @returns 보기.
   */
  live(deploymentId: DeploymentId, query: LiveQuery): Promise<RemoteResult<LiveView>>
}

/** 창이 보이는지 묻고 바뀌면 알리는 곳. 브라우저에서는 `document.visibilityState`다. */
export interface LiveVisibility {
  /** @returns 보이면 `true`. */
  visible(): boolean
  /**
   * 바뀌면 부른다.
   * @param listener - 알림.
   * @returns 거두는 함수.
   */
  subscribe(listener: () => void): () => void
}

/** 화면이 읽는 상태. */
export type LiveSnapshot =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  /** 열린 배포가 없다. */
  | { readonly kind: 'empty' }
  | {
    readonly kind: 'ready'
    /** 열린 배포 전부(배포 고르기). */
    readonly open: readonly LiveLesson[]
    /** 보는 배포. */
    readonly lesson: LiveLesson
    /** 보는 반. `null`이면 배포 전체. */
    readonly classroomId: ClassroomId | null
    /** 마지막으로 받은 보기. 첫 응답 전에는 `null`. */
    readonly view: LiveView | null
    /** 마지막 읽기가 실패했다(받은 보기는 그대로 둔다). */
    readonly stale: boolean
  }

/** 실시간 보기 데이터. */
export interface LiveSource {
  /** 상태. */
  readonly snapshot: SnapshotStore<LiveSnapshot>
  /**
   * 볼 곳을 바꾼다. 수업 목록을 다시 읽고 커서를 처음부터 받는다.
   * @param target - 배포와 반. `null`이면 가장 최근 배포.
   */
  open(target: LiveTarget | null): Promise<void>
  /**
   * 같은 배포에서 반만 바꾼다.
   * @param classroomId - 반. `null`이면 배포 전체.
   */
  selectClassroom(classroomId: ClassroomId | null): void
  /**
   * 반 전체 적용을 보낸 뒤 받은 상태를 바로 반영한다(다음 폴링을 기다리지 않는다).
   * @param state - 응답 상태.
   */
  applyState(state: ClassState): void
  /**
   * 학생 한 명 멈추기 · 다시 켜기를 보낸 뒤 그 학생 칸의 멈춤을 바로 반영한다.
   * @param studentId - 학생.
   * @param pause - 응답 상태의 `aiPaused`와 학생 한 명 멈춤.
   */
  applyStudent(studentId: ClassUserId, pause: Pick<LiveStudent, 'aiPaused' | 'studentPaused'>): void
  /**
   * 화면이 붙었다. 창이 보이면 폴링을 시작한다. 아직 연 곳이 없으면 가장 최근 배포를 연다.
   * @returns 화면이 떨어질 때 부르는 함수. 폴링을 멈춘다.
   */
  attach(): () => void
  /** 실패한 읽기를 다시 한다. */
  retry(): Promise<void>
  /** 타이머와 구독을 모두 거둔다. */
  dispose(): void
}

/**
 * 실시간 보기 데이터를 만든다.
 * @param remote - 반 서비스 Remote.
 * @param visibility - 창 보임 여부.
 * @returns 데이터.
 */
export function createLiveSource(remote: LiveRemote, visibility: LiveVisibility): LiveSource {
  const snapshot = createSnapshotStore<LiveSnapshot>({ kind: 'loading' }, { flush: 'sync' })
  let target: LiveTarget | null = null
  let cursor: RelayCursor | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let attached = 0
  // 볼 곳이 바뀌거나 폴링을 거두면 늘어난다. 그 전에 나간 응답은 버린다.
  let generation = 0
  let lastDelay: number | null = null
  // 진입 함수 없이 화면이 먼저 붙으면(앱을 다시 열어 이 화면이 남아 있을 때) 가장 최근 배포를 연다.
  let started = false

  const stopTimer = (): void => {
    clearTimeout(timer)
    timer = undefined
  }
  const running = (): boolean => attached > 0 && visibility.visible()
  // 읽기가 나가 있는 동안 다른 읽기를 겹쳐 보내지 않는다(그 응답이 다음 읽기를 건다).
  let inFlight = false

  const schedule = (delay: number): void => {
    stopTimer()
    if (running()) timer = setTimeout(() => { void poll() }, delay)
  }

  const poll = async (): Promise<void> => {
    stopTimer()
    const now = snapshot.getSnapshot()
    if (now.kind !== 'ready' || !running()) return
    const asked = generation
    const query: LiveQuery = { alertCursor: cursor, ...(now.classroomId === null ? {} : { classroomId: now.classroomId }) }
    inFlight = true
    const result = await remote.live(now.lesson.deployment.id, query).finally(() => { inFlight = false })
    const current = snapshot.getSnapshot()
    if (asked !== generation || current.kind !== 'ready') return
    if (result.ok) {
      cursor = result.value.alertCursor
      lastDelay = result.value.nextPollMs
      snapshot.set({ ...current, view: result.value, stale: false })
      schedule(result.value.nextPollMs)
    } else {
      snapshot.set({ ...current, stale: true })
      // 받은 적이 없으면 다시 시도 단추를 기다린다. 받은 적이 있으면 서버가 정한 마지막 간격으로 다시 읽는다.
      if (lastDelay !== null) schedule(lastDelay)
    }
  }

  const restart = (): void => {
    generation += 1
    cursor = null
    lastDelay = null
    stopTimer()
    void poll()
  }

  const open = async (next: LiveTarget | null): Promise<void> => {
    started = true
    target = next
    generation += 1
    stopTimer()
    const asked = generation
    snapshot.set({ kind: 'loading' })
    const result = await remote.listLessons()
    if (asked !== generation) return
    if (!result.ok) {
      snapshot.set({ kind: 'failed' })
      return
    }
    const open = openDeployments(result.value)
    const lesson = pickDeployment(open, target)
    if (lesson === undefined) {
      snapshot.set({ kind: 'empty' })
      return
    }
    const classroomId = target?.classroomId ?? lesson.deployment.classrooms[0]?.id ?? null
    snapshot.set({ kind: 'ready', open, lesson, classroomId, view: null, stale: false })
    restart()
  }

  const onVisibility = (): void => {
    if (!running()) stopTimer()
    else if (timer === undefined && !inFlight) void poll()
  }
  const unsubscribe = visibility.subscribe(onVisibility)

  return {
    snapshot,
    open,
    selectClassroom(classroomId) {
      const now = snapshot.getSnapshot()
      if (now.kind !== 'ready' || now.classroomId === classroomId) return
      snapshot.set({ ...now, classroomId, view: null, stale: false })
      restart()
    },
    applyState(state) {
      const now = snapshot.getSnapshot()
      if (now.kind !== 'ready' || now.view === null) return
      snapshot.set({ ...now, view: { ...now.view, state } })
    },
    applyStudent(studentId, pause) {
      const now = snapshot.getSnapshot()
      if (now.kind !== 'ready' || now.view === null) return
      const students = now.view.students.map(student => student.studentId === studentId ? { ...student, ...pause } : student)
      snapshot.set({ ...now, view: { ...now.view, students } })
    },
    attach() {
      attached += 1
      if (started) onVisibility()
      else void open(null)
      let detached = false
      return () => {
        if (detached) return
        detached = true
        attached -= 1
        if (attached === 0) stopTimer()
      }
    },
    async retry() {
      const now = snapshot.getSnapshot()
      if (now.kind === 'ready') await poll()
      else await open(target)
    },
    dispose() {
      generation += 1
      stopTimer()
      unsubscribe()
    },
  }
}

/**
 * 브라우저 창 보임 여부.
 * @param doc - 문서.
 * @returns 보임 여부.
 */
export function documentVisibility(doc: Document): LiveVisibility {
  return {
    visible: () => doc.visibilityState !== 'hidden',
    subscribe(listener) {
      doc.addEventListener('visibilitychange', listener)
      return () => { doc.removeEventListener('visibilitychange', listener) }
    },
  }
}
