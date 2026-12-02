/** 수업 폴더 감시의 드문 경로: 파일 이름을 모르는 알림, 감시 중 다른 오류. 실제 감시는 `authoring.spec.ts`가 본다. */

import { describe, expect, it, vi } from 'vitest'

const events = vi.hoisted(() => ({ script: [] as (() => Promise<{ filename: string | null }>)[] }))

vi.mock('node:fs/promises', async original => ({
  ...await original<typeof import('node:fs/promises')>(),
  watch: () => {
    const queue = [...events.script]
    return {
      [Symbol.asyncIterator]: () => ({
        next: async () => {
          const step = queue.shift()
          return step === undefined ? { done: true, value: undefined } : { done: false, value: await step() }
        },
      }),
    }
  },
}))

const { watchLesson } = await import('../src/authoring/watch.ts')

async function collect(): Promise<unknown[]> {
  const frames: unknown[] = []
  for await (const frame of watchLesson('/root', 'lesson', new AbortController().signal)) frames.push(frame)
  return frames
}

describe('수업 폴더 감시(흉내 낸 감시)', () => {
  it('파일 이름이 없는 알림도 변경으로 알리고 Windows 구분자를 바꾼다', async () => {
    events.script = [async () => ({ filename: null }), async () => ({ filename: 'activities\\01-a.md' })]
    expect(await collect()).toEqual([{ kind: 'ready' }, { kind: 'changed', file: null }, { kind: 'changed', file: 'activities/01-a.md' }])
  })

  it('감시 중 다른 오류는 그대로 던진다', async () => {
    events.script = [async () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }) }]
    await expect(collect()).rejects.toThrow('denied')
  })
})
