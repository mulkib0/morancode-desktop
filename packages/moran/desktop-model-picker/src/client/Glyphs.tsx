/** SVG 점 그림: 알약의 작은 하프톤 공과 머리의 점 글자. 색은 CSS(`currentColor`·`--t`)가 준다. */
import { useMemo, type CSSProperties } from 'react'
import { ballDots, ledMatrix } from './dots.ts'
import css from './ModelPicker.module.css'

/**
 * 작은 하프톤 공(41번 알약: 지름 12, 4×4 점).
 * @param props - 지름과 한 줄의 점 수.
 * @returns 장식 SVG.
 */
export function Ball({ size = 12, n = 4 }: { size?: number; n?: number }) {
  const dots = useMemo(() => ballDots(size, n), [size, n])
  return (
    <svg className={css.ball} width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="currentColor" aria-hidden="true">
      {dots.map(dot => <circle key={`${dot.cx},${dot.cy}`} cx={dot.cx} cy={dot.cy} r={dot.r} />)}
    </svg>
  )
}

/**
 * `/model` 명령 줄 아이콘: 작은 하프톤 공. 단계 색 없이 명령 목록의 글자색(`currentColor`)을 따른다.
 * @param props - 명령 목록이 주는 크기와 자리 클래스.
 * @returns 장식 SVG를 감싼 요소.
 */
export function ModelCommandIcon({ size = 16, className }: { size?: number | undefined; className?: string | undefined }) {
  return <span className={className}><Ball size={size} n={4} /></span>
}

/**
 * 자물쇠(선생님이 모델을 정한 대화의 알약).
 * @returns 장식 SVG.
 */
export function LockGlyph() {
  return (
    <svg className={css.glyph} width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  )
}

/**
 * 더하기 표시(목록 아래 '모델 제공자 추가' 줄).
 * @returns 장식 SVG.
 */
export function PlusGlyph() {
  return (
    <svg className={css.glyph} width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 2v8M2 6h8" />
    </svg>
  )
}

/**
 * 지우기 표시(검색칸의 ✕ 단추).
 * @returns 장식 SVG.
 */
export function ClearGlyph() {
  return (
    <svg className={css.glyph} width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M3 3l6 6M9 3l-6 6" />
    </svg>
  )
}

/**
 * 점 글자(41번 머리: 칸 3.2, 점 반지름 1.2). 폭이 모자라면 칸을 줄여 맞춘다.
 * @param props - 글자, 칸 크기, 최대 폭, 켜지는 움직임 여부.
 * @returns 장식 SVG. 그릴 글자가 없으면 null.
 */
export function Led({ text, cell = 3.2, maxWidth, animate }: {
  text: string
  cell?: number
  maxWidth?: number | undefined
  animate: boolean
}) {
  const matrix = useMemo(() => ledMatrix(text), [text])
  if (matrix.width === 0) return null
  const fitted = maxWidth === undefined ? cell : Math.min(cell, maxWidth / matrix.width)
  const r = fitted * 0.375
  const width = matrix.width * fitted
  const height = matrix.height * fitted
  const circles = []
  for (let y = 0; y < matrix.height; y++) {
    for (let x = 0; x < matrix.width; x++) {
      const lit = matrix.on.has(`${x},${y}`)
      const style: CSSProperties & Record<'--i', number> | undefined = lit && animate ? { '--i': x } : undefined
      circles.push(
        <circle
          key={`${x},${y}`}
          className={lit ? (animate ? `${css.ledOn} ${css.ledSweep}` : css.ledOn) : css.ledOff}
          style={style}
          cx={(x * fitted + fitted / 2).toFixed(2)}
          cy={(y * fitted + fitted / 2).toFixed(2)}
          r={r.toFixed(2)}
        />,
      )
    }
  }
  return (
    <svg className={css.led} width={width.toFixed(1)} height={height.toFixed(1)} viewBox={`0 0 ${width.toFixed(1)} ${height.toFixed(1)}`} aria-hidden="true" data-led={text}>
      {circles}
    </svg>
  )
}
