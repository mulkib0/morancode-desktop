/** MoRanCode 부팅 화면 주입 줄: Host 등록과 줄이 그리는 조건. */
import { Context } from '@deepseek-ai/cordis'
import type { IndexInjection, WebServer } from '@deepseek-ai/dsh-host-webserver'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { BOOT_COPY_SCRIPT, BOOT_MARK_CSS, BOOT_MARK_INJECTIONS } from '../src/boot-mark.ts'
import { MARK_STROKE } from '../src/client/logo-paths.ts'
import { MARK_DRAWING_CSS } from '../src/client/mark-drawing.ts'
import * as HostPlugin from '../src/index.ts'

/** 줄을 받는 index 렌더의 Peer. 이 listener는 읽지 않는다. */
const PAGE_PEER = { principal: { kind: 'owner' } } as Parameters<WebServer['renderIndex']>[1]

/** index 렌더처럼 주입 표를 모은다. */
function collect(ctx: Context): IndexInjection[] {
  const table: IndexInjection[] = []
  ctx.emit('webserver/index-inject', table, PAGE_PEER)
  return table
}

describe('부팅 화면 Host 줄', () => {
  it('index 렌더마다 앞쪽에 style·오버레이·문구 줄을 넣고, 플러그인이 풀리면 빠진다', async () => {
    const ctx = new Context()
    ctx.on('webserver/index-inject', (table) => { table.push({ kind: 'script-src', placement: 'body', src: '/later.js' }) })
    const fiber = ctx.plugin(HostPlugin)
    await fiber
    expect(collect(ctx).map(row => row.kind)).toEqual(['style', 'html', 'script', 'script-src'])
    await fiber.dispose()
    expect(collect(ctx).map(row => row.kind)).toEqual(['script-src'])
  })

  it('오버레이는 대화 진행 표시와 같은 그리기로 로고 길을 그리고 보조 기술에서 숨는다', () => {
    const html = BOOT_MARK_INJECTIONS.find(row => row.kind === 'html')
    if (html?.kind !== 'html') throw new Error('expected an html row')
    expect(html.placement).toBe('body')
    expect(html.html).toMatch(/^<div class="moran-boot" aria-hidden="true"><svg /)
    expect(html.html).toContain(`d="${MARK_STROKE}"`)
    expect(html.html.match(/<circle class="moran-mark-dot"/g)).toHaveLength(5)
    expect(BOOT_MARK_CSS.startsWith(MARK_DRAWING_CSS)).toBe(true)
  })

  it('오버레이는 #root가 비었거나 부팅 화면이 진행 중일 때만 보이고, 실패는 스피너가 빠진 카드로 안다', () => {
    expect(BOOT_MARK_CSS).toContain('.moran-boot{position:fixed;inset:0;z-index:1;display:none;')
    expect(BOOT_MARK_CSS).toContain('body:has(#root:empty) .moran-boot,body:has([data-dsh-boot-spinner]) .moran-boot{display:grid}')
    expect(BOOT_MARK_CSS).toContain('html body [data-dsh-boot]:not(:has([data-dsh-boot-spinner])) > div > div:last-child{')
    expect(BOOT_MARK_CSS).toContain('html body[data-ds-dark-theme] [data-dsh-boot]:not(:has([data-dsh-boot-spinner])) > div > div:last-child{background-image:url("data:image/svg+xml,')
  })

  it('문구는 저장된 언어가 한국어이거나 없으면 ko, 다른 언어면 en이다', async () => {
    /** 문구 줄을 빈 전역에서 돌리고, 다리의 답까지 받은 뒤 고른 실패 제목을 읽는다. */
    const pick = async (preference: string | null | undefined): Promise<string | undefined> => {
      const page: { __DSH_BOOT_COPY__?: { failed: string }; __DSH_LOCALE__?: { read(): Promise<unknown> } } = {}
      if (preference !== undefined) page.__DSH_LOCALE__ = { read: () => Promise.resolve({ languages: ['ko'], preference }) }
      runInNewContext(BOOT_COPY_SCRIPT, page)
      await new Promise(resolve => setTimeout(resolve, 0))
      return page.__DSH_BOOT_COPY__?.failed
    }
    expect(await pick(undefined)).toBe('일부 기능을 불러오지 못했어요')
    expect(await pick(null)).toBe('일부 기능을 불러오지 못했어요')
    expect(await pick('ko-KR')).toBe('일부 기능을 불러오지 못했어요')
    expect(await pick('en')).toBe('Some features failed to load')
    expect(await pick('zh')).toBe('Some features failed to load')
  })

  it('이미 그려진 부팅 카드의 진행 글도 고른 문구로 바꾼다', () => {
    const hint = { textContent: 'Loading plugins…' }
    const document = { querySelector: (selector: string) => selector === '[data-dsh-boot-spinner] + div' ? hint : null }
    runInNewContext(BOOT_COPY_SCRIPT, { document })
    expect(hint.textContent).toBe('MoRanCode 준비 중')
  })
})
