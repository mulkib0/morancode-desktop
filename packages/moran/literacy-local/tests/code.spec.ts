/** 수업 코드가 살아 있는 배포와 겹치면 다시 뽑는다. */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { resolveLocalClassroomSpec } from '../src/config.ts'
import { emptyLocalState, LocalStateFile } from '../src/state.ts'
import { LocalClassroomStore } from '../src/store.ts'
import { LESSON_FILES, lessonSummary } from './contract.ts'

const picks = vi.hoisted(() => [...Array.from({ length: 12 }, () => 0), ...Array.from({ length: 6 }, () => 1)])

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>()
  return { ...actual, randomInt: (max: number) => picks.shift() ?? actual.randomInt(max) }
})

it('draws again when the code is taken by a live deployment', async () => {
  const root = await mkdtemp(join(tmpdir(), 'literacy-code-'))
  try {
    const file = new LocalStateFile(root, 1000, () => emptyLocalState({ id: 'o', name: 'o' }, { id: 'c', name: 'c' }))
    const store = new LocalClassroomStore(file, resolveLocalClassroomSpec({ root }, {}))
    const teacher = { id: 't', name: 'T', username: 't', role: 'teacher' } as const
    const lesson = await store.createLesson(teacher, 'L')
    const version = await store.publishVersion(teacher, lesson.id, { changes: '', summary: lessonSummary('conversation'), files: [...LESSON_FILES] })
    const first = await store.deploy(teacher, { versionId: version.id, classroomIds: [], opensAt: null })
    const second = await store.deploy(teacher, { versionId: version.id, classroomIds: [], opensAt: null })
    expect([first.code, second.code]).toEqual(['AAA-AAA', 'BBB-BBB'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
