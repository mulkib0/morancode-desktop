/**
 * cordis.yml 행 `moran-literacy`의 `config.deploy`(반 배포 · 받기)와, 비운 칸의 기본값을 정하는 `resolveDeploySpec`.
 * @module @morancode/literacy/deploy/config
 */

import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import type { LiteracySpec } from '../config.ts'
import type { DeploySchedule } from './model.ts'

/** 반 배포 · 받기 설정. 모든 칸은 비울 수 있다. */
export interface DeployConfig {
  /** 교시마다 시작 시각(`HH:MM`, 1교시부터, 이른 순). 배포 창의 '여는 때'가 교시를 이 시각으로 바꾼다. 비우거나 빈 목록이면 {@link DEFAULT_PERIODS}. */
  periods?: string[]
  /** 교시 시각을 읽는 학교 시간대(IANA 이름). 비우면 `Asia/Seoul`. */
  timeZone?: string
}

/** `DeployConfig`의 schemastery 검증기. */
export const DeployConfig: z<DeployConfig> = z.object({
  periods: z.array(z.string()).description('Start time (HH:MM) of each school period, first period first.'),
  timeZone: z.string().description('IANA time zone the period times are read in.'),
})

/** 반 배포 · 받기 설정(기본값을 푼 값). */
export interface DeploySpec {
  /** 선생님 수업 묶음 루트. */
  readonly lessonsRoot: string
  /** 학생 수업 폴더 루트. */
  readonly studentLessonsRoot: string
  /** 선생님 수업 폴더 ↔ 서버 수업 기록 폴더(`<수업 묶음 루트>/.class-lessons`). */
  readonly lessonLinksDir: string
  /** 받은 배포 ↔ 학생 수업 폴더 기록 폴더(`<학생 루트>/.class-deployments`). */
  readonly deploymentLinksDir: string
  /** 교시 표. */
  readonly schedule: DeploySchedule
}

/** 선생님 쪽 기록 폴더 이름. 수업 목록은 `.`로 시작하는 폴더를 읽지 않는다. */
export const CLASS_LESSONS_DIR = '.class-lessons'

/** 학생 쪽 기록 폴더 이름. */
export const CLASS_DEPLOYMENTS_DIR = '.class-deployments'

/** 기본 교시 시작 시각: 45분 수업 · 10분 쉬는 시간 · 4교시 뒤 점심. */
export const DEFAULT_PERIODS: readonly string[] = ['09:00', '09:55', '10:50', '11:45', '13:30', '14:25', '15:20']

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * 비운 칸의 기본값을 정하고 값을 검사한다.
 * @param config - 검증한 `config.deploy`.
 * @param spec - 푼 literacy 설정(루트).
 * @returns 푼 배포 설정.
 * @throws `TypeError` 교시 시각이 `HH:MM`이 아니거나 이른 순이 아닐 때, 시간대 이름을 모를 때(불러올 때 바로 드러난다).
 */
export function resolveDeploySpec(config: DeployConfig, spec: LiteracySpec): DeploySpec {
  // schemastery는 비운 목록 칸을 `[]`로 채워, 빈 목록도 비운 것으로 본다.
  const periods = config.periods === undefined || config.periods.length === 0 ? DEFAULT_PERIODS : config.periods
  const timeZone = config.timeZone ?? 'Asia/Seoul'
  let previous = ''
  periods.forEach((time, index) => {
    if (!TIME.test(time)) throw new TypeError(`moran-literacy: config.deploy.periods[${index}] must be HH:MM, got ${JSON.stringify(time)}`)
    if (time <= previous) throw new TypeError(`moran-literacy: config.deploy.periods must be in ascending order (${time} after ${previous})`)
    previous = time
  })
  try {
    new Intl.DateTimeFormat('en', { timeZone })
  } catch (error) {
    throw new TypeError(`moran-literacy: config.deploy.timeZone ${JSON.stringify(timeZone)} is not a known time zone`, { cause: error })
  }
  return {
    lessonsRoot: spec.lessonsRoot,
    studentLessonsRoot: spec.studentLessonsRoot,
    lessonLinksDir: join(spec.lessonsRoot, CLASS_LESSONS_DIR),
    deploymentLinksDir: join(spec.studentLessonsRoot, CLASS_DEPLOYMENTS_DIR),
    schedule: { timeZone, periods: [...periods] },
  }
}
