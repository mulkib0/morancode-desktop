import { describe, expect, it } from 'vitest'
import { en, ko, zh, ja, resolveDesktopLocale, resolveDesktopStartupLocale } from '../src/locale.ts'
import { readInstallerLocales } from '../scripts/installer-locales.mjs'

/** Named placeholders of one message, sorted. */
const placeholders = (text: string): string[] => (text.match(/\{\w+\}/gu) ?? []).sort()

describe('MoRan Korean shell dictionary', () => {
  it('ships every English key with the same placeholders', () => {
    expect(Object.keys(ko)).toEqual(Object.keys(en))
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(ko[key]), key).toEqual(placeholders(en[key]))
      expect(ko[key], key).not.toMatch(/DeepSeek|Harness|\bDSH\b/u)
    }
  })

  it('starts in Korean unless a supported language was chosen', () => {
    expect(resolveDesktopStartupLocale(null, ['en-US', 'ja-JP']).id).toBe('ko')
    expect(resolveDesktopStartupLocale(null, []).id).toBe('ko')
    expect(resolveDesktopStartupLocale('it', ['en-US']).id).toBe('ko')
    expect(resolveDesktopStartupLocale('ko', ['en-US']).id).toBe('ko')
    expect(resolveDesktopStartupLocale('en', ['ko-KR']).id).toBe('en')
    expect(resolveDesktopLocale('ko-KR').id).toBe('ko')
    expect(resolveDesktopLocale('it-IT').id).toBe('ko')
  })

  it('uses the Korean canonical copy', () => {
    const { messages } = resolveDesktopLocale('ko')
    expect(messages.quitApplication).toBe('MoRanCode 종료')
    expect(messages.aboutMenu).toBe('MoRanCode Desktop 정보')
    expect(messages.startupFailed).toBe('MoRanCode를 시작할 수 없어요')
  })

  it('swaps the product name in every shipped dictionary and names the installed command morancode', () => {
    for (const id of ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt', 'ko']) {
      for (const [key, text] of Object.entries(resolveDesktopLocale(id).messages)) {
        expect(text, `${id}.${key}`).not.toMatch(/DeepSeek Harness|\bDSH\b/u)
        // 시작 실패 대화(fatal-recovery.ts의 제목·본문).
        if (key === 'startupFailed' || key === 'startupAddressInUse') expect(text, `${id}.${key}`).not.toMatch(/\bdsh\b/iu)
      }
    }
    const english = resolveDesktopLocale('en').messages
    expect(english.quitApplication).toBe('Quit MoRanCode')
    expect(english.aboutMenu).toBe('About MoRanCode Desktop')
    // 사전 본문은 그대로이고, 명령 관리 문구만 설치되는 명령 이름으로 보인다(tests/moran-command.spec.ts).
    expect(en.cliCommandMenu).toBe('Manage dsh Command…')
    expect(english.cliCommandMenu).toBe('Manage morancode Command…')
    expect(resolveDesktopLocale('zh').messages.quitApplication).toBe(zh.quitApplication.replace('DeepSeek Harness', 'MoRanCode'))
    expect(resolveDesktopLocale('ja').messages.aboutProduct).toBe('MoRanCode Desktop')
    expect(ja.aboutProduct).toBe('DeepSeek Harness')
  })
})

describe('MoRan Korean installer', () => {
  it('ships Korean installer copy with English keys and placeholders', () => {
    const korean = readInstallerLocales().find(locale => locale.id === 'ko_KR')
    expect(korean?.nsisLanguage).toBe('KOREAN')
    expect(korean?.strings.INSTALLER_INSTALL).toBe('지금 설치')
    for (const text of Object.values(korean?.strings ?? {})) expect(text).not.toMatch(/DeepSeek|Harness/u)
  })
})
