/**
 * `main` 화면 `literacy-live`: 반 전체 실시간 보기(시안 `livePage`). 머리 줄(반 · 수업 이름, 'N교시 진행 중', 지금 적용 상태, '반 전체에 적용'),
 * 반 고르기, 단계마다 몇 명인지, 거르기 칩, 학생 칸 격자. 칸을 누르면 오른쪽에 학생 한 명 판이 열린다.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {
  ClassLessonSummary, ClassState, ClassUserId, DeploySchedule, LessonToolId, LiveStudent, LiveView,
} from '@morancode/literacy/types'
import { ApplyDialog } from './ApplyDialog.tsx'
import { LiveIcon } from './icons.tsx'
import css from './Live.module.css'
import {
  activityOf, currentPeriod, filterCounts, filterKey, hasApplied, LIVE_FILTERS, matchesFilter, say, stageSummary, stageTotal, studentLine,
  type ClassControlRequest, type LiveFilter, type LiveT,
} from './model.ts'
import type { LiveSnapshot, LiveSource } from './source.ts'
import { StudentPanel, type StudentPanelActions } from './StudentPanel.tsx'

/** `main` 등록이 주입하는 값. */
export interface LivePageInjected extends StudentPanelActions {
  /** 실시간 보기 상태와 교시 표(반 배포 Remote가 없거나 아직 받지 않았으면 `null`). */
  readonly hooks: { readonly live: HostObservable<LiveSnapshot>; readonly schedule: HostObservable<DeploySchedule | null> }
  /** 실시간 보기 데이터의 동작. */
  readonly source: Pick<LiveSource, 'attach' | 'retry' | 'selectClassroom' | 'open'>
  /**
   * 반 전체 적용을 보낸다.
   * @param request - 지시.
   * @returns 실패하면 보일 글, 됐으면 `null`.
   */
  readonly sendClassControl: (request: ClassControlRequest) => Promise<string | null>
  /**
   * 도구 이름(허브 사전).
   * @param tool - 도구 id.
   * @returns 이름.
   */
  readonly toolLabel: (tool: LessonToolId) => string
}

/** `main` 화면 속성. */
export type LivePageProps = PropsRuntime<'main'> & InjectFace<LivePageInjected> & PropsLocale<'literacyLive'>

/**
 * 실시간 보기 화면.
 * @param props - 슬롯 런타임 속성, 주입 값, 번역 함수.
 * @returns 화면.
 */
export function LivePage(props: LivePageProps): ReactNode {
  const { t, source } = props
  const live = props.useLive(snapshot => snapshot)
  useEffect(() => source.attach(), [source])
  return (
    <div className={`${css.root} ${css.frame}`} data-literacy-live="">
      {live.kind === 'ready' ? <Ready {...props} live={live} /> : (
        <div className={css.page}>
          {live.kind === 'loading' ? <p className={css.notice}>{t('loading')}</p> : null}
          {live.kind === 'empty' ? <p className={css.notice}>{t('noDeployment')}</p> : null}
          {live.kind === 'failed' ? (
            <p className={css.notice} role="alert">
              {t('failed')}
              <Button variant="outline" size="sm" onClick={() => { void source.retry() }}>{t('retry')}</Button>
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}

function Ready(props: LivePageProps & { readonly live: Extract<LiveSnapshot, { kind: 'ready' }> }): ReactNode {
  const { t, live, source } = props
  const [filter, setFilter] = useState<LiveFilter>('all')
  const [selected, setSelected] = useState<ClassUserId | null>(null)
  const [applying, setApplying] = useState(false)
  const { lesson, view } = live
  const schedule = props.useSchedule(value => value)
  const period = view === null ? null : currentPeriod(view.serverTime, lesson.deployment.opensAt, schedule)
  const classrooms = lesson.deployment.classrooms
  const classroom = classrooms.find(item => item.id === live.classroomId)
  const student = view?.students.find(item => item.studentId === selected)
  return (
    <>
      <div className={css.page}>
        <header className={css.head}>
          <h3>{classroom === undefined ? lesson.lessonTitle : t('title', { classroom: classroom.name, lesson: lesson.lessonTitle })}</h3>
          {period === null ? null : <span className={css.pill}><LiveIcon name="clock" size={12} />{t('status.period', { period })}</span>}
          <Button variant="outline" icon={<LiveIcon name="users" size={14} />} disabled={view === null} onClick={() => { setApplying(true) }}>
            {t('apply.open')}
          </Button>
        </header>
        {classrooms.length < 2 ? null : (
          <div className={css.filters}>
            {classrooms.map(item => (
              <button key={item.id} type="button" className={css.cx} aria-pressed={item.id === live.classroomId} onClick={() => { source.selectClassroom(item.id) }}>
                {item.id === live.classroomId ? <LiveIcon name="check" size={12} /> : null}
                {item.name}
              </button>
            ))}
            <button type="button" className={css.cx} aria-pressed={live.classroomId === null} onClick={() => { source.selectClassroom(null) }}>
              {live.classroomId === null ? <LiveIcon name="check" size={12} /> : null}
              {t('classroom.all')}
            </button>
          </div>
        )}
        {view === null ? (
          live.stale ? <Stale {...props} /> : <p className={css.notice}>{t('loading')}</p>
        ) : (
          <>
            {live.stale ? <Stale {...props} /> : null}
            <Applied state={view.state} summary={lesson.summary} t={t} toolLabel={props.toolLabel} send={props.sendClassControl} />
            <StageSum view={view} summary={lesson.summary} t={t} />
            <Filters students={view.students} filter={filter} onFilter={setFilter} t={t} />
            <Roster view={view} summary={lesson.summary} filter={filter} selected={selected} onSelect={setSelected} t={t} />
          </>
        )}
      </div>
      {view === null || student === undefined ? null : (
        <StudentPanel
          key={student.studentId}
          student={student}
          view={view}
          summary={lesson.summary}
          messages={props.messages}
          sendHint={props.sendHint}
          pauseStudent={props.pauseStudent}
          t={t}
          onClose={() => { setSelected(null) }}
        />
      )}
      {view === null || !applying ? null : (
        <ApplyDialog
          summary={lesson.summary}
          students={view.students}
          state={view.state}
          t={t}
          toolLabel={props.toolLabel}
          onApply={props.sendClassControl}
          onClose={() => { setApplying(false) }}
        />
      )}
    </>
  )
}

function stagesStyle(count: number): CSSProperties & Record<'--lit-stages', number> {
  return { '--lit-stages': count }
}

function Stale({ t, source }: LivePageProps): ReactNode {
  return (
    <p className={css.notice} role="status">
      {t('stale')}
      <Button variant="ghost" size="sm" onClick={() => { void source.retry() }}>{t('retry')}</Button>
    </p>
  )
}

/** 지금 반 전체 적용 상태와 거두기(`resume_ai` · `tool_off` · `clear`). 걸린 것이 없으면 그리지 않는다. */
function Applied(props: {
  readonly state: ClassState
  readonly summary: ClassLessonSummary | null
  readonly t: LiveT
  readonly toolLabel: (tool: LessonToolId) => string
  readonly send: (request: ClassControlRequest) => Promise<string | null>
}): ReactNode {
  const { state, t } = props
  const [error, setError] = useState<string | null>(null)
  if (!hasApplied(state)) return null
  const send = (request: ClassControlRequest): void => { void props.send(request).then(setError) }
  const goto = activityOf(props.summary, state.activityOverride)
  return (
    <div className={css.applied}>
      {state.aiPaused ? (
        <span className={`${css.pill} ${css.rose}`}>
          <LiveIcon name="pause" size={12} />
          {t('state.paused')}
        </span>
      ) : null}
      {state.aiPaused ? <Button variant="outline" size="sm" onClick={() => { send({ type: 'resume_ai' }) }}>{t('state.resume')}</Button> : null}
      {state.activityOverride === null ? null : (
        <span className={css.pill}>{t('state.goto', { order: goto === null ? state.activityOverride : goto.order })}</span>
      )}
      {state.toolGrants.map((tool) => {
        const label = props.toolLabel(tool as LessonToolId)
        return (
          <span key={tool} className={css.pill}>
            {t('state.tool', { tool: label })}
            <button type="button" className={css.pillButton} aria-label={t('state.toolOff', { tool: label })} onClick={() => { send({ type: 'tool_off', tool }) }}>
              <LiveIcon name="x" size={10} />
            </button>
          </span>
        )
      })}
      <Button variant="outline" size="sm" onClick={() => { send({ type: 'clear' }) }}>{t('state.clear')}</Button>
      {error === null ? null : <span className={css.error} role="alert">{error}</span>}
    </div>
  )
}

function StageSum(props: { readonly view: LiveView; readonly summary: ClassLessonSummary | null; readonly t: LiveT }): ReactNode {
  const { view, summary, t } = props
  const stages = stageSummary(view, summary)
  if (stages.length === 0) return null
  return (
    <div className={css.stageSum} style={stagesStyle(stages.length)}>
      {stages.map(stage => (
        <div key={stage.stage}>
          <small>{stage.name}</small>
          <b>{t('stage.count', { count: stage.count })}</b>
        </div>
      ))}
    </div>
  )
}

function Filters(props: {
  readonly students: readonly LiveStudent[]
  readonly filter: LiveFilter
  readonly onFilter: (filter: LiveFilter) => void
  readonly t: LiveT
}): ReactNode {
  const counts = filterCounts(props.students)
  return (
    <div className={css.filters}>
      {LIVE_FILTERS.filter(filter => filter === 'all' || filter === props.filter || counts[filter] > 0).map(filter => (
        <button key={filter} type="button" className={css.cx} aria-pressed={filter === props.filter} onClick={() => { props.onFilter(filter) }}>
          {filter === props.filter ? <LiveIcon name="check" size={12} /> : null}
          {props.t(filterKey(filter), { count: counts[filter] })}
        </button>
      ))}
    </div>
  )
}

function Roster(props: {
  readonly view: LiveView
  readonly summary: ClassLessonSummary | null
  readonly filter: LiveFilter
  readonly selected: ClassUserId | null
  readonly onSelect: (student: ClassUserId) => void
  readonly t: LiveT
}): ReactNode {
  const { view, t } = props
  if (view.students.length === 0) return <p className={css.notice}>{t('roster.empty')}</p>
  const shown = view.students.filter(student => matchesFilter(student, props.filter))
  if (shown.length === 0) return <p className={css.notice}>{t('roster.filterEmpty')}</p>
  const total = stageTotal(props.summary, view.students)
  return (
    <div className={css.roster} style={stagesStyle(total)}>
      {shown.map(student => (
        <StudentCell
          key={student.studentId}
          student={student}
          summary={props.summary}
          total={total}
          selected={student.studentId === props.selected}
          onSelect={() => { props.onSelect(student.studentId) }}
          t={t}
        />
      ))}
    </div>
  )
}

function StudentCell(props: {
  readonly student: LiveStudent
  readonly summary: ClassLessonSummary | null
  readonly total: number
  readonly selected: boolean
  readonly onSelect: () => void
  readonly t: LiveT
}): ReactNode {
  const { student } = props
  const alert = student.openAlerts[0]
  const line = studentLine(student, props.summary)
  const stage = student.stage ?? -1
  const classes = [css.stu, alert === undefined ? '' : css.flag, student.stage === null ? css.off : ''].filter(Boolean).join(' ')
  return (
    <button type="button" className={classes} aria-pressed={props.selected} onClick={props.onSelect} data-literacy-student-cell={student.studentId}>
      <span className={css.stuTop}>
        <span className={css.n}>{student.number === null ? '' : student.number}</span>
        <span className={css.name}>{student.name}</span>
        {alert === undefined ? null : <LiveIcon name={alert.kind === 'help' ? 'hand' : 'alertC'} size={14} />}
        {student.studentPaused ? <span className={css.paused} title={props.t('panel.paused')}><LiveIcon name="pause" size={14} /></span> : null}
      </span>
      <span className={css.sdots} aria-hidden="true">
        {Array.from({ length: props.total }, (_unused, index) => (
          <i key={index} className={stage > index ? css.done : stage === index ? css.now : undefined} />
        ))}
      </span>
      <small>{line.kind === 'text' ? say(props.t, line.text) : line.text}</small>
    </button>
  )
}
