/**
 * macOS 메뉴의 role 항목 한국어 이름. Electron은 role 항목에 영어 기본 이름(Edit, Undo, Window…)을 붙이고
 * macOS는 그 이름을 번역하지 않는다(시스템이 더하는 '받아쓰기 시작…' 같은 항목만 한국어로 뜬다).
 * 이름은 macOS 한국어판 표준 메뉴 이름을 따랐다. 한국어가 아닌 언어는 upstream 그대로 둔다.
 */

import type { MenuItemConstructorOptions } from 'electron'

type Role = NonNullable<MenuItemConstructorOptions['role']>

/** 한국어 role 이름. */
export const MORAN_KO_ROLE_LABELS: Readonly<Partial<Record<Role, string>>> = {
  editMenu: '편집',
  windowMenu: '윈도우',
  undo: '실행 취소',
  redo: '실행 복귀',
  cut: '오려두기',
  copy: '복사하기',
  paste: '붙여넣기',
  pasteAndMatchStyle: '붙여넣고 스타일 일치시키기',
  delete: '삭제',
  selectAll: '모두 선택',
  showSubstitutions: '대치 보기',
  toggleSmartQuotes: '스마트 인용',
  toggleSmartDashes: '스마트 대시',
  toggleTextReplacement: '텍스트 대치',
  startSpeaking: '말하기 시작',
  stopSpeaking: '말하기 중단',
  minimize: '최소화',
  zoom: '확대/축소',
  front: '모두 앞으로 가져오기',
}

/** Electron이 macOS `windowMenu`에 채우는 기본 항목(이름을 붙이려고 같은 순서로 적는다). */
const WINDOW_MENU_ITEMS: readonly MenuItemConstructorOptions[] = [
  { role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' },
]

/**
 * 메뉴 틀의 role 항목에 그 언어의 이름을 붙인다. 이미 이름이 있는 항목은 그대로 둔다.
 * @param items - 메뉴 틀.
 * @param locale - 셸 언어 id. `ko`가 아니면 틀을 그대로 돌려준다.
 * @returns 이름을 붙인 새 메뉴 틀.
 */
export function moranLabelRoles(items: readonly MenuItemConstructorOptions[], locale: string): MenuItemConstructorOptions[] {
  if (locale !== 'ko') return [...items]
  return items.map((item) => {
    const label = item.role === undefined ? undefined : MORAN_KO_ROLE_LABELS[item.role]
    const submenu = Array.isArray(item.submenu) ? item.submenu
      : item.role === 'windowMenu' && item.submenu === undefined ? WINDOW_MENU_ITEMS : undefined
    return {
      ...item,
      ...(item.label === undefined && label !== undefined ? { label } : {}),
      ...(submenu === undefined ? {} : { submenu: moranLabelRoles(submenu, locale) }),
    }
  })
}
