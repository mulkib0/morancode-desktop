/**
 * 묶인 학생 대화 하나의 중계 고리. 모은 사건을 반 서비스 `sync`로 올리고, 받은 선생님 지시와 반 전체 적용 상태를
 * 수업 대화 런타임 함수(`applyControl`)로 세션 사건에 옮긴다. 응답의 `nextPollMs`를 따르고(`pollClassroom`), 연결 · 서버
 * 실패는 물러났다 다시 하며, 계정 · 반 · 요청 실패는 멈추고 상태로 알린다.
 *
 * 이어짐: 아직 받지 않은 사건 · 지시 커서 · 마지막 '함께 넘어가기'는 묶기 기록 파일에 둔다. 사건은 `clientEventId`로 멱등이라
 * 다시 보내도 서버에 한 번만 쌓인다. 지시는 하나 적용할 때마다 커서를 그 지시 id로 옮겨 써서, 다음 중계가 같은 지시를 다시 받지
 * 않는다. 적용과 기록 사이에 앱이 꺼져 같은 지시가 다시 와도, 지시 id를 세션 사건에 남기므로 런타임이 두 번 적용하지 않는다.
 * @module @morancode/literacy/bridge/sync
 */

import { setTimeout as sleep } from 'node:timers/promises'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { classroomErrorOf } from '../classroom/errors.ts'
import type { ClassState, RelayEvent, SyncResult, TeacherControl, TeacherControlAction } from '../classroom/model.ts'
import { pollClassroom } from '../classroom/rules.ts'
import type { LiteracyClassroom } from '../classroom/service.ts'
import type { LessonSessionState } from '../runtime/model.ts'
import type { ClassSyncFailure, ClassSyncStatus } from './api.ts'
import { takeBatch } from './collect.ts'
import type { ClassLink, ClassLinkStore } from './store.ts'

/** 물러났다 다시 하는 실패. 그 밖의 반 서비스 실패(계정 · 반 · 요청 꼴)는 고리를 멈춘다. */
const RETRIED: ReadonlySet<ClassSyncFailure> = new Set<ClassSyncFailure>([
  'network', 'server_error', 'backend_unavailable', 'rate_limited', 'invalid_response', 'unexpected',
])

/** 고리가 쓰는 능력. 다리 서비스가 넘긴다. */
export interface ClassSyncHost {
  /** 지금 올라 있는 반 서비스. 없으면 `classroom_unavailable`로 던진다. */
  readonly classroom: () => LiteracyClassroom
  /** 수업 대화 런타임의 지시 적용. */
  readonly applyControl: (sessionId: SessionId, action: TeacherControlAction, controlId?: string) => Promise<LessonSessionState>
  /** 수업 대화 상태 읽기. */
  readonly readState: (sessionId: SessionId) => Promise<LessonSessionState>
  /** 묶기 기록. */
  readonly store: ClassLinkStore
  /** 경고 기록. */
  readonly warn: (message: string) => void
  /** 처음 다시 시도까지 기다릴 밀리초. */
  readonly retryInitialMs: number
  /** 다시 시도 사이 가장 긴 기다림. */
  readonly retryMaxMs: number
}

/** 묶인 대화 하나의 중계 고리. 대화가 열려 있는 동안만 돈다. */
export class ClassSessionSync {
  private state: ClassSyncStatus
  private controller: AbortController | undefined
  private running: Promise<void> = Promise.resolve()
  private saving: Promise<void> = Promise.resolve()

  /**
   * @param current - 읽은(또는 막 만든) 묶기 기록.
   * @param host - 고리가 쓰는 능력.
   */
  constructor(private current: ClassLink, private readonly host: ClassSyncHost) {
    this.state = { kind: 'idle', pending: current.pending.length }
  }

  /** 묶기 기록(지금 값). */
  get link(): ClassLink {
    return this.current
  }

  /**
   * 지금 중계 상태.
   * @returns 상태와 아직 받지 않은 사건 수.
   */
  status(): ClassSyncStatus {
    return { ...this.state, pending: this.current.pending.length }
  }

  /**
   * 올릴 사건을 더하고 기록에 쓴다. 기록 실패는 경고로 남기고, 다음 중계가 다시 쓴다.
   * @param event - 보는 범위가 받는 사건.
   */
  enqueue(event: RelayEvent): void {
    this.update({ pending: [...this.current.pending, event] })
    this.save().catch((error: unknown) => { this.host.warn(`class session ${this.current.sessionId}: saving the relay queue failed: ${String(error)}`) })
  }

  /** 고리를 시작한다. 이미 돌고 있으면 그대로 둔다. 멈춘 고리는 처음부터 다시 돈다. */
  start(): void {
    if (this.controller !== undefined) return
    const controller = this.controller = new AbortController()
    this.state = { kind: 'syncing', pending: 0, lastSyncAt: null }
    // 고리는 한 번에 하나만 돈다(`controller`가 있는 동안 `start`는 그대로 둔다).
    this.running = this.run(controller.signal).finally(() => { this.controller = undefined })
  }

  /**
   * 고리를 멈추고, 돌던 중계와 쓰던 기록이 끝날 때까지 기다린다.
   * @returns 멈추면 끝나는 약속.
   */
  async close(): Promise<void> {
    this.controller?.abort()
    await this.running
    await this.saving
    this.state = { kind: 'idle', pending: 0 }
  }

  private async run(signal: AbortSignal): Promise<void> {
    let attempt = 0
    while (!signal.aborted) {
      try {
        await pollClassroom(async () => {
          const result = await this.step(signal)
          attempt = 0
          return result
        }, signal)
      } catch (error) {
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- the signal can abort while the sync step is awaited.
        if (signal.aborted) return
        const failure = classroomErrorOf(error)?.code ?? 'unexpected'
        const id = this.current.sessionId
        if (!RETRIED.has(failure)) {
          this.state = { kind: 'stopped', pending: 0, failure }
          this.host.warn(`class session ${id}: relay stopped (${failure}): ${String(error)}`)
          return
        }
        attempt += 1
        const wait = Math.min(this.host.retryMaxMs, this.host.retryInitialMs * 2 ** (attempt - 1))
        this.state = { kind: 'retrying', pending: 0, failure, attempt, retryAt: new Date(Date.now() + wait).toISOString() }
        this.host.warn(`class session ${id}: relay failed (${failure}), retrying in ${wait}ms: ${String(error)}`)
        // 기다림은 멈추기로만 일찍 끝난다(AbortError). 고리 조건이 멈춤을 보고 끝낸다.
        await sleep(wait, undefined, { signal }).catch((_aborted: unknown) => undefined)
      }
    }
  }

  /** 중계 한 번: 올리기 → 지시 적용 → 상태 맞추기 → 기록. */
  private async step(signal: AbortSignal): Promise<SyncResult> {
    const classroom = this.host.classroom()
    const batch = takeBatch(this.current.pending)
    const result = await classroom.sync(this.current.classSessionId, { events: batch, controlCursor: this.current.controlCursor })
    // 멈춘 뒤 온 응답은 쓰지 않는다. 사건은 다음에 다시 보내고(멱등) 지시는 커서가 그대로라 다시 받는다.
    if (signal.aborted) return result
    this.update({ pending: this.current.pending.slice(batch.length) })
    for (const control of result.controls) await this.applyOne(control)
    this.update({ controlCursor: result.controlCursor })
    await this.reconcile(result.state)
    await this.save()
    this.state = { kind: 'syncing', pending: 0, lastSyncAt: new Date().toISOString() }
    return result
  }

  /** 받은 지시 하나를 적용하고 커서를 그 지시로 옮겨 쓴다. */
  private async applyOne(control: TeacherControl): Promise<void> {
    await this.apply(control, control.id)
    const override = control.type === 'goto_activity' ? control.activityId : control.type === 'clear' ? null : this.current.activityOverride
    this.update({ controlCursor: control.id, activityOverride: override })
    await this.save()
  }

  /**
   * 서버의 반 전체 적용 상태에 로컬 수업 상태를 맞춘다(다시 켠 뒤, 놓친 지시, 서울 자정에 끝난 적용).
   * AI 멈춤 · 잠깐 켠 도구는 로컬 상태와 견주고, '함께 넘어가기'는 마지막으로 적용한 활동과 견준다(학생이 그 뒤 옮긴 활동을 되돌리지 않는다).
   */
  private async reconcile(target: ClassState): Promise<void> {
    const local = (await this.host.readState(this.current.sessionId)).classControl
    if (!target.aiPaused && target.activityOverride === null && target.toolGrants.length === 0) {
      if (local.paused || local.toolGrants.length > 0) await this.apply({ type: 'clear' })
      this.update({ activityOverride: null })
      return
    }
    if (target.aiPaused !== local.paused) await this.apply({ type: target.aiPaused ? 'pause_ai' : 'resume_ai' })
    for (const tool of target.toolGrants) if (!local.toolGrants.includes(tool)) await this.apply({ type: 'tool_on', tool })
    for (const tool of local.toolGrants) if (!target.toolGrants.includes(tool)) await this.apply({ type: 'tool_off', tool })
    if (target.activityOverride !== null && target.activityOverride !== this.current.activityOverride) {
      await this.apply({ type: 'goto_activity', activityId: target.activityOverride })
    }
    this.update({ activityOverride: target.activityOverride })
  }

  /** 지시를 런타임으로 옮긴다. 수업이 받지 못하는 지시(빈 힌트, 없는 활동)는 경고로 남기고 넘어간다. */
  private async apply(action: TeacherControlAction, controlId?: string): Promise<void> {
    try {
      await this.host.applyControl(this.current.sessionId, action, controlId)
    } catch (error) {
      if (!(error instanceof RemoteError)) throw error
      this.host.warn(`class session ${this.current.sessionId}: teacher control ${action.type} was not applied (${error.code}): ${error.message}`)
    }
  }

  private update(patch: Partial<Pick<ClassLink, 'pending' | 'controlCursor' | 'activityOverride'>>): void {
    this.current = { ...this.current, ...patch }
  }

  /** 지금 기록을 쓴다. 쓰기는 차례로 하고, 마지막 쓰기가 마지막 값이다. */
  private save(): Promise<void> {
    const link = this.current
    const next = this.saving.then(() => this.host.store.write(link))
    this.saving = next.catch((_failed: unknown) => undefined)
    return next
  }
}
