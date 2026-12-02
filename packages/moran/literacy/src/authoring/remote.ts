/**
 * 수업 만들기와 오른쪽 판 수업 편집의 Remote 네임스페이스 `literacyAuthoring`, 그리고 수업 제작 프리셋 등록.
 * `LiteracyService`가 같은 설정으로 올린다. 몸은 `create.ts` · `save.ts` · `watch.ts`에 있다.
 * @module @morancode/literacy/authoring/remote
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { readLiteracyAccount } from '../account.ts'
import type { LessonBundle, LessonId } from '../bundle/model.ts'
import type { LiteracyRole } from '../model.ts'
import { createLesson } from './create.ts'
import type {
  AuthoringSessionOpened, LessonCreated, LessonCreateRequest, LessonDraft, LessonWatchFrame,
} from './model.ts'
import { AUTHORING_PLUGIN, lessonAuthoringPreset } from './preset.ts'
import { readLessonDraft, saveLessonDraft } from './save.ts'
import { openAuthoringSession } from './session.ts'
import { watchLesson } from './watch.ts'
import type {} from '../remote-errors.ts'

/** `LiteracyService`가 넘기는 푼 설정. */
export interface AuthoringOptions {
  /** 선생님 수업 묶음 루트. */
  readonly lessonsRoot: string
  /** 계정 역할을 읽는 `credentials.json`. */
  readonly credentialsPath: string
  /** 계정 역할 대신 쓸 역할. */
  readonly roleOverride?: LiteracyRole
}

/** 수업 제작 프리셋을 프리셋 목록에 올린다. 프리셋 목록 서비스가 있을 때만 올라간다. */
export class LessonAuthoringPreset {
  static inject = ['agentPresets']

  /** @param ctx - 프리셋 목록 서비스를 받은 컨텍스트. */
  constructor(private readonly ctx: Context) {}

  /** 프리셋을 등록하고, 내려갈 때 해제한다. */
  async* [Service.init](): AsyncGenerator<() => Promise<void>, void, unknown> {
    yield await this.ctx.agentPresets.register(lessonAuthoringPreset(AUTHORING_PLUGIN))
  }
}

/** Remote 네임스페이스 `literacyAuthoring`. 선생님 계정(또는 역할을 모르는 실행)만 쓸 수 있다. */
export class LiteracyAuthoringRemote extends TypertRemoteService {
  /**
   * @param ctx - Host 플러그인 컨텍스트.
   * @param options - 푼 설정.
   */
  constructor(ctx: Context, private readonly options: AuthoringOptions) {
    super(ctx, 'literacyAuthoring')
    ctx.plugin(LessonAuthoringPreset)
  }

  /**
   * 틀로 새 수업 묶음 폴더를 만든다. 만든이는 계정 표시 이름이고, 이름이 없으면 요청의 `author`다.
   * @param request - 이름 · 학년 · 교과 · 틀.
   * @returns 폴더 이름과 절대 경로.
   * @throws `RemoteError` `literacy/teacher-only`, `literacy/lesson-name-invalid`, `literacy/lesson-exists`,
   *   `literacy/template-unavailable`.
   */
  @Remote
  async createLesson(request: LessonCreateRequest): Promise<LessonCreated> {
    const account = await this.requireTeacher()
    return await createLesson(this.options.lessonsRoot, request, account.name ?? request.author)
  }

  /**
   * 수업 폴더를 작업 공간으로 잇고 수업 제작 프리셋으로 잠근 새 대화를 만든다. 수업 제작 프리셋은 목록에서 숨겨져 있어
   * Client가 세션을 만들며 이름을 댈 수 없으므로 Host가 만든다.
   * @param id - 수업 폴더 이름.
   * @returns 만든 세션과 작업 공간.
   * @throws `RemoteError` `literacy/teacher-only`, `literacy/lesson-id-invalid`, `literacy/lesson-not-found`,
   *   `literacy/authoring-unavailable`, `literacy/session-unavailable`.
   */
  @Remote
  async openAuthoringSession(id: LessonId): Promise<AuthoringSessionOpened> {
    await this.requireTeacher()
    return await openAuthoringSession(this.ctx, this.options.lessonsRoot, id)
  }

  /**
   * 편집할 수업을 판과 함께 읽는다.
   * @param id - 수업 폴더 이름.
   * @returns 수업과 판.
   * @throws `RemoteError` `literacy/teacher-only`, `literacy/lesson-id-invalid`, `literacy/lesson-not-found`.
   */
  @Remote
  async readDraft(id: LessonId): Promise<LessonDraft> {
    await this.requireTeacher()
    return await readLessonDraft(this.options.lessonsRoot, id)
  }

  /**
   * 고친 묶음을 수업 파일로 쓴다.
   * @param id - 수업 폴더 이름.
   * @param bundle - 고친 묶음.
   * @param revision - 판이 읽은 판.
   * @returns 쓴 뒤 새로 읽은 수업과 판.
   * @throws `RemoteError` `literacy/teacher-only`, `literacy/lesson-changed`, `literacy/lesson-invalid`, 그리고 읽기 오류.
   */
  @Remote
  async saveDraft(id: LessonId, bundle: LessonBundle, revision: string): Promise<LessonDraft> {
    await this.requireTeacher()
    return await saveLessonDraft(this.options.lessonsRoot, id, bundle, revision)
  }

  /**
   * 수업 폴더의 파일 변경을 알린다.
   * @param id - 수업 폴더 이름.
   * @param signal - 멈춤 신호.
   * @returns `ready` 뒤에 변경마다 `changed`.
   * @throws `RemoteError` `literacy/teacher-only`, `literacy/lesson-id-invalid`, `literacy/lesson-not-found`.
   */
  @Remote({ mode: 'stream' })
  async* watchDraft(id: LessonId, signal: AbortSignal): AsyncIterable<LessonWatchFrame> {
    await this.requireTeacher()
    await readLessonDraft(this.options.lessonsRoot, id)
    yield* watchLesson(this.options.lessonsRoot, id, signal)
  }

  private async requireTeacher(): Promise<{ readonly name: string | null }> {
    const account = await readLiteracyAccount(this.options.credentialsPath, this.options.roleOverride)
    if (account.role === 'student') throw new RemoteError('literacy/teacher-only', 'lesson authoring is for teachers', { role: account.role })
    return account
  }
}
