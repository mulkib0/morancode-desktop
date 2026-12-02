// @vitest-environment jsdom
/** 대화 진행 표시 자리의 MoRan 타일 그리기. */
import { cleanup, render } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { MARK_STROKE } from '../src/client/logo-paths.ts'
import { MARK_DRAWING_CSS } from '../src/client/mark-drawing.ts'
import { MoranRunningMark } from '../src/client/RunningMark.tsx'

afterEach(cleanup)

type Props = ComponentProps<typeof MoranRunningMark>

/** `chat.deepDiving`만 아는 t를 단 진행 표시. */
function mark(duration: string | undefined) {
  const t = ((key: string) => key === 'chat.deepDiving' ? '생각 중' : key) as Props['t']
  return render(<MoranRunningMark {...{ duration, active: true, t } as Partial<Props> as Props} />)
}

describe('진행 표시 타일', () => {
  it('상태와 경과 시간을 두 줄로 쓰고 타일은 보조 기술에서 숨는다', () => {
    const { container } = mark('12초')
    expect([...container.querySelectorAll('span > span > span')].map(line => line.textContent)).toEqual(['생각 중', '12초'])
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe(MARK_STROKE)
  })

  it('시작 시각을 모르면 상태 한 줄만 쓴다', () => {
    const { container } = mark(undefined)
    expect(container.textContent).toBe('생각 중')
  })

  it('점 다섯은 M 선을 따라 놓이고 그리기 CSS가 0.25초씩 늦게 맺는다', () => {
    const { container } = mark('1초')
    const order = [...container.querySelectorAll('circle')].map(dot => `${dot.getAttribute('cx')} ${dot.getAttribute('cy')}`)
    expect(order).toEqual(['7 24', '7 11', '16 18', '25 11', '25 24'])
    const delays = [...MARK_DRAWING_CSS.matchAll(/nth-of-type\((\d)\)\{animation-delay:([\d.]+)s\}/g)].map(([, n, s]) => [n, s])
    expect(delays).toEqual([['1', '0'], ['2', '0.25'], ['3', '0.5'], ['4', '0.75'], ['5', '1']])
  })

  it('점은 늦춤 앞 구간에도 크기 0이고, 움직임을 줄이는 설정이면 움직임이 없다', () => {
    expect(MARK_DRAWING_CSS).toMatch(/animation:moran-mark-pop [^;}]* backwards/)
    const motion = MARK_DRAWING_CSS.slice(MARK_DRAWING_CSS.indexOf('@media (prefers-reduced-motion:no-preference){'), MARK_DRAWING_CSS.indexOf('@keyframes'))
    expect(MARK_DRAWING_CSS.replace(motion, '')).not.toMatch(/animation:/)
  })
})
