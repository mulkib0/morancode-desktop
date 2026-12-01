/**
 * `main.ts`의 MoRan 연결 줄이 남아 있는지 본다(upstream 태그로 rebase할 때 hunk가 빠지는 것을 잡는다).
 * `moran-excluded-tests.ts`로 건너뛴 upstream `main-startup` 테스트(메뉴·분석·계정 RPC·바탕색·업데이트)의 자리를 대신한다.
 * `main()`을 실제로 띄우는 시작 순서는 남은 `main-startup` 테스트가 가짜 교사 `MORAN_HOME`으로 `ensureMoranAccount`를 거쳐 본다.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

/** @returns `needle`이 처음 나오는 자리. 없으면 테스트를 실패시킨다. */
function at(needle: string): number {
  const index = main.indexOf(needle)
  expect(index, needle).toBeGreaterThanOrEqual(0)
  return index
}

describe('main.ts MoRan wiring', () => {
  it('Host보다 먼저 MoRan 계정을 정하고 main을 그 뒤에 부른다', () => {
    expect(main).toContain('const startDesktop = (): Promise<void> => ensureMoranAccount(currentDesktopLocale()).then(main)')
    expect(main).toMatch(/app\.whenReady\(\)\.then\(startDesktop\)/u)
    expect(main).not.toMatch(/app\.whenReady\(\)\.then\(main\)/u)
  })

  it('앱 메뉴: About 다음에 오픈소스 고지, 업데이트 확인은 새 버전 알림, dsh 명령 관리 항목 없음', () => {
    const about = at('messages.aboutMenu')
    const notices = at('shell.aboutNotices, click: openMoranNotices')
    const updates = at('checkUpdatesMenu, click: () => { void moranUpdateNotice.prompt() }')
    expect(about).toBeLessThan(notices)
    expect(notices).toBeLessThan(updates)
    expect(main).not.toContain('messages.cliCommandMenu')
  })

  it('제품 분석을 보내지 않는다', () => {
    expect(main).toMatch(/const track = <K extends keyof ProductEventMap>\([^)]*\): Promise<void> => Promise\.resolve\(\)/u)
  })

  it('밝은 화면 창 바탕은 배치 10번 회색 면이다', () => {
    expect(main).toContain("return nativeTheme.shouldUseDarkColors ? '#070809' : '#f3f4f6'")
  })

  it('DeepSeek 계정 감시와 API 키 온보딩을 쓰지 않는다', () => {
    expect(main).toContain('moranSkipAccountWatch')
    expect(main).not.toMatch(/['"]account\/watch['"]/u)
  })

  it('작업 창에 window.moran 계정 동작을 설치하고 외부 스킴은 morancode다', () => {
    expect(main).toContain('installMoranAccountActions({')
    expect(main).toContain('app.setAsDefaultProtocolClient(MORANCODE_SCHEME)')
    expect(main).not.toContain("setAsDefaultProtocolClient('dsh')")
  })
})
