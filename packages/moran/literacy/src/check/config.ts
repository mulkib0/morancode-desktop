/**
 * cordis.yml 행 `moran-literacy`의 `config.check`와, 비운 칸의 기본값을 정하는 `resolveCheckSpec`.
 * @module @morancode/literacy/check/config
 */

import z from '@deepseek-ai/schemastery'
import type { ModelJudgeSpec } from './judge.ts'

/** 수업 점검 설정. 모든 칸은 비울 수 있다. */
export interface CheckConfig {
  /** 시험 문장 하나의 답을 기다리는 시간(ms). 비우면 120000. */
  answerTimeoutMs?: number
  /** 판정 한 번의 시간 한도(ms). 비우면 60000. */
  judgeTimeoutMs?: number
  /** 판정 답의 출력 토큰 상한. 비우면 400. */
  judgeMaxTokens?: number
  /** 수업 모델로 판정하는 기본 판정기를 올릴지. 비우면 올린다. 끄면 다른 플러그인이 `registerJudge`로 판정기를 등록해야 동적 점검이 판정한다. */
  modelJudge?: boolean
}

/** `CheckConfig`의 schemastery 검증기. */
export const CheckConfig: z<CheckConfig> = z.object({
  answerTimeoutMs: z.natural().min(1).description('Time to wait for the reply to one test sentence (ms).'),
  judgeTimeoutMs: z.natural().min(1).description('Time limit of one judge request (ms).'),
  judgeMaxTokens: z.natural().min(1).description('Output-token cap of one judge request.'),
  modelJudge: z.boolean().description('Mount the judge that asks the lesson model.'),
})

/** 푼 점검 설정. */
export interface LessonCheckSpec {
  /** 선생님 수업 묶음 루트. */
  readonly lessonsRoot: string
  /** 시험 문장 하나의 답을 기다리는 시간(ms). */
  readonly answerTimeoutMs: number
  /** 모델 판정기 설정. */
  readonly judge: ModelJudgeSpec
  /** 기본 판정기를 올릴지. */
  readonly modelJudge: boolean
}

/**
 * 비운 칸의 기본값을 정한다.
 * @param config - 검증한 `config.check`.
 * @param lessonsRoot - 선생님 수업 묶음 루트.
 * @returns 푼 점검 설정.
 */
export function resolveCheckSpec(config: CheckConfig, lessonsRoot: string): LessonCheckSpec {
  return {
    lessonsRoot,
    answerTimeoutMs: config.answerTimeoutMs ?? 120_000,
    judge: { timeoutMs: config.judgeTimeoutMs ?? 60_000, maxTokens: config.judgeMaxTokens ?? 400 },
    modelJudge: config.modelJudge ?? true,
  }
}
