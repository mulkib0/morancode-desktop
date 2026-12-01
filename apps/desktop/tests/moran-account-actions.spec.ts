/** 작업 창의 계정 동작: 다시 로그인(모델 호출 401 뒤)과 로그아웃의 자격 증명 처리. 파일은 임시 폴더에만 쓴다. */
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), removeHandler: vi.fn() } }))

const { runMoranSignOut } = await import('../src/moran/account-actions.ts')
const { moranMessages } = await import('../src/moran/messages.ts')
const { moranCredentialsPath, writeMoranCredentials } = await import('../src/moran/credentials.ts')

const roots: string[] = []
afterEach(() => {
  vi.unstubAllGlobals()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function setup(stored: string | undefined, response = 0) {
  const root = mkdtempSync(join(tmpdir(), 'moran-account-actions-'))
  roots.push(root)
  const path = moranCredentialsPath(join(root, 'moran-home'))
  if (stored !== undefined) {
    writeMoranCredentials({ token: 'mrn_fixture', publicUrl: 'http://127.0.0.1:9', username: stored, role: 'teacher' }, path)
  }
  const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
  vi.stubGlobal('fetch', fetchMock)
  const show = vi.fn(() => Promise.resolve({ response, checkboxChecked: false }))
  const restart = vi.fn()
  const options = {
    assertSender: () => undefined,
    show,
    messages: () => moranMessages('ko').shell,
    account: () => ({ name: null, role: 'teacher' as const, username: 'teacher1', organization: null }),
    restart,
    appVersion: '1.0.51',
    credentialsPath: () => path,
  }
  return { path, fetchMock, show, restart, options }
}

describe('다시 로그인', () => {
  it('확인하면 서버 토큰을 끊지 않고 로그인 정보를 지운 뒤 재시작한다', async () => {
    const { path, fetchMock, show, restart, options } = setup('teacher1')
    await expect(runMoranSignOut(options, 'reauthenticate')).resolves.toBe('restarting')
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning', buttons: ['다시 로그인', '취소'] }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(existsSync(path)).toBe(false)
    expect(restart).toHaveBeenCalledOnce()
  })

  it('취소하면 아무것도 지우지 않는다', async () => {
    const { path, restart, options } = setup('teacher1', 1)
    await expect(runMoranSignOut(options, 'reauthenticate')).resolves.toBe('cancelled')
    expect(existsSync(path)).toBe(true)
    expect(restart).not.toHaveBeenCalled()
  })

  it('그 사이 다른 계정으로 바뀐 로그인 정보는 지우지 않고 재시작만 한다', async () => {
    const { path, restart, options } = setup('teacher2')
    await expect(runMoranSignOut(options, 'reauthenticate')).resolves.toBe('restarting')
    expect(existsSync(path)).toBe(true)
    expect(restart).toHaveBeenCalledOnce()
  })

  it('로그인 정보가 이미 없으면 재시작만 한다', async () => {
    const { restart, options } = setup(undefined)
    await expect(runMoranSignOut(options, 'reauthenticate')).resolves.toBe('restarting')
    expect(restart).toHaveBeenCalledOnce()
  })
})

describe('로그아웃', () => {
  it('서버 토큰을 끊고 로그인 정보를 지운 뒤 재시작한다', async () => {
    const { path, fetchMock, restart, options } = setup('teacher1')
    await expect(runMoranSignOut(options, 'sign-out')).resolves.toBe('restarting')
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:9/api/cli/tokens/self', expect.objectContaining({ method: 'DELETE' }))
    expect(existsSync(path)).toBe(false)
    expect(restart).toHaveBeenCalledOnce()
  })
})
