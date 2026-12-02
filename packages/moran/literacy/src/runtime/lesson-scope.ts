/**
 * 수업 프리셋 안에서 도는 범위 플러그인(Loader 이름 `@morancode/literacy/lesson-scope`). 프리셋의 범위(scope)에
 * 수업 진행 runtime context를 등록한다(`ctx.systemPrompt.context()`, 꼭 필요한 context라 꺼지지 않는다).
 * `plan: true` 행은 수업 프리셋의 계획 묶음(`planning` 그룹) 안에서 돌며, 그 묶음의 계획 모드(`ctx.planMode`)가 켜져 있을
 * 때 계획 안내(`LESSON_PLAN_SECTION`)를 runtime context로 낸다. 수업 persona가 완전한(complete) 시스템 프롬프트라 계획 모드의
 * `plan:policy` 절은 모델에 닿지 않기 때문이다.
 * 전역 도구 가림은 에이전트 범위에서 `LessonRuntime`이 건다(프리셋 범위의 가림은 프리셋 도구까지 가리기 때문이다).
 * @module @morancode/literacy/lesson-scope
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-plan-mode'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { LESSON_CONTEXT_NAME, LESSON_CONTEXT_ORDER, LESSON_PLAN_CONTEXT_NAME, LESSON_PLAN_CONTEXT_ORDER, renderPlanContext } from './context.ts'
import type {} from './runtime.ts'

/** Loader가 보이는 플러그인 이름. */
export const name = 'literacy-lesson-scope'

/** 필요한 서비스. */
export const inject = ['systemPrompt', 'lessonRuntime']

/** 행 설정. */
export interface Config {
  /** 계획 묶음 안의 행: 수업 진행 대신 계획 모드 안내를 낸다. */
  plan?: boolean
}

/** `Config`의 schemastery 검증기. */
export const Config: z<Config> = z.object({
  plan: z.boolean().description('Row inside the lesson planning group: emit plan-mode guidance instead of lesson progress.'),
})

/**
 * 프리셋 범위에 수업 context(또는 계획 안내 context)를 건다. 이 행이 내려가면 풀린다.
 * @param ctx - 프리셋 범위 컨텍스트.
 * @param config - 행 설정.
 */
export function apply(ctx: Context, config: Config = {}): void {
  if (config.plan !== true) {
    ctx.systemPrompt.context({
      name: LESSON_CONTEXT_NAME,
      order: LESSON_CONTEXT_ORDER,
      interpolate: false,
      required: true,
      text: context => ctx.lessonRuntime.contextText(context.agent),
    })
    return
  }
  ctx.inject(['planMode'], (planCtx) => {
    planCtx.systemPrompt.context({
      name: LESSON_PLAN_CONTEXT_NAME,
      order: LESSON_PLAN_CONTEXT_ORDER,
      interpolate: false,
      required: true,
      text: context => renderPlanContext(context.agent, planCtx.planMode),
    })
  })
}
