/**
 * 실제 Loader 조립: cordis.yml 행 `moran-literacy` + `moran-literacy-classroom`으로 올린 moran.school 제공자가 Remote
 * `literacyClassroom`에 보인다. 로그인 없이 연 실행(계정 서비스 없음)에서는 조용히 빠지지 않고 '로그인 필요'로 답한다.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Include from '@deepseek-ai/cordis-plugin-include'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

let ctx: Context | undefined
let root: string | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  ctx = undefined
  root = undefined
})

it('loads from cordis.yml and answers signed-out without a MoRan account', async () => {
  const dir = root = await mkdtemp(join(tmpdir(), 'literacy-moran-school-composition-'))
  await writeFile(join(dir, 'package.json'), JSON.stringify({ type: 'module' }))
  const configPath = join(dir, 'cordis.yml')
  await writeFile(configPath, [
    '- id: moran-literacy',
    `  name: '${pathToFileURL(resolve(import.meta.dirname, '../../literacy/src/index.ts')).href}'`,
    '  config:',
    `    moranHome: '${dir}'`,
    '- id: moran-literacy-classroom',
    `  name: '${pathToFileURL(resolve(import.meta.dirname, '../src/index.ts')).href}'`,
    '  config:',
    "    origin: 'http://localhost:3000'",
  ].join('\n') + '\n')
  const context = ctx = new Context()
  context.baseUrl = pathToFileURL(dir).href + '/'
  await context.plugin(Loader)
  context.loader.builtins.include = Include
  context.loader.internal = undefined
  await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await context.loader.await()
  for (const entry of context.loader.entries()) await entry.fiber?.await()

  const remote = context.get('literacyClassroomRemote')!
  expect(await remote.status()).toEqual({ kind: 'signed-out', provider: 'moran-school' })
  expect(remoteErrorOf(await remote.inbox().catch((error: unknown) => error))).toMatchObject({ code: 'literacy/classroom', details: { code: 'signed_out' } })
  const entry = [...context.loader.entries()].find(item => item.id.endsWith('moran-literacy-classroom'))!
  await entry.update({ disabled: true })
  expect(await remote.status()).toEqual({ kind: 'unavailable' })
})
