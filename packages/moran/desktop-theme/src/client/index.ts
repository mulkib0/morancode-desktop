/**
 * MoRan 테마: KoPub 글꼴과 Fredoka Light face, 한국어 어절 줄바꿈 규칙(`korean-wrap.ts`), 공식 패키지 이름 가리기(`package-ids.ts`)를 싣고
 * `ctx.theme.overrideTokens`로 색·상태색·사이드바 면·모서리·
 * 글꼴·굵기 토큰을 덮는다. 밝은 값은 `palette.ts`(확정), 어두운 값은 `palette-dark.ts`(제안)이고,
 * 토큰 짝은 `tokens.ts`가 정한다.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the theme service merge (ctx.theme).
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import fontFaceCss from 'moran:kopub-font-face'
import { LIGHT } from './palette.ts'
import { DARK } from './palette-dark.ts'
import { KOREAN_WORD_WRAP_CSS } from './korean-wrap.ts'
import { PACKAGE_ID_CSS } from './package-ids.ts'
import { buildOverrides } from './tokens.ts'

/** Override layer source; names the layer for inspection. */
const SOURCE = '@morancode/desktop-theme'

/** Required service: the theme runtime. */
export const inject = ['theme']

/**
 * Install the font face stylesheet and the token override layer.
 * @param ctx - Client root context; both effects are released with its fiber.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-plugin-css', `${SOURCE}/kopub-font-face`)
    style.textContent = fontFaceCss + KOREAN_WORD_WRAP_CSS + PACKAGE_ID_CSS
    document.head.append(style)
    return () => { style.remove() }
  }, 'moran-theme: KoPub and Fredoka font faces, Korean word wrap, hidden official package ids')
  ctx.effect(() => ctx.theme.overrideTokens(SOURCE, buildOverrides(LIGHT, DARK)), 'moran-theme: token overrides')
}
