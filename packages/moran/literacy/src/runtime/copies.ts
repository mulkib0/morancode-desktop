/**
 * 수업 사본 정리 규칙. 사본(`.copies/<수업>/<버전>` · `.test-copies/<수업>/<digest>`)마다 묶인 대화를 수업 폴더의
 * `.sessions.json`에 적고, 같은 수업의 대화를 새로 열 때 아무 대화도 묶이지 않은 사본만 지운다.
 *
 * 지우지 않는 것: 대화가 하나라도 묶인 사본(시작한 대화는 끝날 때까지 그 버전이고, 대화는 지워지지 않고 보관만 되므로
 * 보관한 대화를 다시 열 때도 사본이 있어야 한다), 기록 파일이 생기기 전부터 있던 사본(어느 대화가 묶였는지 모르므로),
 * 지금 대화를 여는 중인 사본. 지우는 것은 대화를 묶기 전에 실패한 열기(학교 모델 목록 밖 등)가 남긴 사본이다.
 * @module @morancode/literacy/runtime/copies
 */

import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'

/** 수업 사본 폴더(`<사본 루트>/<수업>/`) 안의 대화 묶음 기록 파일. 이름이 `.`으로 시작해 사본 목록에 들지 않는다. */
export const COPY_SESSIONS_FILE = '.sessions.json'

/** 대화 묶음 기록. */
interface CopySessions {
  /** 대화 id → 묶인 사본 폴더 이름. */
  readonly sessions: Readonly<Record<string, string>>
  /** 기록 파일이 생길 때 이미 있던 사본 폴더 이름. 묶인 대화를 몰라 지우지 않는다. */
  readonly adopted: readonly string[]
}

const copySessionsSchema = z.object({
  sessions: z.record(z.string(), z.string()),
  adopted: z.array(z.string()),
})

/** 사본 열기 · 묶기 · 정리를 한 줄로 세운다. 런타임 하나가 하나를 가진다. */
export class CopyKeeper {
  /** 지키는 사본 폴더. 같은 폴더를 여러 대화가 함께 열면 그 수만큼 들어 있다. */
  private readonly held: string[] = []
  private queue: Promise<unknown> = Promise.resolve()

  /**
   * 대화를 묶기 전까지 사본을 정리에서 지킨다.
   * @param dir - 사본 폴더.
   * @returns 지킴을 푸는 함수. 여러 번 불러도 한 번만 푼다.
   */
  hold(dir: string): () => void {
    this.held.push(dir)
    let released = false
    return () => {
      if (released) return
      released = true
      this.held.splice(this.held.indexOf(dir), 1)
    }
  }

  /**
   * 대화를 사본에 묶어 적고, 같은 수업의 사본 중 묶인 대화가 없고 지키는 중도 아닌 것을 지운다.
   * @param dir - 대화가 묶인 사본 폴더.
   * @param sessionId - 대화 id.
   * @returns 지운 사본 폴더.
   * @throws 기록 파일을 읽거나 쓸 수 없을 때 파일 오류(부른 쪽이 경고로 남긴다).
   */
  bindAndSweep(dir: string, sessionId: string): Promise<readonly string[]> {
    const run = this.queue.then(async () => await this.sweep(dir, sessionId))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async sweep(dir: string, sessionId: string): Promise<readonly string[]> {
    const lessonDir = dirname(dir)
    const copies = (await readdir(lessonDir, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => entry.name)
    const indexPath = join(lessonDir, COPY_SESSIONS_FILE)
    const known = await readCopySessions(indexPath)
    const index: CopySessions = {
      sessions: { ...known?.sessions, [sessionId]: basename(dir) },
      adopted: known?.adopted ?? copies.filter(name => name !== basename(dir)),
    }
    await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`)
    const keep = new Set([...Object.values(index.sessions), ...index.adopted])
    const removed: string[] = []
    for (const name of copies) {
      const path = join(lessonDir, name)
      if (keep.has(name) || this.held.includes(path)) continue
      await rm(path, { recursive: true, force: true })
      removed.push(path)
    }
    return removed
  }
}

async function readCopySessions(path: string): Promise<CopySessions | undefined> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error: unknown) {
    // ENOENT: 이 수업에서 처음 정리한다. 그 밖의 읽기 오류는 지우기 전에 멈춘다.
    if ((error as { code?: unknown }).code === 'ENOENT') return undefined
    throw error
  }
  return copySessionsSchema.parse(JSON.parse(text))
}
