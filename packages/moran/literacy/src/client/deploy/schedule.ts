/**
 * 여는 때 ↔ 날짜 · 교시. 교시 표(`DeploySchedule`: 학교 시간대 · 교시 시작 시각)는 Host 설정에서 오고, 이 모듈은 그 표로
 * 날짜 · 교시를 시각(ISO)으로 바꾸고 시각을 날짜 · 교시로 읽는다. 날짜 글은 화면 언어로 `Intl`이 쓴다.
 */

import type { DeploySchedule } from '@morancode/literacy/types'

/** 학교 시간대의 날짜와 시각. */
export interface ZonedTime {
  /** `YYYY-MM-DD`. */
  readonly date: string
  /** `HH:MM`. */
  readonly time: string
}

/** 여는 때를 읽은 값. */
export interface OpensAtParts extends ZonedTime {
  /** 시각이 교시 시작과 같으면 그 교시(1부터), 아니면 `null`. */
  readonly period: number | null
}

/**
 * 시각을 학교 시간대의 날짜와 시각으로 읽는다.
 * @param at - 시각(밀리초).
 * @param timeZone - 학교 시간대.
 * @returns 날짜와 시각.
 */
export function zonedTime(at: number, timeZone: string): ZonedTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(at))
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]))
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` }
}

/**
 * 학교 시간대의 날짜 · 시각을 시각(밀리초)으로 바꾼다.
 * @param date - `YYYY-MM-DD`.
 * @param time - `HH:MM`.
 * @param timeZone - 학교 시간대.
 * @returns 시각(밀리초).
 */
export function zonedInstant(date: string, time: string, timeZone: string): number {
  const wall = Date.parse(`${date}T${time}:00Z`)
  // 그 시각의 시간대 차이를 두 번 재어 차이가 바뀌는 날(서머타임)도 맞춘다.
  let at = wall - offsetOf(wall, timeZone)
  at = wall - offsetOf(at, timeZone)
  return at
}

function offsetOf(at: number, timeZone: string): number {
  const { date, time } = zonedTime(at, timeZone)
  return Date.parse(`${date}T${time}:00Z`) - Math.floor(at / 60_000) * 60_000
}

/**
 * 날짜 · 교시를 여는 때로 바꾼다.
 * @param date - `YYYY-MM-DD`.
 * @param period - 교시(1부터).
 * @param schedule - 교시 표.
 * @returns ISO 시각.
 */
export function opensAtOf(date: string, period: number, schedule: DeploySchedule): string {
  return new Date(zonedInstant(date, schedule.periods[period - 1] as string, schedule.timeZone)).toISOString()
}

/**
 * 여는 때를 날짜 · 교시로 읽는다.
 * @param opensAt - ISO 시각.
 * @param schedule - 교시 표.
 * @returns 날짜 · 시각 · 교시.
 */
export function readOpensAt(opensAt: string, schedule: DeploySchedule): OpensAtParts {
  const zoned = zonedTime(Date.parse(opensAt), schedule.timeZone)
  const index = schedule.periods.indexOf(zoned.time)
  return { ...zoned, period: index < 0 ? null : index + 1 }
}

/**
 * 배포 창의 처음 여는 때: 지금보다 늦은 오늘의 첫 교시, 없으면 다음 날 1교시.
 * @param now - 지금(밀리초).
 * @param schedule - 교시 표.
 * @returns 날짜와 교시.
 */
export function nextPeriod(now: number, schedule: DeploySchedule): { readonly date: string; readonly period: number } {
  const today = zonedTime(now, schedule.timeZone).date
  const index = schedule.periods.findIndex(time => zonedInstant(today, time, schedule.timeZone) > now)
  if (index >= 0) return { date: today, period: index + 1 }
  return { date: zonedTime(zonedInstant(today, '12:00', schedule.timeZone) + 86_400_000, schedule.timeZone).date, period: 1 }
}

/**
 * 날짜를 화면 언어로 쓴다(예: `12월 3일 (수)`).
 * @param date - `YYYY-MM-DD`.
 * @param locale - 화면 언어.
 * @param weekday - 요일을 붙일지.
 * @returns 날짜 글.
 */
export function formatDate(date: string, locale: string, weekday: boolean): string {
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'long', day: 'numeric', ...weekday ? { weekday: 'short' } : {} })
    .format(new Date(`${date}T12:00:00Z`))
}

/**
 * 반 이름 목록을 짧게 잇는다. 앞 낱말이 모두 같으면 둘째부터 마지막 낱말만 쓴다(`2학년 3반 · 4반`).
 * @param names - 반 이름.
 * @returns 이은 글.
 */
export function joinClassNames(names: readonly string[]): string {
  const split = names.map(name => ({ name, head: name.slice(0, Math.max(0, name.lastIndexOf(' '))), last: name.slice(name.lastIndexOf(' ') + 1) }))
  const head = split.length > 1 ? (split[0] as { readonly head: string }).head : ''
  const shared = head !== '' && split.every(item => item.head === head)
  return split.map((item, index) => shared && index > 0 ? item.last : item.name).join(' · ')
}
