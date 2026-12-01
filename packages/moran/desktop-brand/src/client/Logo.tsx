/** MoRanCode 로고: 타일 표시(mark)와 글자 로고(wordmark). 크기는 받는 자리가 정한다. */
import { BRAND_NAME } from './brand-name.ts'
import css from './Logo.module.css'
import { MARK_DOTS, MARK_GRID, MARK_STROKE, WORD_PATH, WORD_VIEW_BOX } from './logo-paths.ts'

/** Join class names, dropping absent ones. */
function classes(...names: (string | undefined)[]): string {
  return names.filter(name => name !== undefined && name !== '').join(' ')
}

/** Props of {@link MoranMark}. */
export interface MoranMarkProps {
  /** 정사각형 한 변(px). */
  size: number
  /** 받는 자리가 붙이는 클래스. */
  className?: string | undefined
}

/**
 * 타일 위 M 꼴 표시. 옆에 글자나 이름표가 있는 자리에 쓰므로 보조 기술에서는 숨긴다.
 * @param props - 크기와 받는 자리 클래스.
 * @returns 한 변이 `size`인 SVG.
 */
export function MoranMark({ size, className }: MoranMarkProps) {
  return (
    <svg
      className={classes(css.mark, className)}
      width={size}
      height={size}
      viewBox={`0 0 ${MARK_GRID} ${MARK_GRID}`}
      aria-hidden="true"
      focusable="false"
    >
      <rect className={css.tile} width={MARK_GRID} height={MARK_GRID} rx="7" />
      <path className={css.stroke} d={MARK_STROKE} strokeWidth="1.8" />
      <g className={classes(css.stroke, css.dot)} strokeWidth="1.5">
        {MARK_DOTS.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
      </g>
    </svg>
  )
}

/** Props of {@link MoranWordmark}. */
export interface MoranWordmarkProps {
  /** 받는 자리가 붙이는 클래스. */
  className?: string | undefined
}

/**
 * 글자 로고 "MoRanCode". 높이는 받는 자리의 글자 크기(1em)이고 폭은 비율대로 따라간다.
 * @param props - 받는 자리 클래스.
 * @returns 이름표가 붙은 SVG.
 */
export function MoranWordmark({ className }: MoranWordmarkProps) {
  return (
    <svg className={classes(css.word, className)} viewBox={WORD_VIEW_BOX} role="img" aria-label={BRAND_NAME}>
      <path d={WORD_PATH} />
    </svg>
  )
}
