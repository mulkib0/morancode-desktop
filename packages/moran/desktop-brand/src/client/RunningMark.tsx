/** 대화 진행 표시 자리(`conversation.chat.running`)의 MoRan 꼴: 로고 타일이 M 선을 그리고 점 다섯이 차례로 맺힌다. */
import type { CSSProperties } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { MARK_DOTS, MARK_GRID, MARK_STROKE } from './logo-paths.ts'
import css from './RunningMark.module.css'

/** 점 하나가 앞 점보다 늦게 맺히는 시간(초). */
const DOT_STEP_S = 0.25

/** M 선이 지나는 점 좌표를 선 순서대로 늘어놓은 것. */
const STROKE_POINTS = [...MARK_STROKE.matchAll(/(\d+) (\d+)/g)].map(([, x, y]) => `${x} ${y}`)

/** 선 순서로 맺히도록 점마다 늦춤을 붙인 점 목록. */
const DRAWN_DOTS = MARK_DOTS.map(([cx, cy, r]) => ({
  cx, cy, r, delay: `${STROKE_POINTS.indexOf(`${cx} ${cy}`) * DOT_STEP_S}s`,
}))

type MoranRunningMarkProps = PropsRuntime<'conversation.chat.running'> & PropsLocale<'chat'>

/**
 * 진행 중 로고 타일과 상태·경과 시간 두 줄. 줄과 알림·시계는 ui-chat이 맡는다.
 * @param props - 경과 시간(시작 시각을 모르면 없음)과 `chat` 문구.
 * @returns 높이 40의 타일과 글 묶음. 움직임을 줄이는 설정이면 완성된 로고로 멈춰 있다.
 */
export function MoranRunningMark({ duration, t }: MoranRunningMarkProps) {
  return (
    <span className={css.root}>
      <svg className={css.tile} viewBox={`0 0 ${MARK_GRID} ${MARK_GRID}`} aria-hidden="true" focusable="false">
        <rect className={css.face} width={MARK_GRID} height={MARK_GRID} rx="7" />
        <path className={css.line} d={MARK_STROKE} pathLength={100} strokeWidth="1.8" />
        {DRAWN_DOTS.map(({ cx, cy, r, delay }) => (
          <circle key={`${cx}-${cy}`} className={css.dot} cx={cx} cy={cy} r={r} strokeWidth="1.5"
            style={{ '--moran-running-dot-delay': delay } as CSSProperties} />
        ))}
      </svg>
      <span className={css.text}>
        <span className={css.status}>{t('chat.deepDiving')}</span>
        {duration === undefined ? null : <span className={css.time}>{duration}</span>}
      </span>
    </span>
  )
}
