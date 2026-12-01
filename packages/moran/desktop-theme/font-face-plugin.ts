/**
 * Build-time source of the MoRan `@font-face` stylesheet. Resolves the virtual
 * module `moran:kopub-font-face` to a default-exported CSS string with two faces,
 * each `src` a base64 data URI from the package's `fonts/`: KoPub Dotum Medium
 * (`KoPubWorldDotum-Medium.woff2`) and Fredoka Light (`Fredoka-Light.woff2`,
 * latin subset, OFL in `fonts/Fredoka-OFL.txt`).
 * Client plugin assets cannot carry fonts (the asset route serves images only),
 * so the face ships inside the bundle instead of as a file.
 *
 * KoPub은 Medium 한 벌뿐이다. face의 `font-weight`를 `100 900` 범위로 선언해 어떤 굵기를 요청해도
 * 이 한 벌이 그대로 쓰이게 하고(가짜 굵게를 만들 굵기 차이가 없다), `body`에
 * `font-synthesis-weight: none`을 더해 다른 글꼴로 넘어간 글자도 굵기를 합성하지 않게 한다.
 * Fredoka는 빈 대화 화면의 'MoRanCode Preview' 글자와 모델 선택기의 영문 모델 이름에 쓰며 `font-weight: 300` 한 벌이다.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { FONT_FAMILY, WORDMARK_FONT_FAMILY } from './src/client/font-family.ts'

/** Virtual module id imported by the client entry. */
export const FONT_FACE_MODULE = 'moran:kopub-font-face'

const RESOLVED = `\0${FONT_FACE_MODULE}`

/**
 * Create the rolldown plugin that emits the face stylesheet.
 * @param packageDir - the package directory holding `fonts/`.
 * @returns a rolldown plugin answering {@link FONT_FACE_MODULE}.
 */
export function kopubFontFacePlugin(packageDir: string) {
  const fontPath = join(packageDir, 'fonts', 'KoPubWorldDotum-Medium.woff2')
  const wordmarkPath = join(packageDir, 'fonts', 'Fredoka-Light.woff2')
  return {
    name: 'moran-kopub-font-face',
    resolveId(source: string) {
      return source === FONT_FACE_MODULE ? RESOLVED : null
    },
    async load(this: { addWatchFile(id: string): void }, id: string) {
      if (id !== RESOLVED) return null
      this.addWatchFile(fontPath)
      this.addWatchFile(wordmarkPath)
      const base64 = (await readFile(fontPath)).toString('base64')
      const wordmarkBase64 = (await readFile(wordmarkPath)).toString('base64')
      const css = `@font-face{font-family:'${FONT_FAMILY}';src:url(data:font/woff2;base64,${base64}) format('woff2');`
        + 'font-weight:100 900;font-style:normal;font-display:swap}'
        + `@font-face{font-family:'${WORDMARK_FONT_FAMILY}';src:url(data:font/woff2;base64,${wordmarkBase64}) format('woff2');`
        + 'font-weight:300;font-style:normal;font-display:swap}'
        + 'body{font-synthesis-weight:none}'
      return `export default ${JSON.stringify(css)};`
    },
  }
}
