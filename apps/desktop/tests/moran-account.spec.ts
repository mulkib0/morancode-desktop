/** MoRan 자격 증명 파일, 홈·원점 해석, 계정 키, 시작 판정. 모든 파일은 임시 폴더에만 쓴다. */
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { decideMoranStartup, moranDshHome } from '../src/moran/account.ts'
import { getMoranPublicUrl, resolveMoranHome } from '../src/moran/config.ts'
import {
  clearMoranCredentials,
  moranCredentialsPath,
  readMoranCredentials,
  writeMoranCredentials,
  type MoranCredentials,
} from '../src/moran/credentials.ts'
import { moranAccountKey } from '../src/moran/device-flow.ts'

const roots: string[] = []
function tempHome(): string {
  const root = mkdtempSync(join(tmpdir(), 'moran-account-'))
  roots.push(root)
  return join(root, 'moran-home')
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

const teacher: MoranCredentials = {
  version: 1, token: 'mrn_fixture', publicUrl: 'https://www.moran.school', username: 'teacher1', role: 'teacher',
  name: '모란 선생님', organization: '모란중학교', savedAt: '2026-11-30T00:00:00.000Z',
}

describe('credentials.json', () => {
  it.skipIf(process.platform === 'win32')('creates the folder 0700 and the file 0600 in the CLI format', () => {
    const home = tempHome()
    const path = moranCredentialsPath(home)
    const written = writeMoranCredentials({ token: 'mrn_fixture', publicUrl: 'https://www.moran.school', username: 'teacher1', role: 'teacher' },
      path, new Date('2026-11-30T01:02:03.000Z'))
    expect(path).toBe(join(home, 'credentials.json'))
    expect(statSync(home).mode & 0o777).toBe(0o700)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(written).toEqual({ version: 1, token: 'mrn_fixture', publicUrl: 'https://www.moran.school', username: 'teacher1', role: 'teacher',
      savedAt: '2026-11-30T01:02:03.000Z' })
    expect(readFileSync(path, 'utf8')).toBe(`${JSON.stringify(written, null, 2)}\n`)
    expect(readMoranCredentials(path)).toEqual(written)
  })

  it.skipIf(process.platform === 'win32')('tightens an existing file to 0600', () => {
    const path = moranCredentialsPath(tempHome())
    writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school' }, path)
    chmodSync(path, 0o644)
    expect(statSync(path).mode & 0o777).toBe(0o644)
    writeMoranCredentials({ token: 'b', publicUrl: 'https://www.moran.school' }, path)
    expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it.skipIf(process.platform === 'win32')('leaves file modes to Windows', () => {
    const path = moranCredentialsPath(tempHome())
    writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school' }, path)
    chmodSync(path, 0o644)
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      writeMoranCredentials({ token: 'b', publicUrl: 'https://www.moran.school' }, path)
    } finally {
      if (platform !== undefined) Object.defineProperty(process, 'platform', platform)
    }
    expect(statSync(path).mode & 0o777).toBe(0o644)
  })

  it('reads a missing, broken or incomplete file as no sign-in', () => {
    const path = moranCredentialsPath(tempHome())
    expect(readMoranCredentials(path)).toBeUndefined()
    writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school' }, path)
    for (const body of ['not json', 'null', '"text"', '{"version":2,"token":"a","publicUrl":"x"}', '{"version":1,"token":"  ","publicUrl":"x"}', '{"version":1,"token":"a"}']) {
      writeFileSync(path, body)
      expect(readMoranCredentials(path)).toBeUndefined()
    }
  })

  it('keeps the desktop-only user id and classroom and drops malformed ones, still in version 1', () => {
    const path = moranCredentialsPath(tempHome())
    const written = writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school', username: 'student1', role: 'student',
      userId: 'u-1', classroom: { id: '42', name: '2학년 3반' } }, path, new Date('2026-12-01T00:00:00.000Z'))
    expect(written).toMatchObject({ version: 1, userId: 'u-1', classroom: { id: '42', name: '2학년 3반' } })
    expect(readMoranCredentials(path)).toEqual(written)
    const base = { version: 1, token: 'a', publicUrl: 'https://www.moran.school', savedAt: '2026-12-01T00:00:00.000Z' }
    for (const extra of [{ userId: '' }, { userId: 7 }, { classroom: '2학년 3반' }, { classroom: { name: '  ' } }, { classroom: null }]) {
      writeFileSync(path, JSON.stringify({ ...base, ...extra }))
      expect(readMoranCredentials(path)).toEqual(base)
    }
    writeFileSync(path, JSON.stringify({ ...base, classroom: { id: 9, name: ' 1반 ' } }))
    expect(readMoranCredentials(path)?.classroom).toEqual({ id: '9', name: '1반' })
    writeFileSync(path, JSON.stringify({ ...base, classroom: { id: Number.POSITIVE_INFINITY, name: '1반' } }).replace('null', '1e999'))
    expect(readMoranCredentials(path)?.classroom).toEqual({ name: '1반' })
    writeFileSync(path, JSON.stringify({ ...base, classroom: { id: '', name: '1반' } }))
    expect(readMoranCredentials(path)?.classroom).toEqual({ name: '1반' })
  })

  it('clears the file and tolerates a missing one', () => {
    const path = moranCredentialsPath(tempHome())
    writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school' }, path)
    clearMoranCredentials(path)
    expect(readMoranCredentials(path)).toBeUndefined()
    expect(() => { clearMoranCredentials(path) }).not.toThrow()
  })
})

describe('MoRan home and origin', () => {
  it('uses MORAN_HOME, then QWEN_HOME, then ~/.moran like the CLI', () => {
    expect(resolveMoranHome({ MORAN_HOME: '/srv/moran', QWEN_HOME: '/srv/qwen' }, '/Users/t')).toBe('/srv/moran')
    expect(resolveMoranHome({ QWEN_HOME: '/srv/qwen' }, '/Users/t')).toBe('/srv/qwen')
    expect(resolveMoranHome({}, '/Users/t')).toBe(join('/Users/t', '.moran'))
    expect(resolveMoranHome({ MORAN_HOME: '~/alt/home' }, '/Users/t')).toBe(join('/Users/t', 'alt', 'home'))
    expect(resolveMoranHome({ MORAN_HOME: 'relative' }, '/Users/t')).toBe(resolve('relative'))
  })

  it('accepts only an absolute http(s) MORAN_PUBLIC_URL and keeps its origin', () => {
    expect(getMoranPublicUrl({})).toBe('https://www.moran.school')
    expect(getMoranPublicUrl({ MORAN_PUBLIC_URL: 'http://127.0.0.1:5031/path' })).toBe('http://127.0.0.1:5031')
    expect(getMoranPublicUrl({ MORAN_PUBLIC_URL: 'ftp://example.test' })).toBe('https://www.moran.school')
    expect(getMoranPublicUrl({ MORAN_PUBLIC_URL: 'www.moran.school' })).toBe('https://www.moran.school')
  })
})

describe('account key', () => {
  // 기댓값은 morancode의 원본 moranAccountKey(packages/cli/src/moran/account-dir.ts)를 실행해 얻었다.
  it('matches the moran CLI value for the same origin and username', () => {
    expect(moranAccountKey('https://www.moran.school', 'student1')).toBe('64fbefbcc9b1ad26')
    expect(moranAccountKey('https://www.moran.school', 'teacher1')).toBe('2db83f35035d5d03')
    expect(moranAccountKey('http://127.0.0.1:5031', 'e2e_teacher1')).toBe('1cab8dff33f2bf2e')
  })

  it('keys by origin and username, not by token (original account-dir.test.ts)', () => {
    expect(moranAccountKey('https://www.moran.school', 'student2')).not.toBe(moranAccountKey('https://www.moran.school', 'student1'))
    expect(moranAccountKey('https://other.test', 'student1')).not.toBe(moranAccountKey('https://www.moran.school', 'student1'))
  })

  it('places the Harness home under the CLI account runtime folder', () => {
    const decision = decideMoranStartup(teacher)
    if (decision.kind !== 'ready') throw new Error('expected a ready teacher')
    expect(moranDshHome('/m', decision.account)).toBe(join('/m', 'accounts', '2db83f35035d5d03', 'dsh'))
  })
})

describe('startup decision', () => {
  it('opens the app for a stored teacher without reaching the network', () => {
    expect(decideMoranStartup(teacher)).toEqual({ kind: 'ready', account: { publicUrl: 'https://www.moran.school',
      info: { name: '모란 선생님', role: 'teacher', username: 'teacher1', organization: '모란중학교', classroom: null } } })
  })

  it('opens the app for a stored student with the classroom name', () => {
    expect(decideMoranStartup({ ...teacher, username: 'student1', role: 'student', classroom: { name: '2학년 3반' } })).toEqual({
      kind: 'ready', account: { publicUrl: 'https://www.moran.school',
        info: { name: '모란 선생님', role: 'student', username: 'student1', organization: '모란중학교', classroom: '2학년 3반' } } })
  })

  it('fills absent name and school with null', () => {
    const { name: _name, organization: _organization, ...bare } = teacher
    expect(decideMoranStartup(bare)).toMatchObject({ kind: 'ready', account: { info: { name: null, organization: null } } })
  })

  it('sends a missing file, a missing username, an old file without role and any other role to the welcome window', () => {
    const { role: _role, ...withoutRole } = teacher
    const { username: _username, ...withoutUsername } = teacher
    expect(decideMoranStartup(undefined)).toEqual({ kind: 'sign-in', reason: 'missing' })
    expect(decideMoranStartup(withoutUsername)).toEqual({ kind: 'sign-in', reason: 'no-username' })
    expect(decideMoranStartup({ ...teacher, username: '  ' })).toEqual({ kind: 'sign-in', reason: 'no-username' })
    expect(decideMoranStartup(withoutRole)).toEqual({ kind: 'sign-in', reason: 'no-role' })
    const path = moranCredentialsPath(tempHome())
    writeMoranCredentials({ token: 'a', publicUrl: 'https://www.moran.school', username: 'admin1' }, path)
    writeFileSync(path, readFileSync(path, 'utf8').replace('"username"', '"role": "admin", "username"'))
    expect(decideMoranStartup(readMoranCredentials(path))).toEqual({ kind: 'sign-in', reason: 'role-denied' })
  })
})
