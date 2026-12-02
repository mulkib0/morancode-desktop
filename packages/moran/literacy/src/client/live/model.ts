/**
 * 실시간 보기(시안 `#w10`)의 순수 규칙: 배포 찾기, 학생 칸 글, 거르기, 단계 인원, 반 전체 적용 선택지.
 * 화면 글은 키와 값으로 돌려주고 사전(`locales.ts`)이 문장을 만든다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type {
  ClassAlert, ClassDeploymentSummary, ClassLesson, ClassLessonSummary, ClassMilestone, ClassroomId, ClassState, ControlRequest,
  ClassSessionId, DeploymentId, DeploySchedule, LessonToolId, LiveStudent, LiveView, RelayCursor, SessionMessages, SessionMessagesQuery,
  StudentControlRequest,
} from '@morancode/literacy/types'
import { zonedInstant, zonedTime } from '../deploy/schedule.ts'
import { STUDIO_TOOLS } from '../studio/catalog.ts'
import type { LiveKey } from './locales.ts'

/** 실시간 보기를 열 곳: 배포 하나와, 고르면 그 반. */
export interface LiveTarget {
  /** 배포. */
  readonly deploymentId: DeploymentId
  /** 반. 생략하면 배포 전체. */
  readonly classroomId?: ClassroomId
}

/** 이 사전의 번역 함수. */
export type LiveT = (key: LiveKey, params?: Readonly<Record<string, string | number>>) => string

/**
 * 화면 글을 문장으로.
 * @param t - 번역 함수.
 * @param text - 화면 글.
 * @returns 문장.
 */
export function say(t: LiveT, text: LiveText): string {
  return t(text.key, text.params)
}

/**
 * 때를 '시:분'으로(화면 시계 기준).
 * @param at - ISO 때.
 * @returns `HH:MM`.
 */
export function clockOf(at: string): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 화면 글 하나: 사전 키와 값. */
export interface LiveText {
  /** 사전 키. */
  readonly key: LiveKey
  /** 자리표시 값. */
  readonly params?: Readonly<Record<string, string | number>>
}

/** 수업 목록에서 찾은 열린 배포. */
export interface LiveLesson {
  /** 수업 이름. */
  readonly lessonTitle: string
  /** 배포. */
  readonly deployment: ClassDeploymentSummary
  /** 배포 중인 버전의 요약. 목록에 그 버전이 없으면 `null`. */
  readonly summary: ClassLessonSummary | null
}

/** 학생 칸 거르기. */
export type LiveFilter = 'all' | ClassAlert['kind'] | 'absent'

/** 거르기 칩 차례. 시안 차례에 위험 신호를 알림 끝에 더했다. */
export const LIVE_FILTERS: readonly LiveFilter[] = ['all', 'help', 'answer_only', 'idle', 'risk', 'absent']

const FILTER_KEYS: Readonly<Record<LiveFilter, LiveKey>> = {
  'all': 'filter.all',
  'help': 'filter.help',
  'answer_only': 'filter.answerOnly',
  'idle': 'filter.idle',
  'risk': 'filter.risk',
  'absent': 'filter.absent',
}

/**
 * 거르기 칩의 사전 키.
 * @param filter - 거르기.
 * @returns 키.
 */
export function filterKey(filter: LiveFilter): LiveKey {
  return FILTER_KEYS[filter]
}

/**
 * 열린 배포를 최근 순으로 고른다.
 * @param lessons - 선생님 수업 목록.
 * @returns 닫히지 않은 배포.
 */
export function openDeployments(lessons: readonly ClassLesson[]): LiveLesson[] {
  return lessons
    .flatMap(lesson => lesson.deployments
      .filter(deployment => deployment.closedAt === null)
      .map(deployment => ({
        lessonTitle: lesson.title,
        deployment,
        summary: lesson.versions.find(version => version.id === deployment.versionId)?.summary ?? null,
      })))
    .sort((a, b) => b.deployment.createdAt.localeCompare(a.deployment.createdAt))
}

/**
 * 볼 배포를 고른다: 대상이 열린 배포면 그것, 대상이 없으면 가장 최근 배포.
 * @param open - 열린 배포.
 * @param target - 열라고 한 곳.
 * @returns 배포. 없으면 `undefined`.
 */
export function pickDeployment(open: readonly LiveLesson[], target: LiveTarget | null): LiveLesson | undefined {
  if (target === null) return open[0]
  return open.find(item => item.deployment.id === target.deploymentId)
}

/**
 * 학생이 이 거르기에 드는지.
 * @param student - 학생 칸.
 * @param filter - 거르기.
 * @returns 들면 `true`.
 */
export function matchesFilter(student: LiveStudent, filter: LiveFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'absent':
      return student.stage === null
    default:
      return student.openAlerts.some(alert => alert.kind === filter)
  }
}

/**
 * 거르기마다 몇 명인지.
 * @param students - 학생 칸.
 * @returns 거르기별 인원.
 */
export function filterCounts(students: readonly LiveStudent[]): Readonly<Record<LiveFilter, number>> {
  const counts = Object.fromEntries(LIVE_FILTERS.map(filter => [filter, 0])) as Record<LiveFilter, number>
  for (const student of students) {
    for (const filter of LIVE_FILTERS) if (matchesFilter(student, filter)) counts[filter] += 1
  }
  return counts
}

/**
 * 알림 한 줄(시안 '답만 거듭 요구 · 3번').
 * @param alert - 알림.
 * @returns 화면 글.
 */
export function alertText(alert: ClassAlert): LiveText {
  switch (alert.kind) {
    case 'help':
      return { key: 'alert.help' }
    case 'answer_only':
      return { key: 'alert.answerOnly', params: { count: alert.count } }
    case 'idle':
      return { key: 'alert.idle', params: { minutes: alert.minutes } }
    case 'risk':
      return { key: 'alert.risk' }
  }
}

/**
 * 활동 id의 차례(1부터)와 이름.
 * @param summary - 수업 요약.
 * @param activityId - 활동 id.
 * @returns 차례와 이름. 모르면 `null`.
 */
export function activityOf(
  summary: ClassLessonSummary | null,
  activityId: string | null,
): { readonly order: number; readonly title: string } | null {
  if (summary === null || activityId === null) return null
  const index = summary.activities.findIndex(activity => activity.id === activityId)
  const activity = summary.activities[index]
  return activity === undefined ? null : { order: index + 1, title: activity.title }
}

/**
 * 단계 이름. 요약에 없으면 번호(1부터).
 * @param summary - 수업 요약.
 * @param stage - 0부터 세는 단계.
 * @returns 이름.
 */
export function stageName(summary: ClassLessonSummary | null, stage: number): string {
  const known = summary?.stages[stage]
  return known === undefined ? String(stage + 1) : known.title
}

/** 학생 칸 아래 줄: 열린 알림이 먼저, 없으면 지금 활동 이름(시안 `ACT_NOW`), 들어오지 않았으면 '아직 안 들어옴'. */
export type StudentLine = { readonly kind: 'text'; readonly text: LiveText } | { readonly kind: 'plain'; readonly text: string }

/**
 * 학생 칸 아래 줄.
 * @param student - 학생 칸.
 * @param summary - 수업 요약.
 * @returns 줄.
 */
export function studentLine(student: LiveStudent, summary: ClassLessonSummary | null): StudentLine {
  if (student.stage === null) return { kind: 'text', text: { key: 'student.absent' } }
  const alert = student.openAlerts[0]
  if (alert !== undefined) return { kind: 'text', text: alertText(alert) }
  if (student.submitted) return { kind: 'text', text: { key: 'student.submitted' } }
  const activity = activityOf(summary, student.activityId)
  return { kind: 'plain', text: activity === null ? stageName(summary, student.stage) : activity.title }
}

/**
 * 두 때 사이의 분(내림). 서버 시각을 기준으로 재 학생 컴퓨터 시계 차이를 타지 않는다.
 * @param since - 시작 때.
 * @param now - 지금(서버 시각).
 * @returns 0 이상의 분.
 */
export function minutesBetween(since: string, now: string): number {
  return Math.max(0, Math.floor((Date.parse(now) - Date.parse(since)) / 60_000))
}

/**
 * 단계 막대 수: 요약의 단계 수, 요약이 없으면 학생이 있는 가장 큰 단계까지.
 * @param summary - 수업 요약.
 * @param students - 학생 칸.
 * @returns 막대 수.
 */
export function stageTotal(summary: ClassLessonSummary | null, students: readonly LiveStudent[]): number {
  if (summary !== null) return summary.stages.length
  return students.reduce((most, student) => Math.max(most, (student.stage ?? -1) + 1), 0)
}

/**
 * 단계마다 몇 명인지(시안 '예측하기 3명'). 들어오지 않은 학생(`stage: null`)은 거르기 칩이 센다.
 * @param view - 실시간 보기.
 * @param summary - 수업 요약.
 * @returns 단계 이름과 인원, 단계 순.
 */
export function stageSummary(
  view: LiveView,
  summary: ClassLessonSummary | null,
): { readonly stage: number; readonly name: string; readonly count: number }[] {
  const total = Math.max(stageTotal(summary, view.students), ...view.stageCounts.map(item => (item.stage ?? -1) + 1))
  return Array.from({ length: total }, (_unused, stage) => ({
    stage,
    name: stageName(summary, stage),
    count: view.stageCounts.find(item => item.stage === stage)?.count ?? 0,
  }))
}

/**
 * '활동 N으로 함께 넘어가기'의 키. 한국어 조사가 숫자 끝소리를 따르므로 두 키를 둔다(다른 언어는 같은 글).
 * @param order - 1부터 세는 활동 차례.
 * @returns 키.
 */
export function gotoKey(order: number): 'apply.goto' | 'apply.gotoAlt' {
  return [0, 3, 6].includes(order % 10) ? 'apply.gotoAlt' : 'apply.goto'
}

/**
 * 반 전체 적용 창이 '함께 넘어가기'에 처음 고를 활동: 가장 많은 학생이 있는 활동의 다음 활동.
 * @param summary - 수업 요약.
 * @param students - 학생 칸.
 * @returns 활동 id. 활동이 없으면 `null`.
 */
export function suggestedActivity(summary: ClassLessonSummary | null, students: readonly LiveStudent[]): string | null {
  const activities = summary?.activities ?? []
  const counts = activities.map(activity => students.filter(student => student.activityId === activity.id).length)
  const busiest = counts.indexOf(Math.max(...counts))
  const next = activities[Math.min(busiest + 1, activities.length - 1)]
  return next === undefined ? null : next.id
}

/**
 * 잠깐 켤 수 있는 도구: 수업이 켜지 않았고 아직 켜 두지 않은 것.
 * @param summary - 수업 요약.
 * @param state - 지금 반 전체 적용 상태.
 * @returns 도구 id.
 */
export function grantableTools(summary: ClassLessonSummary | null, state: ClassState): LessonToolId[] {
  const on = new Set([...(summary?.tools ?? []), ...state.toolGrants])
  return STUDIO_TOOLS.filter(tool => !on.has(tool))
}

/**
 * 이정표 한 줄.
 * @param milestone - 이정표.
 * @returns 화면 글.
 */
export function milestoneText(milestone: ClassMilestone): LiveText {
  switch (milestone.kind) {
    case 'compared':
      return { key: 'milestone.compared', params: { newPoints: milestone.newPoints, needsCheck: milestone.needsCheck } }
    case 'verdict_recorded':
      return { key: 'milestone.verdict_recorded', params: { ...milestone.verdicts } }
    case 'criteria_checked':
      return { key: 'milestone.criteria_checked', params: { met: milestone.met, unmet: milestone.unmet } }
    default:
      return { key: `milestone.${milestone.kind}` }
  }
}

/** 학생 한 명의 대화 한 쪽을 읽는다. */
export type ReadMessages = (sessionId: ClassSessionId, query: SessionMessagesQuery) => Promise<RemoteResult<SessionMessages>>

/**
 * 받은 쪽을 앞서 받은 것과 합친다(같은 id는 한 번, 때 순).
 * @param known - 앞서 받은 것.
 * @param page - 새 쪽.
 * @returns 합친 것.
 */
export function mergeById<T extends { readonly id: RelayCursor; readonly at: string }>(known: readonly T[], page: readonly T[]): T[] {
  const byId = new Map(known.map(item => [item.id, item]))
  for (const item of page) byId.set(item.id, item)
  return [...byId.values()].sort((a, b) => a.at.localeCompare(b.at))
}

/** 힌트 한 개 글자 한도(서버 계약 §6.4). */
export const HINT_MAX = 500

/** 반 전체 적용 지시(학생 한 명 지시가 아닌 것). 반을 고른 화면이면 그 반에 보낸다. */
export type ClassControlRequest = Exclude<ControlRequest, StudentControlRequest>

/** 학생 한 명 AI 멈추기 · 다시 켜기. */
export type StudentPause = 'pause_ai' | 'resume_ai'

/**
 * 학생 판 'AI 잠시 멈추기' 단추가 보낼 지시. 학생 한 명 멈춤만 본다(반 멈춤 때문에 멈춘 학생도 따로 멈출 수 있다).
 * @param student - 학생 칸.
 * @returns 멈춰 있으면 다시 켜기, 아니면 멈추기.
 */
export function studentPauseOf(student: LiveStudent): StudentPause {
  return student.studentPaused ? 'resume_ai' : 'pause_ai'
}

/**
 * 지금 몇 교시인지(머리 줄 'N교시 진행 중'). 교시 길이는 교시 시작 사이 가장 짧은 간격(쉬는 시간 포함)으로 보아,
 * 점심처럼 긴 간격은 어느 교시도 아니다.
 * @param now - 서버 시각(ISO).
 * @param opensAt - 배포의 여는 때. 아직 오지 않았으면 교시를 보이지 않는다.
 * @param schedule - 교시 표. 없거나 교시가 하나뿐이면 길이를 알 수 없다.
 * @returns 교시(1부터). 계산할 수 없거나 교시 밖이면 `null`.
 */
export function currentPeriod(now: string, opensAt: string | null, schedule: DeploySchedule | null): number | null {
  if (schedule === null || schedule.periods.length < 2) return null
  const at = Date.parse(now)
  if (opensAt !== null && Date.parse(opensAt) > at) return null
  const today = zonedTime(at, schedule.timeZone).date
  const starts = schedule.periods.map(time => zonedInstant(today, time, schedule.timeZone))
  let length = Number.POSITIVE_INFINITY
  let previous: number | null = null
  for (const start of starts) {
    if (previous !== null) length = Math.min(length, start - previous)
    previous = start
  }
  const index = starts.findLastIndex(start => start <= at && at < start + length)
  return index < 0 ? null : index + 1
}

/** 반 전체 적용 창에서 고르는 것. */
export type ApplyChoice = 'pause' | 'goto' | 'tool'

/**
 * 지금 반 전체 적용이 하나라도 걸려 있는지.
 * @param state - 상태.
 * @returns 걸려 있으면 `true`.
 */
export function hasApplied(state: ClassState): boolean {
  return state.aiPaused || state.activityOverride !== null || state.toolGrants.length > 0
}
