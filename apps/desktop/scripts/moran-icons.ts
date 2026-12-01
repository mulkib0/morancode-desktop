/**
 * MoRanCode 로고로 앱 아이콘 한 벌을 만든다.
 *
 * 표시는 다섯 점을 M 꼴로 이은 선이다(moran 저장소 `MoranCodeLogo.tsx`, 리브랜딩 시트 `#mc-mark`의 32 격자).
 * 앱 아이콘은 둥근 사각 판(`#f9fafb`) 위에 로즈 선(`#b7465a`)을 얹고, 선 끝점은 판 한 변의 약 1/4 안쪽에 놓인다.
 * 락업(설치기)과 웹 favicon은 로고 그대로 로고 타일(`#f6f1f2`, 어두운 바탕 `#1c1c1c`·`#d85e73`)을 쓴다.
 *
 * 만드는 파일:
 * - `resources/icon-macos.svg|png` 1024²: Apple 격자(판 824, 둘레 100, 모서리 185)와 그림자.
 * - `resources/icon-windows.svg|png` 1024²: upstream 좌표(판 1024를 0.9375로 줄여 둘레 32)와 `tray-glyph` 묶음.
 * - `resources/icon.svg|png` 1104²: 그림자 띠 안의 네모 판. `apps/web/scripts/render-app-icons.ts`가 읽는 묶음 id를 둔다.
 * - `resources/icon-macos.icns`, `resources/icon-windows.ico`: 빌더가 쓰는 앱 아이콘. 32px 이하 칸은 채운 점 표시로 따로 그린다
 *   (`--bundle-icons`를 주면 이 둘만 다시 만든다).
 * - `resources/tray-windows.ico`: 트레이 전용으로 따로 그린다(판을 꽉 채우고 표시 1.10배, 24px 이하는 채운 점).
 *   upstream `render:tray-icon`은 판을 줄이고 표시를 1.2배 키워 작은 크기에서 점이 뭉개지므로 쓰지 않는다.
 * - `installer/assets/brand*.png`, `uninstaller-sidebar.png`: 락업과 제거기 옆 그림.
 * - `apps/web/public/favicon.svg`, `favicon-dark.svg`. 웹 설치 아이콘 PNG는 `icon.svg`를 쓴 뒤
 *   `apps/web/scripts/render-app-icons.ts`(upstream 렌더러)를 돌려 만든다.
 *
 * 다시 만들기: `apps/desktop`에서 `pnpm exec tsx scripts/moran-icons.ts`.
 */

import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { packIco, TRAY_ICON_PATHS, TRAY_ICON_SIZES } from './render-tray-icon.ts'

const DESKTOP = fileURLToPath(new URL('..', import.meta.url))
const RESOURCES = resolve(DESKTOP, 'resources')
const INSTALLER_ASSETS = resolve(DESKTOP, 'installer', 'assets')
const WEB = resolve(DESKTOP, '..', 'web')
const WEB_PUBLIC = resolve(WEB, 'public')

/** 색. 리브랜딩 시트의 로고 조각과 지시문의 판 색. */
export const MORAN_ICON_COLORS = {
  plate: '#f9fafb',
  rose: '#b7465a',
  logoTile: '#f6f1f2',
  darkTile: '#1c1c1c',
  darkRose: '#d85e73',
  ink: '#0f1115',
  inkOnDark: '#f9fafb',
  sidebar: '#e5e7eb',
  hairline: 'rgba(15,17,21,0.15)',
  tileLine: 'rgba(183,70,90,0.14)',
  darkTileLine: 'rgba(255,255,255,0.16)',
} as const

/** 표시의 32 격자. */
const GRID = 32

/**
 * 앱 아이콘에서 표시를 위로 옮기는 양(32 격자). 점 반지름까지 넣은 표시의 세로 범위가 7.65..26.95라
 * 판 가운데(16)보다 1.3 아래에 있다. 설치기 락업도 같이 올리고, favicon은 로고 원본 좌표를 그대로 둔다.
 */
const APP_ICON_LIFT = -1.3

/**
 * 32 격자의 선과 점(판 없음).
 * @param line - 선 색.
 * @param dot - 점 안쪽 색(판 색과 같게 둔다).
 * @returns SVG 조각.
 */
export function moranGlyph(line: string, dot: string): string {
  return `<path d="M7 24 L7 11 L16 18 L25 11 L25 24" fill="none" stroke="${line}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<g fill="${dot}" stroke="${line}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">`
    + '<circle cx="7" cy="11" r="2.6"/><circle cx="16" cy="18" r="2.6"/><circle cx="25" cy="11" r="2.6"/>'
    + '<circle cx="7" cy="24" r="2.2"/><circle cx="25" cy="24" r="2.2"/></g>'
}

/**
 * 24px 이하 트레이용 표시: 속빈 점이 메워지므로 선보다 확실히 큰 채운 점으로 다섯 점을 남긴다.
 * @param line - 선과 점 색.
 * @returns SVG 조각.
 */
function moranSmallGlyph(line: string): string {
  return `<path d="M7 24 L7 11 L16 18 L25 11 L25 24" fill="none" stroke="${line}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<g fill="${line}"><circle cx="7" cy="11" r="2.9"/><circle cx="16" cy="18" r="2.9"/><circle cx="25" cy="11" r="2.9"/>`
    + '<circle cx="7" cy="24" r="2.6"/><circle cx="25" cy="24" r="2.6"/></g>'
}

/**
 * 로고 표시(타일 + 선)를 한 변 `size`의 정사각형으로 놓는다.
 * @param x - 왼쪽.
 * @param y - 위쪽.
 * @param size - 한 변.
 * @param tile - 타일 색.
 * @param line - 선 색.
 * @returns SVG 조각.
 */
function mark(x: number, y: number, size: number, tile: string, line: string, outline?: string, lift = 0): string {
  const edge = outline === undefined ? '' : `<rect x="0.165" y="0.165" width="${String(GRID - 0.33)}" height="${String(GRID - 0.33)}" rx="6.835" stroke="${outline}" stroke-width="0.33"/>`
  return `<g transform="translate(${String(x)} ${String(y)}) scale(${String(size / GRID)})">`
    + `<rect width="${String(GRID)}" height="${String(GRID)}" rx="7" fill="${tile}"/>${edge}<g transform="translate(0 ${String(lift)})">${moranGlyph(line, tile)}</g></g>`
}

/** 판 아래 그림자. */
function shadowFilter(id: string, dy: number, blur: number, opacity: number): string {
  return `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">`
    + `<feGaussianBlur in="SourceAlpha" stdDeviation="${String(blur)}"/>`
    + `<feOffset dy="${String(dy)}" result="offset"/>`
    + `<feComponentTransfer><feFuncA type="linear" slope="${String(opacity)}"/></feComponentTransfer>`
    + '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
}

const SVG_OPEN = (width: number, height: number, viewBox = `0 0 ${String(width)} ${String(height)}`): string =>
  `<svg width="${String(width)}" height="${String(height)}" viewBox="${viewBox}" fill="none" xmlns="http://www.w3.org/2000/svg">`

/**
 * macOS 앱 아이콘: Apple 격자의 판 824(둘레 100, 모서리 185) 위에 표시.
 * @param small - 16·32px 칸용: 속빈 점이 메워지지 않게 트레이와 같은 채운 점 표시로 그린다.
 * @returns SVG 문서.
 */
export function macOSIconSvg(small = false): string {
  const { plate, rose, hairline } = MORAN_ICON_COLORS
  const inset = 100
  const edge = 824
  return `${SVG_OPEN(1024, 1024)}\n<defs>${shadowFilter('moran-macos-shadow', 12, 16, 0.25)}</defs>\n`
    + `<rect x="${String(inset)}" y="${String(inset)}" width="${String(edge)}" height="${String(edge)}" rx="185" fill="${plate}" filter="url(#moran-macos-shadow)"/>\n`
    + `<rect x="${String(inset + 1.5)}" y="${String(inset + 1.5)}" width="${String(edge - 3)}" height="${String(edge - 3)}" rx="183.5" stroke="${hairline}" stroke-width="3"/>\n`
    + `<g transform="translate(${String(inset)} ${String(inset)}) scale(${String(edge / GRID)}) translate(0 ${String(APP_ICON_LIFT)})">${small ? moranSmallGlyph(rose) : moranGlyph(rose, plate)}</g>\n</svg>\n`
}

/**
 * Windows 앱 아이콘. upstream과 같은 좌표(판 1024를 (40,32)에 두고 전체를 0.9375로 줄임)라
 * `render-tray-icon.ts`가 `tray-glyph`를 판 가운데(552,544) 기준으로 키울 수 있다.
 * @param small - 32px 이하 칸용 채운 점 표시.
 * @returns SVG 문서.
 */
export function windowsIconSvg(small = false): string {
  const { plate, rose, hairline } = MORAN_ICON_COLORS
  return `${SVG_OPEN(1024, 1024)}\n<defs>${shadowFilter('moran-windows-shadow', 8, 10, 0.26)}</defs>\n`
    + '<g transform="translate(32 32) scale(0.9375) translate(-40 -32)">\n'
    + `<rect x="40" y="32" width="1024" height="1024" rx="192" fill="${plate}" filter="url(#moran-windows-shadow)"/>\n`
    + `<rect x="41.5" y="33.5" width="1021" height="1021" rx="190.5" stroke="${hairline}" stroke-width="3"/>\n`
    + `<g id="tray-glyph"><g transform="translate(40 32) scale(${String(1024 / GRID)}) translate(0 ${String(APP_ICON_LIFT)})">${small ? moranSmallGlyph(rose) : moranGlyph(rose, plate)}</g></g>\n`
    + '</g>\n</svg>\n'
}

/**
 * 웹 설치 아이콘과 `icon.png`의 원본(1104², 판 1024를 (40,32)에).
 * `render-app-icons.ts`는 그림자 묶음 `filter0_d_1637_371`을 벗기고 그림 묶음 `filter1_ddi_1637_371`만 줄이므로 두 id를 둔다.
 */
export function tileIconSvg(): string {
  const { plate, rose } = MORAN_ICON_COLORS
  return `${SVG_OPEN(1104, 1104)}\n<g filter="url(#filter0_d_1637_371)">\n`
    + `<rect width="1024" height="1024" transform="translate(40 32)" fill="${plate}"/>\n`
    + `<g filter="url(#filter1_ddi_1637_371)"><g transform="translate(40 32) scale(${String(1024 / GRID)}) translate(0 ${String(APP_ICON_LIFT)})">${moranGlyph(rose, plate)}</g></g>\n`
    + '</g>\n<defs>\n'
    + shadowFilter('filter0_d_1637_371', 8, 16, 0.18)
    + '\n<filter id="filter1_ddi_1637_371" x="-10%" y="-10%" width="120%" height="120%"><feOffset dx="0" dy="0"/></filter>\n'
    + '</defs>\n</svg>\n'
}

/**
 * Windows 트레이 한 크기: 판을 캔버스에 꽉 채우고(그림자 없음) 표시를 판 가운데 기준 1.10배로 키운다.
 * @param size - 비트맵 한 변.
 * @returns SVG 문서.
 */
export function traySvg(size: number): string {
  const { plate, rose, hairline } = MORAN_ICON_COLORS
  const glyph = size <= 24 ? moranSmallGlyph(rose) : moranGlyph(rose, plate)
  const scale = 1.1
  return `${SVG_OPEN(size, size, `0 0 ${String(GRID)} ${String(GRID)}`)}`
    + `<rect x="0.25" y="0.25" width="31.5" height="31.5" rx="6" fill="${plate}" stroke="${hairline}" stroke-width="0.5"/>`
    + `<g transform="translate(16 16) scale(${String(scale)}) translate(-16 -16) translate(0 ${String(APP_ICON_LIFT)})">${glyph}</g></svg>`
}

/** 웹 favicon: 로고 표시 그대로. */
export function faviconSvg(dark: boolean): string {
  const { logoTile, rose, darkTile, darkRose } = MORAN_ICON_COLORS
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${mark(0, 0, GRID, dark ? darkTile : logoTile, dark ? darkRose : rose)}</svg>\n`
}

/** 글자 로고 원본(`resources/moran-wordmark.svg`)의 윤곽선과 viewBox. */
async function wordmark(): Promise<{ path: string; x: number; y: number; width: number; height: number }> {
  const source = await readFile(resolve(RESOURCES, 'moran-wordmark.svg'), 'utf8')
  const viewBox = /viewBox="([^"]+)"/u.exec(source)?.[1]?.split(/\s+/u).map(Number)
  const path = /\sd="([^"]+)"/u.exec(source)?.[1]
  if (viewBox?.length !== 4 || path === undefined) throw new Error('moran icons: moran-wordmark.svg needs a viewBox and one path')
  const [x = 0, y = 0, width = 0, height = 0] = viewBox
  return { path, x, y, width, height }
}

/**
 * 설치기 락업(600×196 기준): 표시 96, 간격 16, 글자 높이 28을 세로 가운데에.
 * @param scale - 1 또는 2.
 * @param dark - 어두운 바탕용.
 */
async function brandSvg(scale: number, dark: boolean): Promise<string> {
  const { logoTile, rose, darkTile, darkRose, ink, inkOnDark } = MORAN_ICON_COLORS
  const word = await wordmark()
  const width = 600
  const markSize = 96
  const wordHeight = 28
  const gap = 16
  const top = (196 - markSize - gap - wordHeight) / 2
  const wordWidth = wordHeight * word.width / word.height
  const wordScale = wordHeight / word.height
  const { tileLine, darkTileLine } = MORAN_ICON_COLORS
  const body = mark((width - markSize) / 2, top, markSize,
    dark ? darkTile : logoTile, dark ? darkRose : rose, dark ? darkTileLine : tileLine, APP_ICON_LIFT)
    + `<g transform="translate(${String((width - wordWidth) / 2)} ${String(top + markSize + gap)}) scale(${String(wordScale)}) translate(${String(-word.x)} ${String(-word.y)})">`
    + `<path fill="${dark ? inkOnDark : ink}" d="${word.path}"/></g>`
  return `${SVG_OPEN(width * scale, 196 * scale, `0 0 ${String(width)} 196`)}${body}</svg>`
}

/** 제거기 옆 그림(164×314, 불투명): 회색 면(#e5e7eb) 가운데에 앱 판. */
function sidebarSvg(): string {
  const { sidebar, plate, rose, hairline } = MORAN_ICON_COLORS
  const edge = 96
  const x = (164 - edge) / 2
  const y = (314 - edge) / 2
  return `${SVG_OPEN(164, 314)}<defs>${shadowFilter('moran-sidebar-shadow', 2, 3, 0.16)}</defs>`
    + `<rect width="164" height="314" fill="${sidebar}"/>`
    + `<rect x="${String(x)}" y="${String(y)}" width="${String(edge)}" height="${String(edge)}" rx="21" fill="${plate}" filter="url(#moran-sidebar-shadow)"/>`
    + `<rect x="${String(x + 0.5)}" y="${String(y + 0.5)}" width="${String(edge - 1)}" height="${String(edge - 1)}" rx="20.5" stroke="${hairline}"/>`
    + `<g transform="translate(${String(x)} ${String(y)}) scale(${String(edge / GRID)}) translate(0 ${String(APP_ICON_LIFT)})">${moranGlyph(rose, plate)}</g></svg>`
}

/** SVG를 정해진 크기의 PNG로. 큰 배율로 그린 뒤 줄여 가장자리를 고르게 한다. */
async function png(svg: string, width: number, height: number, opaque = false): Promise<Buffer> {
  const longest = Math.max(width, height)
  const density = 72 * Math.max(1, 2048 / longest)
  let image = sharp(Buffer.from(svg), { density }).resize(width, height, { kernel: 'lanczos3' })
  if (opaque) image = image.removeAlpha()
  return image.png().toBuffer()
}

/** 작은 칸에 채운 점 표시를 쓰는 가장 큰 픽셀 한 변. */
const SMALL_ICON_EDGE = 32

/** macOS `.iconset` 칸: 파일 이름과 픽셀 한 변. 16pt·32pt 칸(@1x, 16pt @2x)이 작은 표시를 쓴다. */
const MACOS_ICONSET = [
  ['icon_16x16.png', 16], ['icon_16x16@2x.png', 32], ['icon_32x32.png', 32], ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128], ['icon_128x128@2x.png', 256], ['icon_256x256.png', 256], ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512], ['icon_512x512@2x.png', 1024],
] as const

/** Windows 앱 아이콘 칸. */
const WINDOWS_ICON_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256] as const

/**
 * 빌더에 넘기는 앱 아이콘 묶음: `resources/icon-macos.icns`(`iconutil`, macOS에서만)와 `resources/icon-windows.ico`.
 * electron-builder가 1024 PNG에서 줄이면 16·32px에서 속빈 점이 메워지므로 작은 칸을 따로 그린다.
 * @param put - 파일 쓰기.
 */
async function writeBundleIcons(put: (path: string, data: Buffer) => Promise<void>): Promise<void> {
  // 두 SVG는 1024 문서라 2048로 그린 뒤 줄인다(png()의 배율은 문서가 목표 크기일 때의 것이다).
  const shrink = (svg: string, size: number): Promise<Buffer> =>
    sharp(Buffer.from(svg), { density: 144 }).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
  const windows = await Promise.all(WINDOWS_ICON_SIZES.map(async size =>
    ({ size, png: await shrink(windowsIconSvg(size <= SMALL_ICON_EDGE), size) })))
  await put(resolve(RESOURCES, 'icon-windows.ico'), packIco(windows))
  if (process.platform !== 'darwin') return
  const iconset = await mkdtemp(join(tmpdir(), 'moran-icons-'))
  try {
    const set = resolve(iconset, 'icon.iconset')
    await mkdir(set)
    for (const [name, size] of MACOS_ICONSET) {
      await writeFile(resolve(set, name), await shrink(macOSIconSvg(size <= SMALL_ICON_EDGE), size))
    }
    const output = resolve(RESOURCES, 'icon-macos.icns')
    execFileSync('iconutil', ['-c', 'icns', set, '-o', output])
    await put(output, await readFile(output))
  } finally {
    await rm(iconset, { recursive: true, force: true })
  }
}

async function main(): Promise<void> {
  const written: string[] = []
  const put = async (path: string, data: string | Buffer): Promise<void> => {
    await writeFile(path, data)
    written.push(path)
  }
  const macOS = macOSIconSvg()
  const windows = windowsIconSvg()
  const tile = tileIconSvg()
  await put(resolve(RESOURCES, 'icon-macos.svg'), macOS)
  await put(resolve(RESOURCES, 'icon-macos.png'), await png(macOS, 1024, 1024))
  await put(resolve(RESOURCES, 'icon-windows.svg'), windows)
  await put(resolve(RESOURCES, 'icon-windows.png'), await png(windows, 1024, 1024))
  await put(resolve(RESOURCES, 'icon.svg'), tile)
  await put(resolve(RESOURCES, 'icon.png'), await png(tile, 1104, 1104))
  const tray = await Promise.all(TRAY_ICON_SIZES.map(async size => ({ size, png: await png(traySvg(size), size, size) })))
  await put(TRAY_ICON_PATHS.output, packIco(tray))
  for (const dark of [false, true]) {
    const name = dark ? 'brand-dark' : 'brand'
    await put(resolve(INSTALLER_ASSETS, `${name}.png`), await png(await brandSvg(1, dark), 600, 196))
    await put(resolve(INSTALLER_ASSETS, `${name}-2x.png`), await png(await brandSvg(2, dark), 1200, 392))
  }
  await put(resolve(INSTALLER_ASSETS, 'uninstaller-sidebar.png'), await png(sidebarSvg(), 164, 314, true))
  await put(resolve(WEB_PUBLIC, 'favicon.svg'), faviconSvg(false))
  await put(resolve(WEB_PUBLIC, 'favicon-dark.svg'), faviconSvg(true))
  await writeBundleIcons(put)
  console.info(`moran icons: wrote\n${written.join('\n')}`)
  execFileSync(process.execPath, ['--import', 'tsx/esm', resolve(WEB, 'scripts', 'render-app-icons.ts')], { cwd: WEB, stdio: 'inherit' })
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  // `--bundle-icons`: 빌더용 .icns·.ico만 다시 만든다(다른 그림은 건드리지 않는다).
  if (process.argv.includes('--bundle-icons')) {
    await writeBundleIcons(async (path, data) => { await writeFile(path, data); console.info(`moran icons: wrote ${path}`) })
  } else {
    await main()
  }
}
