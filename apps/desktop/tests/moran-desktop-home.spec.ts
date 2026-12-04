/** 데스크톱 홈의 자리와 옛 이름(dsh)에서 새 이름(desktop)으로 한 번 옮기기. 파일은 임시 폴더에만 쓴다. */
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { decideMoranStartup, type MoranActiveAccount } from '../src/moran/account.ts'
import {
  currentMoranDesktopHome, moranDesktopHomePaths, openMoranDesktopHome, type MoranHomeFileOperations,
} from '../src/moran/desktop-home.ts'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'moran-desktop-home-'))
  roots.push(root)
  return moranDesktopHomePaths(root, 'local')
}

function seed(home: string, text: string): void {
  mkdirSync(join(home, 'sessions'), { recursive: true })
  writeFileSync(join(home, 'sessions', 'a'), text)
}

const read = (home: string): string => readFileSync(join(home, 'sessions', 'a'), 'utf8')
const logger = () => ({ info: vi.fn<(line: string) => void>(), warn: vi.fn<(line: string, error: unknown) => void>() })

describe('홈 자리', () => {
  it('계정 모드는 CLI 계정 폴더 아래, 로컬 모드는 계정 폴더 밖의 desktop이다', () => {
    const decision = decideMoranStartup({
      version: 1, token: 'mrn_fixture', publicUrl: 'https://www.moran.school', username: 'teacher1', role: 'teacher', savedAt: '2026-12-01T00:00:00.000Z',
    })
    if (decision.kind !== 'ready') throw new Error('expected a ready teacher')
    expect(moranDesktopHomePaths('/m', decision.account)).toEqual({
      home: join('/m', 'accounts', '2db83f35035d5d03', 'desktop'), legacy: join('/m', 'accounts', '2db83f35035d5d03', 'dsh'),
    })
    expect(moranDesktopHomePaths('/m', 'local')).toEqual({ home: join('/m', 'local', 'desktop'), legacy: join('/m', 'local', 'dsh') })
  })

  it('모델 어댑터가 두 홈 이름에서 같은 계정 키를 읽는다', async () => {
    // 어댑터는 다른 패키지라 이름을 따로 적는다. 한쪽만 바뀌면 여기서 깨진다.
    const source = new URL('../../../packages/moran/desktop-models/src/credentials.ts', import.meta.url)
    const models = await import(source.href) as { accountKeyOfDesktopHome: (home: string | undefined) => string | undefined }
    const account = { publicUrl: 'https://www.moran.school', info: { username: 'teacher1' } } as MoranActiveAccount
    const { home, legacy } = moranDesktopHomePaths('/m', account)
    for (const path of [home, legacy]) expect(models.accountKeyOfDesktopHome(path)).toBe('2db83f35035d5d03')
  })
})

describe('옮기기', () => {
  it('옛 것만 있으면 옮기고 옛 이름은 새 폴더를 가리키는 바로가기로 남긴다', () => {
    const paths = fixture()
    const log = logger()
    seed(paths.legacy, 'old')
    expect(currentMoranDesktopHome(paths)).toBe(paths.legacy)
    expect(openMoranDesktopHome(paths, log)).toBe(paths.home)
    expect(lstatSync(paths.home).isDirectory()).toBe(true)
    expect(read(paths.home)).toBe('old')
    // 옛 대화에 적힌 절대 경로가 계속 열린다.
    expect(lstatSync(paths.legacy).isSymbolicLink()).toBe(true)
    expect(realpathSync(paths.legacy)).toBe(realpathSync(paths.home))
    if (process.platform !== 'win32') expect(readlinkSync(paths.legacy)).toBe('desktop')
    expect(read(paths.legacy)).toBe('old')
    expect(log.info).toHaveBeenCalledOnce()
    expect(log.warn).not.toHaveBeenCalled()
    // 다음 시작에는 바로가기를 옛 홈으로 보지 않는다.
    expect(openMoranDesktopHome(paths, log)).toBe(paths.home)
    expect(currentMoranDesktopHome(paths)).toBe(paths.home)
    expect(log.info).toHaveBeenCalledOnce()
  })

  it('새 것만 있으면 그대로 쓰고 바로가기를 만들지 않는다', () => {
    const paths = fixture()
    const log = logger()
    seed(paths.home, 'new')
    expect(openMoranDesktopHome(paths, log)).toBe(paths.home)
    expect(existsSync(paths.legacy)).toBe(false)
    expect(log.info).not.toHaveBeenCalled()
  })

  it('둘 다 있으면 새 것을 쓰고 옛 것은 건드리지 않는다', () => {
    const paths = fixture()
    seed(paths.home, 'new')
    seed(paths.legacy, 'old')
    expect(openMoranDesktopHome(paths, logger())).toBe(paths.home)
    expect(read(paths.home)).toBe('new')
    expect(read(paths.legacy)).toBe('old')
    expect(lstatSync(paths.legacy).isSymbolicLink()).toBe(false)
  })

  it('둘 다 없으면 새 이름을 돌려주고 아무것도 만들지 않는다', () => {
    const paths = fixture()
    expect(openMoranDesktopHome(paths, logger())).toBe(paths.home)
    expect(existsSync(paths.home)).toBe(false)
    expect(existsSync(paths.legacy)).toBe(false)
  })

  it('이름을 바꾸지 못하면 옛 홈을 그대로 쓰고 다음 시작 때 다시 해 본다', () => {
    const paths = fixture()
    const log = logger()
    seed(paths.legacy, 'old')
    const error = Object.assign(new Error('locked'), { code: 'EBUSY' })
    const locked: MoranHomeFileOperations = { rename: () => { throw error }, link: vi.fn() }
    expect(openMoranDesktopHome(paths, log, locked)).toBe(paths.legacy)
    expect(read(paths.legacy)).toBe('old')
    expect(existsSync(paths.home)).toBe(false)
    expect(locked.link).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(paths.legacy), error)
    expect(currentMoranDesktopHome(paths)).toBe(paths.legacy)
    expect(openMoranDesktopHome(paths, logger())).toBe(paths.home)
  })

  it('바로가기를 만들지 못하면 되돌리고 옛 홈을 쓴다', () => {
    const paths = fixture()
    const log = logger()
    seed(paths.legacy, 'old')
    const error = new Error('no links')
    const renamed: string[][] = []
    expect(openMoranDesktopHome(paths, log, {
      rename: (from, to) => { renamed.push([from, to]) },
      link: () => { throw error },
    })).toBe(paths.legacy)
    expect(renamed).toEqual([[paths.legacy, paths.home], [paths.home, paths.legacy]])
    expect(log.warn).toHaveBeenCalledWith(expect.any(String), error)
  })

  it('되돌리지도 못하면 데이터가 있는 새 홈을 쓴다', () => {
    const paths = fixture()
    const log = logger()
    seed(paths.legacy, 'old')
    let renames = 0
    expect(openMoranDesktopHome(paths, log, {
      rename: () => { if (++renames === 2) throw new Error('locked') },
      link: () => { throw new Error('no links') },
    })).toBe(paths.home)
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(paths.home), expect.any(AggregateError))
  })
})
