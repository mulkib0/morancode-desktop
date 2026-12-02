/**
 * `@morancode/literacy-moran-school`: 반 서비스 `literacyClassroom`의 moran.school 제공자. 계약
 * `/api/cli/literacy/*`의 경로 24개(메서드 26개)를 감싼다. 인증은 계정 서비스 `moranAccount`가 맡고(로그인 없이 연 실행은
 * `signed_out`), 자료는 서버가 준 presigned 주소로 직접 올리고 받는다. 버전을 올리기 전에 `GET me`의 `limits`로 먼저 거르고,
 * 내려받은 글 · 자료는 신고된 크기 · sha256과 대조한다. 서버 스위치가 꺼져 있으면 모든 메서드가 `literacy_disabled`다.
 * @module @morancode/literacy-moran-school
 */

import type { Context } from '@deepseek-ai/cordis'
import { LiteracyClassroom, LiteracyClassroomError } from '@morancode/literacy'
import { checkVersionFiles } from '@morancode/literacy/classroom'
// 제공자는 반 서비스 정의의 메서드를 모두 구현하므로 정의와 같은 타입 목록을 가져온다.
/* jscpd:ignore-start */
import type {
  ClassDeployment,
  ClassLesson,
  ClassLessonId,
  ClassroomProfile,
  ClassSession,
  ClassSessionId,
  ClassShare,
  ClassSubmission,
  ClassSubmissionDetail,
  ClassVersion,
  ClassVersionId,
  ControlRequest,
  ControlResult,
  DeploymentId,
  DeployRequest,
  DeployUpdate,
  ImportResult,
  Inbox,
  InboxItem,
  LiveQuery,
  LiveView,
  ReflectionView,
  ReviewRequest,
  SessionMessages,
  SessionMessagesQuery,
  SessionStartRequest,
  ShareId,
  ShareList,
  ShareQuery,
  ShareRequest,
  SubmissionBundle,
  SubmissionId,
  SyncRequest,
  SyncResult,
  VersionContent,
  VersionPublishRequest,
} from '@morancode/literacy'
/* jscpd:ignore-end */
import { Config, resolveMoranSchoolSpec, type MoranSchoolSpec } from './config.ts'
import { MoranSchoolHttp, verifyBytes } from './http.ts'
import {
  controlResultSchema,
  deploymentSchema,
  downloadSchema,
  importSchema,
  inboxItemSchema,
  inboxSchema,
  lessonCreateSchema,
  lessonsSchema,
  liveSchema,
  messagesSchema,
  prepareSchema,
  profileSchema,
  reflectionSchema,
  sessionSchema,
  shareSchema,
  sharesSchema,
  submissionDetailSchema,
  submissionListSchema,
  submissionSchema,
  summaryToWire,
  syncSchema,
  versionSchema,
} from './schemas.ts'
import type { LiteracyControlRequest, LiteracyVersionPrepareRequest } from './wire.ts'

export type { MoranSchoolSpec } from './config.ts'
export type { ApiRequest } from './http.ts'

const seg = encodeURIComponent

/** moran.school 반 제공자. Loader 행 `moran-literacy-classroom`이 올린다. */
export class MoranSchoolClassroom extends LiteracyClassroom {
  /** Loader가 행의 `config`를 검증하는 데 쓰는 검증기. */
  static readonly Config = Config

  readonly provider = 'moran-school'
  /** 푼 설정. */
  readonly spec: MoranSchoolSpec
  private readonly http: MoranSchoolHttp

  /**
   * @param ctx - 제공자 플러그인 컨텍스트.
   * @param config - 검증한 설정.
   * @param transfer - 자료 저장소용 HTTP(시험이 바꾼다). 기본은 전역 `fetch`. Loader는 넘기지 않는다.
   */
  constructor(ctx: Context, config: Config, transfer: typeof fetch = (input, init) => globalThis.fetch(input, init)) {
    super(ctx)
    this.spec = resolveMoranSchoolSpec(config, process.env)
    this.http = new MoranSchoolHttp(ctx, this.spec.origin, transfer)
  }

  /** @inheritdoc */
  async profile(): Promise<ClassroomProfile> {
    return await this.http.json({ method: 'GET', path: 'me' }, profileSchema)
  }

  /** @inheritdoc */
  async listLessons(): Promise<ClassLesson[]> {
    return (await this.http.json({ method: 'GET', path: 'lessons' }, lessonsSchema)).lessons
  }

  /** @inheritdoc */
  async createLesson(title: string): Promise<ClassLesson> {
    return (await this.http.json({ method: 'POST', path: 'lessons', body: { title } }, lessonCreateSchema)).lesson
  }

  /** @inheritdoc */
  async publishVersion(lessonId: ClassLessonId, request: VersionPublishRequest): Promise<ClassVersion> {
    const { limits } = await this.profile()
    const files = checkVersionFiles(request.files, limits)
    const body: LiteracyVersionPrepareRequest = {
      ...request.bump === undefined ? {} : { bump: request.bump },
      changes: request.changes,
      summary: summaryToWire(request.summary),
      files: files.map(file => file.kind === 'text'
        ? { path: file.path, kind: 'text', content: file.content }
        : { path: file.path, kind: 'blob', bytes: file.bytes, sha256: file.sha256, contentType: file.contentType }),
    }
    const prepared = await this.http.json({ method: 'POST', path: `lessons/${seg(lessonId)}/versions`, body }, prepareSchema)
    for (const target of prepared.uploads) {
      const file = files.find(item => item.path === target.path && item.kind === 'blob')
      if (file?.kind !== 'blob') throw new LiteracyClassroomError('invalid_response')
      await this.http.upload(target.url, target.headers, file.data)
    }
    const versionId = seg(prepared.version.id)
    return await this.http.json({ method: 'POST', path: `lessons/${seg(lessonId)}/versions/${versionId}/complete` }, versionSchema)
  }

  /** @inheritdoc */
  async downloadVersion(versionId: ClassVersionId): Promise<VersionContent> {
    const download = await this.http.json({ method: 'GET', path: `versions/${seg(versionId)}` }, downloadSchema)
    const files: VersionContent['files'] = []
    for (const file of download.files) {
      if (file.kind === 'text') {
        verifyBytes(new TextEncoder().encode(file.content), file)
        files.push(file)
      } else {
        const { url, ...rest } = file
        files.push({ ...rest, data: await this.http.download(url, file) })
      }
    }
    return { version: download.version, lessonTitle: download.lessonTitle, files }
  }

  /** @inheritdoc */
  async deploy(request: DeployRequest): Promise<ClassDeployment> {
    return await this.http.json({ method: 'POST', path: 'deployments', body: request }, deploymentSchema)
  }

  /** @inheritdoc */
  async updateDeployment(deploymentId: DeploymentId, update: DeployUpdate): Promise<ClassDeployment> {
    return await this.http.json({ method: 'PATCH', path: `deployments/${seg(deploymentId)}`, body: update }, deploymentSchema)
  }

  /** @inheritdoc */
  async inbox(): Promise<Inbox> {
    return await this.http.json({ method: 'GET', path: 'inbox' }, inboxSchema)
  }

  /** @inheritdoc */
  async redeemCode(code: string): Promise<InboxItem> {
    return (await this.http.json({ method: 'POST', path: 'inbox/redeem', body: { code } }, inboxItemSchema)).item
  }

  /** @inheritdoc */
  async addLesson(deploymentId: DeploymentId): Promise<InboxItem> {
    return (await this.http.json({ method: 'POST', path: `inbox/${seg(deploymentId)}/add` }, inboxItemSchema)).item
  }

  /** @inheritdoc */
  async startSession(request: SessionStartRequest): Promise<ClassSession> {
    return (await this.http.json({ method: 'POST', path: 'sessions', body: request }, sessionSchema)).session
  }

  /** @inheritdoc */
  async sync(sessionId: ClassSessionId, request: SyncRequest): Promise<SyncResult> {
    return await this.http.json({ method: 'POST', path: `sessions/${seg(sessionId)}/sync`, body: request }, syncSchema)
  }

  /** @inheritdoc */
  async live(deploymentId: DeploymentId, query: LiveQuery): Promise<LiveView> {
    return await this.http.json({ method: 'GET', path: `deployments/${seg(deploymentId)}/live`, query: { ...query } }, liveSchema)
  }

  /** @inheritdoc */
  async sessionMessages(sessionId: ClassSessionId, query: SessionMessagesQuery): Promise<SessionMessages> {
    return await this.http.json({ method: 'GET', path: `sessions/${seg(sessionId)}/messages`, query: { ...query } }, messagesSchema)
  }

  /** @inheritdoc */
  async sendControl(deploymentId: DeploymentId, request: ControlRequest): Promise<ControlResult> {
    const body: LiteracyControlRequest = request
    return await this.http.json({ method: 'POST', path: `deployments/${seg(deploymentId)}/controls`, body }, controlResultSchema)
  }

  /** @inheritdoc */
  async submit(sessionId: ClassSessionId, bundle: SubmissionBundle): Promise<ClassSubmission> {
    return await this.http.json({ method: 'PUT', path: `sessions/${seg(sessionId)}/submission`, body: { bundle } }, submissionSchema)
  }

  /** @inheritdoc */
  async mySubmissions(): Promise<ClassSubmission[]> {
    return (await this.http.json({ method: 'GET', path: 'me/submissions' }, submissionListSchema)).submissions
  }

  /** @inheritdoc */
  async deploymentSubmissions(deploymentId: DeploymentId): Promise<ClassSubmission[]> {
    return (await this.http.json({ method: 'GET', path: `deployments/${seg(deploymentId)}/submissions` }, submissionListSchema)).submissions
  }

  /** @inheritdoc */
  async submission(submissionId: SubmissionId): Promise<ClassSubmissionDetail> {
    return await this.http.json({ method: 'GET', path: `submissions/${seg(submissionId)}` }, submissionDetailSchema)
  }

  /** @inheritdoc */
  async review(submissionId: SubmissionId, request: ReviewRequest): Promise<ClassSubmission> {
    return await this.http.json({ method: 'PUT', path: `submissions/${seg(submissionId)}/review`, body: request }, submissionSchema)
  }

  /** @inheritdoc */
  async reflection(deploymentId: DeploymentId): Promise<ReflectionView> {
    return await this.http.json({ method: 'GET', path: `deployments/${seg(deploymentId)}/reflection` }, reflectionSchema)
  }

  /** @inheritdoc */
  async share(request: ShareRequest): Promise<ClassShare> {
    return (await this.http.json({ method: 'POST', path: 'shares', body: request }, shareSchema)).share
  }

  /** @inheritdoc */
  async listShares(query: ShareQuery): Promise<ShareList> {
    return await this.http.json({ method: 'GET', path: 'shares', query: { ...query } }, sharesSchema)
  }

  /** @inheritdoc */
  async withdrawShare(shareId: ShareId): Promise<void> {
    await this.http.empty({ method: 'DELETE', path: `shares/${seg(shareId)}` })
  }

  /** @inheritdoc */
  async importShare(shareId: ShareId): Promise<ImportResult> {
    return await this.http.json({ method: 'POST', path: `shares/${seg(shareId)}/import` }, importSchema)
  }
}

/** Loader가 올리는 서비스 클래스. */
export default MoranSchoolClassroom
