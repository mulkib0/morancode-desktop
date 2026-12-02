/** 상태 파일 잠금: 다른 실행이 잠금을 푼 사이에 잠금 시각을 읽으면 빈 잠금으로 보고 다시 잡는다. */

import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { emptyLocalState, LocalStateFile } from '../src/state.ts'

const stat = vi.hoisted(() => ({ fail: false }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    stat: async (...args: Parameters<typeof actual.stat>) => {
      if (stat.fail) {
        stat.fail = false
        await actual.rm(String(args[0]), { recursive: true, force: true })
        throw Object.assign(new Error('gone'), { code: 'ENOENT' })
      }
      return await actual.stat(...args)
    },
  }
})

it('treats a lock that vanishes between tries as free', async () => {
  const root = await mkdtemp(join(tmpdir(), 'literacy-lock-'))
  try {
    const file = new LocalStateFile(root, 2000, () => emptyLocalState({ id: 'o', name: 'o' }, { id: 'c', name: 'c' }))
    await mkdir(join(root, 'state.lock'))
    stat.fail = true
    expect(await file.transact(() => 'ok')).toBe('ok')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
