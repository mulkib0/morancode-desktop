// @vitest-environment jsdom
/** 환영 창의 'API 키로 시작': 로그인 없이 여는 단추, 진행 상태, 저장 실패 알림. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Welcome } from '../src/client/WelcomePage.tsx'
import { resolveDesktopLocale } from '../src/locale.ts'
import { moranMessages } from '../src/moran/messages.ts'
import type { WelcomeApi, WelcomeLoginView } from '../src/welcome-api.ts'

afterEach(cleanup)

const signedOut: WelcomeLoginView = { status: 'signed-out', attempt: null }

function mount(language: 'ko' | 'en', skip: () => Promise<void>) {
  let publish: (state: WelcomeLoginView) => void = () => {}
  const startSignIn = vi.fn(() => Promise.resolve(signedOut))
  const api: WelcomeApi = {
    ...resolveDesktopLocale(language),
    moran: moranMessages(language).welcome,
    analyticsEnabled: () => Promise.resolve(false),
    takeNotice: () => Promise.resolve(undefined),
    startSignIn,
    cancelSignIn: vi.fn(() => Promise.resolve(signedOut)),
    copySignInLink: vi.fn(() => Promise.resolve()),
    saveApiKey: vi.fn(() => Promise.resolve({ ok: false as const })),
    skip,
    onAccountState: (listener) => { publish = listener; return () => {} },
  }
  render(<Welcome api={api} />)
  const visible = (id: string): boolean => document.getElementById(id)?.closest('[hidden]') === null
  return { api, startSignIn, visible, publish: (state: WelcomeLoginView) => { act(() => { publish(state) }) } }
}

describe('환영 창: 로그인 없이 시작하기', () => {
  it.each([
    ['ko', 'API 키로 시작', '설정의 모델 탭에서 API 키를 넣으세요.'],
    ['en', 'Start with an API key', 'Add your API key in the Models tab of Settings.'],
  ] as const)('%s: 로그인 단추 아래에 보조 단추와 도움말이 있다', (language, label, help) => {
    const view = mount(language, () => Promise.resolve())
    const buttons = [...document.querySelectorAll('#entry-actions button')].map(button => button.id)
    // 연수 코드로 시작은 API 목에 redeemTrainingCode가 없으면 그리지 않는다(moran-welcome-training.client.spec.tsx).
    expect(buttons).toEqual(['sign-in', 'start-local'])
    expect(document.getElementById('start-local')?.textContent).toBe(label)
    expect(document.getElementById('start-local')?.className).toContain('mr-secondary')
    expect(screen.getByText(help)).toBeTruthy()
    expect(view.visible('start-local')).toBe(true)
  })

  it('누르면 한 번만 부르고, 작업 창이 뜰 때까지 여는 중 상태를 보이며 취소 단추를 숨긴다', async () => {
    let finish: () => void = () => {}
    const skip = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const view = mount('ko', skip)
    fireEvent.click(document.getElementById('start-local')!)
    fireEvent.click(document.getElementById('start-local')!)
    expect(skip).toHaveBeenCalledOnce()
    expect(view.visible('start-local')).toBe(false)
    expect(document.getElementById('auth-status')?.textContent).toBe('MoRanCode를 여는 중이에요…')
    expect(document.getElementById('auth-cancel')?.hidden).toBe(true)
    expect(document.getElementById('auth-retry')?.hidden).toBe(true)
    // 그 사이 온 로그인 상태가 화면을 첫 화면으로 되돌리지 않는다.
    view.publish(signedOut)
    expect(view.visible('start-local')).toBe(false)
    await act(async () => { finish(); await Promise.resolve() })
    expect(document.getElementById('auth-status')?.textContent).toBe('MoRanCode를 여는 중이에요…')
  })

  it('표시를 저장하지 못하면 첫 화면으로 돌아와 알리고 다시 누를 수 있다', async () => {
    const skip = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('EACCES')).mockResolvedValue(undefined)
    const view = mount('ko', skip)
    await act(async () => { fireEvent.click(document.getElementById('start-local')!); await Promise.resolve() })
    expect(view.visible('start-local')).toBe(true)
    expect(screen.getByText('시작 설정을 저장하지 못했어요. 다시 시도하세요.')).toBeTruthy()
    await act(async () => { fireEvent.click(document.getElementById('start-local')!); await Promise.resolve() })
    expect(skip).toHaveBeenCalledTimes(2)
    expect(view.visible('start-local')).toBe(false)
  })

  it('로그인 단추는 그대로 기기 로그인을 시작한다', async () => {
    const view = mount('ko', () => Promise.resolve())
    await act(async () => { fireEvent.click(document.getElementById('sign-in')!); await Promise.resolve() })
    expect(view.startSignIn).toHaveBeenCalledOnce()
  })
})
