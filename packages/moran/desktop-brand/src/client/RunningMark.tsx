/**
 * 대화 진행 표시 자리(`conversation.chat.running`)의 MoRan 꼴: 로고 타일이 M 선을 그리고 점 다섯이 차례로 맺힌다.
 * 모양과 움직임은 `mark-drawing.ts`의 `MARK_DRAWING_CSS`이고, 플러그인이 문서에 한 번 싣는다.
 */
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { MARK_GRID, MARK_STROKE } from './logo-paths.ts'
import { DRAWN_DOTS, MARK_CLASS, MARK_TILE_RADIUS } from './mark-drawing.ts'
import css from './RunningMark.module.css'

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
        <rect className={MARK_CLASS.face} width={MARK_GRID} height={MARK_GRID} rx={MARK_TILE_RADIUS} />
        <path className={MARK_CLASS.line} d={MARK_STROKE} pathLength={100} />
        {DRAWN_DOTS.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} className={MARK_CLASS.dot} cx={cx} cy={cy} r={r} />)}
      </svg>
      <span className={css.text}>
        <span className={css.status}>{t('chat.deepDiving')}</span>
        {duration === undefined ? null : <span className={css.time}>{duration}</span>}
      </span>
    </span>
  )
}
