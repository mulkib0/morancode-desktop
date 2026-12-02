/**
 * 배포 · 받기 화면이 같이 쓰는 글 만들기: 여는 때 글, 반 목록 글, Remote 실패 글.
 */

import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { ClassroomRef, DeploySchedule } from '@morancode/literacy/types'
import type { ClassKey } from './locales.ts'
import { formatDate, joinClassNames, readOpensAt } from './schedule.ts'

/** 이 사전의 번역 함수. */
export type ClassT = (key: ClassKey, params?: Readonly<Record<string, string | number>>) => string

/** 두 언어 문구를 화면 언어로 고른다. */
export type ResolveCopy = (copy: { readonly en: string; readonly ko: string }) => string

/** 글을 만드는 데 쓰는 화면 언어와 번역. */
export interface ClassText {
  /** 번역 함수. */
  readonly t: ClassT
  /** 화면 언어(`ko`, `en` …). */
  readonly locale: string
  /** 두 언어 문구 고르기. */
  readonly resolve: ResolveCopy
}

/**
 * 여는 때 글(`12월 3일 2교시`). 교시 시작과 맞지 않으면 시각을 쓴다.
 * @param text - 화면 언어와 번역.
 * @param opensAt - ISO 시각.
 * @param schedule - 교시 표.
 * @param weekday - 요일을 붙일지.
 * @returns 글.
 */
export function whenText(text: ClassText, opensAt: string, schedule: DeploySchedule, weekday = false): string {
  const parts = readOpensAt(opensAt, schedule)
  const date = formatDate(parts.date, text.locale, weekday)
  return parts.period === null ? text.t('when.time', { date, time: parts.time }) : text.t('when.period', { date, period: parts.period })
}

/**
 * 반 목록 글.
 * @param classrooms - 반.
 * @returns 이은 반 이름.
 */
export function classesText(classrooms: readonly ClassroomRef[]): string {
  return joinClassNames(classrooms.map(classroom => classroom.name))
}

/** 반 서비스 실패(`literacy/classroom`)의 `details`에 실린 두 언어 문구. */
export interface CopyDetails {
  readonly copy: { readonly en: string; readonly ko: string }
}

/**
 * 실패 details가 반 서비스 실패의 두 언어 문구를 담았는지 본다. 그 코드의 details 선언은 Host 모듈에만 있어 wire 값으로 확인한다.
 * @param details - Remote 실패의 details.
 * @returns 두 언어 문구가 있으면 `true`.
 */
export function hasCopy(details: unknown): details is CopyDetails {
  if (typeof details !== 'object' || details === null || !('copy' in details)) return false
  const copy: unknown = details.copy
  return typeof copy === 'object' && copy !== null && 'en' in copy && typeof copy.en === 'string' && 'ko' in copy && typeof copy.ko === 'string'
}

/**
 * Remote 실패를 화면 글로. 반 서비스 실패면 그 실패의 화면 언어 문구를 붙인다.
 * @param text - 화면 언어와 번역.
 * @param lead - 앞 문장 키.
 * @param error - 실패.
 * @returns 글.
 */
export function failureText(text: ClassText, lead: ClassKey, error: RemoteFailure): string {
  const details: unknown = error.details
  return hasCopy(details) ? `${text.t(lead)} ${text.resolve(details.copy)}` : text.t(lead)
}
