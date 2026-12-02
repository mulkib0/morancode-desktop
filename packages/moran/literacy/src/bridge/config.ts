/**
 * cordis.yml 행 `moran-literacy`의 `config.bridge`와, 비운 칸의 기본값을 정하는 `resolveBridgeSpec`.
 * @module @morancode/literacy/bridge/config
 */

import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import type { LiteracySpec } from '../config.ts'

/** 반 수업 대화 다리 설정. 모든 칸은 비울 수 있다. */
export interface BridgeConfig {
  /** 중계가 연결 · 서버 실패로 멈췄을 때 처음 기다릴 밀리초. 비우면 2000. 실패가 이어지면 두 배씩 늘린다. */
  retryInitialMs?: number
  /** 다시 시도 사이 가장 긴 기다림(밀리초). 비우면 60000. */
  retryMaxMs?: number
}

/** `BridgeConfig`의 schemastery 검증기. */
export const BridgeConfig: z<BridgeConfig> = z.object({
  retryInitialMs: z.natural().min(1).description('First wait in milliseconds after a failed relay sync.'),
  retryMaxMs: z.natural().min(1).description('Longest wait in milliseconds between relay sync retries.'),
})

/** 반 수업 대화 다리 설정(기본값을 푼 값). */
export interface ClassBridgeSpec {
  /** 학생 수업 폴더 루트. */
  readonly studentLessonsRoot: string
  /** 묶기 기록 폴더(`<학생 루트>/.class-sessions`). 수업 목록은 `.`로 시작하는 폴더를 읽지 않는다. */
  readonly linksDir: string
  /** 처음 다시 시도까지 기다릴 밀리초. */
  readonly retryInitialMs: number
  /** 다시 시도 사이 가장 긴 기다림. */
  readonly retryMaxMs: number
}

/** 묶기 기록 폴더 이름. */
export const CLASS_SESSIONS_DIR = '.class-sessions'

/**
 * 비운 칸의 기본값을 정한다.
 * @param config - 검증한 `config.bridge`.
 * @param spec - 푼 literacy 설정(루트).
 * @returns 푼 다리 설정.
 * @throws `TypeError` `retryMaxMs`가 `retryInitialMs`보다 작을 때(불러올 때 바로 드러난다).
 */
export function resolveBridgeSpec(config: BridgeConfig, spec: LiteracySpec): ClassBridgeSpec {
  const retryInitialMs = config.retryInitialMs ?? 2_000
  const retryMaxMs = config.retryMaxMs ?? 60_000
  if (retryMaxMs < retryInitialMs) {
    throw new TypeError(`moran-literacy: config.bridge.retryMaxMs (${retryMaxMs}) must not be less than retryInitialMs (${retryInitialMs})`)
  }
  const root = spec.studentLessonsRoot
  return { studentLessonsRoot: root, linksDir: join(root, CLASS_SESSIONS_DIR), retryInitialMs, retryMaxMs }
}
