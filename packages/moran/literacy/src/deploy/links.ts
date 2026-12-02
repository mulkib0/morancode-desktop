/**
 * 이 컴퓨터의 배포 기록 파일: 선생님 수업 폴더 ↔ 서버 수업(`<수업 묶음 루트>/.class-lessons/`)과
 * 학생이 받은 배포 ↔ 학생 수업 폴더(`<학생 루트>/.class-deployments/`). 파일 하나에 한 줄, 임시 파일에 쓴 뒤 이름을 바꾼다.
 * 서버 `POST lessons`는 늘 새 수업을 만들어, 같은 수업에 버전을 더하려면 받은 서버 수업 id를 여기 기억해 다시 쓴다.
 * @module @morancode/literacy/deploy/links
 */

import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import { z } from 'zod'
import type { LessonId } from '../bundle/model.ts'
import type { ClassLessonId, DeploymentId } from '../classroom/model.ts'

/** 기록 파일 형식. */
export const DEPLOY_LINK_FORMAT = 1

const lessonLink = z.object({ format: z.literal(DEPLOY_LINK_FORMAT), lessonId: z.string(), classLessonId: z.string() })
const deploymentLink = z.object({ format: z.literal(DEPLOY_LINK_FORMAT), deploymentId: z.string(), folder: z.string() })

/** 열쇠 하나에 JSON 한 줄을 두는 폴더. 읽을 수 없는 파일은 없는 것으로 본다. */
class JsonLinks<T> {
  constructor(private readonly dir: string, private readonly schema: z.ZodType<T>) {}

  async read(key: string): Promise<T | undefined> {
    let raw
    try {
      raw = await readFile(this.path(key), 'utf8')
    } catch {
      // 기록이 없거나 읽을 수 없다: 처음 배포 · 처음 받는 것으로 본다.
      return undefined
    }
    return this.parse(raw)
  }

  async write(key: string, value: T): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const temp = `${this.path(key)}.${process.pid}.tmp`
    await writeFile(temp, `${JSON.stringify(value)}\n`)
    await rename(temp, this.path(key))
  }

  async list(): Promise<T[]> {
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch {
      // 기록 폴더가 아직 없다.
      return []
    }
    const values = await Promise.all(names.filter(name => name.endsWith('.json')).map(async (name) => {
      try {
        return this.parse(await readFile(join(this.dir, name), 'utf8'))
      } catch {
        // 지우는 중인 파일: 건너뛴다.
        return undefined
      }
    }))
    return values.filter(value => value !== undefined)
  }

  private parse(raw: string): T | undefined {
    try {
      const parsed = this.schema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : undefined
    } catch {
      // JSON이 아니다: 없는 기록으로 본다.
      return undefined
    }
  }

  private path(key: string): string {
    return join(this.dir, `${encodeURIComponent(key)}.json`)
  }
}

/** 선생님 수업 폴더 ↔ 서버 수업 기록. */
export class LessonLinks {
  private readonly links: JsonLinks<z.infer<typeof lessonLink>>

  /** @param dir - 기록 폴더(`<수업 묶음 루트>/.class-lessons`). */
  constructor(dir: string) {
    this.links = new JsonLinks(dir, lessonLink)
  }

  /**
   * 수업 폴더의 서버 수업.
   * @param lessonId - 수업 폴더.
   * @returns 서버 수업 id. 기록이 없으면 `undefined`.
   */
  async read(lessonId: LessonId): Promise<ClassLessonId | undefined> {
    const link = await this.links.read(lessonId)
    return link === undefined ? undefined : brandString<ClassLessonId>(link.classLessonId)
  }

  /**
   * 수업 폴더의 서버 수업을 기록한다.
   * @param lessonId - 수업 폴더.
   * @param classLessonId - 서버 수업.
   */
  async write(lessonId: LessonId, classLessonId: ClassLessonId): Promise<void> {
    await this.links.write(lessonId, { format: DEPLOY_LINK_FORMAT, lessonId, classLessonId })
  }

  /**
   * 기록 전부.
   * @returns 서버 수업 id → 수업 폴더.
   */
  async all(): Promise<ReadonlyMap<ClassLessonId, LessonId>> {
    const links = await this.links.list()
    return new Map(links.map(link => [brandString<ClassLessonId>(link.classLessonId), brandString<LessonId>(link.lessonId)]))
  }
}

/** 받은 배포 ↔ 학생 수업 폴더 기록. */
export class DeploymentLinks {
  private readonly links: JsonLinks<z.infer<typeof deploymentLink>>

  /** @param dir - 기록 폴더(`<학생 루트>/.class-deployments`). */
  constructor(dir: string) {
    this.links = new JsonLinks(dir, deploymentLink)
  }

  /**
   * 기록을 쓴다.
   * @param deploymentId - 받은 배포.
   * @param folder - 학생 수업 폴더.
   */
  async write(deploymentId: DeploymentId, folder: LessonId): Promise<void> {
    await this.links.write(deploymentId, { format: DEPLOY_LINK_FORMAT, deploymentId, folder })
  }

  /**
   * 기록 전부.
   * @returns 배포 → 학생 수업 폴더.
   */
  async all(): Promise<ReadonlyMap<DeploymentId, LessonId>> {
    const links = await this.links.list()
    return new Map(links.map(link => [brandString<DeploymentId>(link.deploymentId), brandString<LessonId>(link.folder)]))
  }
}
