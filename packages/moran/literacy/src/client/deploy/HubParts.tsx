/**
 * 선생님 허브의 반 배포 조각(시안 `teacherHub()` · `teacherHub({ scheduled })`): '지금 열린 수업' 카드와, 내 수업 카드 발 줄의
 * 반 · 여는 때 · '여는 때 바꾸기'. 참여 인원 · 도움 요청 수는 반 데이터를 읽을 때 실시간 보기를 한 번 읽어 채운다(못 읽으면 `–`).
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClassDeploymentSummary, ClassroomRef, DeploymentId, LessonId, TeacherClasses } from '@morancode/literacy/types'
import { LessonCard, type LiteracyT } from '../parts.tsx'
import css from './Class.module.css'
import hubCss from '../Hub.module.css'
import { readOpensAt } from './schedule.ts'
import { classesText, whenText, type ClassText } from './text.ts'

/** '지금 열린 수업' 카드 하나: 배포의 반 하나(코드로만 받는 배포는 반 없이 하나). */
export interface LiveClassEntry {
  /** React key. */
  readonly key: string
  /** 배포. */
  readonly deployment: ClassDeploymentSummary
  /** 반. 코드로만 받는 배포면 `null`. */
  readonly classroom: ClassroomRef | null
  /** 수업 이름. */
  readonly lessonTitle: string
  /** 반 학생 수. 모르면 `null`. */
  readonly total: number | null
}

/** 허브가 그리는 반 배포. */
export interface TeacherHubView {
  /** 지금 열린 배포의 반들. */
  readonly live: readonly LiveClassEntry[]
  /** 수업 폴더마다 가장 최근의 닫히지 않은 배포. */
  readonly byFolder: ReadonlyMap<LessonId, ClassDeploymentSummary>
}

/**
 * 반 배포 목록에서 허브 값을 만든다.
 * @param classes - 반 배포 목록.
 * @param now - 지금(밀리초).
 * @returns 열린 배포의 반과 수업 폴더별 배포.
 */
export function teacherHubView(classes: TeacherClasses, now: number): TeacherHubView {
  const totals = new Map(classes.classrooms.map(classroom => [classroom.id, classroom.studentCount]))
  const live: LiveClassEntry[] = []
  const byFolder = new Map<LessonId, ClassDeploymentSummary>()
  for (const { folder, lesson } of classes.lessons) {
    const open = lesson.deployments.filter(deployment => deployment.closedAt === null)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    if (folder !== null && open[0] !== undefined) byFolder.set(folder, open[0])
    for (const deployment of open) {
      if (deployment.opensAt !== null && Date.parse(deployment.opensAt) > now) continue
      const rooms: readonly (ClassroomRef | null)[] = deployment.classrooms.length === 0 ? [null] : deployment.classrooms
      for (const classroom of rooms) {
        live.push({
          key: `${deployment.id}:${classroom === null ? '' : classroom.id}`,
          deployment,
          classroom,
          lessonTitle: lesson.title,
          total: classroom === null ? null : totals.get(classroom.id) ?? null,
        })
      }
    }
  }
  return { live, byFolder }
}

/** 허브 카드 동작. 없으면 단추가 잠긴다. */
export interface TeacherClassActions {
  /** 실시간 보기를 연다. */
  readonly openLive?: (deploymentId: DeploymentId, classroom: ClassroomRef | null) => void
  /** 여는 때 바꾸기 창을 연다. */
  readonly reschedule?: (deployment: ClassDeploymentSummary) => void
}

/**
 * '지금 열린 수업' 카드들.
 * @param props - 열린 배포의 반, 글, 허브 번역, 동작.
 * @returns 카드 목록.
 */
export function LiveClassCards(props: {
  readonly entries: readonly LiveClassEntry[]
  readonly pulse: ReadonlyMap<string, { readonly joined: number; readonly help: number }>
  readonly schedule: TeacherClasses['schedule']
  readonly text: ClassText
  readonly t: LiteracyT
  readonly actions: TeacherClassActions
}): ReactNode {
  const { text, actions } = props
  const open = actions.openLive
  return props.entries.map((entry) => {
    const period = entry.deployment.opensAt === null ? null : readOpensAt(entry.deployment.opensAt, props.schedule).period
    const pulse = props.pulse.get(entry.key)
    const meta = [
      ...period === null ? [] : [text.t('period.option', { period })],
      ...entry.total === null ? [] : [text.t('hub.live.joined', { joined: pulse === undefined ? '–' : pulse.joined, total: entry.total })],
    ]
    const help = pulse === undefined ? 0 : pulse.help
    return (
      <LessonCard
        key={entry.key}
        tone="live"
        icon="users"
        name={entry.classroom === null ? entry.lessonTitle : text.t('hub.live.title', { classroom: entry.classroom.name, name: entry.lessonTitle })}
        meta={meta}
        domains={[]}
        t={props.t}
        {...help === 0 ? {} : { badge: <span className={`${hubCss.status} ${hubCss.invalid}`}>{text.t('hub.live.help', { count: help })}</span> }}
        foot={(
          <Button
            variant="primary"
            size="sm"
            disabled={open === undefined}
            onClick={open === undefined ? undefined : () => { open(entry.deployment.id, entry.classroom) }}
          >
            {text.t('hub.live.open')}
          </Button>
        )}
      />
    )
  })
}

/**
 * 내 수업 카드 발 줄: 열리기 전이면 '반 · 여는 때에 열려요'와 '여는 때 바꾸기', 열렸으면 반.
 * @param props - 배포, 교시 표, 지금, 글, 동작.
 * @returns 발 줄 내용.
 */
export function DeploymentFoot(props: {
  readonly deployment: ClassDeploymentSummary
  readonly schedule: TeacherClasses['schedule']
  readonly now: number
  readonly text: ClassText
  readonly actions: TeacherClassActions
}): ReactNode {
  const { deployment, text } = props
  const reschedule = props.actions.reschedule
  const classes = deployment.classrooms.length === 0 ? text.t('done.codeOnly') : classesText(deployment.classrooms)
  const scheduled = deployment.opensAt !== null && Date.parse(deployment.opensAt) > props.now
  return (
    <>
      <span className={`${css.when} ${hubCss.meta}`}>
        {scheduled ? text.t('hub.scheduled', { classes, when: whenText(text, deployment.opensAt as string, props.schedule) }) : classes}
      </span>
      {scheduled ? (
        <Button
          variant="outline"
          size="sm"
          disabled={reschedule === undefined}
          onClick={reschedule === undefined ? undefined : () => { reschedule(deployment) }}
        >
          {text.t('hub.reschedule')}
        </Button>
      ) : null}
    </>
  )
}
