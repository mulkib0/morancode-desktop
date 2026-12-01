/**
 * 41번 판의 머리(높이 92): 뒤에 고른 단계까지의 색으로 빛망울이 천천히 떠오르고,
 * 오른쪽에 하프톤 구, 왼쪽 아래에 점 글자로 쓴 모델 이름이 놓인다. 모델을 고르면
 * 점 글자가 왼쪽 열부터 켜지고 구에 물결이 번진다. 움직임 줄이기 설정이면 멈춘 그림 한 장만 그린다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { bokehField, sphereDots, sphereSpec, SPHERE_INSET, type Bokeh } from './dots.ts'
import { Led } from './Glyphs.tsx'
import type { Tier } from './tier.ts'
import css from './ModelPicker.module.css'

/** 점 글자의 왼쪽·아래 여백(px, 시안 값). */
const LED_INSET = 14
/** 점 글자와 구 사이에 남길 틈(px). */
const LED_GAP = 10
/** 빛망울의 진하기(시안 값). */
const BOKEH_ALPHA = 0.12

/** 머리에 넘기는 값. */
export interface PickerHeaderProps {
  /** 점 글자로 쓸 이름. */
  text: string
  /** 단계 색 번호. 없으면 중립 회색으로 그린다(단계 없는 프로바이더의 모델). */
  tier: Tier | undefined
  /** 머리 세기 1~4. */
  level: number
  /** 빛망울 배치 씨앗(모델 열쇠). */
  seed: string
  /** 고를 때마다 늘어나는 번호. 0이 아니면 바뀔 때 켜지는 움직임을 한 번 튼다. */
  flash: number
  /** 움직임 줄이기. */
  reducedMotion: boolean
}

/**
 * CSS가 정한 색(`rgb(…)`, `color(srgb …)`)에 투명도를 붙인다.
 * @param color - 계산된 색 글자.
 * @param alpha - 0~1 투명도.
 * @returns 캔버스에 줄 `rgba(…)` 글자.
 */
export function withAlpha(color: string, alpha: number): string {
  const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(color)
  if (srgb !== null) {
    const [r, g, b] = [srgb[1], srgb[2], srgb[3]].map(v => Math.round(Number(v) * 255))
    return `rgba(${r},${g},${b},${alpha})`
  }
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color)
  if (rgb !== null) return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${alpha})`
  return color
}

/**
 * 판의 머리.
 * @param props - 이름, 단계, 세기, 씨앗, 켜짐 번호, 움직임 줄이기.
 * @returns 머리 요소.
 */
export function PickerHeader({ text, tier, level, seed, flash, reducedMotion }: PickerHeaderProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const probeRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [width, setWidth] = useState(0)
  const tierCount = tier ?? 1
  const spec = useMemo(() => sphereSpec(level), [level])
  const bokeh = useMemo<Bokeh[]>(() => bokehField(`41${seed}`, tierCount, Math.round(4 + level * 3)), [seed, tierCount, level])
  const lastFlash = useRef(flash)

  useLayoutEffect(() => {
    const node = rootRef.current
    if (node === null) return
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => { setWidth(node.clientWidth) })
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const root = rootRef.current
    if (canvas === null || root === null || width === 0) return
    const context = canvas.getContext('2d')
    if (context === null) return
    const height = root.clientHeight
    const ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    // Probe spans resolve `var(--moran-tier-k, …)` in the current theme; index 0 is the neutral tone.
    const colorOf = (index: number): string => {
      const probe = probeRefs.current[index]
      return probe === null || probe === undefined ? 'rgb(128,128,128)' : getComputedStyle(probe).color
    }
    const palette = tier === undefined ? [colorOf(0)] : Array.from({ length: tier }, (_, i) => colorOf(i + 1))
    const lead = palette[palette.length - 1] ?? colorOf(0)
    const waveFrom = flash !== lastFlash.current && !reducedMotion ? performance.now() : undefined
    lastFlash.current = flash
    const draw = (time: number): void => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      for (const b of bokeh) {
        const y = ((b.y - time * b.v / 1000) % 1 + 1) % 1
        const x = b.x * width + Math.sin(time / 2400 + b.ph) * 6
        const yy = y * (height + 40) - 20
        const a = BOKEH_ALPHA * (0.7 + 0.3 * Math.sin(time / 1300 + b.ph))
        const color = palette[Math.min(b.color, palette.length - 1)] ?? lead
        const gradient = context.createRadialGradient(x, yy, 0, x, yy, b.r)
        gradient.addColorStop(0, withAlpha(color, a * 0.55))
        gradient.addColorStop(0.72, withAlpha(color, a * 0.7))
        gradient.addColorStop(0.86, withAlpha(color, a))
        gradient.addColorStop(1, withAlpha(color, 0))
        context.fillStyle = gradient
        context.beginPath()
        context.arc(x, yy, b.r, 0, Math.PI * 2)
        context.fill()
      }
      context.fillStyle = lead
      const elapsed = waveFrom === undefined ? Number.POSITIVE_INFINITY : time - waveFrom
      for (const dot of sphereDots(width - SPHERE_INSET, height / 2, spec, elapsed)) {
        context.beginPath()
        context.arc(dot.cx, dot.cy, dot.r, 0, Math.PI * 2)
        context.fill()
      }
    }
    const start = performance.now()
    draw(start + 5000)
    if (reducedMotion || typeof requestAnimationFrame === 'undefined') return
    let frame = requestAnimationFrame(function tick(time) {
      draw(time)
      frame = requestAnimationFrame(tick)
    })
    return () => { cancelAnimationFrame(frame) }
  }, [width, tier, bokeh, spec, flash, reducedMotion])

  const ledWidth = width === 0 ? undefined : width - LED_INSET - (SPHERE_INSET + spec.radius) - LED_GAP
  const animateLed = flash !== 0 && !reducedMotion
  return (
    <div ref={rootRef} className={`${css.head} ${css.tone}`} data-tier={tier ?? 'none'} aria-hidden="true">
      <canvas ref={canvasRef} className={css.headCanvas} />
      {(['none', 1, 2, 3, 4] as const).map((key, index) => (
        <span key={key} ref={(node) => { probeRefs.current[index] = node }} className={css.probe} data-tier={key} />
      ))}
      <span className={css.headLed}>
        <Led key={animateLed ? `${text}:${flash}` : text} text={text} maxWidth={ledWidth} animate={animateLed} />
      </span>
    </div>
  )
}
