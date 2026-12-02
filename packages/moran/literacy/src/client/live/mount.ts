/**
 * 실시간 보기(시안 `#w10`)의 Client 기여: 사전 `literacyLive`, 선생님 화면 `main` `literacy-live`와 진입 서비스 `literacyLive`,
 * 토스트(`shell.overlay`), 학생 수업 대화의 '선생님 힌트' 카드(Chat 노드 `literacy-hint`).
 * 각 기여는 자기가 쓰는 서비스가 있을 때만 붙는다. 머리 줄 'N교시 진행 중'의 교시 표는 반 배포 Remote(`literacyDeploy.teacherClasses`)가
 * 있을 때 화면이 처음 붙을 때 한 번 읽는다. 없거나 실패하면 교시를 보이지 않는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@morancode/literacy/remote'
import type { ControlRequest, ControlResult, DeploySchedule, TeacherClasses } from '@morancode/literacy/types'
import { hasCopy, type CopyDetails } from '../deploy/text.ts'
import { NS as HUB_NS } from '../locales.ts'
import { HINT_CARD_NODE, hintCardDefinition, HintCardNode } from './HintCard.tsx'
import { LivePage, type LivePageInjected } from './LivePage.tsx'
import { createLiveToast, LiveToast } from './LiveToast.tsx'
import { de, en, es, fr, ja, ko, NS, pt, ru, zh, type LiveKey } from './locales.ts'
import type { LiveTarget } from './model.ts'
import { createLiveSource, documentVisibility, type LiveRemote } from './source.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 실시간 보기와 학생 '선생님 힌트' 카드 문구. */
    'literacyLive': LiveKey
  }
}

/** 실시간 보기 진입. 허브의 '지금 열린 수업' 카드 '실시간 보기' 단추가 부른다. */
export interface LiveNavigator {
  /**
   * 실시간 보기 화면으로 옮기고 그 배포 · 반을 연다.
   * @param target - 배포와 반. `null`이면 가장 최근에 연 배포.
   */
  open(target: LiveTarget | null): void
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 실시간 보기 진입(선생님). 반 서비스 Remote가 올라 있을 때만 있다. `ctx.get('literacyLive')`로 읽는다. */
    literacyLive: LiveNavigator
  }
}

/** 실시간 보기 `main` 키. 레일 줄은 두지 않는다(허브에서 들어온다). */
export const LIVE_PANEL_ID = 'literacy-live' as MainPanelId

/** 반 서비스 Remote 가운데 이 화면이 부르는 것. */
export interface LiveClassroomRemote extends LiveRemote {
  /**
   * 학생 한 명의 대화 한 쪽.
   * @see LivePageInjected.messages
   */
  readonly sessionMessages: LivePageInjected['messages']
  /**
   * 지시를 보낸다.
   * @param deploymentId - 배포.
   * @param request - 지시.
   * @returns 만든 지시와 상태.
   */
  sendControl(deploymentId: Parameters<LiveRemote['live']>[0], request: ControlRequest): Promise<RemoteResult<ControlResult>>
}

/** 반 배포 Remote 가운데 이 화면이 부르는 것(교시 표). */
export interface LiveScheduleRemote {
  /**
   * 선생님 반 배포와 교시 표.
   * @returns 반 배포.
   */
  teacherClasses(): Promise<RemoteResult<TeacherClasses>>
}

/** 교시 표를 한 번 읽어 두는 곳. */
export interface LiveSchedule {
  /** 교시 표. 읽기 전 · 실패 · Remote 없음은 `null`. */
  readonly snapshot: ReturnType<typeof createSnapshotStore<DeploySchedule | null>>
  /**
   * 아직 받지 않았으면 읽는다(겹쳐 읽지 않고, 실패하면 다음 부름에 다시 읽는다).
   * @param remote - 반 배포 Remote. 없으면 읽지 않는다.
   */
  load(remote: LiveScheduleRemote | undefined): void
}

/**
 * 교시 표 읽기를 만든다.
 * @returns 교시 표 읽기.
 */
export function createLiveSchedule(): LiveSchedule {
  const snapshot = createSnapshotStore<DeploySchedule | null>(null, { flush: 'sync' })
  let loading = false
  return {
    snapshot,
    load(remote) {
      if (remote === undefined || loading || snapshot.getSnapshot() !== null) return
      loading = true
      void remote.teacherClasses().then((result) => {
        loading = false
        if (result.ok) snapshot.set(result.value.schedule)
      })
    },
  }
}

/**
 * Remote 실패를 화면 글로. 반 서비스 실패(`literacy/classroom`)는 그 실패의 화면 언어 문구를 붙인다.
 * 그 코드의 details 선언은 Host 모듈에만 있어 여기서는 wire 값으로 확인한다.
 * @param lead - 앞 문장.
 * @param error - 실패.
 * @param resolve - 화면 언어로 고르기.
 * @returns 글.
 */
export function failureText(lead: string, error: RemoteFailure, resolve: (text: CopyDetails['copy']) => string): string {
  const details: unknown = error.details
  return hasCopy(details) ? `${lead} ${resolve(details.copy)}` : lead
}

/**
 * 실시간 보기 기여를 붙인다.
 * @param ctx - Client 플러그인 수명(`slots` · `locale` 주입).
 */
export function mountLive(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-literacy: live dictionaries')

  ctx.inject(['uiConversation'], (scope) => {
    scope.effect(() => scope.uiConversation.events.register(hintCardDefinition), 'moran-literacy: hint card node')
    scope.slots.inject('conversation.chat.node', () => scope.slots.register({ name: 'conversation.chat.node', key: HINT_CARD_NODE, locale: NS }, HintCardNode))
  })

  ctx.inject(['remote.literacyClassroom', 'layout'], (scope) => {
    const t = scope.locale.bind(NS)
    const hub = scope.locale.bind(HUB_NS)
    const resolve = (text: { readonly en: string; readonly ko: string }): string => scope.locale.resolveText(text)
    const remote: LiveClassroomRemote = scope.remote.literacyClassroom
    const source = createLiveSource(remote, documentVisibility(document))
    scope.effect(() => () => { source.dispose() }, 'moran-literacy: live source')
    const toast = createLiveToast()
    const schedule = createLiveSchedule()
    let scheduleRemote: LiveScheduleRemote | undefined
    scope.inject(['remote.literacyDeploy'], (deploy) => {
      deploy.effect(() => {
        scheduleRemote = deploy.remote.literacyDeploy
        return () => { scheduleRemote = undefined }
      }, 'moran-literacy: live schedule remote')
    })

    const deploymentOf = () => {
      const now = source.snapshot.getSnapshot()
      return now.kind === 'ready' ? now : undefined
    }
    const injected: LivePageInjected = {
      hooks: { live: source.snapshot, schedule: schedule.snapshot },
      source: {
        ...source,
        attach: () => {
          schedule.load(scheduleRemote)
          return source.attach()
        },
      },
      messages: (sessionId, query) => remote.sessionMessages(sessionId, query),
      toolLabel: tool => hub(`studio.scope.tool.${tool}`),
      async sendHint(student, text) {
        const ready = deploymentOf()
        if (ready === undefined) return t('hint.failed')
        const result = await remote.sendControl(ready.lesson.deployment.id, { type: 'hint', studentId: student.studentId, text })
        if (!result.ok) return failureText(t('hint.failed'), result.error, resolve)
        toast.show(t('hint.sent', { name: student.name }))
        return null
      },
      async pauseStudent(student, type) {
        const failed = t(type === 'pause_ai' ? 'pause.failed' : 'resume.failed')
        const ready = deploymentOf()
        if (ready === undefined) return failed
        const result = await remote.sendControl(ready.lesson.deployment.id, { type, studentId: student.studentId })
        if (!result.ok) return failureText(failed, result.error, resolve)
        source.applyStudent(student.studentId, { aiPaused: result.value.state.aiPaused, studentPaused: type === 'pause_ai' })
        toast.show(t(type === 'pause_ai' ? 'pause.sent' : 'resume.sent', { name: student.name }))
        return null
      },
      async sendClassControl(request) {
        const ready = deploymentOf()
        if (ready === undefined) return t('apply.failed')
        const scoped: ControlRequest = ready.classroomId === null ? request : { ...request, classroomId: ready.classroomId }
        const result = await remote.sendControl(ready.lesson.deployment.id, scoped)
        if (!result.ok) return failureText(t('apply.failed'), result.error, resolve)
        source.applyState(result.value.state)
        return null
      },
    }

    const navigator: LiveNavigator = {
      open(target) {
        void source.open(target)
        scope.layout.selectPanel(LIVE_PANEL_ID)
      },
    }
    const unprovide = scope.reflect.provide('literacyLive', navigator)
    scope.effect(() => () => { void unprovide() }, 'moran-literacy: live navigator')

    scope.slots.inject('main', () => scope.slots.register({ name: 'main', key: LIVE_PANEL_ID, locale: NS, inject: () => injected }, LivePage))
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'moran-literacy.live-toast',
      locale: NS,
      inject: () => ({ hooks: toast.hooks, dismiss: toast.dismiss }),
    }, LiveToast))
  })
}
