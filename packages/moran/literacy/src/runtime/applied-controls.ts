/**
 * 이미 적용한 선생님 지시 id를 세션 사건에서 접는 Host 전용 projection `literacyAppliedControls`. 다리가 지시를 적용한 뒤
 * 커서를 쓰기 전에 앱이 꺼지면 같은 지시를 다시 받는데, 런타임은 이 상태를 보고 같은 지시를 두 번 남기지 않는다.
 * 다시 적용하면 상태가 바뀌는 지시(힌트 · 함께 넘어가기)만 id를 사건에 남긴다. 멈춤 · 재개 · 도구 켜고 끄기 · 끝내기는 다시 적용해도 상태가 같다.
 *
 * 크기: 수업 대화 하나에 선생님이 보낸 힌트 · 넘어가기 수만큼.
 * @module @morancode/literacy/runtime/applied-controls
 */

import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { z, type ZodType } from 'zod'

/** projection 키. */
export const APPLIED_CONTROLS_KEY = 'literacyAppliedControls'

const stateSchema: ZodType<readonly string[]> = z.array(z.string())

/**
 * 사건 하나를 접는다.
 * @param state - 앞에서 적용한 지시 id.
 * @param event - 다음 사건.
 * @returns 다음 상태. 지시 id가 없는 사건이면 같은 참조.
 */
export function applyAppliedControlEvent(state: readonly string[], event: SessionEvent): readonly string[] {
  switch (event.type) {
    case 'literacy/hint':
      return event.data.controlId === undefined ? state : [...state, event.data.controlId]
    case 'literacy/class-control':
      return event.data.kind === 'goto-activity' && event.data.controlId !== undefined ? [...state, event.data.controlId] : state
    default:
      return state
  }
}

/** projection 정의. */
export const appliedControlsDefinition = {
  key: APPLIED_CONTROLS_KEY,
  stateSchema,
  init: (): readonly string[] => [],
  apply: applyAppliedControlEvent,
  stateVersion: 1,
} satisfies ProjectionDefinition<typeof APPLIED_CONTROLS_KEY, readonly string[]>
