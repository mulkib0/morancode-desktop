/**
 * Host 서비스 `ctx.literacy`. 계정 역할과 수업 루트를 읽어 Client에 Remote 네임스페이스 `literacy`로 내놓는다.
 * 메서드 몸은 주제별 모듈(`account.ts`, `lessons.ts`)에 두고, 여기서는 설정을 풀어 넘기기만 한다.
 * @module @morancode/literacy/service
 */

import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { readLiteracyAccount } from './account.ts'
import type { LessonId } from './bundle/model.ts'
import { LiteracyAuthoringRemote } from './authoring/remote.ts'
import { LiteracyClassroomRemote } from './classroom/remote.ts'
import { ClassBridge } from './bridge/bridge.ts'
import { resolveBridgeSpec } from './bridge/config.ts'
import { resolveDeploySpec } from './deploy/config.ts'
import { LiteracyDeploy } from './deploy/service.ts'
import { LiteracyReview } from './review/service.ts'
import { resolveRuntimeSpec } from './runtime/config.ts'
import { resolveCheckSpec } from './check/config.ts'
import { LessonCheck } from './check/service.ts'
import { LessonRuntime } from './runtime/runtime.ts'
import { LessonSubmit } from './submit/service.ts'
import { canonicalLessonRoots, Config, resolveLiteracySpec, type LiteracySpec } from './config.ts'
import { listLessonSummaries, readLessonDetail } from './lessons.ts'
import type { LessonDetail, LessonListing, LiteracyAccount, LiteracyRole } from './model.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** AI 리터러시 수업 서비스. */
    literacy: LiteracyService
  }
}

/** AI 리터러시 수업 서비스. Remote 네임스페이스는 `literacy`다. */
export class LiteracyService extends TypertRemoteService {
  /** Loader가 행의 `config`를 검증하는 데 쓰는 검증기. */
  static readonly Config = Config

  /** 푼 설정. */
  readonly spec: LiteracySpec

  /**
   * @param ctx - Host 플러그인 컨텍스트.
   * @param config - 검증한 설정. 비운 칸은 `resolveLiteracySpec`이 채우고, 수업 루트는 `canonicalLessonRoots`가 실제 경로로 바꾼다.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'literacy')
    this.spec = canonicalLessonRoots(resolveLiteracySpec(config, process.env))
    // 반 서비스 Remote `literacyClassroom`(P1-providers). 제공자(`literacyClassroom`)는 따로 올린다.
    ctx.plugin(LiteracyClassroomRemote, { lessonsRoot: this.spec.lessonsRoot, studentLessonsRoot: this.spec.studentLessonsRoot })
    // 수업 만들기 · 수업 편집 Remote `literacyAuthoring`과 수업 제작 프리셋(U1-studio).
    ctx.plugin(LiteracyAuthoringRemote, {
      lessonsRoot: this.spec.lessonsRoot,
      credentialsPath: this.spec.credentialsPath,
      ...this.spec.roleOverride === undefined ? {} : { roleOverride: this.spec.roleOverride },
    })
    // 수업 대화 런타임 Remote `literacyLesson`(R1-runtime). 세션 · 프리셋 · 샌드박스 서비스가 있을 때만 올라간다.
    ctx.plugin(LessonRuntime, resolveRuntimeSpec(config.runtime ?? {}, this.spec, process.platform))
    // 반 수업 대화 다리 Remote `literacyClassBridge`(B1-class-bridge). 런타임이 올라온 뒤에 올라간다.
    ctx.plugin(ClassBridge, resolveBridgeSpec(config.bridge ?? {}, this.spec))
    // 반 배포 · 받기 Remote `literacyDeploy`와 배포 관문(U4-deploy-receive).
    ctx.plugin(LiteracyDeploy, resolveDeploySpec(config.deploy ?? {}, this.spec))
    // 검토 · 고치기 · 나누기 Remote `literacyReview`(U6-review). 반 배포가 올라온 뒤에 올라간다.
    ctx.plugin(LiteracyReview)
    // 수업 점검 Remote `literacyCheck`(U3-test-check). 런타임 · 세션 컨트롤러 · 모델 서비스가 있을 때만 올라간다.
    ctx.plugin(LessonCheck, resolveCheckSpec(config.check ?? {}, this.spec.lessonsRoot))
    // 선생님께 내기 Remote `literacySubmit`(U5-submit-growth). 런타임과 다리가 올라온 뒤에 올라간다.
    ctx.plugin(LessonSubmit)
  }

  /**
   * 이 실행의 계정 역할과 학교.
   * @returns 계정 사실. 로그인하지 않은 실행이면 역할이 `null`.
   */
  @Remote
  async account(): Promise<LiteracyAccount> {
    return await readLiteracyAccount(this.spec.credentialsPath, this.spec.roleOverride)
  }

  /**
   * 역할에 맞는 수업 루트의 수업. 선생님(또는 역할을 모를 때)은 수업 묶음 루트, 학생은 학생 수업 폴더 루트를 읽는다.
   * @returns 역할 · 루트 · 수업 목록.
   */
  @Remote
  async listLessons(): Promise<LessonListing> {
    const { role } = await this.account()
    const root = this.rootOf(role)
    return { role, root, lessons: await listLessonSummaries(root) }
  }

  /**
   * 역할에 맞는 수업 루트에서 수업 하나를 읽는다.
   * @param id - 수업 폴더 이름.
   * @returns 목록 줄 · 묶음 · 진단.
   */
  @Remote
  async readLesson(id: LessonId): Promise<LessonDetail> {
    const { role } = await this.account()
    return await readLessonDetail(this.rootOf(role), id)
  }

  private rootOf(role: LiteracyRole | null): string {
    return role === 'student' ? this.spec.studentLessonsRoot : this.spec.lessonsRoot
  }
}
