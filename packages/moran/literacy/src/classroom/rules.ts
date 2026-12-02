/**
 * 서버 계약이 정한 반 규칙 가운데 데스크톱도 같은 답을 내야 하는 것: 수업 코드(§4), 버전 이름(§3.3), 보는 범위가
 * 받는 사건(§6.2), 반 전체 적용 접기와 '수업 끝까지'(§6.4), 커서 비교(§1). 로컬 제공자는 이 함수로 서버와 같게 굴고,
 * 소비자는 코드 입력을 다듬거나 받은 지시로 상태를 맞출 때 쓴다. moran.school 서버 `lib/literacy/{code,relay}.ts`와 같은 규칙이다.
 * @module @morancode/literacy/classroom/rules
 */

import { setTimeout as sleep } from 'node:timers/promises'
import type { TeacherView } from '../bundle/model.ts'
import type { TeacherControlAction, TeacherControlScope, ClassroomId, ClassState, ClassUserId, RelayEventType } from './model.ts'

/** 수업 코드 글자: 헷갈리는 `0 O 1 I L`을 뺀 영문 대문자 · 숫자 31자. */
export const LESSON_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** 정규형 코드의 하이픈을 뺀 여섯 글자. */
const LESSON_CODE_PATTERN = new RegExp(`^[${LESSON_CODE_ALPHABET}]{6}$`)

/**
 * 수업 코드를 하나 뽑는다(`XXX-XXX`).
 * @param pick - `0 ≤ n < max`인 정수를 고른다. 운영에서는 암호학적 난수(`crypto.randomInt`)를 준다.
 * @returns 정규형 코드.
 */
export function generateLessonCode(pick: (max: number) => number): string {
  let raw = ''
  for (let i = 0; i < 6; i += 1) raw += LESSON_CODE_ALPHABET.charAt(pick(LESSON_CODE_ALPHABET.length))
  return `${raw.slice(0, 3)}-${raw.slice(3)}`
}

/**
 * 입력한 수업 코드를 정규형으로 바꾼다. 대소문자 · 하이픈 · 공백은 무시한다(`k7q2mp` = `K7Q-2MP`).
 * @param input - 학생이 넣은 글.
 * @returns 정규형 코드. 여섯 자가 아니거나 코드 글자 밖 글자가 있으면 `null`.
 */
export function normalizeLessonCode(input: string): string | null {
  const raw = input.replace(/[\s-]/g, '').toUpperCase()
  if (!LESSON_CODE_PATTERN.test(raw)) return null
  return `${raw.slice(0, 3)}-${raw.slice(3)}`
}

/**
 * 다음 버전 이름: 첫 버전 `1.0`, `minor`면 `x.(y+1)`, `major`면 `(x+1).0`.
 * @param latest - 그 수업의 가장 큰 버전 이름(`1.2`). 첫 버전이면 `null`.
 * @param bump - 올림 폭.
 * @returns 새 버전 이름.
 * @throws `TypeError` `latest`가 `정수.정수` 꼴이 아닐 때.
 */
export function nextVersionLabel(latest: string | null, bump: 'minor' | 'major'): string {
  if (latest === null) return '1.0'
  const match = /^(\d+)\.(\d+)$/.exec(latest)
  if (match === null) throw new TypeError(`version label must be <major>.<minor>, got ${JSON.stringify(latest)}`)
  const major = Number(match[1])
  return bump === 'major' ? `${major + 1}.0` : `${major}.${Number(match[2]) + 1}`
}

/**
 * 버전 이름을 크기 순으로 비교한다(`1.10` > `1.9`).
 * @param a - 버전 이름.
 * @param b - 버전 이름.
 * @returns 음수 · 0 · 양수.
 */
export function compareVersionLabels(a: string, b: string): number {
  const [aMajor = 0, aMinor = 0] = a.split('.').map(Number)
  const [bMajor = 0, bMinor = 0] = b.split('.').map(Number)
  return aMajor - bMajor || aMinor - bMinor
}

/**
 * 보는 범위가 받는 사건(§6.2): 단계와 알림은 늘, 이정표는 `milestones` · `conversation`, 메시지는 `conversation`만.
 * @param watch - 수업 버전의 보는 범위.
 * @param type - 사건 종류.
 * @returns 서버가 받아 저장하면 `true`, 버리면 `false`.
 */
export function watchAccepts(watch: TeacherView, type: RelayEventType): boolean {
  switch (type) {
    case 'stage':
    case 'alert':
      return true
    case 'milestone':
      return watch !== 'submissions'
    case 'message':
      return watch === 'conversation'
  }
}

/**
 * 반 전체 적용 지시를 차례로 접어 상태를 만든다. 힌트는 상태에 들어가지 않는다.
 * @param controls - 받는 쪽에 닿고 아직 끝나지 않은 지시, id 순서.
 * @returns 상태. 도구는 이름 순.
 */
export function foldClassState(controls: readonly TeacherControlAction[]): ClassState {
  let aiPaused = false
  let activityOverride: string | null = null
  const tools = new Set<string>()
  for (const control of controls) {
    switch (control.type) {
      case 'pause_ai':
        aiPaused = true
        break
      case 'resume_ai':
        aiPaused = false
        break
      case 'goto_activity':
        activityOverride = control.activityId
        break
      case 'tool_on':
        tools.add(control.tool)
        break
      case 'tool_off':
        tools.delete(control.tool)
        break
      case 'clear':
        aiPaused = false
        activityOverride = null
        tools.clear()
        break
      case 'hint':
        break
    }
  }
  return { aiPaused, activityOverride, toolGrants: [...tools].sort() }
}

/**
 * 받는 쪽에 닿는 지시를 접어 반 상태와 학생 한 명 멈춤을 만든다. 반 상태는 반 · 배포 지시만 접는다.
 * 학생 멈춤은 그 학생의 `pause_ai` · `resume_ai`와 반 · 배포 `clear`로만 바뀐다(반 `resume_ai`는 학생 멈춤을 풀지 않는다).
 * @param controls - 받는 쪽에 닿고 아직 끝나지 않은 지시, id 순서.
 * @returns 상태(`aiPaused`는 반 멈춤 또는 학생 멈춤)와 학생 멈춤.
 */
export function foldControlState(
  controls: readonly (TeacherControlAction & { readonly scope: TeacherControlScope })[],
): { state: ClassState; studentPaused: boolean } {
  let studentPaused = false
  for (const control of controls) {
    if (control.scope.kind === 'student') {
      if (control.type === 'pause_ai' || control.type === 'resume_ai') studentPaused = control.type === 'pause_ai'
    } else if (control.type === 'clear') {
      studentPaused = false
    }
  }
  const state = foldClassState(controls.filter(control => control.scope.kind !== 'student'))
  return { state: { ...state, aiPaused: state.aiPaused || studentPaused }, studentPaused }
}

/** 지시를 받는 쪽: 학생(코드로 들어왔으면 반 없음) · 반 화면 · 배포 전체 화면. */
export type TeacherControlAudience =
  | { kind: 'student'; studentId: ClassUserId; classroomId: ClassroomId | null }
  | { kind: 'classroom'; classroomId: ClassroomId }
  | { kind: 'deployment' }

/**
 * 지시가 받는 쪽에 닿는지. 학생은 자기 힌트 + 배포 전체 + 자기 반 지시를 받는다.
 * @param scope - 지시 범위.
 * @param audience - 받는 쪽.
 * @returns 닿으면 `true`.
 */
export function controlReaches(scope: TeacherControlScope, audience: TeacherControlAudience): boolean {
  switch (scope.kind) {
    case 'deployment':
      return true
    case 'student':
      return audience.kind === 'student' && audience.studentId === scope.studentId
    case 'classroom':
      return audience.kind !== 'deployment' && audience.classroomId === scope.classroomId
  }
}

/**
 * '수업 끝까지'의 끝: 그 시각 다음의 서울 자정. 한국은 서머타임이 없어 +9시간 고정이다.
 * @param now - 지시를 만든 때.
 * @returns 끝나는 때(UTC `Date`).
 */
export function nextSeoulMidnight(now: Date): Date {
  const seoul = new Date(now.getTime() + 9 * 3_600_000)
  return new Date(Date.UTC(seoul.getUTCFullYear(), seoul.getUTCMonth(), seoul.getUTCDate() + 1) - 9 * 3_600_000)
}

/**
 * 10진 정수 커서를 비교한다.
 * @param a - 커서.
 * @param b - 커서.
 * @returns 음수 · 0 · 양수.
 */
export function compareCursor(a: string, b: string): number {
  const x = BigInt(a)
  const y = BigInt(b)
  return x < y ? -1 : x > y ? 1 : 0
}

/**
 * 응답이 정한 주기로 폴링한다. 한 번 부르고 그 결과의 `nextPollMs`만큼 기다린 뒤 다시 부른다.
 * @param step - 한 번 조회(중계 · 실시간 보기). 실패를 던지면 폴링을 멈추고 그대로 던진다.
 * @param signal - 멈추기. 멈추면 기다리던 중이어도 바로 끝난다.
 * @returns 멈추면 끝나는 약속.
 */
export async function pollClassroom(step: () => Promise<{ readonly nextPollMs: number }>, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const { nextPollMs } = await step()
    // 기다림은 멈추기로만 끝난다(AbortError). 고리 조건이 멈춤을 보고 끝낸다.
    await sleep(nextPollMs, undefined, { signal }).catch((_aborted: unknown) => undefined)
  }
}
