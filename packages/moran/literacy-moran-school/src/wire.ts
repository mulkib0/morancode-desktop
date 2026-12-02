/**
 * moran.school `/api/cli/literacy/*` wire 타입. moran 저장소 리터러시 API 계약 §9의 TypeScript 블록을
 * 글자 그대로 옮겼다. 이 패키지 안에서만 쓰고, 소비자에게는 `schemas.ts`가 데스크톱 이름의 정의 타입으로 바꿔 넘긴다.
 * 계약이 바뀌면 이 파일을 다시 옮기고 `schemas.ts`의 타입 검사가 어긋남을 드러낸다.
 * @module @morancode/literacy-moran-school/wire
 */

// 계약 원문 그대로다. 줄 주석은 서버가 쓰는 HTTP 상태 · 한도다.
// ── 공통 ─────────────────────────────────────────────
/** 계약 §9 `IsoDateTime`. */
export type IsoDateTime = string
/** 계약 §9 `Uuid`. */
export type Uuid = string
/** 10진 정수 문자열(bigint 커서: 중계 · 알림 · 메시지). 나눔 목록 커서는 불투명 문자열이라 이 타입이 아니다. */
export type Cursor = string

/** 계약 §9 `LiteracyErrorCode`. */
export type LiteracyErrorCode =
  | 'literacy_disabled' // 404 서버 스위치 꺼짐
  | 'invalid_token' // 401
  | 'invalid_request' // 400 본문 · 쿼리 모양
  | 'role_forbidden' // 403 역할이 다름
  | 'classroom_inactive' // 403 반(교사 권한) 정지. 지금은 학생의 me만 돌려준다
  | 'classroom_forbidden' // 403 맡은 반이 아님
  | 'not_found' // 404 없거나 볼 수 없음
  | 'code_not_found' // 404 수업 코드
  | 'file_type_blocked' // 400
  | 'invalid_path' // 400
  | 'lesson_manifest_missing' // 400
  | 'too_large' // 413
  | 'too_many_files' // 413
  | 'upload_missing' // 422
  | 'integrity' // 422
  | 'version_expired' // 410
  | 'version_not_ready' // 409
  | 'lesson_locked' // 403 여는 때 전
  | 'lesson_not_added' // 409
  | 'deployment_closed' // 410
  | 'watch_scope' // 409 보는 범위가 대화를 허용하지 않음(submission 수업의 메시지 조회)
  | 'submission_reviewed' // 409
  | 'remix_forbidden' // 403
  | 'rate_limited' // 429
  | 'server_error' // 500
  | 'backend_unavailable' // 503 예약: 지금 서버는 내지 않는다(R2 실패는 500 server_error)

/** 계약 §9 `LiteracyErrorBody`. */
export type LiteracyErrorBody = {
  error: { code: LiteracyErrorCode; message: string; type: 'invalid_request_error' | 'api_error' }
}

/** 계약 §9 `LiteracyRole`. */
export type LiteracyRole = 'teacher' | 'student'
/** AILit 네 영역: 살펴보기 · 만들기 · 맡기기 · 바꾸기 */
export type LiteracyDomain = 'engage' | 'create' | 'manage' | 'design'
/** 계약 §9 `LiteracyLevel`. */
export type LiteracyLevel = 'basic' | 'mid' | 'advanced'
/**
 * 선생님이 보는 범위(허용 범위 탭 '선생님이 보는 것'):
 * 'submission' 제출한 묶음 · 'milestones' 이정표와 제출한 묶음 · 'conversation' 대화 전체와 제출한 묶음.
 * 단계(stage)와 알림(alert)은 어느 범위든 늘 올라간다(§6.2).
 */
export type LiteracyWatchScope = 'submission' | 'milestones' | 'conversation'

// ── 2. 나 ────────────────────────────────────────────
/** 계약 §9 `LiteracyClassroom`. */
export type LiteracyClassroom = { id: Uuid; name: string; studentCount: number }

/** 계약 §9 `LiteracyLimits`. */
export type LiteracyLimits = {
  maxFiles: number // 200
  maxTextFileBytes: number // 262144
  maxTextTotalBytes: number // 1048576
  maxBlobFileBytes: number // 20971520
  maxBlobTotalBytes: number // 52428800
  textExtensions: string[]
  blobExtensions: string[]
  maxEventsPerSync: number // 100
  maxSubmissionBytes: number // 3145728
}

/** 계약 §9 `LiteracyMeResponse`. */
export type LiteracyMeResponse = {
  user: { id: Uuid; username: string; role: LiteracyRole }
  organization: { id: Uuid; name: string } | null
  /** 교사만: 권한이 살아 있는 맡은 반 */
  classrooms: LiteracyClassroom[] | null
  /** 학생만: 소속 반 */
  classroom: { id: Uuid; name: string } | null
  limits: LiteracyLimits
}

// ── 3. 수업 · 버전 ───────────────────────────────────
/** 계약 §9 `LiteracyActivitySummary`. */
export type LiteracyActivitySummary = {
  id: string // activities/01-예측-먼저.md → '01-예측-먼저' 같은 수업 안 id
  title: string
  kind: string // 활동 종류 키(형식은 데스크톱 수업 파일 형식이 정한다, [a-z0-9_-]{1,40})
  domains: LiteracyDomain[]
}

/** 계약 §9 `LiteracyRubricCriterion`. */
export type LiteracyRubricCriterion = {
  id: string
  title: string
  domain: LiteracyDomain
  levels: Record<LiteracyLevel, string>
  /** 기록에서 미리 채울 수 있는 기준(예측 · 검증 같은 이정표로 확인) */
  fromRecord: boolean
}

/** 계약 §9 `LiteracyAlertRules`. */
export type LiteracyAlertRules = {
  risk: true // 위험 신호: 끌 수 없음
  answerOnly: { enabled: boolean; threshold: number } // 답만 거듭 요구, 몇 번째부터
  idle: { enabled: boolean; minutes: number } // 오래 멈춤
  help: { enabled: boolean } // 도움 요청
}

/** 계약 §9 `LiteracyLessonSummary`. */
export type LiteracyLessonSummary = {
  title: string
  grade: string | null
  subject: string | null
  periods: number | null
  domains: LiteracyDomain[]
  activities: LiteracyActivitySummary[]
  stages: { id: string; title: string }[]
  watch: LiteracyWatchScope
  alerts: LiteracyAlertRules
  /** 확인 창: AI가 하는 일 · 하지 않는 일 (각 200자, 10줄 이하) */
  aiDoes: string[]
  aiDoesNot: string[]
  /** 표시용: 고정 모델 이름, 켠 도구 이름 */
  model: string | null
  tools: string[]
  sandbox: 'read-only' | 'workspace-write'
  rubric: LiteracyRubricCriterion[]
}

/** 계약 §9 `LiteracyFileManifestEntry`. */
export type LiteracyFileManifestEntry =
  | { path: string; kind: 'text'; bytes: number; sha256: string }
  | { path: string; kind: 'blob'; bytes: number; sha256: string; contentType: string }

/** 계약 §9 `LiteracyVersionStatus`. */
export type LiteracyVersionStatus = 'uploading' | 'ready'

/** 계약 §9 `LiteracyVersionSummary`. */
export type LiteracyVersionSummary = {
  id: Uuid
  lessonId: Uuid
  label: string // '1.0'
  changes: string
  status: LiteracyVersionStatus
  createdAt: IsoDateTime
  readyAt: IsoDateTime | null
  summary: LiteracyLessonSummary
  totalBytes: number
}

/** 계약 §9 `LiteracyDeploymentSummary`. */
export type LiteracyDeploymentSummary = {
  id: Uuid
  versionId: Uuid
  versionLabel: string
  classrooms: { id: Uuid; name: string }[]
  code: string // 'K7Q-2MP'
  joinUrl: string
  opensAt: IsoDateTime | null
  closedAt: IsoDateTime | null
  createdAt: IsoDateTime
}

/** 계약 §9 `LiteracyLesson`. */
export type LiteracyLesson = {
  id: Uuid
  title: string
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
  forkedFrom: { shareId: Uuid; title: string; authorName: string } | null
  versions: LiteracyVersionSummary[] // 최근 순, 확정 안 된 것 포함
  deployments: LiteracyDeploymentSummary[]
}

/** 계약 §9 `LiteracyLessonsResponse`. */
export type LiteracyLessonsResponse = { lessons: LiteracyLesson[] }
/** 계약 §9 `LiteracyLessonCreateRequest`. */
export type LiteracyLessonCreateRequest = { title: string }
/** 계약 §9 `LiteracyLessonCreateResponse`. */
export type LiteracyLessonCreateResponse = { lesson: LiteracyLesson }

/** 계약 §9 `LiteracyVersionPrepareRequest`. */
export type LiteracyVersionPrepareRequest = {
  bump?: 'minor' | 'major'
  changes: string
  summary: LiteracyLessonSummary
  files: Array<
    | { path: string; kind: 'text'; content: string } // UTF-8 본문
    | { path: string; kind: 'blob'; bytes: number; sha256: string; contentType: string }
  >
}

/** 계약 §9 `LiteracyUploadTarget`. */
export type LiteracyUploadTarget = {
  path: string
  url: string
  method: 'PUT'
  headers: Record<string, string> // Content-Type, Content-Length
}

/** 계약 §9 `LiteracyVersionPrepareResponse`. */
export type LiteracyVersionPrepareResponse = {
  version: LiteracyVersionSummary // status 'uploading'
  uploads: LiteracyUploadTarget[] // 비어 있으면 바로 complete
  expiresAt: IsoDateTime
}

/** 계약 §9 `LiteracyVersionDownload`. */
export type LiteracyVersionDownload = {
  version: LiteracyVersionSummary
  lessonTitle: string
  files: Array<
    | { path: string; kind: 'text'; bytes: number; sha256: string; content: string }
    | { path: string; kind: 'blob'; bytes: number; sha256: string; contentType: string; url: string }
  >
  urlsExpireAt: IsoDateTime
}

// ── 4. 배포 ──────────────────────────────────────────
/** 계약 §9 `LiteracyDeployRequest`. */
export type LiteracyDeployRequest = {
  versionId: Uuid
  classroomIds: Uuid[] // 0~20
  opensAt: IsoDateTime | null
}
/** 계약 §9 `LiteracyDeployUpdateRequest`. */
export type LiteracyDeployUpdateRequest = {
  opensAt?: IsoDateTime | null
  addClassroomIds?: Uuid[]
  removeClassroomIds?: Uuid[]
  versionId?: Uuid // 고쳐서 다시 배포
  closed?: true
}
/** 계약 §9 `LiteracyDeployment`. */
export type LiteracyDeployment = LiteracyDeploymentSummary & { lessonId: Uuid; lessonTitle: string }

// ── 5. 학생 받은 수업 ─────────────────────────────────
/** 계약 §9 `LiteracyInboxItem`. */
export type LiteracyInboxItem = {
  deploymentId: Uuid
  lessonTitle: string
  teacherName: string
  via: 'classroom' | 'code'
  version: { id: Uuid; label: string; changes: string }
  summary: LiteracyLessonSummary
  opensAt: IsoDateTime | null
  locked: boolean
  isNew: boolean
  hasNewVersion: boolean
  addedAt: IsoDateTime | null
}
/** 계약 §9 `LiteracyInboxResponse`. */
export type LiteracyInboxResponse = { items: LiteracyInboxItem[]; serverTime: IsoDateTime }
/** 계약 §9 `LiteracyRedeemRequest`. */
export type LiteracyRedeemRequest = { code: string }
/** 계약 §9 `LiteracyRedeemResponse`. */
export type LiteracyRedeemResponse = { item: LiteracyInboxItem }
/** 계약 §9 `LiteracyAddResponse`. */
export type LiteracyAddResponse = { item: LiteracyInboxItem }

/** 계약 §9 `LiteracySessionStartRequest`. */
export type LiteracySessionStartRequest = { deploymentId: Uuid; clientSessionId: string } // clientSessionId ≤ 120자
/** 계약 §9 `LiteracySessionStartResponse`. */
export type LiteracySessionStartResponse = {
  session: {
    id: Uuid
    deploymentId: Uuid
    versionId: Uuid
    versionLabel: string
    watch: LiteracyWatchScope
    startedAt: IsoDateTime
  }
}

// ── 6. 중계 ──────────────────────────────────────────
/** 계약 §9 `LiteracyMilestone`. */
export type LiteracyMilestone =
  | { kind: 'prediction_saved'; activityId: string }
  | { kind: 'compared'; activityId: string; newPoints: number; needsCheck: number }
  | { kind: 'question_refined'; activityId: string; conditions: string[] } // '대상' · '길이' · '근거' …
  | {
    kind: 'verdict_recorded'
    activityId: string
    verdicts: { supported: number; contradicted: number; unverifiable: number }
  }
  | { kind: 'criteria_checked'; activityId: string; met: number; unmet: number }
  | { kind: 'reflection_saved'; activityId: string }
  | { kind: 'activity_completed'; activityId: string }

/** 계약 §9 `LiteracyAlert`. */
export type LiteracyAlert =
  | { kind: 'risk' }
  | { kind: 'answer_only'; count: number }
  | { kind: 'idle'; minutes: number }
  | { kind: 'help' }

/** 계약 §9 `LiteracyRelayEvent`. */
export type LiteracyRelayEvent = { clientEventId: string; at: IsoDateTime } & (
  | { type: 'stage'; stage: number; activityId: string | null }
  | { type: 'milestone'; milestone: LiteracyMilestone }
  | { type: 'alert'; alert: LiteracyAlert }
  | { type: 'message'; role: 'student' | 'assistant' | 'teacher_hint' | 'activity'; text: string }
)

/** 계약 §9 `LiteracyClassState`. */
export type LiteracyClassState = {
  aiPaused: boolean
  activityOverride: string | null
  toolGrants: string[]
}

/** 계약 §9 `LiteracyControl`. */
export type LiteracyControl = {
  id: Cursor
  createdAt: IsoDateTime
  scope: { kind: 'student'; studentId: Uuid } | { kind: 'classroom'; classroomId: Uuid } | { kind: 'deployment' }
} & (
  | { type: 'hint'; text: string }
  | { type: 'pause_ai' }
  | { type: 'resume_ai' }
  | { type: 'goto_activity'; activityId: string }
  | { type: 'tool_on'; tool: string }
  | { type: 'tool_off'; tool: string }
  | { type: 'clear' }
)

/** 계약 §9 `LiteracySyncRequest`. */
export type LiteracySyncRequest = { events: LiteracyRelayEvent[]; controlCursor: Cursor | null }
/** 계약 §9 `LiteracySyncResponse`. */
export type LiteracySyncResponse = {
  accepted: number
  rejected: number
  controls: LiteracyControl[]
  controlCursor: Cursor | null
  state: LiteracyClassState
  nextPollMs: number
}

/** 계약 §9 `LiteracyLiveStudent`. */
export type LiteracyLiveStudent = {
  studentId: Uuid
  name: string
  number: number | null // 출석 번호(없으면 null)
  via: 'classroom' | 'code'
  sessionId: Uuid | null
  stage: number | null // null = 아직 안 들어옴
  activityId: string | null
  stageSince: IsoDateTime | null
  lastSeenAt: IsoDateTime | null
  openAlerts: LiteracyAlert[]
  submitted: boolean
  /** 이 학생이 지금 AI 멈춤인가(반 · 배포 멈춤 또는 학생 한 명 멈춤, 그 학생 sync의 state.aiPaused와 같다) */
  aiPaused: boolean
  /** 학생 한 명 멈춤만(학생 칸 'AI 잠시 멈추기' ↔ 'AI 다시 켜기' 단추 기준) */
  studentPaused: boolean
}
/** 계약 §9 `LiteracyLiveAlert`. */
export type LiteracyLiveAlert = { id: Cursor; studentId: Uuid; sessionId: Uuid; at: IsoDateTime; alert: LiteracyAlert }
/** 계약 §9 `LiteracyLiveResponse`. */
export type LiteracyLiveResponse = {
  deploymentId: Uuid
  versionLabel: string
  watch: LiteracyWatchScope
  students: LiteracyLiveStudent[]
  stageCounts: { stage: number | null; count: number }[]
  alerts: LiteracyLiveAlert[]
  alertCursor: Cursor | null
  state: LiteracyClassState
  serverTime: IsoDateTime
  nextPollMs: number
}

/** 계약 §9 `LiteracyMessage`. */
export type LiteracyMessage = {
  id: Cursor
  at: IsoDateTime
  role: 'student' | 'assistant' | 'teacher_hint' | 'activity'
  text: string
}
/** 계약 §9 `LiteracyMessagesResponse`. */
export type LiteracyMessagesResponse = {
  session: {
    id: Uuid
    studentId: Uuid
    studentName: string
    versionLabel: string
    stage: number | null
    activityId: string | null
  }
  watch: LiteracyWatchScope
  messages: LiteracyMessage[] // 오래된 → 최근. watch가 milestones면 [] (submission이면 409 watch_scope)
  milestones: Array<{ id: Cursor; at: IsoDateTime; milestone: LiteracyMilestone }>
  before: Cursor | null // 더 이전을 받을 커서
}

/** 계약 §9 `LiteracyControlRequest`. */
export type LiteracyControlRequest =
  | { type: 'hint'; studentId: Uuid; text: string }
  // 학생 한 명 AI 멈추기 · 다시 켜기(classroomId와 함께 보내면 400)
  | { type: 'pause_ai'; studentId: Uuid }
  | { type: 'resume_ai'; studentId: Uuid }
  | ({ classroomId?: Uuid } & (
      | { type: 'pause_ai' }
      | { type: 'resume_ai' }
      | { type: 'goto_activity'; activityId: string }
      | { type: 'tool_on'; tool: string }
      | { type: 'tool_off'; tool: string }
      | { type: 'clear' }
    ))
/** 계약 §9 `LiteracyControlResponse`. */
export type LiteracyControlResponse = { control: LiteracyControl; state: LiteracyClassState }

// ── 7. 제출 · 검토 ───────────────────────────────────
/** 계약 §9 `LiteracySubmissionBundle`. */
export type LiteracySubmissionBundle = {
  transcript: Array<{ at: IsoDateTime; role: 'student' | 'assistant' | 'teacher_hint' | 'activity'; text: string }>
  predictions: Array<{ activityId: string; text: string }>
  questionComparisons: Array<{
    activityId: string
    questionA: string
    questionB: string
    conditions: string[]
    note: string
  }>
  verifications: Array<{
    activityId: string
    claims: Array<{
      text: string
      verdict: 'supported' | 'contradicted' | 'unverifiable'
      evidence: string
      reason: string
    }>
    rewritten: string
  }>
  criteriaChecks: Array<{ activityId: string; criteria: Array<{ text: string; met: boolean }> }>
  reflection: string
}
/** 계약 §9 `LiteracySubmissionRequest`. */
export type LiteracySubmissionRequest = { bundle: LiteracySubmissionBundle }

/** 계약 §9 `LiteracyFeedback`. */
export type LiteracyFeedback = {
  levels: Record<string, LiteracyLevel> // rubric criterion id → 수준
  comment: string
  returnedAt: IsoDateTime
  /** 돌려준 선생님의 표시 이름(나눔 `author.name`과 같은 규칙). 옛 서버 응답에는 없고, 검토한 프로필이 없으면 null. */
  reviewerName?: string | null
}
/** 계약 §9 `LiteracySubmissionSummary`. */
export type LiteracySubmissionSummary = {
  id: Uuid
  sessionId: Uuid
  deploymentId: Uuid
  lessonTitle: string
  versionLabel: string
  student: { id: Uuid; name: string }
  submittedAt: IsoDateTime
  domains: LiteracyDomain[]
  /** 기록에서 미리 채운 수준(fromRecord 기준만) */
  suggestedLevels: Record<string, LiteracyLevel>
  feedback: LiteracyFeedback | null
}
/** 계약 §9 `LiteracySubmissionListResponse`. `me/submissions`(학생)와 `deployments/[deploymentId]/submissions`(교사)가 같이 쓴다. */
export type LiteracySubmissionListResponse = { submissions: LiteracySubmissionSummary[] }
/** 계약 §9 `LiteracySubmissionDetail`. */
export type LiteracySubmissionDetail = LiteracySubmissionSummary & {
  bundle: LiteracySubmissionBundle
  rubric: LiteracyRubricCriterion[]
}
/** 계약 §9 `LiteracyReviewRequest`. */
export type LiteracyReviewRequest = { levels: Record<string, LiteracyLevel>; comment: string }

/** 계약 §9 `LiteracyReflectionResponse`. */
export type LiteracyReflectionResponse = {
  deploymentId: Uuid
  students: number
  started: number
  submitted: number
  activities: Array<{ activityId: string; title: string; medianMinutes: number | null; students: number }>
  verdicts: { supported: number; contradicted: number; unverifiable: number }
  conditions: Array<{ condition: string; students: number }>
  alerts: Array<{ kind: LiteracyAlert['kind']; count: number }>
  /** 판정 분포 · 더한 조건을 어디서 셌는지: 이정표 사건 또는 제출 묶음(watch가 submission일 때) */
  source: 'milestones' | 'submissions'
}

// ── 7. 나누기 ────────────────────────────────────────
/** 계약 §9 `LiteracyShareAudience`. */
export type LiteracyShareAudience = 'school' | 'all'
/** 계약 §9 `LiteracyShareRequest`. */
export type LiteracyShareRequest = { versionId: Uuid; audience: LiteracyShareAudience; allowRemix: boolean }
/** 계약 §9 `LiteracyShare`. */
export type LiteracyShare = {
  id: Uuid
  lessonTitle: string
  versionId: Uuid
  versionLabel: string
  audience: LiteracyShareAudience
  allowRemix: boolean
  author: { name: string; schoolName: string | null; mine: boolean }
  summary: LiteracyLessonSummary
  sharedAt: IsoDateTime
}
/** 계약 §9 `LiteracyShareResponse`. */
export type LiteracyShareResponse = { share: LiteracyShare }
/** 계약 §9 `LiteracySharesResponse`. */
export type LiteracySharesResponse = { shares: LiteracyShare[]; cursor: string | null }
/** 계약 §9 `LiteracyImportResponse`. */
export type LiteracyImportResponse = { lessonId: Uuid; versionId: Uuid }
