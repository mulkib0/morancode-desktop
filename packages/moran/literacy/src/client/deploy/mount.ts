/**
 * 반 배포 · 받기의 Client 기여: 사전 `literacyClass`, 창 넷(배포 · 여는 때 바꾸기 · 수업 추가 확인 · 수업 코드, `shell.overlay`),
 * 허브와 레일 칸이 읽는 반 데이터 원천, 허브 동작. 창은 Remote `literacyDeploy` · `literacyClassroom`과 작업 공간 서비스가
 * 있을 때만 붙고, 그동안 허브 동작은 아무것도 하지 않는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@morancode/literacy/remote'
import type { ClassDeploymentSummary, DeploySchedule, InboxItem, LessonId } from '@morancode/literacy/types'
import type {} from '../live/mount.ts'
import { createReceiveControl, type ReceiveControl } from '../receive/control.ts'
import { ReceiveDialog, type ReceiveDialogInjected } from '../receive/ReceiveDialog.tsx'
import type { TodayActions } from '../receive/TodayCards.tsx'
import { createClassSource, type ClassRemote, type ClassSource } from './class-source.ts'
import { createDeployControl, type DeployControl } from './control.ts'
import { DeployDialog, type DeployDialogInjected } from './DeployDialog.tsx'
import type { TeacherClassActions } from './HubParts.tsx'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type ClassKey } from './locales.ts'
import { RescheduleDialog, type RescheduleDialogInjected } from './RescheduleDialog.tsx'
import type { ClassText } from './text.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 반 배포 · 받기 창과 허브 조각 문구. */
    'literacyClass': ClassKey
  }
}

/** 허브와 스튜디오가 쓰는 반 배포 · 받기 기여. */
export interface ClassContributions {
  /**
   * 수업 하나의 '반에 배포' 창을 연다. 스튜디오 '반에 배포' 단추(U3)가 부른다.
   * @param lessonId - 선생님 수업 폴더.
   */
  open(lessonId: LessonId): void
  /** 허브 · 레일 칸이 읽는 반 데이터. */
  readonly source: ClassSource
  /** 허브 반 배포 카드 동작. */
  readonly teacher: TeacherClassActions
  /** 학생 오늘 할 수업 카드 동작. */
  readonly student: TodayActions & {
    /** 수업 코드 창을 연다. */
    readonly enterCode: () => void
  }
  /** 화면 언어의 글 만들기. */
  readonly text: () => ClassText
  /**
   * 배포 창 열기(스튜디오 점검 탭 '반에 배포'). 창이 붙어 있지 않으면(반 배포 Remote · 작업 공간 서비스가 없으면) 단추가 잠기게 `undefined`.
   * @returns 열기 동작 또는 `undefined`.
   */
  readonly opener: () => { open(lessonId: LessonId): void } | undefined
}

/** 지금 붙어 있는 창 동작. */
interface Mounted {
  readonly deploy: DeployControl
  readonly receive: ReceiveControl
  readonly classes: ClassRemote
}

/**
 * 반 배포 · 받기 기여를 붙인다.
 * @param ctx - `slots` · `locale`이 주입된 Client 컨텍스트.
 * @param hub - 허브를 다시 읽는다(반 데이터도 다시 읽는다).
 * @returns 허브 · 스튜디오가 쓰는 기여.
 */
export function mountDeploy(ctx: Context, hub: { readonly refresh: () => void }): ClassContributions {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: class dictionaries')
  const t = ctx.locale.bind(NS)
  const resolve = (copy: { readonly en: string; readonly ko: string }): string => ctx.locale.resolveText(copy)
  const locale = (): string => ctx.locale.getLocale().active
  const logger = ctx.logger('moran-literacy')
  let mounted: Mounted | undefined
  let schedule: DeploySchedule | undefined

  const source = createClassSource(() => mounted?.classes, (code) => { logger.warn('class data unavailable', code) })
  ctx.effect(() => source.snapshot.subscribe(() => {
    const now = source.snapshot.getSnapshot()
    if (now.kind !== 'none') schedule = now.kind === 'teacher' ? now.classes.schedule : now.inbox.schedule
  }), 'moran-literacy: class schedule')

  ctx.inject(['remote.literacyDeploy', 'remote.literacyClassroom', 'uiWorkspace'], (scope) => {
    const deployRemote = scope.remote.literacyDeploy
    const classroom = scope.remote.literacyClassroom
    const deploy = createDeployControl({
      prepareDeploy: lessonId => deployRemote.prepareDeploy(lessonId),
      deployLesson: request => deployRemote.deployLesson(request),
      updateDeployment: (id, update) => classroom.updateDeployment(id, update),
    }, hub.refresh)
    const receive = createReceiveControl({
      remote: {
        openReceivedLesson: id => deployRemote.openReceivedLesson(id),
        addLesson: id => classroom.addLesson(id),
        redeemCode: code => classroom.redeemCode(code),
      },
      openSession: (sessionId) => { scope.uiWorkspace.openSession(sessionId) },
      changed: hub.refresh,
    })
    scope.effect(() => {
      mounted = {
        deploy,
        receive,
        classes: {
          teacherClasses: () => deployRemote.teacherClasses(),
          studentInbox: () => deployRemote.studentInbox(),
          live: (id, query) => classroom.live(id, query),
        },
      }
      return () => { mounted = undefined }
    }, 'moran-literacy: class controls')
    const now = (): number => Date.now()
    const deployInjected: DeployDialogInjected = {
      hooks: { deployDialog: deploy.dialog },
      control: deploy,
      resolve,
      locale,
      now,
      copy: async (value) => { await navigator.clipboard.writeText(value) },
    }
    const rescheduleInjected: RescheduleDialogInjected = { hooks: { reschedule: deploy.reschedule }, control: deploy, resolve, locale, now }
    const receiveInjected: ReceiveDialogInjected = { hooks: { receive: receive.state }, control: receive, resolve, locale }
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'moran-literacy.deploy', locale: NS, inject: () => deployInjected }, DeployDialog))
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'moran-literacy.reschedule', locale: NS, inject: () => rescheduleInjected }, RescheduleDialog))
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'moran-literacy.receive', locale: NS, inject: () => receiveInjected }, ReceiveDialog))
    hub.refresh()
  })

  const withMounted = (run: (current: Mounted) => void): void => {
    if (mounted === undefined) logger.warn('class actions are not mounted')
    else run(mounted)
  }
  return {
    open: (lessonId) => { withMounted((current) => { current.deploy.open(lessonId) }) },
    source,
    teacher: {
      openLive: (deploymentId, classroom) => {
        const live = ctx.get('literacyLive')
        if (live === undefined) logger.warn('live view is not mounted')
        else live.open(classroom === null ? { deploymentId } : { deploymentId, classroomId: classroom.id })
      },
      reschedule: (deployment: ClassDeploymentSummary) => {
        withMounted((current) => { if (schedule !== undefined) current.deploy.openReschedule(deployment, schedule) })
      },
    },
    student: {
      review: (item: InboxItem) => { withMounted((current) => { if (schedule !== undefined) current.receive.review(item, schedule) }) },
      start: (deploymentId) => { withMounted((current) => { void current.receive.start(deploymentId) }) },
      enterCode: () => { withMounted((current) => { if (schedule !== undefined) current.receive.enterCode(schedule) }) },
    },
    text: () => ({ t, locale: locale(), resolve }),
    opener: () => {
      const current = mounted
      return current === undefined ? undefined : { open: (lessonId) => { current.deploy.open(lessonId) } }
    },
  }
}
