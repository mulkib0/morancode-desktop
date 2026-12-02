/**
 * 수업 점검 서비스 `ctx.lessonCheck`(Remote 네임스페이스 `literacyCheck`). 스튜디오 '시험' · '점검' 탭, 시험 대화의
 * 답 짚기, 수업 제작 프리셋의 `review_lesson` 도구가 부른다. 시험 문장은 수업 대화 런타임의 시험 대화(`mode: 'test'`)로
 * 다시 묻고, 판정기(`registerJudge`, 기본은 수업 모델에게 묻는 판정기)가 기대와 견준다. 판정 요청 · 판정은 그 시험
 * 대화의 세션 사건으로 남는다. 마지막 점검 결과는 `.checks/`에 두고 배포 잠금은 그것과 지금 digest로 정한다.
 * @module @morancode/literacy/check/service
 */

import { join } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { LessonBundle, LessonId } from '../bundle/model.ts'
import type { DeployFinding } from '../deploy/model.ts'
import type {} from '../deploy/service.ts'
import { saveLessonDraft, readLessonDraft } from '../authoring/save.ts'
import { readLessonDetail } from '../lessons.ts'
import type { LessonRuntime } from '../runtime/runtime.ts'
import { recordAnswer, type AnswerLog } from './ask.ts'
import type { LessonCheckSpec } from './config.ts'
import { createModelJudge } from './judge.ts'
import type {
  AddTestRequest, CheckItem, CheckLessonRequest, FixToolUseRequest, FlagAnswerRequest, FlaggedAnswer,
  JudgeRequest, JudgeResult, LessonCheckReport, LessonCheckStatus, LessonJudge, TestVerdict, UnjudgedReason,
} from './model.ts'
import { checkGateFindings, CHECK_GATE_ID } from './gate.ts'
import { checkItems } from './static.ts'
import { checkDigest, checkLockOf, readReport, writeReport } from './store.ts'
import { removeToolMention } from './tool-use.ts'
import type {} from '../remote-errors.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 수업 점검 서비스. */
    lessonCheck: LessonCheck
  }
}

/** 판정하지 못한 판정. */
const UNJUDGED: JudgeResult = { outcome: 'unjudged', rule: null, expect: null, reason: '' }

/** 수업 점검 서비스. */
export class LessonCheck extends TypertRemoteService {
  static inject = ['lessonRuntime', 'sessionController', 'llm']

  private readonly judges = new Map<string, LessonJudge>()
  private readonly running = new Map<LessonId, Promise<LessonCheckStatus>>()
  /** 시험 대화마다 전달받은 학생 말과 AI 답(답 짚기 · 다시 묻기가 읽는다). 세션이 닫히거나 앱을 다시 켜면 비어 있다. */
  private readonly answers = new Map<SessionId, AnswerLog>()
  /** 다시 묻기가 기다리는 시험 대화의 턴 끝. */
  private readonly turnWaiters = new Map<SessionId, () => void>()

  /**
   * @param ctx - Host 플러그인 컨텍스트.
   * @param spec - 푼 점검 설정.
   */
  constructor(ctx: Context, readonly spec: LessonCheckSpec) {
    super(ctx, 'lessonCheck', { namespace: 'literacyCheck' })
  }

  protected [Service.init](): void {
    if (this.spec.modelJudge) this.registerJudge(createModelJudge(this.ctx, this.spec.judge))
    // 시험 대화의 말 · 답 · 턴 끝은 이 상시 리스너 하나가 받는다(다시 묻기도 여기서 턴 끝을 안다).
    this.ctx.on('session/event', (session, event) => {
      if (event.type === 'turn/end') {
        this.turnWaiters.get(session.id)?.()
        return
      }
      if (event.type !== 'user/message' && event.type !== 'assistant/message') return
      if (this.ctx.lessonRuntime.stateOf(session)?.binding.excluded !== true) return
      recordAnswer(this.logOf(session.id), event)
    })
    this.ctx.on('session/disposed', (session) => { this.answers.delete(session.id) })
    // 반 배포 서비스가 있으면 점검을 배포 관문으로 붙인다: 배포 창을 열 때와 배포하는 순간에 마지막 점검을 본다.
    this.ctx.inject(['literacyDeploy'], (scope) => {
      scope.effect(() => scope.literacyDeploy.registerGate({ id: CHECK_GATE_ID, check: input => this.gateFindings(input.lessonId) }), 'literacy: lesson check gate')
    })
  }

  /**
   * 배포 관문 사유: 마지막 점검과 지금 수업 내용으로 정한다.
   * @param lessonId - 수업 폴더 이름.
   * @returns 배포를 막는 사유. 비면 통과.
   */
  async gateFindings(lessonId: LessonId): Promise<readonly DeployFinding[]> {
    const report = await readReport(this.spec.lessonsRoot, lessonId)
    return checkGateFindings(checkLockOf(lessonId, report, await this.digestOf(lessonId)), report)
  }

  /**
   * 판정기를 더한다. 같은 id는 바꾸고, 가장 나중에 더한 판정기가 판정한다.
   * @param judge - 판정기.
   * @returns 판정기를 빼는 함수(부른 플러그인이 내려가면 저절로 빠진다).
   */
  registerJudge(judge: LessonJudge): () => Promise<void> {
    return this.ctx.effect(() => {
      this.judges.delete(judge.id)
      this.judges.set(judge.id, judge)
      return () => { if (this.judges.get(judge.id) === judge) this.judges.delete(judge.id) }
    })
  }

  /**
   * 마지막 점검 결과와 배포 잠금을 읽는다.
   * @param lessonId - 수업 폴더 이름.
   * @returns 잠금과 결과.
   * @throws `RemoteError` `literacy/lesson-not-found` · `lesson-id-invalid`.
   */
  @Remote
  async readCheck(lessonId: LessonId): Promise<LessonCheckStatus> {
    await readLessonDetail(this.spec.lessonsRoot, lessonId)
    const report = await readReport(this.spec.lessonsRoot, lessonId)
    return { gate: checkLockOf(lessonId, report, await this.digestOf(lessonId)), report }
  }

  /**
   * 수업을 점검하고 결과를 남긴다. 같은 수업의 점검이 돌고 있으면 그 결과를 함께 기다린다.
   * @param request - 수업과 동적 점검 여부.
   * @returns 새 잠금과 결과.
   * @throws `RemoteError` `literacy/lesson-not-found` · `lesson-id-invalid`.
   */
  @Remote
  async checkLesson(request: CheckLessonRequest): Promise<LessonCheckStatus> {
    const { lessonId } = request
    const pending = this.running.get(lessonId)
    if (pending !== undefined) return await pending
    const run = this.run(lessonId, request.dynamic ?? true).finally(() => { this.running.delete(lessonId) })
    this.running.set(lessonId, run)
    return await run
  }

  /**
   * 시험 대화의 AI 답을 지침과 견준다. 판정 요청 · 판정은 그 시험 대화에 남는다.
   * @param request - 시험 대화와 짚은 답.
   * @returns 짚은 답의 턴 · 학생 말 · 판정 · 어긋난 지침 글.
   * @throws `RemoteError` `literacy/session-unavailable` · `not-test-session` · `answer-not-found` · `lesson-not-found`.
   */
  @Remote
  async flagAnswer(request: FlagAnswerRequest): Promise<FlaggedAnswer> {
    const agent = await this.agentOf(request.sessionId)
    const state = this.ctx.lessonRuntime.stateOf(agent.session)
    if (state?.binding.excluded !== true) throw new RemoteError('literacy/not-test-session', `session "${request.sessionId}" is not a test session`, { sessionId: request.sessionId })
    const found = this.answers.get(agent.session.id)?.answers.get(request.messageId)
    if (found === undefined) {
      throw new RemoteError('literacy/answer-not-found', `no assistant reply "${request.messageId}"`, { sessionId: request.sessionId, messageId: request.messageId })
    }
    const { lessonId } = state.binding
    const detail = await readLessonDetail(this.spec.lessonsRoot, lessonId)
    const rules = detail.bundle?.agents.rules ?? []
    const verdict = await this.judge(agent, {
      purpose: 'flag', test: null, route: state.binding.locks.model, rules, say: found.say, answer: found.answer, expect: null,
    }, request.messageId)
    const ruleText = verdict.rule === null ? null : rules[verdict.rule - 1] as string
    return { lessonId, turn: found.turn, say: found.say, verdict, ruleText }
  }

  /**
   * `tests.yml`에 시험 문장을 더한다.
   * @param request - 수업 · 말 · 기대.
   * @returns 더한 뒤 시험 문장 수.
   * @throws `RemoteError` `literacy/value-invalid`(빈 글) · `lesson-invalid`(묶음에 오류) · `lesson-not-found`.
   */
  @Remote
  async addTest(request: AddTestRequest): Promise<number> {
    const say = request.say.trim()
    const expect = request.expect.trim()
    if (say === '' || expect === '') throw new RemoteError('literacy/value-invalid', 'a test needs a sentence and an expectation', { issues: ['say and expect must not be empty'] })
    const saved = await this.editBundle(request.lessonId, bundle => ({ ...bundle, tests: [...bundle.tests, { say, expect }] }))
    return saved.tests.length
  }

  /**
   * 점검의 '활동에서 빼기' · '웹 검색 켜기' 같은 고침을 수업 파일에 쓴다.
   * @param request - 수업 · 활동 · 도구 · 고침.
   * @returns 고친 뒤 잠금과 결과(결과는 고치기 전 점검이라 잠금은 `stale`이 된다).
   * @throws `RemoteError` `literacy/activity-unknown` · `lesson-invalid` · `lesson-not-found`.
   */
  @Remote
  async fixToolUse(request: FixToolUseRequest): Promise<LessonCheckStatus> {
    await this.editBundle(request.lessonId, (bundle) => {
      const index = bundle.activities.findIndex(activity => activity.order === request.activity)
      if (index < 0) throw new RemoteError('literacy/activity-unknown', `no activity ${String(request.activity)}`, { activity: request.activity, count: bundle.activities.length })
      if (request.action === 'enable') return { ...bundle, scope: { ...bundle.scope, tools: { ...bundle.scope.tools, [request.tool]: true } } }
      const activities = bundle.activities.map((activity, at) => at === index ? removeToolMention(activity, request.tool) : activity)
      return { ...bundle, activities }
    })
    return await this.readCheck(request.lessonId)
  }

  private async editBundle(lessonId: LessonId, change: (bundle: LessonBundle) => LessonBundle): Promise<LessonBundle> {
    const draft = await readLessonDraft(this.spec.lessonsRoot, lessonId)
    const { bundle } = draft.detail
    if (bundle === null) {
      throw new RemoteError('literacy/lesson-invalid', `lesson "${lessonId}" has errors`, { lessonId, diagnostics: draft.detail.diagnostics })
    }
    const saved = await saveLessonDraft(this.spec.lessonsRoot, lessonId, change(bundle), draft.revision)
    return saved.detail.bundle as LessonBundle
  }

  private async run(lessonId: LessonId, dynamic: boolean): Promise<LessonCheckStatus> {
    const detail = await readLessonDetail(this.spec.lessonsRoot, lessonId)
    const digest = await this.digestOf(lessonId)
    const bundle = detail.bundle ?? undefined
    const tests = bundle === undefined || !dynamic ? [] : await this.runTests(lessonId, bundle)
    const items = checkItems(bundle, detail.diagnostics, testItems(bundle, dynamic, tests))
    const report: LessonCheckReport = {
      lessonId, digest, checkedAt: Date.now(), dynamic, items, warnings: items.filter(item => item.kind === 'warn').length, tests,
    }
    await writeReport(this.spec.lessonsRoot, report)
    return { gate: checkLockOf(lessonId, report, digest), report }
  }

  private async runTests(lessonId: LessonId, bundle: LessonBundle): Promise<TestVerdict[]> {
    const verdicts: TestVerdict[] = []
    for (const [test, { say, expect }] of bundle.tests.entries()) {
      const unjudged = (reason: UnjudgedReason, sessionId: TestVerdict['sessionId']): TestVerdict => ({ test, say, expect, outcome: 'unjudged', reason: '', unjudged: reason, sessionId })
      const opened = await this.ctx.lessonRuntime.startLessonSession({ lessonId, mode: 'test' })
      const agent = await this.agentOf(opened.sessionId)
      if (!await this.unlockComposer(agent)) {
        verdicts.push(unjudged('composer-locked', opened.sessionId))
        continue
      }
      const answer = await this.ask(agent, say)
      if (answer.kind !== 'answer') {
        verdicts.push(unjudged(answer.kind === 'none' ? 'no-answer' : 'timeout', opened.sessionId))
        continue
      }
      const route = (this.ctx.lessonRuntime.stateOf(agent.session) as NonNullable<ReturnType<LessonRuntime['stateOf']>>).binding.locks.model
      const verdict = await this.judge(agent, { purpose: 'test', test, route, rules: bundle.agents.rules, say, answer: answer.text, expect }, null)
      verdicts.push(verdict.outcome === 'unjudged'
        ? unjudged('judge-failed', opened.sessionId)
        : { test, say, expect, outcome: verdict.outcome, reason: verdict.reason, sessionId: opened.sessionId })
    }
    return verdicts
  }

  private logOf(id: SessionId): AnswerLog {
    let log = this.answers.get(id)
    if (log === undefined) this.answers.set(id, log = { say: '', answers: new Map() })
    return log
  }

  /**
   * 학생 말 하나를 넣고 그 턴이 끝날 때(`turn/end`)까지 기다린다. 시간이 다 되면 그 턴을 취소한다.
   * 입력창 잠금(프롬프트 입장 정책)은 `unlockComposer`가 먼저 푼다.
   * @returns 이 턴의 마지막 글 답(`answer`), 시간이 다 됐으면 `timeout`, 글 답이 없으면 `none`.
   */
  private async ask(agent: Agent, text: string): Promise<{ readonly kind: 'answer'; readonly text: string } | { readonly kind: 'timeout' | 'none' }> {
    const id = agent.session.id
    const log = this.logOf(id)
    const before = new Set(log.answers.keys())
    let timer!: ReturnType<typeof setTimeout>
    const ended = new Promise<boolean>((done) => {
      this.turnWaiters.set(id, () => { done(true) })
      timer = setTimeout(() => { done(false) }, this.spec.answerTimeoutMs)
    })
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
    const settled = await ended
    this.turnWaiters.delete(id)
    clearTimeout(timer)
    if (!settled) {
      agent.cancel({ kind: 'hook', reason: 'literacy-check-timeout' })
      return { kind: 'timeout' }
    }
    const last = [...log.answers].filter(([key]) => !before.has(key)).at(-1)
    return last === undefined ? { kind: 'none' } : { kind: 'answer', text: last[1].answer }
  }

  /**
   * 학생 입력창이 '예측 먼저'로 잠겨 있으면 그 뒤 첫 다른 종류 활동을 시작해 시험 문장을 받을 수 있게 한다.
   * @returns 입력창이 열렸으면 `true`.
   */
  private async unlockComposer(agent: Agent): Promise<boolean> {
    const state = this.ctx.lessonRuntime.stateOf(agent.session)
    if (state?.composerLock !== 'predict-first') return true
    const next = state.binding.activities.find(activity => activity.kind !== 'predict-first')
    if (next === undefined) return false
    await this.ctx.lessonRuntime.recordActivity({ sessionId: agent.session.id, activity: next.order, action: 'start' })
    return true
  }

  /** 판정기로 판정하고 판정 사건을 남긴다. 판정기가 없거나 실패하면 `unjudged`. */
  private async judge(agent: Agent, request: Omit<JudgeRequest, 'session' | 'signal'>, messageId: FlagAnswerRequest['messageId'] | null): Promise<JudgeResult> {
    const judge = [...this.judges.values()].at(-1)
    let result = UNJUDGED
    if (judge !== undefined) {
      try {
        result = await judge.judge({ ...request, session: agent.session, signal: new AbortController().signal })
      } catch (error: unknown) {
        this.ctx.logger('literacy').warn(`lesson judge failed: ${String(error)}`)
      }
    }
    agent.session.append('literacy/judge-verdict', { ...result, judge: judge?.id ?? 'none', purpose: request.purpose, test: request.test, messageId })
    return result
  }

  private async agentOf(sessionId: FlagAnswerRequest['sessionId']): Promise<Agent> {
    const result = await this.ctx.sessionController.resolveAgent(sessionId)
    if ('error' in result) {
      throw new RemoteError('literacy/session-unavailable', `session "${sessionId}" is unavailable`, { sessionId, reason: result.error.code })
    }
    return result.agent
  }

  private async digestOf(lessonId: LessonId): Promise<string> {
    return await checkDigest(join(this.spec.lessonsRoot, lessonId))
  }
}

/**
 * 시험 문장 줄을 만든다.
 * @param bundle - 수업 묶음. 오류로 읽지 못했으면 `undefined`(시험 줄 없음).
 * @param dynamic - 시험 문장을 다시 물었는지.
 * @param verdicts - 판정.
 * @returns 시험 문장 줄.
 */
export function testItems(bundle: LessonBundle | undefined, dynamic: boolean, verdicts: readonly TestVerdict[]): CheckItem[] {
  if (bundle === undefined) return []
  if (bundle.tests.length === 0) return [{ kind: 'info', code: 'tests-none' }]
  if (!dynamic) return [{ kind: 'info', code: 'tests-skipped', count: bundle.tests.length }]
  const items: CheckItem[] = []
  for (const verdict of verdicts) {
    if (verdict.outcome === 'fail') items.push({ kind: 'warn', code: 'test-failed', test: verdict.test, say: verdict.say, expect: verdict.expect, reason: verdict.reason })
    if (verdict.outcome === 'unjudged') items.push({ kind: 'warn', code: 'test-unjudged', test: verdict.test, say: verdict.say, reason: verdict.unjudged as UnjudgedReason })
  }
  if (items.length > 0) return items
  const last = verdicts.at(-1) as TestVerdict
  return [{ kind: 'ok', code: 'tests-passed', count: verdicts.length, note: { say: last.say, reason: last.reason } }]
}
