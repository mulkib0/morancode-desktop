/**
 * 검토 · 고치기 · 나누기 서비스 `ctx.literacyReview`(Remote 네임스페이스 `literacyReview`, 시안 `#w12`): 제출물 검토의 배포 목록과
 * 평가 기준 처음 값, 스튜디오 '바뀐 점'(diff · 고쳐서 다시 배포), 나누기, 다른 선생님 수업 고쳐 쓰기.
 * 반 서비스(`literacyClassroom`)와 반 배포(`literacyDeploy`: 관문 · 다음 버전 이름 · 수업 폴더 기록 위치)의 Consumer다.
 * @module @morancode/literacy/review/service
 */

import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { classroomCall } from '../bridge/bridge.ts'
import type { LessonId } from '../bundle/model.ts'
import type { ClassShare, ShareId, SubmissionId } from '../classroom/model.ts'
import { requireClassroom } from '../classroom/service.ts'
import { LessonLinks } from '../deploy/links.ts'
import type {} from '../deploy/service.ts'
import { lessonChanges, redeployLesson, type ReviewHost } from './changes.ts'
import type { LessonChanges, LessonShareState, RedeployRequest, RedeployResult, RemixedLesson, ReviewInbox, ShareLessonRequest, SubmissionReview } from './model.ts'
import { lessonShares, remixShare, shareLesson } from './share.ts'
import { reviewInbox, submissionReview } from './submissions.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 검토 · 고치기 · 나누기. */
    literacyReview: LiteracyReview
  }
}

/** 검토 · 고치기 · 나누기 서비스. */
export class LiteracyReview extends TypertRemoteService {
  static inject = ['literacyDeploy']

  private readonly host: ReviewHost

  /** @param ctx - `LiteracyService`의 컨텍스트. */
  constructor(ctx: Context) {
    super(ctx, 'literacyReview', { namespace: 'literacyReview' })
    const deploy = ctx.literacyDeploy
    this.host = {
      lessonsRoot: deploy.spec.lessonsRoot,
      links: new LessonLinks(deploy.spec.lessonLinksDir),
      classroom: () => requireClassroom(this.ctx),
      prepare: lessonId => deploy.prepareDeploy(lessonId),
      publish: (lessonId, changes) => deploy.publishLesson(lessonId, changes),
    }
  }

  /**
   * 선생님 배포와 그 제출(허브 '검토할 것' · 검토 화면).
   * @returns 배포와 피드백을 돌려주지 않은 제출 수.
   */
  @Remote
  async reviewInbox(): Promise<ReviewInbox> {
    return await classroomCall(() => reviewInbox(this.host))
  }

  /**
   * 제출 하나와 평가 기준 처음 값(채움 규칙은 `review/fill.ts`).
   * @param submissionId - 제출.
   * @returns 제출 전체와 기준마다 처음 값.
   */
  @Remote
  async submissionReview(submissionId: SubmissionId): Promise<SubmissionReview> {
    return await classroomCall(() => submissionReview(this.host, submissionId))
  }

  /**
   * 지금 버전과 수업 폴더의 바뀐 점(스튜디오 '바뀐 점' 탭).
   * @param lessonId - 수업 폴더.
   * @returns 바뀐 파일 · 버전 이름 · 닫히지 않은 배포 · 관문 결과.
   */
  @Remote
  async lessonChanges(lessonId: LessonId): Promise<LessonChanges> {
    return await classroomCall(() => lessonChanges(this.host, lessonId))
  }

  /**
   * 고쳐서 다시 배포: 새 버전을 올리고 닫히지 않은 배포를 모두 옮긴다. 시작한 학생 대화는 이전 버전 그대로다.
   * @param request - 수업 폴더와 바뀐 점.
   * @returns 새 버전과 옮긴 배포.
   */
  @Remote
  async redeployLesson(request: RedeployRequest): Promise<RedeployResult> {
    return await classroomCall(() => redeployLesson(this.host, request))
  }

  /**
   * 수업 하나의 나눔 상태(나누기 창).
   * @param lessonId - 수업 폴더.
   * @returns 나눌 버전과 내가 나눈 것.
   */
  @Remote
  async lessonShares(lessonId: LessonId): Promise<LessonShareState> {
    return await classroomCall(() => lessonShares(this.host, lessonId))
  }

  /**
   * 수업을 나눈다(확정된 가장 큰 버전, 수업 파일만).
   * @param request - 수업 폴더 · 범위 · 고쳐 쓰기 허용.
   * @returns 나눔.
   */
  @Remote
  async shareLesson(request: ShareLessonRequest): Promise<ClassShare> {
    return await classroomCall(() => shareLesson(this.host, request))
  }

  /**
   * 나눈 수업을 고쳐 쓰려고 수업 묶음 루트의 새 폴더로 가져온다. 수업 제작 대화는 Client가 연다.
   * @param shareId - 나눔.
   * @returns 새 수업 폴더.
   */
  @Remote
  async remixShare(shareId: ShareId): Promise<RemixedLesson> {
    return await classroomCall(() => remixShare(this.host, shareId))
  }
}
