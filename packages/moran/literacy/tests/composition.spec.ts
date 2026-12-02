/** 실제 Loader 조립: cordis.yml 행 `moran-literacy`로 올린 서비스가 설정한 루트의 수업과 역할을 읽고, 행을 내리면 사라진다. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Include from '@deepseek-ai/cordis-plugin-include'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { afterEach, expect, it, vi } from 'vitest'
import { FIXTURE_ROOT, L1_ID, L2_ID, useCompositionBudget } from './support.ts'

useCompositionBudget()

// Keep workspace imports in Vitest's source graph even when the config has a package scope.
vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let ctx: Context | undefined
let root: string | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  ctx = undefined
  root = undefined
})

it('boots from a cordis.yml row with a role override and unloads with its row', async () => {
  root = await mkdtemp(join(tmpdir(), 'literacy-composition-'))
  await writeFile(join(root, 'package.json'), JSON.stringify({ type: 'module' }))
  await writeFile(join(root, 'credentials.json'), JSON.stringify({ version: 1, token: 't', publicUrl: 'https://www.moran.school', role: 'teacher' }))
  const plugin = pathToFileURL(resolve(import.meta.dirname, '../src/index.ts')).href
  const configPath = join(root, 'cordis.yml')
  await writeFile(configPath, [
    '- id: moran-literacy',
    `  name: '${plugin}'`,
    '  config:',
    `    moranHome: '${root}'`,
    `    lessonsRoot: '${FIXTURE_ROOT}'`,
    `    studentLessonsRoot: '${join(FIXTURE_ROOT, 'none')}'`,
    '    roleOverride: student',
  ].join('\n') + '\n')

  const context = ctx = new Context()
  context.baseUrl = pathToFileURL(root).href + '/'
  await context.plugin(Loader)
  context.loader.builtins.include = Include
  context.loader.internal = undefined
  await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await context.loader.await()
  for (const entry of context.loader.entries()) await entry.fiber?.await()

  const literacy = context.get('literacy')
  if (literacy === undefined) throw new Error('moran-literacy did not load')
  expect(await literacy.account()).toMatchObject({ role: 'student', roleSource: 'override' })
  expect(await literacy.listLessons()).toMatchObject({ role: 'student', lessons: [] })

  const entry = [...context.loader.entries()].find(item => item.id.endsWith('moran-literacy'))
  if (entry === undefined) throw new Error('no moran-literacy entry')
  await entry.update({ disabled: true })
  expect(context.get('literacy')).toBeUndefined()

  await entry.update({ disabled: false, config: { moranHome: root, lessonsRoot: FIXTURE_ROOT } })
  await entry.fiber?.await()
  const teacher = context.get('literacy')
  expect(await teacher?.account()).toMatchObject({ role: 'teacher', roleSource: 'account' })
  expect((await teacher?.listLessons())?.lessons.map(lesson => lesson.id)).toEqual([L1_ID, L2_ID])
})
