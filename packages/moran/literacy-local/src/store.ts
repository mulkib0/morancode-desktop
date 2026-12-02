/**
 * 로컬 반 규칙 엔진. moran.school 서버 계약(`/api/cli/literacy/*`)의 권한 · 수업 코드 · 버전 · 중계 커서 · 반 전체 적용 접기 ·
 * 제출 · 검토 · 나누기 규칙을 상태 파일 위에 그대로 구현한다. 한 컴퓨터 안의 실행들이 한 학교 · 한 반을 함께 쓴다:
 * 선생님은 모두 그 반을 맡고, 학생은 처음 쓸 때 그 반에 든다(출석 번호는 들어온 차례).
 * 실패는 서버와 같은 코드와 HTTP 상태를 실은 `LiteracyClassroomError`다.
 * @module @morancode/literacy-local/store
 */

import { randomInt, randomUUID } from 'node:crypto'
import { brandString } from '@deepseek-ai/dsh-brand'
import { LiteracyClassroomError } from '@morancode/literacy'
import { checkVersionFiles, compareCursor, compareVersionLabels, controlReaches, foldControlState, generateLessonCode, measureBytes, nextSeoulMidnight, nextVersionLabel, normalizeLessonCode, watchAccepts } from '@morancode/literacy/classroom'
import type {
  TeacherControl,
  ClassLessonId,
  ClassroomId,
  ClassSessionId,
  ClassUserId,
  ClassVersionId,
  DeploymentId,
  OrganizationId,
  RelayCursor,
  ShareCursor,
  ShareId,
  SubmissionId,
  TeacherControlAudience,
  ClassDeployment,
  ClassDeploymentSummary,
  ClassLesson,
  ClassroomProfile,
  ClassroomServerErrorCode,
  ClassSession,
  ClassShare,
  ClassState,
  ClassSubmission,
  ClassSubmissionDetail,
  ClassVersion,
  ControlRequest,
  ControlResult,
  DeployRequest,
  DeployUpdate,
  ImportResult,
  Inbox,
  InboxItem,
  LiteracyRole,
  LiveQuery,
  LiveView,
  ReflectionView,
  ReviewRequest,
  SessionMessages,
  SessionMessagesQuery,
  SessionStartRequest,
  ShareList,
  ShareQuery,
  ShareRequest,
  SubmissionBundle,
  SyncRequest,
  SyncResult,
  VersionContent,
  VersionPublishRequest,
} from '@morancode/literacy'
import type { LocalClassroomSpec } from './config.ts'
import type {
  LocalControl,
  LocalDeployment,
  LocalEvent,
  LocalInboxEntry,
  LocalSession,
  LocalShare,
  LocalState,
  LocalStateFile,
  LocalSubmission,
  LocalVersion,
} from './state.ts'
import { buildReflection, bundleActivityIds, suggestLevels } from './views.ts'

/** 서버 계약의 실패 코드별 HTTP 상태(§9 주석). 로컬 제공자도 같은 상태를 싣는다. */
export const CLASSROOM_ERROR_STATUS: Readonly<Record<ClassroomServerErrorCode, number>> = {
  literacy_disabled: 404, invalid_token: 401, invalid_request: 400, role_forbidden: 403, classroom_inactive: 403,
  classroom_forbidden: 403, not_found: 404, code_not_found: 404, file_type_blocked: 400, invalid_path: 400,
  lesson_manifest_missing: 400, too_large: 413, too_many_files: 413, upload_missing: 422, integrity: 422, version_expired: 410,
  version_not_ready: 409, lesson_locked: 403, lesson_not_added: 409, deployment_closed: 410, watch_scope: 409,
  submission_reviewed: 409, remix_forbidden: 403, rate_limited: 429, server_error: 500, backend_unavailable: 503,
}

/** 이 요청을 보낸 사람. */
export interface LocalActor {
  /** 사용자 id. */
  readonly id: string
  /** 표시 이름. */
  readonly name: string
  /** 아이디. */
  readonly username: string
  /** 역할. */
  readonly role: LiteracyRole
}

/** 코드 등록 시도 제한: 10분에 10번. */
const REDEEM_WINDOW_MS = 10 * 60_000
const REDEEM_LIMIT = 10
/** 실시간 보기 첫 조회가 보이는 최근 알림 범위. */
const LIVE_ALERT_WINDOW_MS = 20 * 60_000
/** 한 쪽 나눔 수 · 메시지 수(서버 계약). */
const SHARE_PAGE = 50
const MESSAGE_PAGE = 50

function fail(code: ClassroomServerErrorCode): never {
  throw new LiteracyClassroomError(code, { status: CLASSROOM_ERROR_STATUS[code] })
}

function need<T>(value: T | undefined, code: ClassroomServerErrorCode = 'not_found'): T {
  return value === undefined ? fail(code) : value
}

function role(actor: LocalActor, expected: LiteracyRole): void {
  if (actor.role !== expected) fail('role_forbidden')
}

function textWithin(value: string, max: number, allowEmpty = false): string {
  const text = value.trim()
  if ((!allowEmpty && text.length === 0) || text.length > max) fail('invalid_request')
  return text
}

const iso = (date: Date): string => date.toISOString()

/** 로컬 반 규칙 엔진. 메서드는 제공자 메서드와 같고 앞에 요청한 사람을 받는다. */
export class LocalClassroomStore {
  /**
   * @param file - 상태 파일.
   * @param spec - 푼 설정.
   */
  constructor(private readonly file: LocalStateFile, private readonly spec: LocalClassroomSpec) {}

  /**
   * 이 계정의 역할 · 학교 · 반 · 한도.
   * @param actor - 요청한 사람.
   * @returns `GET me`.
   */
  async profile(actor: LocalActor): Promise<ClassroomProfile> {
    return await this.run(actor, (state) => {
      const classroom = { id: brandString<ClassroomId>(state.classroom.id), name: state.classroom.name }
      return {
        user: { id: brandString<ClassUserId>(actor.id), username: actor.username, role: actor.role },
        organization: { id: brandString<OrganizationId>(state.organization.id), name: state.organization.name },
        classrooms: actor.role === 'teacher' ? [{ ...classroom, studentCount: students(state).length }] : null,
        classroom: actor.role === 'student' ? classroom : null,
        limits: structuredClone(this.spec.limits),
      }
    })
  }

  /**
   * 선생님 자기 수업 목록.
   * @param actor - 선생님.
   * @returns `GET lessons`, 최근에 바뀐 순.
   */
  async listLessons(actor: LocalActor): Promise<ClassLesson[]> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      return state.lessons
        .filter(lesson => lesson.ownerId === actor.id)
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(lesson => lessonView(state, lesson.id, this.spec.joinUrlBase))
    })
  }

  /**
   * 새 수업을 만든다.
   * @param actor - 선생님.
   * @param title - 수업 이름(1~120자).
   * @returns `POST lessons`. 부를 때마다 새 수업이다.
   */
  async createLesson(actor: LocalActor, title: string): Promise<ClassLesson> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const now = iso(new Date())
      const id = randomUUID()
      state.lessons.push({ id, ownerId: actor.id, title: textWithin(title, 120), createdAt: now, updatedAt: now, forkedFrom: null })
      return lessonView(state, id, this.spec.joinUrlBase)
    })
  }

  /**
   * 파일을 한도로 거르고, 자료를 묶음 사본에 둔 뒤 버전을 확정한다.
   * @param actor - 수업 주인.
   * @param lessonId - 수업.
   * @param request - 바뀐 점 · 요약 · 파일.
   * @returns 확정된 버전.
   */
  async publishVersion(actor: LocalActor, lessonId: string, request: VersionPublishRequest): Promise<ClassVersion> {
    role(actor, 'teacher')
    const changes = textWithin(request.changes, 500, true)
    const files = checkVersionFiles(request.files, this.spec.limits)
    for (const file of files) if (file.kind === 'blob') await this.file.putBlob(file.sha256, file.data)
    return await this.run(actor, (state) => {
      const lesson = need(state.lessons.find(item => item.id === lessonId && item.ownerId === actor.id))
      const labels = state.versions.filter(version => version.lessonId === lessonId).map(version => version.label)
      const latest = labels.toSorted(compareVersionLabels).at(-1) ?? null
      const now = iso(new Date())
      const version: LocalVersion = {
        id: randomUUID(), lessonId, label: nextVersionLabel(latest, request.bump ?? 'minor'), changes, status: 'ready',
        createdAt: now, readyAt: now, summary: structuredClone(request.summary),
        totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
        files: files.map(file => file.kind === 'text'
          ? { path: file.path, kind: 'text', bytes: file.bytes, sha256: file.sha256, content: file.content }
          : { path: file.path, kind: 'blob', bytes: file.bytes, sha256: file.sha256, contentType: file.contentType }),
      }
      state.versions.push(version)
      lesson.updatedAt = now
      return versionView(version)
    })
  }

  /**
   * 버전 파일을 읽고 자료의 크기 · 해시를 대조한다.
   * @param actor - 수업 주인 · 나눔을 볼 수 있는 선생님 · 묶인 대화나 열린 배포가 있는 학생.
   * @param versionId - 버전.
   * @returns 파일.
   */
  async downloadVersion(actor: LocalActor, versionId: string): Promise<VersionContent> {
    const { version, lessonTitle } = await this.run(actor, (state) => {
      const found = need(state.versions.find(item => item.id === versionId))
      const lesson = need(state.lessons.find(item => item.id === found.lessonId))
      if (actor.role === 'teacher') {
        if (lesson.ownerId !== actor.id && !state.shares.some(share => share.versionId === versionId)) fail('not_found')
      } else if (!state.sessions.some(session => session.studentId === actor.id && session.versionId === versionId)) {
        const deployment = need(visibleDeployments(state, actor.id).find(item => item.versionId === versionId))
        if (isLocked(deployment, new Date())) fail('lesson_locked')
      }
      if (found.status !== 'ready') fail('version_not_ready')
      return { version: found, lessonTitle: lesson.title }
    })
    const files: VersionContent['files'] = []
    for (const file of version.files) {
      if (file.kind === 'text') {
        files.push({ ...file })
        continue
      }
      const data = await this.file.getBlob(file.sha256)
      const measured = data === undefined ? undefined : measureBytes(data)
      if (data === undefined || measured?.sha256 !== file.sha256 || measured.bytes !== file.bytes) {
        throw new LiteracyClassroomError('download_integrity', { path: file.path })
      }
      files.push({ ...file, data })
    }
    return { version: versionView(version), lessonTitle, files }
  }

  /**
   * 반에 배포한다.
   * @param actor - 수업 주인.
   * @param request - 버전 · 반 · 여는 때.
   * @returns 배포. 수업 코드는 살아 있는 배포 사이에서 겹치지 않는다.
   */
  async deploy(actor: LocalActor, request: DeployRequest): Promise<ClassDeployment> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      if (request.classroomIds.length > 20) fail('invalid_request')
      const version = ownedVersion(state, actor.id, request.versionId)
      for (const id of request.classroomIds) if (id !== state.classroom.id) fail('classroom_forbidden')
      const live = new Set(state.deployments.filter(item => item.closedAt === null).map(item => item.code))
      let code = generateLessonCode(randomInt)
      while (live.has(code)) code = generateLessonCode(randomInt)
      const deployment: LocalDeployment = {
        id: randomUUID(), lessonId: version.lessonId, ownerId: actor.id, versionId: version.id,
        classroomIds: [...new Set(request.classroomIds)], code, opensAt: request.opensAt, closedAt: null, createdAt: iso(new Date()),
      }
      state.deployments.push(deployment)
      return this.deploymentView(state, deployment)
    })
  }

  /**
   * 배포를 바꾼다.
   * @param actor - 배포한 선생님.
   * @param deploymentId - 배포.
   * @param update - 바꿀 칸.
   * @returns 바뀐 배포.
   */
  async updateDeployment(actor: LocalActor, deploymentId: string, update: DeployUpdate): Promise<ClassDeployment> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const deployment = ownedDeployment(state, actor.id, deploymentId)
      if (deployment.closedAt !== null) fail('deployment_closed')
      if (Object.keys(update).length === 0) fail('invalid_request')
      if (update.versionId !== undefined) {
        const version = ownedVersion(state, actor.id, update.versionId)
        if (version.lessonId !== deployment.lessonId) fail('not_found')
        deployment.versionId = version.id
      }
      for (const id of [...update.addClassroomIds ?? [], ...update.removeClassroomIds ?? []]) if (id !== state.classroom.id) fail('classroom_forbidden')
      const classrooms = new Set([...deployment.classroomIds, ...update.addClassroomIds ?? []])
      for (const id of update.removeClassroomIds ?? []) classrooms.delete(id)
      deployment.classroomIds = [...classrooms]
      if (update.opensAt !== undefined) deployment.opensAt = update.opensAt
      if (update.closed === true) deployment.closedAt = iso(new Date())
      return this.deploymentView(state, deployment)
    })
  }

  /**
   * 학생 받은 수업.
   * @param actor - 학생.
   * @returns 반 배포와 코드로 등록한 배포, 닫힌 것은 빼고 최근 순.
   */
  async inbox(actor: LocalActor): Promise<Inbox> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      const now = new Date()
      const items = visibleDeployments(state, actor.id)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(deployment => inboxItem(state, deployment, actor.id, now))
      return { items, serverTime: iso(now) }
    })
  }

  /**
   * 수업 코드를 등록한다.
   * @param actor - 학생.
   * @param input - 수업 코드.
   * @returns 받은 수업 항목. 이미 반 배포로 받았으면 그 항목.
   */
  async redeemCode(actor: LocalActor, input: string): Promise<InboxItem> {
    // 없는 코드도 시도로 남겨야 하므로 실패는 상태를 쓴 뒤에 던진다.
    const item = await this.run(actor, (state): InboxItem | null => {
      role(actor, 'student')
      const now = new Date()
      const code = normalizeLessonCode(input)
      if (code === null) fail('code_not_found')
      const attempts = (state.redeemAttempts[actor.id] ?? []).filter(at => now.getTime() - Date.parse(at) < REDEEM_WINDOW_MS)
      if (attempts.length >= REDEEM_LIMIT) fail('rate_limited')
      state.redeemAttempts[actor.id] = [...attempts, iso(now)]
      const deployment = state.deployments.find(item => item.code === code && item.closedAt === null)
      if (deployment === undefined) return null
      if (!deployment.classroomIds.includes(state.classroom.id) && !inboxEntry(state, deployment.id, actor.id)) {
        state.inbox.push({ deploymentId: deployment.id, studentId: actor.id, via: 'code', addedAt: null, addedVersionId: null })
      }
      return inboxItem(state, deployment, actor.id, now)
    })
    return item ?? fail('code_not_found')
  }

  /**
   * 받은 수업을 추가한다.
   * @param actor - 학생.
   * @param deploymentId - 받은 배포.
   * @returns 추가한 항목.
   */
  async addLesson(actor: LocalActor, deploymentId: string): Promise<InboxItem> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      const deployment = need(visibleDeployments(state, actor.id).find(item => item.id === deploymentId))
      const entry = inboxEntry(state, deploymentId, actor.id) ?? pushEntry(state, deploymentId, actor.id, 'classroom')
      entry.addedAt = iso(new Date())
      entry.addedVersionId = deployment.versionId
      return inboxItem(state, deployment, actor.id, new Date())
    })
  }

  /**
   * 수업 대화를 시작한다.
   * @param actor - 학생.
   * @param request - 배포 · 대화 키.
   * @returns 대화. 같은 키면 같은 대화.
   */
  async startSession(actor: LocalActor, request: SessionStartRequest): Promise<ClassSession> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      const key = textWithin(request.clientSessionId, 120)
      const existing = state.sessions.find(session => session.studentId === actor.id && session.clientSessionId === key)
      if (existing !== undefined) {
        if (existing.deploymentId !== request.deploymentId) fail('invalid_request')
        return sessionView(state, existing)
      }
      const deployment = need(state.deployments.find(item => item.id === request.deploymentId
        && visibleDeployments(state, actor.id, true).includes(item)))
      if (deployment.closedAt !== null) fail('deployment_closed')
      if (!inboxEntry(state, deployment.id, actor.id)?.addedAt) fail('lesson_not_added')
      const now = new Date()
      if (isLocked(deployment, now)) fail('lesson_locked')
      const session: LocalSession = {
        id: randomUUID(), deploymentId: deployment.id, studentId: actor.id, clientSessionId: key, versionId: deployment.versionId,
        startedAt: iso(now), stage: null, activityId: null, stageSince: null, lastSeenAt: null,
      }
      state.sessions.push(session)
      return sessionView(state, session)
    })
  }

  /**
   * 사건을 보는 범위로 거르고(버린 수는 `rejected`) 같은 `clientEventId`는 한 번만 쌓은 뒤, 커서 뒤의 지시와 지금 상태를 돌려준다.
   * @param actor - 대화 주인.
   * @param sessionId - 대화.
   * @param request - 사건 · 커서.
   * @returns 중계 결과.
   */
  async sync(actor: LocalActor, sessionId: string, request: SyncRequest): Promise<SyncResult> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      const session = need(state.sessions.find(item => item.id === sessionId && item.studentId === actor.id))
      if (request.events.length > this.spec.limits.maxEventsPerSync) fail('invalid_request')
      const deployment = deploymentOf(state, session.deploymentId)
      const watch = versionOf(state, session.versionId).summary.watch
      const now = new Date()
      const seen = new Set<string>()
      let accepted = 0
      let rejected = 0
      for (const event of request.events) {
        if (seen.has(event.clientEventId)) continue
        seen.add(event.clientEventId)
        if (!watchAccepts(watch, event.type)) {
          rejected += 1
          continue
        }
        accepted += 1
        if (state.events.some(item => item.sessionId === session.id && item.clientEventId === event.clientEventId)) continue
        state.events.push({ ...structuredClone(event), id: nextCursor(state), sessionId: session.id, studentId: actor.id })
        if (event.type === 'stage') Object.assign(session, { stage: event.stage, activityId: event.activityId, stageSince: event.at })
      }
      session.lastSeenAt = iso(now)
      const audience = studentAudience(state, deployment, actor.id)
      const reaching = state.controls.filter(control => control.deploymentId === deployment.id && controlReaches(control.scope, audience))
      const cursor = request.controlCursor
      const fresh = cursor === null
        ? reaching.filter(control => control.createdAt >= session.startedAt && Date.parse(control.expiresAt) > now.getTime())
        : reaching.filter(control => compareCursor(control.id, cursor) > 0)
      const last = state.controls.filter(control => control.deploymentId === deployment.id).at(-1)
      return {
        accepted,
        rejected,
        controls: fresh.map(controlView),
        controlCursor: last === undefined ? null : brandString<RelayCursor>(last.id),
        state: classState(state, deployment, audience, now),
        nextPollMs: this.spec.studentPollMs,
      }
    })
  }

  /**
   * 반 전체 실시간 보기.
   * @param actor - 배포한 선생님.
   * @param deploymentId - 배포.
   * @param query - 반 · 알림 커서.
   * @returns 실시간 보기.
   */
  async live(actor: LocalActor, deploymentId: string, query: LiveQuery): Promise<LiveView> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const deployment = ownedDeployment(state, actor.id, deploymentId)
      if (query.classroomId !== undefined && !deployment.classroomIds.includes(query.classroomId)) fail('classroom_forbidden')
      const now = new Date()
      const roster = rosterOf(state, deployment, query.classroomId !== undefined)
      const ids = new Set(roster.map(row => row.studentId))
      const latestSession = (studentId: string): LocalSession | undefined =>
        state.sessions.filter(session => session.deploymentId === deployment.id && session.studentId === studentId).at(-1)
      const alertEvents = state.events.filter((event): event is Extract<LocalEvent, { type: 'alert' }> =>
        event.type === 'alert' && ids.has(event.studentId) && sessionDeployment(state, event.sessionId) === deployment.id)
      const students = roster.map((row) => {
        const session = latestSession(row.studentId)
        const pause = controlState(state, deployment, studentAudience(state, deployment, row.studentId), now)
        const openAlerts = alertEvents
          .filter(event => event.sessionId === session?.id && (session.stageSince === null || event.at >= session.stageSince))
          .map(event => event.alert)
        return {
          studentId: brandString<ClassUserId>(row.studentId), name: row.name, number: row.number, via: row.via,
          sessionId: session === undefined ? null : brandString<ClassSessionId>(session.id), stage: session?.stage ?? null,
          activityId: session?.activityId ?? null, stageSince: session?.stageSince ?? null, lastSeenAt: session?.lastSeenAt ?? null,
          openAlerts, submitted: state.submissions.some(item => item.deploymentId === deployment.id && item.studentId === row.studentId),
          aiPaused: pause.state.aiPaused, studentPaused: pause.studentPaused,
        } satisfies LiveView['students'][number]
      })
      const counts = Map.groupBy(students, student => student.stage)
      const cursor = query.alertCursor ?? null
      const alerts = alertEvents.filter(event => cursor === null
        ? now.getTime() - Date.parse(event.at) <= LIVE_ALERT_WINDOW_MS
        : compareCursor(event.id, cursor) > 0)
      const audience: TeacherControlAudience = query.classroomId === undefined
        ? { kind: 'deployment' }
        : { kind: 'classroom', classroomId: query.classroomId }
      return {
        deploymentId: brandString<DeploymentId>(deployment.id),
        versionLabel: versionOf(state, deployment.versionId).label,
        watch: versionOf(state, deployment.versionId).summary.watch,
        students,
        stageCounts: [...counts].map(([stage, list]) => ({ stage, count: list.length }))
          .sort((a, b) => stageOrder(a.stage) - stageOrder(b.stage)),
        alerts: alerts.map(event => ({
          id: brandString<RelayCursor>(event.id),
          studentId: brandString<ClassUserId>(event.studentId),
          sessionId: brandString<ClassSessionId>(event.sessionId),
          at: event.at,
          alert: event.alert,
        })),
        alertCursor: alerts.length === 0 ? cursor : brandString<RelayCursor>(need(alerts.at(-1)).id),
        state: classState(state, deployment, audience, now),
        serverTime: iso(now),
        nextPollMs: this.spec.teacherPollMs,
      }
    })
  }

  /**
   * 학생 한 명의 최근 대화.
   * @param actor - 배포한 선생님.
   * @param sessionId - 대화.
   * @param query - 앞 커서 · 개수(1~50, 기본 50).
   * @returns 메시지(오래된 → 최근)와 이정표(첫 쪽에만).
   */
  async sessionMessages(actor: LocalActor, sessionId: string, query: SessionMessagesQuery): Promise<SessionMessages> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const limit = query.limit ?? MESSAGE_PAGE
      if (!Number.isInteger(limit) || limit < 1 || limit > MESSAGE_PAGE) fail('invalid_request')
      const session = need(state.sessions.find(item => item.id === sessionId))
      ownedDeployment(state, actor.id, session.deploymentId)
      const watch = versionOf(state, session.versionId).summary.watch
      if (watch === 'submissions') fail('watch_scope')
      const events = state.events.filter(event => event.sessionId === session.id)
      const older = events.filter((event): event is Extract<LocalEvent, { type: 'message' }> =>
        event.type === 'message' && (query.before === undefined || compareCursor(event.id, query.before) < 0))
      const page = older.slice(-limit)
      return {
        session: {
          id: brandString<ClassSessionId>(session.id),
          studentId: brandString<ClassUserId>(session.studentId),
          studentName: userName(state, session.studentId),
          versionLabel: versionOf(state, session.versionId).label, stage: session.stage, activityId: session.activityId,
        },
        watch,
        messages: page.map(event => ({ id: brandString<RelayCursor>(event.id), at: event.at, role: event.role, text: event.text })),
        milestones: query.before !== undefined ? [] : events
          .filter((event): event is Extract<LocalEvent, { type: 'milestone' }> => event.type === 'milestone')
          .map(event => ({ id: brandString<RelayCursor>(event.id), at: event.at, milestone: event.milestone })),
        before: older.length > page.length ? brandString<RelayCursor>(need(page.at(0)).id) : null,
      }
    })
  }

  /**
   * 학생 한 명 지시(힌트 · AI 멈추기 · 다시 켜기)나 반 전체 적용을 보낸다.
   * @param actor - 배포한 선생님.
   * @param deploymentId - 배포.
   * @param request - 학생 한 명(받은 학생, `classroomId` 없이) 또는 반 · 배포 전체 적용.
   * @returns 지시와 그 범위의 상태(학생 한 명 지시면 그 학생이 받는 상태).
   */
  async sendControl(actor: LocalActor, deploymentId: string, request: ControlRequest): Promise<ControlResult> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const deployment = ownedDeployment(state, actor.id, deploymentId)
      if (deployment.closedAt !== null) fail('deployment_closed')
      const now = new Date()
      const base = { id: '', deploymentId: deployment.id, createdAt: iso(now), expiresAt: iso(nextSeoulMidnight(now)) }
      let control: LocalControl
      let audience: TeacherControlAudience = { kind: 'deployment' }
      if ('studentId' in request) {
        if ('classroomId' in request) fail('invalid_request')
        if (!rosterOf(state, deployment, false).some(row => row.studentId === request.studentId)) fail('not_found')
        const scope = { kind: 'student', studentId: request.studentId } as const
        control = request.type === 'hint'
          ? { ...base, scope, type: 'hint', text: textWithin(request.text, 500) }
          : { ...base, scope, type: request.type }
        audience = studentAudience(state, deployment, request.studentId)
      } else {
        const { classroomId, ...action } = request
        if (classroomId !== undefined && !deployment.classroomIds.includes(classroomId)) fail('classroom_forbidden')
        if ((action.type === 'goto_activity' && action.activityId === '') || ((action.type === 'tool_on' || action.type === 'tool_off') && action.tool === '')) {
          fail('invalid_request')
        }
        if (classroomId !== undefined) audience = { kind: 'classroom', classroomId }
        control = { ...base, scope: classroomId === undefined ? { kind: 'deployment' } : { kind: 'classroom', classroomId }, ...action }
      }
      control.id = nextCursor(state)
      state.controls.push(control)
      return { control: controlView(control), state: classState(state, deployment, audience, now) }
    })
  }

  /**
   * 제출한다.
   * @param actor - 대화 주인.
   * @param sessionId - 대화.
   * @param bundle - 제출 묶음(JSON `maxSubmissionBytes` 이하).
   * @returns 제출 요약. 다시 내면 바꾼다.
   */
  async submit(actor: LocalActor, sessionId: string, bundle: SubmissionBundle): Promise<ClassSubmission> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      const session = need(state.sessions.find(item => item.id === sessionId && item.studentId === actor.id))
      if (new TextEncoder().encode(JSON.stringify(bundle)).byteLength > this.spec.limits.maxSubmissionBytes) fail('too_large')
      const existing = state.submissions.find(item => item.sessionId === session.id)
      if (existing?.feedback) fail('submission_reviewed')
      const submission: LocalSubmission = existing ?? {
        id: randomUUID(), sessionId: session.id, deploymentId: session.deploymentId, studentId: actor.id, submittedAt: '', bundle, feedback: null,
      }
      Object.assign(submission, { submittedAt: iso(new Date()), bundle: structuredClone(bundle) })
      if (existing === undefined) state.submissions.push(submission)
      return submissionView(state, submission)
    })
  }

  /**
   * 학생 자기 제출.
   * @param actor - 학생.
   * @returns 자기 제출, 최근 순.
   */
  async mySubmissions(actor: LocalActor): Promise<ClassSubmission[]> {
    return await this.run(actor, (state) => {
      role(actor, 'student')
      return state.submissions.filter(item => item.studentId === actor.id)
        .toSorted((a, b) => b.submittedAt.localeCompare(a.submittedAt))
        .map(item => submissionView(state, item))
    })
  }

  /**
   * 배포의 제출 목록.
   * @param actor - 배포한 선생님.
   * @param deploymentId - 배포.
   * @returns 제출, 낸 순.
   */
  async deploymentSubmissions(actor: LocalActor, deploymentId: string): Promise<ClassSubmission[]> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      ownedDeployment(state, actor.id, deploymentId)
      return state.submissions.filter(item => item.deploymentId === deploymentId).map(item => submissionView(state, item))
    })
  }

  /**
   * 제출 하나 전체.
   * @param actor - 배포한 선생님 또는 낸 학생.
   * @param submissionId - 제출.
   * @returns 묶음 · 평가 기준 포함.
   */
  async submission(actor: LocalActor, submissionId: string): Promise<ClassSubmissionDetail> {
    return await this.run(actor, (state) => {
      const submission = need(state.submissions.find(item => item.id === submissionId))
      if (actor.role === 'teacher') ownedDeployment(state, actor.id, submission.deploymentId)
      else if (submission.studentId !== actor.id) fail('not_found')
      const session = need(state.sessions.find(item => item.id === submission.sessionId))
      return {
        ...submissionView(state, submission),
        bundle: structuredClone(submission.bundle),
        rubric: structuredClone(versionOf(state, session.versionId).summary.rubric),
      }
    })
  }

  /**
   * 피드백을 돌려준다.
   * @param actor - 배포한 선생님.
   * @param submissionId - 제출.
   * @param request - 수준 · 한 줄(200자 이하). 기준 id는 그 버전 rubric에 있어야 한다.
   * @returns 제출 요약. 다시 돌려줄 수 있다.
   */
  async review(actor: LocalActor, submissionId: string, request: ReviewRequest): Promise<ClassSubmission> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const submission = need(state.submissions.find(item => item.id === submissionId))
      ownedDeployment(state, actor.id, submission.deploymentId)
      const session = need(state.sessions.find(item => item.id === submission.sessionId))
      const criteria = new Set(versionOf(state, session.versionId).summary.rubric.map(criterion => criterion.id))
      if (Object.keys(request.levels).some(id => !criteria.has(id))) fail('invalid_request')
      submission.feedback = {
        levels: { ...request.levels },
        comment: textWithin(request.comment, 200, true),
        returnedAt: iso(new Date()),
        reviewerName: actor.name,
      }
      return submissionView(state, submission)
    })
  }

  /**
   * 수업 돌아보기 집계.
   * @param actor - 배포한 선생님.
   * @param deploymentId - 배포.
   * @returns 돌아보기 집계.
   */
  async reflection(actor: LocalActor, deploymentId: string): Promise<ReflectionView> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const deployment = ownedDeployment(state, actor.id, deploymentId)
      const sessions = state.sessions.filter(session => session.deploymentId === deployment.id)
      const sessionIds = new Set(sessions.map(session => session.id))
      const events = state.events.filter(event => sessionIds.has(event.sessionId))
      const submissions = state.submissions.filter(item => item.deploymentId === deployment.id)
      return buildReflection({
        deploymentId: brandString<DeploymentId>(deployment.id),
        summary: versionOf(state, deployment.versionId).summary,
        students: rosterOf(state, deployment, false).length,
        started: new Set(sessions.map(session => session.studentId)).size,
        submitted: new Set(submissions.map(item => item.studentId)).size,
        stageRows: events.flatMap(event => event.type === 'stage' ? [{ sessionId: event.sessionId, at: event.at, activityId: event.activityId }] : []),
        milestones: events.flatMap(event => event.type === 'milestone' ? [{ sessionId: event.sessionId, studentId: event.studentId, milestone: event.milestone }] : []),
        bundles: submissions.map(item => ({ studentId: item.studentId, bundle: item.bundle })),
        alerts: events.flatMap(event => event.type === 'alert' ? [event.alert.kind] : []),
      })
    })
  }

  /**
   * 수업 버전을 나눈다.
   * @param actor - 수업 주인.
   * @param request - 버전 · 범위 · 고쳐 쓰기.
   * @returns 나눔. 같은 버전을 다시 나누면 범위를 바꾼다.
   */
  async share(actor: LocalActor, request: ShareRequest): Promise<ClassShare> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const version = ownedVersion(state, actor.id, request.versionId)
      const existing = state.shares.find(item => item.versionId === version.id && item.ownerId === actor.id)
      const share: LocalShare = existing ?? { id: randomUUID(), versionId: version.id, ownerId: actor.id, audience: 'all', allowRemix: false, sharedAt: '' }
      Object.assign(share, { audience: request.audience, allowRemix: request.allowRemix, sharedAt: iso(new Date()) })
      if (existing === undefined) state.shares.push(share)
      return shareView(state, share, actor.id)
    })
  }

  /**
   * 나눈 수업 목록.
   * @param actor - 선생님.
   * @param query - 범위(`school`: 우리 학교 선생님이 나눈 것, `all`: 모두에게 나눈 것, 생략: 볼 수 있는 것 전부) · 커서.
   * @returns 한 쪽(50개), 최근 순.
   */
  async listShares(actor: LocalActor, query: ShareQuery): Promise<ShareList> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const sorted = state.shares
        .filter(share => query.audience !== 'all' || share.audience === 'all')
        .map(share => ({ share, key: `${share.sharedAt}_${share.id}` }))
        .sort((a, b) => b.key.localeCompare(a.key))
      const cursor = query.cursor
      const after = cursor === undefined ? sorted : sorted.filter(item => item.key < cursor)
      const page = after.slice(0, SHARE_PAGE)
      return {
        shares: page.map(item => shareView(state, item.share, actor.id)),
        cursor: after.length > page.length ? brandString<ShareCursor>(need(page.at(-1)).key) : null,
      }
    })
  }

  /**
   * 나눔을 거둔다.
   * @param actor - 나눈 선생님.
   * @param shareId - 나눔.
   */
  async withdrawShare(actor: LocalActor, shareId: string): Promise<void> {
    await this.run(actor, (state) => {
      role(actor, 'teacher')
      const index = state.shares.findIndex(item => item.id === shareId && item.ownerId === actor.id)
      if (index < 0) fail('not_found')
      state.shares.splice(index, 1)
    })
  }

  /**
   * 나눈 수업을 내 새 수업으로 가져온다.
   * @param actor - 선생님.
   * @param shareId - 고쳐 쓰기를 허용한 나눔.
   * @returns 내 새 수업과 그 1.0 버전. 자료는 원본 사본을 함께 가리킨다.
   */
  async importShare(actor: LocalActor, shareId: string): Promise<ImportResult> {
    return await this.run(actor, (state) => {
      role(actor, 'teacher')
      const share = need(state.shares.find(item => item.id === shareId))
      if (!share.allowRemix) fail('remix_forbidden')
      const source = versionOf(state, share.versionId)
      const sourceLesson = need(state.lessons.find(item => item.id === source.lessonId))
      const now = iso(new Date())
      const lessonId = randomUUID()
      state.lessons.push({
        id: lessonId, ownerId: actor.id, title: sourceLesson.title, createdAt: now, updatedAt: now,
        forkedFrom: { shareId: share.id, title: sourceLesson.title, authorName: userName(state, share.ownerId) },
      })
      const version: LocalVersion = { ...structuredClone(source), id: randomUUID(), lessonId, label: '1.0', changes: '', createdAt: now, readyAt: now }
      state.versions.push(version)
      return { lessonId: brandString<ClassLessonId>(lessonId), versionId: brandString<ClassVersionId>(version.id) }
    })
  }

  /** 상태 잠금 안에서 요청한 사람을 명단에 올린 뒤 `change`를 돌린다. */
  private async run<T>(actor: LocalActor, change: (state: LocalState) => T): Promise<T> {
    return await this.file.transact((state) => {
      const user = state.users.find(item => item.id === actor.id)
      if (user === undefined) {
        const number = actor.role === 'student' ? students(state).length + 1 : null
        state.users.push({ id: actor.id, name: actor.name, username: actor.username, role: actor.role, number })
      } else Object.assign(user, { name: actor.name, username: actor.username })
      return change(state)
    })
  }

  private deploymentView(state: LocalState, deployment: LocalDeployment): ClassDeployment {
    const lesson = need(state.lessons.find(item => item.id === deployment.lessonId))
    const summary = deploymentSummary(state, deployment, this.spec.joinUrlBase)
    return { ...summary, lessonId: brandString<ClassLessonId>(lesson.id), lessonTitle: lesson.title }
  }
}

function students(state: LocalState): LocalState['users'] {
  return state.users.filter(user => user.role === 'student')
}

function userName(state: LocalState, id: string): string {
  return need(state.users.find(user => user.id === id)).name
}

/** 단계별 인원 순서: 아직 안 들어온 칸(`null`)이 먼저. */
function stageOrder(stage: number | null): number {
  return stage ?? -1
}

function nextCursor(state: LocalState): string {
  const id = String(state.nextCursor)
  state.nextCursor += 1
  return id
}

function versionOf(state: LocalState, id: string): LocalVersion {
  return need(state.versions.find(version => version.id === id))
}

function deploymentOf(state: LocalState, id: string): LocalDeployment {
  return need(state.deployments.find(deployment => deployment.id === id))
}

function sessionDeployment(state: LocalState, sessionId: string): string | undefined {
  return state.sessions.find(session => session.id === sessionId)?.deploymentId
}

function ownedVersion(state: LocalState, ownerId: string, versionId: string): LocalVersion {
  const version = need(state.versions.find(item => item.id === versionId))
  if (!state.lessons.some(lesson => lesson.id === version.lessonId && lesson.ownerId === ownerId)) fail('not_found')
  if (version.status !== 'ready') fail('version_not_ready')
  return version
}

function ownedDeployment(state: LocalState, ownerId: string, deploymentId: string): LocalDeployment {
  return need(state.deployments.find(item => item.id === deploymentId && item.ownerId === ownerId))
}

function inboxEntry(state: LocalState, deploymentId: string, studentId: string): LocalInboxEntry | undefined {
  return state.inbox.find(entry => entry.deploymentId === deploymentId && entry.studentId === studentId)
}

function pushEntry(state: LocalState, deploymentId: string, studentId: string, via: LocalInboxEntry['via']): LocalInboxEntry {
  const entry: LocalInboxEntry = { deploymentId, studentId, via, addedAt: null, addedVersionId: null }
  state.inbox.push(entry)
  return entry
}

/** 학생에게 보이는 배포: 자기 반 배포 + 코드로 등록한 배포. 닫힌 것은 `includeClosed`일 때만. */
function visibleDeployments(state: LocalState, studentId: string, includeClosed = false): LocalDeployment[] {
  return state.deployments.filter(deployment => (includeClosed || deployment.closedAt === null)
    && (deployment.classroomIds.includes(state.classroom.id) || inboxEntry(state, deployment.id, studentId) !== undefined))
}

function isLocked(deployment: LocalDeployment, now: Date): boolean {
  return deployment.opensAt !== null && now.getTime() < Date.parse(deployment.opensAt)
}

function studentAudience(state: LocalState, deployment: LocalDeployment, studentId: string): TeacherControlAudience {
  const inClassroom = deployment.classroomIds.includes(state.classroom.id)
  return { kind: 'student', studentId: brandString<ClassUserId>(studentId), classroomId: inClassroom ? brandString<ClassroomId>(state.classroom.id) : null }
}

/** 명단: 반 배포면 반 학생 전부, 그리고 코드로 들어온 학생(`classroomOnly`면 빼고). 출석 번호 순. */
interface RosterRow {
  studentId: string
  name: string
  number: number | null
  via: 'classroom' | 'code'
}

function rosterOf(state: LocalState, deployment: LocalDeployment, classroomOnly: boolean): RosterRow[] {
  const viaClassroom = deployment.classroomIds.includes(state.classroom.id)
  return students(state)
    .flatMap((user): RosterRow[] => {
      if (viaClassroom) return [{ studentId: user.id, name: user.name, number: user.number, via: 'classroom' as const }]
      if (classroomOnly || inboxEntry(state, deployment.id, user.id) === undefined) return []
      return [{ studentId: user.id, name: user.name, number: user.number, via: 'code' as const }]
    })
}

/** 받는 쪽의 지금 상태와 학생 멈춤. 닫힌 배포는 빈 상태, 서울 자정이 지난 지시는 버린다. */
function controlState(
  state: LocalState, deployment: LocalDeployment, audience: TeacherControlAudience, now: Date,
): { state: ClassState; studentPaused: boolean } {
  return foldControlState(deployment.closedAt !== null ? [] : state.controls.filter(control => control.deploymentId === deployment.id
    && Date.parse(control.expiresAt) > now.getTime() && controlReaches(control.scope, audience)))
}

function classState(state: LocalState, deployment: LocalDeployment, audience: TeacherControlAudience, now: Date): ClassState {
  return controlState(state, deployment, audience, now).state
}

function versionView(version: LocalVersion): ClassVersion {
  const { files: _files, id, lessonId, ...rest } = structuredClone(version)
  return { ...rest, id: brandString<ClassVersionId>(id), lessonId: brandString<ClassLessonId>(lessonId) }
}

function lessonView(state: LocalState, lessonId: string, joinUrlBase: string): ClassLesson {
  const lesson = need(state.lessons.find(item => item.id === lessonId))
  return {
    id: brandString<ClassLessonId>(lesson.id), title: lesson.title, createdAt: lesson.createdAt, updatedAt: lesson.updatedAt,
    forkedFrom: lesson.forkedFrom === null ? null : { ...lesson.forkedFrom, shareId: brandString<ShareId>(lesson.forkedFrom.shareId) },
    versions: state.versions.filter(version => version.lessonId === lesson.id)
      .toSorted((a, b) => compareVersionLabels(b.label, a.label)).map(versionView),
    deployments: state.deployments.filter(deployment => deployment.lessonId === lesson.id)
      .map(deployment => deploymentSummary(state, deployment, joinUrlBase)),
  }
}

function deploymentSummary(state: LocalState, deployment: LocalDeployment, joinUrlBase: string): ClassDeploymentSummary {
  return {
    id: brandString<DeploymentId>(deployment.id),
    versionId: brandString<ClassVersionId>(deployment.versionId),
    versionLabel: versionOf(state, deployment.versionId).label,
    classrooms: deployment.classroomIds.map(id => ({ id: brandString<ClassroomId>(id), name: state.classroom.name })),
    code: deployment.code, joinUrl: `${joinUrlBase}?code=${deployment.code}`, opensAt: deployment.opensAt, closedAt: deployment.closedAt,
    createdAt: deployment.createdAt,
  }
}

function inboxItem(state: LocalState, deployment: LocalDeployment, studentId: string, now: Date): InboxItem {
  const version = versionOf(state, deployment.versionId)
  const lesson = need(state.lessons.find(item => item.id === deployment.lessonId))
  const entry = inboxEntry(state, deployment.id, studentId)
  const added = entry?.addedAt ?? null
  return {
    deploymentId: brandString<DeploymentId>(deployment.id),
    lessonTitle: lesson.title,
    teacherName: userName(state, deployment.ownerId),
    via: deployment.classroomIds.includes(state.classroom.id) ? 'classroom' : 'code',
    version: { id: brandString<ClassVersionId>(version.id), label: version.label, changes: version.changes },
    summary: structuredClone(version.summary),
    opensAt: deployment.opensAt,
    locked: isLocked(deployment, now),
    isNew: added === null,
    hasNewVersion: added !== null && entry?.addedVersionId !== deployment.versionId,
    addedAt: added,
  }
}

function sessionView(state: LocalState, session: LocalSession): ClassSession {
  const version = versionOf(state, session.versionId)
  return {
    id: brandString<ClassSessionId>(session.id),
    deploymentId: brandString<DeploymentId>(session.deploymentId),
    versionId: brandString<ClassVersionId>(version.id),
    versionLabel: version.label, watch: version.summary.watch, startedAt: session.startedAt,
  }
}

function controlView(control: LocalControl): TeacherControl {
  const { deploymentId: _deployment, expiresAt: _expires, id, ...rest } = structuredClone(control)
  return { ...rest, id: brandString<RelayCursor>(id) }
}

function submissionView(state: LocalState, submission: LocalSubmission): ClassSubmission {
  const session = need(state.sessions.find(item => item.id === submission.sessionId))
  const version = versionOf(state, session.versionId)
  const deployment = deploymentOf(state, submission.deploymentId)
  const lesson = need(state.lessons.find(item => item.id === deployment.lessonId))
  const completed = bundleActivityIds(submission.bundle)
  for (const event of state.events) {
    if (event.sessionId === session.id && event.type === 'milestone' && event.milestone.kind === 'activity_completed') {
      completed.add(event.milestone.activityId)
    }
  }
  return {
    id: brandString<SubmissionId>(submission.id),
    sessionId: brandString<ClassSessionId>(submission.sessionId),
    deploymentId: brandString<DeploymentId>(submission.deploymentId),
    lessonTitle: lesson.title, versionLabel: version.label,
    student: { id: brandString<ClassUserId>(submission.studentId), name: userName(state, submission.studentId) },
    submittedAt: submission.submittedAt, domains: [...version.summary.domains],
    suggestedLevels: suggestLevels(version.summary, completed), feedback: structuredClone(submission.feedback),
  }
}

function shareView(state: LocalState, share: LocalShare, viewerId: string): ClassShare {
  const version = versionOf(state, share.versionId)
  const lesson = need(state.lessons.find(item => item.id === version.lessonId))
  return {
    id: brandString<ShareId>(share.id),
    lessonTitle: lesson.title,
    versionId: brandString<ClassVersionId>(version.id),
    versionLabel: version.label,
    audience: share.audience, allowRemix: share.allowRemix,
    author: {
      name: userName(state, share.ownerId), schoolName: share.audience === 'school' ? state.organization.name : null, mine: share.ownerId === viewerId,
    },
    summary: structuredClone(version.summary), sharedAt: share.sharedAt,
  }
}
