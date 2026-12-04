// @vitest-environment jsdom
/** 공식 패키지 이름 가리기가 기대는 upstream 속성과, 가리는 요소·남기는 요소. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PACKAGE_ID_CSS, PACKAGE_ID_SELECTORS } from '../src/client/package-ids.ts'

const CLIENT = join(import.meta.dirname, '../../../client')
const source = (file: string): string => readFileSync(join(CLIENT, file), 'utf8')

describe('upstream attributes', () => {
  it('are still written by the plugin screens', () => {
    const page = source('ui-plugin-manager/src/client/PluginManagerPage.tsx')
    for (const text of ['data-plugin-detail={pkg.name}', 'data-plugin-row-detail={key}', 'data-plugin-row={', '<code data-plugin-name>', 'data-plugin-source>']) {
      expect(page).toContain(text)
    }
    const inventory = source('ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.tsx')
    for (const text of ['data-plugin-module={moduleName}', '<span className={css.cardDescription} id={descriptionId}>', 'aria-describedby={description === undefined ? undefined : descriptionId}', '<code className={css.cardIdentity}', ' data-loader-entry>']) {
      expect(inventory).toContain(text)
    }
    // 카드 단추 안에서 id가 있는 것은 설명뿐이다.
    const button = inventory.slice(inventory.indexOf('className={css.cardContent}'), inventory.indexOf('</button>', inventory.indexOf('className={css.cardContent}')))
    expect(button.match(/\sid=/gu)).toHaveLength(1)
  })
})

describe('hidden elements', () => {
  afterEach(() => { document.body.replaceChildren() })

  /** 상세 화면 하나: 제목, 패키지 이름, 구성 요소 줄, 설치 출처. */
  const detail = (name: string): string => `<div data-plugin-detail="${name}">
    <h3>제목</h3><p><code data-plugin-name data-id="name">${name}</code></p>
    <ul><li data-plugin-row="a"><div><code data-id="row">a</code><code data-id="module">${name}/a</code></div></li></ul>
    <section data-plugin-source><dl><div data-id="spec"><dd><code>${name}@1</code></dd></div><div data-id="version"><dd>1</dd></div></dl></section>
  </div>
  <div data-plugin-row-detail="${name}#a"><p><code data-id="row-id">a</code></p><p data-id="row-module"><code>${name}/a</code></p></div>
  <ul><li data-plugin-module="${name}">
    <button aria-describedby="d"><span><strong data-id="title">제목</strong></span><span id="d" data-id="description">설명</span><span data-id="chip"><code>a</code></span></button>
    <code data-loader-entry data-id="entry">include:a</code><dl><div data-id="inventory"><dd>${name}</dd></div><div data-id="fact"><dd>x</dd></div></dl></li></ul>`

  const hidden = (): string[] => {
    const elements = PACKAGE_ID_SELECTORS.flatMap(selector => [...document.querySelectorAll<HTMLElement>(selector)])
    return [...new Set(elements.flatMap(el => [el, ...el.querySelectorAll<HTMLElement>('[data-id]')]).flatMap(el => el.dataset.id ?? []))].sort()
  }

  it('are the names, card description, and row ids of an official plugin', () => {
    document.body.innerHTML = detail('@deepseek-ai/dsh-subagent-codex')
    expect(hidden()).toEqual(['chip', 'description', 'entry', 'inventory', 'module', 'name', 'row-module', 'spec'])
  })

  it('include the whole card of the development-only row the layer disables', () => {
    document.body.innerHTML = '<li data-id="dev" data-plugin-module="@deepseek-ai/dsh-harness-dev-context"></li><li data-id="other" data-plugin-module="@deepseek-ai/dsh-persona"></li>'
    expect(hidden()).toEqual(['dev'])
  })

  it('beat the upstream rule that shows the description of an open card', () => {
    expect(source('ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab.module.css')).toContain(".card[data-open='true'] .cardDescription {")
    // upstream은 클래스·속성 셋, 이쪽은 속성 셋에 요소 둘이다.
    expect(PACKAGE_ID_CSS).toContain('[data-plugin-module^="@deepseek-ai/"] > button[aria-describedby] > span[id]{display:none}')
  })

  it('leave a plugin somebody else made as it is', () => {
    document.body.innerHTML = detail('@acme/dsh-tool')
    expect(hidden()).toEqual([])
  })
})
