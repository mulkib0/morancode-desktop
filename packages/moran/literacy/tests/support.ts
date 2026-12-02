/** 수업 파일 테스트가 같이 쓰는 고정물 경로와 파일 고치기 도구. */

import { resolve } from 'node:path'
import { vi } from 'vitest'
import { readLessonFiles } from '../src/bundle/read.ts'
import type { LessonFiles } from '../src/bundle/model.ts'

/** 고정물 수업 루트. 시안 L1 · L2 수업이 들어 있다. */
export const FIXTURE_ROOT = resolve(import.meta.dirname, 'fixtures/lessons')
/** 시안 L1 수업 폴더 이름. */
export const L1_ID = 'AI-답-믿어도-될까'
/** 시안 L2 수업 폴더 이름. */
export const L2_ID = 'AI에게-맡겨-웹-도구-만들기'

/**
 * 고정물 수업을 읽는다.
 * @param id - 수업 폴더 이름.
 * @returns 그 폴더의 파일.
 */
export async function fixtureFiles(id: string = L1_ID): Promise<LessonFiles> {
  return await readLessonFiles(resolve(FIXTURE_ROOT, id))
}

/**
 * 글 파일 하나를 바꾸거나 뺀 사본을 만든다.
 * @param files - 원본.
 * @param changes - 경로 → 새 글. `undefined`면 그 파일을 뺀다.
 * @returns 바꾼 사본.
 */
export function withTexts(files: LessonFiles, changes: Readonly<Record<string, string | undefined>>): LessonFiles {
  const texts = new Map(files.texts)
  for (const [path, text] of Object.entries(changes)) {
    if (text === undefined) texts.delete(path)
    else texts.set(path, text)
  }
  return { texts, others: files.others }
}

/** 레인이 시간 예산을 넘기는 환경 변수(`scripts/coverage-partitions.ts`의 `COVERAGE_TEST_TIMEOUT_ENV`). */
const LANE_TIMEOUT_ENV = 'DSH_COVERAGE_TEST_TIMEOUT_MS'

/**
 * Loader 조립 시험 파일의 시험 · 훅 시간 예산을 정한다. 조립은 시험 안에서 Loader가 `src/index.ts`와 그 import 그래프를 처음
 * 변환하는 동안 기다리는데, 이 변환이 부하 높은 호스트(부하 평균이 코어 수의 몇 배)에서 기본 5초를 넘는다(시험 몸은 1~2초).
 * 레인 예산이 더 크면 그것을 따르고, 낮추지 않는다.
 * @param env - 환경 변수.
 * @returns 정한 예산(밀리초).
 */
export function useCompositionBudget(env: Readonly<Record<string, string | undefined>> = process.env): number {
  const lane = Number.parseInt(env[LANE_TIMEOUT_ENV] ?? '', 10)
  const budget = Math.max(60_000, Number.isSafeInteger(lane) ? lane : 0)
  vi.setConfig({ testTimeout: budget, hookTimeout: budget })
  return budget
}
