/**
 * 선생님께 내기 `ctx.literacySubmit`(Remote 네임스페이스 `literacySubmit`): 반 수업 대화의 제출 묶음을 만들어
 * 반 서비스 `submit`(`PUT sessions/:id/submission`)으로 낸다. 다리(`literacyClassBridge`)가 남긴 묶기 기록으로 서버 대화를 찾는다.
 *
 * - 낼 것 수는 수업 대화 projection `literacyLesson`의 카드에서 센다.
 * - 대화 전체는 서버 대화의 보는 범위가 `conversation`일 때만 넣고, 세션 기록(`ctx.sessionQuery.readSession`)에서
 *   다리의 중계 메시지와 같은 규칙(`messageOf`)으로 만든다. 학생이 뺄 수 없다.
 * - 크기는 `bundle.ts`의 자르기 규칙으로 서버 `limits.maxSubmissionBytes` 안에 맞춘다.
 * - 시험 대화 · 묶이지 않은 대화 · 반 서비스를 쓸 수 없을 때는 `blocked` 까닭을 돌려주고, 내기는 `literacy/submit-blocked`로 거부한다.
 * @module @morancode/literacy/submit/service
 */

import type { Context } from '@deepseek-ai/cordis'
import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '../bridge/bridge.ts'
import { classroomCall } from '../classroom/remote.ts'
import { ClassLinkStore, type ClassLink } from '../bridge/store.ts'
import { readClassroomAvailability, type LiteracyClassroom } from '../classroom/service.ts'
import type { ClassroomAvailability } from '../classroom/model.ts'
import type { LessonSessionState } from '../runtime/model.ts'
import type {} from '../runtime/runtime.ts'
import type {
  PreviousSubmission, SubmissionCounts, SubmissionPlan, SubmissionPlanRequest, SubmitBlockReason, SubmitLessonRequest, SubmitLessonResult,
} from './api.ts'
import { buildSubmissionBundle, fitSubmission, submissionCounts } from './bundle.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 선생님께 내기. */
    literacySubmit: LessonSubmit
  }
}

/** 낼 준비: 상태와 수, 그리고 낼 수 있으면 서버 대화 · 반 서비스 · 한도. */
type Prepared =
  | {
    readonly state: LessonSessionState
    readonly counts: SubmissionCounts
    readonly blocked: SubmitBlockReason
    readonly link: ClassLink | undefined
  }
  | {
    readonly state: LessonSessionState
    readonly counts: SubmissionCounts
    readonly blocked: null
    readonly link: ClassLink
    readonly classroom: LiteracyClassroom
    readonly limit: number
    /** 대화 전체를 읽을 서비스. 대화 전체를 넣지 않으면 `null`. */
    readonly query: SessionQueryEngine | null
  }

const UNREADY: Readonly<Record<Exclude<ClassroomAvailability['kind'], 'ready'>, SubmitBlockReason>> = {
  'disabled': 'classroom-disabled',
  'signed-out': 'signed-out',
  'unavailable': 'classroom-unavailable',
}

/** 선생님께 내기 서비스. */
export class LessonSubmit extends TypertRemoteService {
  static inject = ['lessonRuntime', 'literacyClassBridge']

  /** @param ctx - Host 플러그인 컨텍스트. */
  constructor(ctx: Context) {
    super(ctx, 'literacySubmit', { namespace: 'literacySubmit' })
  }

  /**
   * '선생님께 내기' 창이 그릴 값: 낼 수 있는지, 대화 전체가 들어가는지, 낼 것 수, 앞서 낸 제출.
   * @param request - 수업 대화.
   * @returns 계획.
   * @throws `RemoteError` 런타임 `literacy/not-lesson-session` · `literacy/session-unavailable`, 반 서비스 `literacy/classroom`(연결 실패 등).
   */
  @Remote
  async submissionPlan(request: SubmissionPlanRequest): Promise<SubmissionPlan> {
    const prepared = await this.prepare(request.sessionId)
    const watch = prepared.link?.watch ?? null
    return {
      sessionId: request.sessionId,
      blocked: prepared.blocked,
      watch,
      transcript: watch === 'conversation',
      counts: prepared.counts,
      previous: prepared.blocked === null ? await this.previous(prepared.classroom, prepared.link) : null,
    }
  }

  /**
   * 제출 묶음을 만들어 낸다. 다시 내면 서버가 앞 제출을 바꾼다.
   * @param request - 수업 대화와 넣을 칸.
   * @returns 서버가 받은 제출과 크기 한도로 뺀 대화 메시지 수.
   * @throws `RemoteError` `literacy/submit-blocked`(낼 수 없는 대화), `literacy/submission-too-large`(대화 전체를 빼도 한도를 넘음),
   *   `literacy/classroom`(`details.code` `submission_reviewed` · `too_large` · `deployment_closed` …), 런타임 실패.
   */
  @Remote
  async submitLesson(request: SubmitLessonRequest): Promise<SubmitLessonResult> {
    const { sessionId } = request
    const prepared = await this.prepare(sessionId)
    if (prepared.blocked !== null) {
      throw new RemoteError('literacy/submit-blocked', `session "${sessionId}" cannot be submitted: ${prepared.blocked}`, { sessionId, reason: prepared.blocked })
    }
    const { query } = prepared
    const events = query === null ? [] : (await query.readSession(sessionId)).events
    const built = buildSubmissionBundle({ state: prepared.state, events, transcript: query !== null, parts: request.parts, sessionId })
    const fitted = fitSubmission(built.bundle, prepared.limit)
    if (fitted.bytes > prepared.limit) {
      throw new RemoteError('literacy/submission-too-large', `session "${sessionId}" submission is ${String(fitted.bytes)} bytes without its transcript`, {
        sessionId, bytes: fitted.bytes, limit: prepared.limit,
      })
    }
    const { classroom, link } = prepared
    const submission = await classroomCall(() => classroom.submit(link.classSessionId, fitted.bundle))
    return { submission, omittedMessages: built.omittedMessages + fitted.omittedMessages }
  }

  private async prepare(sessionId: SessionId): Promise<Prepared> {
    const state = await this.ctx.lessonRuntime.readLessonState({ sessionId })
    const counts = submissionCounts(state)
    if (state.binding.excluded) return { state, counts, blocked: 'test', link: undefined }
    const link = await new ClassLinkStore(this.ctx.literacyClassBridge.spec.linksDir).read(sessionId)
    if (link === undefined) return { state, counts, blocked: 'not-class', link }
    const availability = await classroomCall(() => readClassroomAvailability(this.ctx.get('literacyClassroom')))
    if (availability.kind !== 'ready') return { state, counts, blocked: UNREADY[availability.kind], link }
    const query = link.watch === 'conversation' ? this.ctx.get('sessionQuery') : null
    if (query === undefined) return { state, counts, blocked: 'transcript-unavailable', link }
    // `ready`면 제공자가 응답했으므로 있다.
    const classroom = this.ctx.get('literacyClassroom') as LiteracyClassroom
    return { state, counts, blocked: null, link, classroom, limit: availability.profile.limits.maxSubmissionBytes, query }
  }

  private async previous(classroom: LiteracyClassroom, link: ClassLink): Promise<PreviousSubmission | null> {
    let submissions
    try {
      submissions = await classroom.mySubmissions()
    } catch (error) {
      // 앞 제출을 모르면 창은 처음 내는 것처럼 보이고, 피드백을 받은 뒤라면 내기가 `submission_reviewed`로 거부된다.
      this.ctx.logger('literacy').warn(`session ${link.sessionId}: cannot read earlier submissions: ${String(error)}`)
      return null
    }
    const found = submissions.find(submission => submission.sessionId === link.classSessionId)
    return found === undefined ? null : { submittedAt: found.submittedAt, reviewed: found.feedback !== null }
  }
}
