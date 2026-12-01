/** macOS 메뉴 role 항목의 한국어 이름: 한국어일 때만 붙이고, 이미 있는 이름과 다른 언어는 그대로 둔다. */
import { describe, expect, it } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'
import { moranLabelRoles } from '../src/moran/menu-labels.ts'

const template: MenuItemConstructorOptions[] = [
  { role: 'editMenu', submenu: [{ role: 'undo' }, { type: 'separator' }, { role: 'copy' }, { label: '대체', submenu: [{ role: 'toggleSmartQuotes' }] }] },
  { role: 'windowMenu' },
  { role: 'hide', label: 'MoRanCode 가리기' },
]

describe('moranLabelRoles', () => {
  it('labels Korean role items and fills the window menu items', () => {
    const [edit, windows, hide] = moranLabelRoles(template, 'ko')
    expect(edit?.label).toBe('편집')
    expect((edit?.submenu as MenuItemConstructorOptions[]).map(item => item.label)).toEqual(['실행 취소', undefined, '복사하기', '대체'])
    expect(((edit?.submenu as MenuItemConstructorOptions[])[3]?.submenu as MenuItemConstructorOptions[])[0]?.label).toBe('스마트 인용')
    expect(windows?.label).toBe('윈도우')
    expect((windows?.submenu as MenuItemConstructorOptions[]).map(item => item.role ?? item.type)).toEqual(['minimize', 'zoom', 'separator', 'front'])
    expect((windows?.submenu as MenuItemConstructorOptions[])[0]?.label).toBe('최소화')
    expect(hide?.label).toBe('MoRanCode 가리기')
  })

  it('keeps other languages as upstream builds them', () => {
    expect(moranLabelRoles(template, 'en')).toEqual(template)
    expect(moranLabelRoles(template, 'zh')[1]).toEqual({ role: 'windowMenu' })
  })
})
