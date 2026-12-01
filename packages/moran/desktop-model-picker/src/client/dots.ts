/**
 * 41번 시안의 점 그림 계산: 5×7 점 글자(`led`), 작은 하프톤 공(`ball`), 머리의
 * 하프톤 구(`sphere`)와 빛망울(`bokeh`). 리브랜딩 시트 `template.html`의 같은 이름
 * 함수를 옮긴 것이다. 그리기와 계산을 나눠 계산은 DOM 없이 시험한다.
 */

/** 5×7 점 글자. 시트에 있던 글자는 시트 모양 그대로이고 나머지는 같은 격자로 더했다. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '10001', '11001', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
}

/** 점 글자 한 장: 켜진 칸 좌표와 격자 크기(칸 단위). */
export interface LedMatrix {
  /** 켜진 칸 `x,y` 모음. */
  readonly on: ReadonlySet<string>
  /** 가로 칸 수. 글자 사이 한 칸을 띄운다. */
  readonly width: number
  /** 세로 칸 수(7). */
  readonly height: number
}

/**
 * 글자를 5×7 점 격자로 바꾼다. 그릴 수 없는 글자(한글 등)는 건너뛴다.
 * @param text - 그릴 글자. 대문자로 바꿔 읽는다.
 * @returns 켜진 칸과 격자 크기. 그릴 글자가 없으면 폭 0.
 */
export function ledMatrix(text: string): LedMatrix {
  const on = new Set<string>()
  let x = 0
  for (const ch of text.toUpperCase()) {
    const glyph = GLYPHS[ch]
    if (glyph === undefined) {
      if (ch === ' ' && x > 0) x += 3
      continue
    }
    glyph.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '1') on.add(`${x + i},${y}`)
    })
    x += 6
  }
  return { on, width: Math.max(0, x - 1), height: 7 }
}

/**
 * 글자를 점 글자로 그릴 수 있는지 본다.
 * @param text - 그릴 글자.
 * @returns 켜진 칸이 하나라도 있으면 true.
 */
export function canLed(text: string): boolean {
  return ledMatrix(text).on.size > 0
}

/** 원 하나(SVG `circle` 값). */
export interface Dot {
  readonly cx: number
  readonly cy: number
  readonly r: number
}

/**
 * 작은 하프톤 공의 점들. 왼쪽 위에서 빛이 들어 그쪽 점이 작다.
 * @param size - 공 지름(px).
 * @param n - 한 줄의 점 수.
 * @returns 그릴 점 목록(좌표는 0~size).
 */
export function ballDots(size: number, n: number): Dot[] {
  const step = size / n
  const R = size / 2
  const dots: Dot[] = []
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = step * (i + 0.5)
      const y = step * (j + 0.5)
      const dx = (x - R) / R
      const dy = (y - R) / R
      const d2 = dx * dx + dy * dy
      if (d2 >= 1) continue
      const lam = Math.max(0, dx * -0.45 + dy * -0.5 + Math.sqrt(1 - d2) * 0.55)
      const r = Math.min(step * 0.55, step * 0.5 * (1 - lam * 0.7))
      if (r > 0.15) dots.push({ cx: round2(x), cy: round2(y), r: round2(r) })
    }
  }
  return dots
}

/** 머리 구의 크기·세기. */
export interface SphereSpec {
  /** 반지름(px). */
  readonly radius: number
  /** 점 굵기 배율. */
  readonly weight: number
}

/** 머리 구의 점 간격(px, 시안 값). */
export const SPHERE_STEP = 5
/** 머리 오른쪽 끝에서 구 중심까지(px, 시안 값). */
export const SPHERE_INSET = 46

/**
 * 머리 세기(1~4)에 맞는 구 크기를 고른다(시안: 반지름 22+단계×4, 굵기 .78+단계×.06).
 * @param level - 머리 세기(연속값).
 * @returns 반지름과 굵기 배율.
 */
export function sphereSpec(level: number): SphereSpec {
  return { radius: 22 + level * 4, weight: 0.78 + level * 0.06 }
}

/**
 * 머리 구의 점들(캔버스 좌표).
 * @param cx - 중심 x.
 * @param cy - 중심 y.
 * @param spec - 반지름과 굵기.
 * @param elapsed - 고른 뒤 흐른 시간(ms). 1400 안쪽이면 물결이 번진다.
 * @returns 그릴 점 목록.
 */
export function sphereDots(cx: number, cy: number, spec: SphereSpec, elapsed = Number.POSITIVE_INFINITY): Dot[] {
  const step = SPHERE_STEP
  const n = Math.ceil(spec.radius / step)
  const dots: Dot[] = []
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const x = cx + i * step
      const y = cy + j * step
      const dx = (x - cx) / spec.radius
      const dy = (y - cy) / spec.radius
      const d2 = dx * dx + dy * dy
      if (d2 >= 1) continue
      const lam = Math.max(0, dx * -0.42 + dy * -0.45 + Math.sqrt(1 - d2) * 0.55)
      let r = step * 0.5 * (1 - lam * 0.82) * spec.weight
      if (elapsed < 1400) r *= 1 + 0.45 * Math.sin(Math.sqrt(d2) * 9 - elapsed / 70) * Math.exp(-elapsed / 600)
      if (r > 0.2) dots.push({ cx: x, cy: y, r: Math.min(r, step * 0.56) })
    }
  }
  return dots
}

/** 빛망울 하나. 좌표는 0~1 비율. */
export interface Bokeh {
  readonly x: number
  readonly y: number
  readonly r: number
  readonly v: number
  readonly ph: number
  /** 색 목록에서의 번호. */
  readonly color: number
}

/**
 * 씨앗 글자로 정해지는 의사 난수(시트의 `rng`). 같은 모델이면 같은 배치가 나온다.
 * @param seed - 씨앗.
 * @returns 0~1 난수를 내는 함수.
 */
export function seededRandom(seed: string): () => number {
  let s = 0
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 빛망울 배치를 만든다. 셋에 하나는 마지막(가장 깊은) 색이다.
 * @param seed - 씨앗(모델 id).
 * @param colors - 쓸 색 수(고른 단계까지).
 * @param count - 빛망울 수.
 * @returns 빛망울 목록.
 */
export function bokehField(seed: string, colors: number, count: number): Bokeh[] {
  const rnd = seededRandom(seed)
  return Array.from({ length: count }, (_, i) => ({
    x: rnd(),
    y: rnd(),
    r: 7 + rnd() * 18,
    v: 0.004 + rnd() * 0.01,
    ph: rnd() * 6.28,
    color: i % 3 === 0 ? colors - 1 : Math.floor(rnd() * colors),
  }))
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}
