/**
 * `@morancode/literacy-local`: 반 서비스 `literacyClassroom`의 로컬 제공자. moran.school 서버 대신 한 컴퓨터 안의 파일
 * (상태 JSON + 자료 묶음 사본)로 같은 계약을 구현한다. 개발 · 시험 · keyless 스냅숏, 그리고 서버 없이 선생님 → 학생 흐름을
 * 끝까지 돌려 보는 데 쓴다. 선생님 실행과 학생 실행이 같은 루트를 함께 쓴다.
 *
 * 이 실행의 사람은 설정 `actor` > moran.school 계정(`moranAccount`) > literacy 행의 `roleOverride`로 만든 로컬 사용자
 * 순서로 정한다. 계정을 쓸 때도 `roleOverride`가 있으면 역할은 그것을 따른다. 셋 다 없으면 `signed_out`이다.
 * @module @morancode/literacy-local
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@morancode/desktop-models'
import { LiteracyClassroom, LiteracyClassroomError } from '@morancode/literacy'
// 제공자는 반 서비스 정의의 메서드를 모두 구현하므로 moran.school 제공자와 같은 타입 목록을 가져온다.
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
import { randomUUID } from 'node:crypto'
import { Config, resolveLocalClassroomSpec, type LocalClassroomSpec } from './config.ts'
import { emptyLocalState, LocalStateFile } from './state.ts'
import { LocalClassroomStore, type LocalActor } from './store.ts'

export type { LocalActorConfig, LocalClassroomSpec } from './config.ts'
export type { LocalState } from './state.ts'
export type { LocalActor } from './store.ts'

/** 로컬 반 제공자. Loader 행 `moran-literacy-local`이 올린다. */
export class LocalClassroom extends LiteracyClassroom {
  /** Loader가 행의 `config`를 검증하는 데 쓰는 검증기. */
  static readonly Config = Config

  readonly provider = 'local'
  /** 푼 설정. */
  readonly spec: LocalClassroomSpec
  /** 규칙 엔진. */
  readonly store: LocalClassroomStore

  /**
   * @param ctx - 제공자 플러그인 컨텍스트.
   * @param config - 검증한 설정.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx)
    this.spec = resolveLocalClassroomSpec(config, process.env)
    const { organizationName, classroomName } = this.spec
    const file = new LocalStateFile(this.spec.root, this.spec.lockTimeoutMs, () => emptyLocalState(
      { id: randomUUID(), name: organizationName },
      { id: randomUUID(), name: classroomName },
    ))
    this.store = new LocalClassroomStore(file, this.spec)
  }

  /**
   * 이 실행의 사람.
   * @returns 설정 · 계정 · `roleOverride`로 정한 사람.
   * @throws {LiteracyClassroomError} `signed_out` 셋 다 없을 때.
   */
  async actor(): Promise<LocalActor> {
    const fixed = this.spec.actor
    if (fixed !== null) return { ...fixed, username: fixed.id }
    const override = this.ctx.get('literacy')?.spec.roleOverride
    const account = await this.ctx.get('moranAccount')?.current()
    if (account !== undefined) {
      const id = account.userId ?? `user:${account.username}`
      return { id, name: account.name ?? account.username, username: account.username, role: override ?? account.role }
    }
    if (override === undefined) throw new LiteracyClassroomError('signed_out')
    return { id: `local-${override}`, name: override === 'teacher' ? '선생님' : '학생', username: `local-${override}`, role: override }
  }

  /** @inheritdoc */
  async profile(): Promise<ClassroomProfile> {
    return await this.store.profile(await this.actor())
  }

  /** @inheritdoc */
  async listLessons(): Promise<ClassLesson[]> {
    return await this.store.listLessons(await this.actor())
  }

  /** @inheritdoc */
  async createLesson(title: string): Promise<ClassLesson> {
    return await this.store.createLesson(await this.actor(), title)
  }

  /** @inheritdoc */
  async publishVersion(lessonId: ClassLessonId, request: VersionPublishRequest): Promise<ClassVersion> {
    return await this.store.publishVersion(await this.actor(), lessonId, request)
  }

  /** @inheritdoc */
  async downloadVersion(versionId: ClassVersionId): Promise<VersionContent> {
    return await this.store.downloadVersion(await this.actor(), versionId)
  }

  /** @inheritdoc */
  async deploy(request: DeployRequest): Promise<ClassDeployment> {
    return await this.store.deploy(await this.actor(), request)
  }

  /** @inheritdoc */
  async updateDeployment(deploymentId: DeploymentId, update: DeployUpdate): Promise<ClassDeployment> {
    return await this.store.updateDeployment(await this.actor(), deploymentId, update)
  }

  /** @inheritdoc */
  async inbox(): Promise<Inbox> {
    return await this.store.inbox(await this.actor())
  }

  /** @inheritdoc */
  async redeemCode(code: string): Promise<InboxItem> {
    return await this.store.redeemCode(await this.actor(), code)
  }

  /** @inheritdoc */
  async addLesson(deploymentId: DeploymentId): Promise<InboxItem> {
    return await this.store.addLesson(await this.actor(), deploymentId)
  }

  /** @inheritdoc */
  async startSession(request: SessionStartRequest): Promise<ClassSession> {
    return await this.store.startSession(await this.actor(), request)
  }

  /** @inheritdoc */
  async sync(sessionId: ClassSessionId, request: SyncRequest): Promise<SyncResult> {
    return await this.store.sync(await this.actor(), sessionId, request)
  }

  /** @inheritdoc */
  async live(deploymentId: DeploymentId, query: LiveQuery): Promise<LiveView> {
    return await this.store.live(await this.actor(), deploymentId, query)
  }

  /** @inheritdoc */
  async sessionMessages(sessionId: ClassSessionId, query: SessionMessagesQuery): Promise<SessionMessages> {
    return await this.store.sessionMessages(await this.actor(), sessionId, query)
  }

  /** @inheritdoc */
  async sendControl(deploymentId: DeploymentId, request: ControlRequest): Promise<ControlResult> {
    return await this.store.sendControl(await this.actor(), deploymentId, request)
  }

  /** @inheritdoc */
  async submit(sessionId: ClassSessionId, bundle: SubmissionBundle): Promise<ClassSubmission> {
    return await this.store.submit(await this.actor(), sessionId, bundle)
  }

  /** @inheritdoc */
  async mySubmissions(): Promise<ClassSubmission[]> {
    return await this.store.mySubmissions(await this.actor())
  }

  /** @inheritdoc */
  async deploymentSubmissions(deploymentId: DeploymentId): Promise<ClassSubmission[]> {
    return await this.store.deploymentSubmissions(await this.actor(), deploymentId)
  }

  /** @inheritdoc */
  async submission(submissionId: SubmissionId): Promise<ClassSubmissionDetail> {
    return await this.store.submission(await this.actor(), submissionId)
  }

  /** @inheritdoc */
  async review(submissionId: SubmissionId, request: ReviewRequest): Promise<ClassSubmission> {
    return await this.store.review(await this.actor(), submissionId, request)
  }

  /** @inheritdoc */
  async reflection(deploymentId: DeploymentId): Promise<ReflectionView> {
    return await this.store.reflection(await this.actor(), deploymentId)
  }

  /** @inheritdoc */
  async share(request: ShareRequest): Promise<ClassShare> {
    return await this.store.share(await this.actor(), request)
  }

  /** @inheritdoc */
  async listShares(query: ShareQuery): Promise<ShareList> {
    return await this.store.listShares(await this.actor(), query)
  }

  /** @inheritdoc */
  async withdrawShare(shareId: ShareId): Promise<void> {
    await this.store.withdrawShare(await this.actor(), shareId)
  }

  /** @inheritdoc */
  async importShare(shareId: ShareId): Promise<ImportResult> {
    return await this.store.importShare(await this.actor(), shareId)
  }
}

/** Loader가 올리는 서비스 클래스. */
export default LocalClassroom
