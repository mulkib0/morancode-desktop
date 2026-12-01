/** The Desktop account bridge adapter: one read, a null fallback, and the avatar initial. */
import { describe, expect, it, vi } from 'vitest'
import { accountInitial, loadAccount, type MoranDesktopApi } from '../src/client/account.ts'

function api(account: MoranDesktopApi['account']): MoranDesktopApi {
  return { account, signOut: vi.fn(), switchAccount: vi.fn(), reauthenticate: vi.fn(), appVersion: vi.fn() }
}

describe('loadAccount', () => {
  it('publishes the account the bridge returns', async () => {
    const publish = vi.fn()
    loadAccount(api(async () => ({ name: '모란 선생님', role: 'teacher', username: 'moran', organization: null })), publish)
    await vi.waitFor(() => { expect(publish).toHaveBeenCalledWith(expect.objectContaining({ username: 'moran' })) })
  })

  it('publishes null when the main process refuses the caller', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const publish = vi.fn()
    loadAccount(api(async () => { throw new Error('untrusted sender') }), publish)
    await vi.waitFor(() => { expect(publish).toHaveBeenCalledWith(null) })
    expect(error).toHaveBeenCalledWith('moran-shell: account bridge failed', expect.any(Error))
    error.mockRestore()
  })
})

describe('accountInitial', () => {
  it('takes the first grapheme of the name, then of the user id', () => {
    expect(accountInitial({ name: '모란 선생님', role: 'teacher', username: 'moran', organization: null })).toBe('모')
    expect(accountInitial({ name: '  ', role: 'teacher', username: 'kim', organization: null })).toBe('k')
    expect(accountInitial({ name: null, role: 'student', username: '', organization: null })).toBe('')
  })
})
