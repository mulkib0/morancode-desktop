/** morancode 명령: 플러그인 관리만 받고, 앱과 같은 홈을 쓰며, 안내에 원본 이름이 없다. 파일은 임시 폴더에만 쓴다. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import * as packaged from '../scripts/moran-app.mjs'
import { MORAN_CLI_HELP, parseMoranCliArgs } from '../src/moran/cli-args.ts'
import { resolveMoranCliHome, runMoranCli } from '../src/moran/cli.ts'
import { MORAN_COMMAND_NAME } from '../src/moran/command-name.ts'
import { MORAN_NAME_ENVIRONMENT, MORAN_PRODUCT_NAME, MORAN_SHORT_NAME } from '../src/moran/product-names.ts'

const UPSTREAM = /dsh|deepseek|harness/iu

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function moranHome(start?: 'account' | 'local'): string {
  const root = mkdtempSync(join(tmpdir(), 'moran-cli-'))
  roots.push(root)
  if (start === 'account') {
    writeFileSync(join(root, 'credentials.json'), JSON.stringify({
      version: 1, token: 'mrn_fixture', publicUrl: 'https://www.moran.school', username: 'teacher1', role: 'teacher', savedAt: '2026-12-01T00:00:00.000Z',
    }))
  }
  if (start === 'local') writeFileSync(join(root, 'desktop-local-start.json'), JSON.stringify({ version: 1 }))
  return root
}

async function run(argv: string[], env: NodeJS.ProcessEnv = {}, failure?: Error) {
  let stdout = ''
  let stderr = ''
  const forwarded: (readonly string[])[] = []
  const code = await runMoranCli({
    argv, version: packaged.MORAN_APP_VERSION, env,
    stdout: (text) => { stdout += text }, stderr: (text) => { stderr += text },
    runPlugin: (args) => { forwarded.push(args); return failure === undefined ? Promise.resolve() : Promise.reject(failure) },
  })
  return { code, stdout, stderr, forwarded, env }
}

describe('받는 인자', () => {
  it.each([['-h'], ['--help'], ['plugin', '--help'], ['plugin', '-h'], ['plugin', '--profile', 'desktop', '--help']])('%s 도움말', async (...argv) => {
    const result = await run(argv)
    expect(result).toMatchObject({ code: 0, stdout: MORAN_CLI_HELP, stderr: '', forwarded: [] })
    expect(result.stdout).not.toMatch(UPSTREAM)
    expect(result.stdout).toContain('morancode plugin')
  })

  it.each(['-V', '--version'])('%s는 앱 버전을 찍는다', async (flag) => {
    const result = await run([flag])
    expect(result).toMatchObject({ code: 0, stdout: `${packaged.MORAN_APP_VERSION}\n`, forwarded: [] })
    expect(result.stdout).toMatch(/^1\.0\.\d+\n$/u)
  })

  it.each([
    [['plugin', 'list'], ['list']],
    [['plugin', 'add', 'is-odd', '--ignore-scripts'], ['add', 'is-odd', '--ignore-scripts']],
    [['plugin', '--profile', 'desktop', 'list'], ['list']],
    [['plugin', '--profile=Desktop', 'remove', 'x'], ['remove', 'x']],
    [['plugin', 'list', '--profile', 'desktop'], ['list']],
  ])('%j를 desktop 프로필로 넘긴다', async (argv, args) => {
    const result = await run(argv, { MORAN_HOME: moranHome('local') })
    expect(result.code).toBe(0)
    expect(result.forwarded).toEqual([['plugin', '--profile', 'desktop', ...args]])
  })
})

describe('플러그인 명령 오류', () => {
  it.each(['설치 실패', 'morancode: 설치 실패'])('%j는 스택 없이 한 줄로 알리고 1로 끝낸다', async (message) => {
    const result = await run(['plugin', 'add', 'x'], { MORAN_HOME: moranHome('local') }, new Error(message))
    expect(result).toMatchObject({ code: 1, stdout: '', stderr: 'morancode: 설치 실패\n' })
  })
})

describe('막는 인자', () => {
  it.each([
    [[]], [['web']], [['headless', 'task']], [['acp']], [['sdk']], [['desktop']], [['할 일을 적은 글']], [['--profile', 'web']],
    [['web', '--help']], [['--dump-config']], [['--patch', 'x.yml', 'web']],
    [['plugin']], [['plugin', '--profile', 'desktop']], [['plugin', '--profile', 'web', 'list']], [['plugin', '--profile=tui', 'list']],
    [['plugin', 'list', '--profile', 'web']], [['plugin', 'list', '--profile']],
  ])('%j는 실행하지 않고 안내한다', async (argv) => {
    const result = await run(argv, { MORAN_HOME: moranHome('account') })
    expect(result.code).toBe(2)
    expect(result.forwarded).toEqual([])
    expect(result.stdout).toBe('')
    expect(result.stderr).toMatch(/^morancode: .*요/u)
    expect(result.stderr).not.toMatch(UPSTREAM)
    expect(result.env.DSH_HOME).toBeUndefined()
  })
})

describe('홈', () => {
  it('계정이 있으면 계정 홈을 쓰고 바깥에서 준 DSH_HOME을 덮는다', async () => {
    const home = moranHome('account')
    const result = await run(['plugin', 'list'], { MORAN_HOME: home, DSH_HOME: '/somewhere' })
    expect(result.env).toEqual({ MORAN_HOME: home, DSH_HOME: join(home, 'accounts', '2db83f35035d5d03', 'desktop'), ...MORAN_NAME_ENVIRONMENT })
  })

  it('로그인 없이 시작했으면 로컬 홈을 쓴다', () => {
    const home = moranHome('local')
    expect(resolveMoranCliHome({ MORAN_HOME: home })).toBe(join(home, 'local', 'desktop'))
  })

  it('아직 옮기지 못한 옛 홈만 있으면 앱과 같이 옛 홈을 쓴다', () => {
    const home = moranHome('local')
    mkdirSync(join(home, 'local', 'dsh'), { recursive: true })
    expect(resolveMoranCliHome({ MORAN_HOME: home })).toBe(join(home, 'local', 'dsh'))
  })

  it('앱에 로그인하지 않았으면 안내하고 끝낸다', async () => {
    const result = await run(['plugin', 'list'], { MORAN_HOME: moranHome() })
    expect(result).toMatchObject({ code: 1, forwarded: [] })
    expect(result.stderr).toBe('morancode: 먼저 MoRanCode 앱에서 로그인해 주세요.\n')
  })
})

describe('이름', () => {
  it('셸의 이름이 패키징 스크립트와 같다', () => {
    expect(MORAN_PRODUCT_NAME).toBe(packaged.MORAN_PRODUCT_NAME)
    expect(MORAN_SHORT_NAME).toBe(packaged.MORAN_CLIENT_TITLE)
    expect(MORAN_NAME_ENVIRONMENT).toEqual({ DSH_COMMAND_NAME: MORAN_COMMAND_NAME, DSH_PRODUCT_NAME: packaged.MORAN_PRODUCT_NAME })
  })

  it('plugin 인자를 읽는 함수도 원본 이름을 내지 않는다', () => {
    for (const argv of [['web'], ['plugin'], ['plugin', '--profile', 'web']]) {
      const parsed = parseMoranCliArgs(argv)
      if (parsed.kind !== 'reject') throw new Error('expected a rejection')
      expect(parsed.lines.join('\n')).not.toMatch(UPSTREAM)
    }
  })
})
