/**
 * 반 대화 묶기 기록: 로컬 수업 세션 하나 ↔ 서버 대화 · 배포 · 버전, 그리고 중계 커서와 아직 서버가 받지 않은 사건.
 * 세션마다 JSON 파일 하나(`<학생 루트>/.class-sessions/<세션 id>.json`)로 두어 앱을 다시 켜도 이어진다. 모델은 이 값을 보지 않는다.
 * 쓰기는 옆 임시 파일에 쓴 뒤 이름을 바꿔 한 번에 바꾼다. 읽을 때는 꼴을 검사한다(파일 경계).
 * @module @morancode/literacy/bridge/store
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { z } from 'zod'
import type { LessonId, TeacherView } from '../bundle/model.ts'
import type { ClassSessionId, ClassVersionId, DeploymentId, RelayCursor, RelayEvent } from '../classroom/model.ts'

/** 묶기 기록 파일 형식 번호. */
export const CLASS_LINK_FORMAT = 1

/** 세션 하나의 묶기 기록. */
export interface ClassLink {
  /** 파일 형식. */
  readonly format: typeof CLASS_LINK_FORMAT
  /** 로컬 수업 세션. */
  readonly sessionId: SessionId
  /** 학생 수업 폴더 이름. */
  readonly lessonId: LessonId
  /** 서버 대화. */
  readonly classSessionId: ClassSessionId
  /** 서버 배포. */
  readonly deploymentId: DeploymentId
  /** 서버 대화가 묶인 버전. */
  readonly versionId: ClassVersionId
  /** 그 버전 이름(`1.0`). 로컬 대화의 `lesson-bound.version`과 같다. */
  readonly versionLabel: string
  /** 서버 대화의 보는 범위. 이 범위가 받지 않는 사건은 모으지 않는다. */
  readonly watch: TeacherView
  /** 다음 중계에 넘길 지시 커서. 적용한 지시마다 앞으로 옮긴다. 처음은 `null`. */
  readonly controlCursor: RelayCursor | null
  /** 마지막으로 적용한 '함께 넘어가기' 활동 id. 같은 넘어가기를 두 번 적용하지 않게 기억한다. */
  readonly activityOverride: string | null
  /** 아직 서버가 받지 않은 사건, 모은 순서대로. */
  readonly pending: readonly RelayEvent[]
}

const iso = z.string()
const activityId = z.string()
const milestone = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('prediction_saved'), activityId }),
  z.object({ kind: z.literal('compared'), activityId, newPoints: z.number(), needsCheck: z.number() }),
  z.object({ kind: z.literal('question_refined'), activityId, conditions: z.array(z.string()) }),
  z.object({ kind: z.literal('verdict_recorded'), activityId, verdicts: z.object({ supported: z.number(), contradicted: z.number(), unverifiable: z.number() }) }),
  z.object({ kind: z.literal('criteria_checked'), activityId, met: z.number(), unmet: z.number() }),
  z.object({ kind: z.literal('reflection_saved'), activityId }),
  z.object({ kind: z.literal('activity_completed'), activityId }),
])
const alert = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('risk') }),
  z.object({ kind: z.literal('answer_only'), count: z.number() }),
  z.object({ kind: z.literal('idle'), minutes: z.number() }),
  z.object({ kind: z.literal('help') }),
])
const head = { clientEventId: z.string(), at: iso }
const relayEvent: z.ZodType<RelayEvent> = z.discriminatedUnion('type', [
  z.object({ ...head, type: z.literal('stage'), stage: z.number(), activityId: activityId.nullable() }),
  z.object({ ...head, type: z.literal('milestone'), milestone }),
  z.object({ ...head, type: z.literal('alert'), alert }),
  z.object({ ...head, type: z.literal('message'), role: z.enum(['student', 'assistant', 'teacher_hint', 'activity']), text: z.string() }),
])
const linkSchema = z.object({
  format: z.literal(CLASS_LINK_FORMAT),
  sessionId: z.string().transform(value => brandString<SessionId>(value)),
  lessonId: z.string().transform(value => brandString<LessonId>(value)),
  classSessionId: z.string().transform(value => brandString<ClassSessionId>(value)),
  deploymentId: z.string().transform(value => brandString<DeploymentId>(value)),
  versionId: z.string().transform(value => brandString<ClassVersionId>(value)),
  versionLabel: z.string(),
  watch: z.enum(['submissions', 'milestones', 'conversation']),
  controlCursor: z.string().transform(value => brandString<RelayCursor>(value)).nullable(),
  activityOverride: z.string().nullable(),
  pending: z.array(relayEvent),
})

/** 묶기 기록 파일이 꼴에 맞지 않는다(코드 `literacy/class-link-invalid`). */
export class ClassLinkInvalidError extends HarnessError {
  /**
   * @param path - 파일 경로.
   * @param issues - 꼴 문제(`칸: 이유`).
   */
  constructor(readonly path: string, readonly issues: readonly string[]) {
    super(`class session link ${path} is invalid: ${issues.join('; ')}`, 'literacy/class-link-invalid')
  }
}

/** 묶기 기록 폴더 하나. */
export class ClassLinkStore {
  /** @param dir - 기록 폴더(`<학생 루트>/.class-sessions`). */
  constructor(readonly dir: string) {}

  /**
   * 세션의 기록 파일 경로. 세션 id는 파일 이름 한 토막이 되게 인코딩한다.
   * @param sessionId - 로컬 세션.
   * @returns 절대 경로.
   */
  pathOf(sessionId: SessionId): string {
    return join(this.dir, `${encodeURIComponent(sessionId)}.json`)
  }

  /**
   * 기록을 읽는다.
   * @param sessionId - 로컬 세션.
   * @returns 기록. 묶이지 않은 세션이면 `undefined`.
   * @throws {ClassLinkInvalidError} 파일이 꼴에 맞지 않을 때. 그 밖의 읽기 실패는 그대로 던진다.
   */
  async read(sessionId: SessionId): Promise<ClassLink | undefined> {
    const path = this.pathOf(sessionId)
    let text: string
    try {
      text = await readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch (error) {
      throw new ClassLinkInvalidError(path, [`json: ${(error as Error).message}`])
    }
    const parsed = linkSchema.safeParse(value)
    if (!parsed.success) throw new ClassLinkInvalidError(path, parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`))
    if (parsed.data.sessionId !== sessionId) throw new ClassLinkInvalidError(path, [`sessionId: expected ${sessionId}`])
    return parsed.data
  }

  /**
   * 기록을 쓴다. 옆 임시 파일에 다 쓴 뒤 이름을 바꿔, 읽는 쪽은 앞 기록이나 새 기록 하나만 본다.
   * @param link - 기록.
   */
  async write(link: ClassLink): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const path = this.pathOf(link.sessionId)
    const temp = `${path}.${randomUUID()}.tmp`
    try {
      await writeFile(temp, `${JSON.stringify(link)}\n`)
      await rename(temp, path)
    } finally {
      await rm(temp, { force: true })
    }
  }
}
