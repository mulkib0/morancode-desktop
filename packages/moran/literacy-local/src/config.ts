/**
 * 로컬 반 제공자의 설정과, 비운 칸의 기본값을 정하는 `resolveLocalClassroomSpec` 단계. 기본값은 여기서만 정한다.
 * @module @morancode/literacy-local/config
 */

import { isAbsolute, join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { type ClassroomLimits, type LiteracyRole } from '@morancode/literacy'
import { CONTRACT_LIMITS } from '@morancode/literacy/classroom'

/** 이 실행의 사용자로 고정할 값(개발 · 시험). */
export interface LocalActorConfig {
  /** 사용자 id. 같은 루트를 쓰는 실행 사이에서 사람을 가른다. */
  id: string
  /** 표시 이름. */
  name: string
  /** 역할. */
  role: LiteracyRole
}

/** cordis.yml 행 `moran-literacy-local`의 `config`. 모든 칸은 비울 수 있다. */
export interface Config {
  /** 반 상태 루트(절대 경로). 비우면 `<DSH_HOME>/literacy-local`. 선생님 · 학생 실행이 같은 루트를 함께 쓴다. */
  root?: string
  /** 이 실행의 사용자. 비우면 moran.school 계정(`moranAccount`), 그것도 없으면 literacy `roleOverride`의 로컬 사용자. */
  actor?: LocalActorConfig | undefined
  /** 로컬 학교 이름. */
  organizationName?: string
  /** 로컬 반 이름. */
  classroomName?: string
  /** 학생 중계 주기(밀리초). */
  studentPollMs?: number
  /** 선생님 실시간 보기 주기(밀리초). */
  teacherPollMs?: number
  /** 수업 코드 안내 주소 앞부분. 코드는 `?code=`로 붙는다. */
  joinUrlBase?: string
  /** 상태 파일 잠금을 기다리는 최대 밀리초. 그보다 오래된 잠금은 남은 잠금으로 보고 지운다. */
  lockTimeoutMs?: number
}

/** `Config`의 schemastery 검증기. */
export const Config: z<Config> = z.object({
  root: z.string().description('Absolute folder shared by teacher and student runs. Defaults to <DSH_HOME>/literacy-local.'),
  actor: z.union([
    z.object({
      id: z.string().required(),
      name: z.string().required(),
      role: z.union(['teacher', 'student'] as const).required(),
    }),
    z.const(undefined),
  ]).description('Development only: fixed user for this run instead of the MoRan account.'),
  organizationName: z.string().description('Local school name.'),
  classroomName: z.string().description('Local class name.'),
  studentPollMs: z.natural().description('Student sync interval in milliseconds.'),
  teacherPollMs: z.natural().description('Teacher live view interval in milliseconds.'),
  joinUrlBase: z.string().description('Lesson code page address; the code is appended as ?code=.'),
  lockTimeoutMs: z.natural().description('Longest wait for the state file lock in milliseconds.'),
})

/** 기본값을 모두 푼 설정. */
export interface LocalClassroomSpec {
  /** 반 상태 루트. */
  readonly root: string
  /** 고정 사용자. 없으면 계정을 따른다. */
  readonly actor: LocalActorConfig | null
  /** 로컬 학교 이름. */
  readonly organizationName: string
  /** 로컬 반 이름. */
  readonly classroomName: string
  /** 학생 중계 주기. */
  readonly studentPollMs: number
  /** 선생님 실시간 보기 주기. */
  readonly teacherPollMs: number
  /** 수업 코드 안내 주소 앞부분. */
  readonly joinUrlBase: string
  /** 잠금 대기 상한. */
  readonly lockTimeoutMs: number
  /** 크기 한도(서버 계약 기본값). */
  readonly limits: ClassroomLimits
}

/**
 * 비운 칸의 기본값을 정한다. 주기 · 한도는 moran.school 서버 기본값(학생 5초, 선생님 3초)과 같다.
 * @param config - 검증한 설정.
 * @param env - 환경 변수(`DSH_HOME`).
 * @returns 푼 설정.
 * @throws `TypeError` `root`가 절대 경로가 아니거나 주기 · 잠금 대기가 1 미만일 때(불러올 때 드러난다).
 */
export function resolveLocalClassroomSpec(config: Config, env: Readonly<Record<string, string | undefined>>): LocalClassroomSpec {
  if (config.root !== undefined && !isAbsolute(config.root)) {
    throw new TypeError(`moran-literacy-local: config.root must be an absolute path, got ${JSON.stringify(config.root)}`)
  }
  const spec: LocalClassroomSpec = {
    root: config.root ?? join(resolveDshHome(undefined, { ...env }), 'literacy-local'),
    actor: config.actor ?? null,
    organizationName: config.organizationName ?? '로컬 학교',
    classroomName: config.classroomName ?? '로컬 반',
    studentPollMs: config.studentPollMs ?? 5000,
    teacherPollMs: config.teacherPollMs ?? 3000,
    joinUrlBase: config.joinUrlBase ?? 'https://www.moran.school/literacy/join',
    lockTimeoutMs: config.lockTimeoutMs ?? 5000,
    limits: { ...CONTRACT_LIMITS },
  }
  for (const key of ['studentPollMs', 'teacherPollMs', 'lockTimeoutMs'] as const) {
    if (spec[key] < 1) throw new TypeError(`moran-literacy-local: config.${key} must be at least 1, got ${spec[key]}`)
  }
  return spec
}
