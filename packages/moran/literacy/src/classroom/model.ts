/**
 * 반 서비스 `literacyClassroom`이 주고받는 값. 서버 계약(moran.school `/api/cli/literacy/*` §9)의 타입을
 * 데스크톱 이름으로 옮겼다: id는 브랜드 타입, 영역은 수업 파일 형식의 `d1`~`d4`, 보는 범위는 `TeacherView`다.
 * 서버 wire 이름(`engage` · `submission` 등)은 moran.school 제공자 안에서만 쓴다. 이 파일은 타입만 둔다.
 * @module @morancode/literacy/classroom/model
 */

import type { DomainId, LessonId, PermissionCeiling, TeacherView } from '../bundle/model.ts'
import type { LiteracyRole } from '../model.ts'
import type {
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
} from './ids.ts'

export type * from './ids.ts'

/** ISO 8601 UTC 시각 문자열. */
export type IsoDateTime = string

/** 평가 기준 수준: 기초 · 중간 · 심화. */
export type ClassLevel = 'basic' | 'mid' | 'advanced'

/** 반 이름표. */
export interface ClassroomRef {
  /** 반 id. */
  id: ClassroomId
  /** 반 이름. */
  name: string
}

/** 선생님이 맡은 반. */
export interface ClassroomInfo extends ClassroomRef {
  /** 학생 수. */
  studentCount: number
}

/** 서버(또는 로컬 제공자)가 받는 크기 한도. 올리기 전에 이 값으로 먼저 거른다. */
export interface ClassroomLimits {
  /** 한 버전의 파일 수. */
  maxFiles: number
  /** 글 파일 하나의 바이트. */
  maxTextFileBytes: number
  /** 글 파일 합계 바이트. */
  maxTextTotalBytes: number
  /** 자료 하나의 바이트. */
  maxBlobFileBytes: number
  /** 자료 합계 바이트. */
  maxBlobTotalBytes: number
  /** 글로 받는 확장자(`.yml` 꼴). */
  textExtensions: string[]
  /** 자료로 받는 확장자. */
  blobExtensions: string[]
  /** 한 번 중계에 보내는 사건 수. */
  maxEventsPerSync: number
  /** 제출 묶음 JSON 바이트. */
  maxSubmissionBytes: number
}

/** 이 계정의 반 사실(`GET me`). */
export interface ClassroomProfile {
  /** 계정. */
  user: { id: ClassUserId; username: string; role: LiteracyRole }
  /** 학교. 없으면 `null`. */
  organization: { id: OrganizationId; name: string } | null
  /** 선생님만: 권한이 살아 있는 맡은 반. 학생은 `null`. */
  classrooms: ClassroomInfo[] | null
  /** 학생만: 소속 반. 선생님이나 반 없는 학생은 `null`. */
  classroom: ClassroomRef | null
  /** 크기 한도. */
  limits: ClassroomLimits
}

/** 수업 요약의 활동 한 줄. */
export interface ClassActivitySummary {
  /** 수업 안 활동 id(활동 파일 이름에서 확장자를 뺀 것). */
  id: string
  /** 활동 이름. */
  title: string
  /** 활동 종류 키. */
  kind: string
  /** 기르는 영역. */
  domains: DomainId[]
}

/** 평가 기준 하나. */
export interface ClassRubricCriterion {
  /** 기준 id. */
  id: string
  /** 기준 이름. */
  title: string
  /** 영역. */
  domain: DomainId
  /** 수준별 설명. */
  levels: Record<ClassLevel, string>
  /** 기록(이정표)에서 수준을 미리 채울 수 있는 기준. */
  fromRecord: boolean
}

/** 알림 규칙. 위험 신호는 끌 수 없다. */
export interface ClassAlertRules {
  /** 위험 신호: 늘 켜짐. */
  risk: true
  /** 답만 거듭 요구: 몇 번째부터. */
  answerOnly: { enabled: boolean; threshold: number }
  /** 오래 멈춤: 몇 분. */
  idle: { enabled: boolean; minutes: number }
  /** 도움 요청. */
  help: { enabled: boolean }
}

/**
 * 서버가 해석하지 않는 수업 요약. 데스크톱이 수업 파일에서 뽑아 버전과 함께 올리고, 서버는 이것으로 학생 확인 창 ·
 * 받은 수업 · 중계 허용 · 돌아보기 · 나눔 목록을 만든다.
 */
export interface ClassLessonSummary {
  /** 수업 이름. */
  title: string
  /** 학년. */
  grade: string | null
  /** 교과. */
  subject: string | null
  /** 차시 수. */
  periods: number | null
  /** 영역. */
  domains: DomainId[]
  /** 활동. */
  activities: ClassActivitySummary[]
  /** 단계. */
  stages: { id: string; title: string }[]
  /** 선생님이 보는 범위. 단계와 알림은 어느 범위든 늘 올라간다. */
  watch: TeacherView
  /** 알림 규칙. */
  alerts: ClassAlertRules
  /** 확인 창: AI가 하는 일. */
  aiDoes: string[]
  /** 확인 창: AI가 하지 않는 일. */
  aiDoesNot: string[]
  /** 표시용 고정 모델 이름. */
  model: string | null
  /** 표시용 켠 도구 이름. */
  tools: string[]
  /** 샌드박스 상한. */
  sandbox: PermissionCeiling
  /** 평가 기준. */
  rubric: ClassRubricCriterion[]
}

/** 버전 상태: 자료를 올리는 중 / 확정. */
export type ClassVersionStatus = 'uploading' | 'ready'

/** 수업 버전. 확정된 버전은 바뀌지 않는다. */
export interface ClassVersion {
  /** 버전 id. */
  id: ClassVersionId
  /** 수업 id. */
  lessonId: ClassLessonId
  /** 버전 이름(`1.0`). 서버가 정한다. */
  label: string
  /** 바뀐 점. */
  changes: string
  /** 상태. */
  status: ClassVersionStatus
  /** 만든 때. */
  createdAt: IsoDateTime
  /** 확정한 때. */
  readyAt: IsoDateTime | null
  /** 수업 요약. */
  summary: ClassLessonSummary
  /** 파일 바이트 합계. */
  totalBytes: number
}

/** 반 배포 요약. */
export interface ClassDeploymentSummary {
  /** 배포 id. */
  id: DeploymentId
  /** 지금 배포 중인 버전. */
  versionId: ClassVersionId
  /** 그 버전 이름. */
  versionLabel: string
  /** 배포한 반. 비면 코드로만 받는 배포. */
  classrooms: ClassroomRef[]
  /** 수업 코드(`K7Q-2MP`). */
  code: string
  /** 수업 코드 안내 주소. */
  joinUrl: string
  /** 여는 때. `null`이면 바로. */
  opensAt: IsoDateTime | null
  /** 닫은 때. */
  closedAt: IsoDateTime | null
  /** 만든 때. */
  createdAt: IsoDateTime
}

/** 선생님 수업 하나. */
export interface ClassLesson {
  /** 수업 id. */
  id: ClassLessonId
  /** 수업 이름. */
  title: string
  /** 만든 때. */
  createdAt: IsoDateTime
  /** 마지막으로 바뀐 때. */
  updatedAt: IsoDateTime
  /** 나눈 수업을 가져와 만들었으면 그 원본. */
  forkedFrom: { shareId: ShareId; title: string; authorName: string } | null
  /** 버전, 최근 순. 확정 안 된 것도 들어 있다. */
  versions: ClassVersion[]
  /** 배포. */
  deployments: ClassDeploymentSummary[]
}

/** 올릴 파일 하나. 글은 UTF-8 본문, 자료는 바이트. */
export type VersionFile =
  | { path: string; kind: 'text'; content: string }
  | { path: string; kind: 'blob'; contentType: string; data: Uint8Array }

/** 새 버전 올리기. 제공자가 해시 · 크기를 재고 한도로 먼저 거른 뒤 올리고 확정까지 한다. */
export interface VersionPublishRequest {
  /** 버전 올림 폭. 기본은 `minor`. */
  bump?: 'minor' | 'major'
  /** 바뀐 점(500자 이하, 첫 버전은 비워도 된다). */
  changes: string
  /** 수업 요약. */
  summary: ClassLessonSummary
  /** 묶음 파일. 뿌리에 `lesson.yml`이 있어야 한다. */
  files: VersionFile[]
}

/** 내려받은 파일 하나. 자료는 신고된 sha256과 대조를 마친 바이트다. */
export type VersionContentFile =
  | { path: string; kind: 'text'; bytes: number; sha256: string; content: string }
  | { path: string; kind: 'blob'; bytes: number; sha256: string; contentType: string; data: Uint8Array }

/** 내려받은 버전. */
export interface VersionContent {
  /** 버전. */
  version: ClassVersion
  /** 수업 이름. */
  lessonTitle: string
  /** 파일. */
  files: VersionContentFile[]
}

/** 반 배포 만들기. */
export interface DeployRequest {
  /** 확정된 자기 수업 버전. */
  versionId: ClassVersionId
  /** 맡은 반 0~20개. 비면 코드로만 받는다. */
  classroomIds: ClassroomId[]
  /** 여는 때. `null`이면 바로. */
  opensAt: IsoDateTime | null
}

/** 반 배포 바꾸기. 준 칸만 바꾼다. */
export interface DeployUpdate {
  /** 여는 때. */
  opensAt?: IsoDateTime | null
  /** 더할 반. */
  addClassroomIds?: ClassroomId[]
  /** 뺄 반. */
  removeClassroomIds?: ClassroomId[]
  /** 고쳐서 다시 배포할 같은 수업의 확정 버전. */
  versionId?: ClassVersionId
  /** 닫기. */
  closed?: true
}

/** 반 배포(수업 정보 포함). */
export interface ClassDeployment extends ClassDeploymentSummary {
  /** 수업 id. */
  lessonId: ClassLessonId
  /** 수업 이름. */
  lessonTitle: string
}

/** 학생 받은 수업 한 줄. */
export interface InboxItem {
  /** 배포 id. */
  deploymentId: DeploymentId
  /** 수업 이름. */
  lessonTitle: string
  /** 선생님 이름. */
  teacherName: string
  /** 반 배포로 받았는지, 코드로 등록했는지. */
  via: 'classroom' | 'code'
  /** 지금 배포 중인 버전. */
  version: { id: ClassVersionId; label: string; changes: string }
  /** 확인 창에 쓰는 요약. */
  summary: ClassLessonSummary
  /** 여는 때. */
  opensAt: IsoDateTime | null
  /** 아직 열리지 않았다(내려받기 · 대화 시작이 `lesson_locked`). */
  locked: boolean
  /** 아직 '수업 추가'를 하지 않았다. */
  isNew: boolean
  /** 추가한 뒤 새 버전이 배포됐다. */
  hasNewVersion: boolean
  /** 추가한 때. */
  addedAt: IsoDateTime | null
}

/** 받은 수업 목록. */
export interface Inbox {
  /** 받은 수업. 닫힌 배포는 빠진다. */
  items: InboxItem[]
  /** 서버 시각. */
  serverTime: IsoDateTime
}

/** 수업 대화 시작. 같은 `clientSessionId`로 다시 부르면 같은 대화를 돌려준다. */
export interface SessionStartRequest {
  /** 추가한 배포. */
  deploymentId: DeploymentId
  /** 데스크톱이 만든 대화 키(120자 이하). */
  clientSessionId: string
}

/** 시작한 수업 대화. 시작한 때의 버전에 묶인다. */
export interface ClassSession {
  /** 대화 id. */
  id: ClassSessionId
  /** 배포 id. */
  deploymentId: DeploymentId
  /** 묶인 버전. */
  versionId: ClassVersionId
  /** 묶인 버전 이름. */
  versionLabel: string
  /** 그 버전의 보는 범위. */
  watch: TeacherView
  /** 시작한 때. */
  startedAt: IsoDateTime
}

/** 이정표. */
export type ClassMilestone =
  | { kind: 'prediction_saved'; activityId: string }
  | { kind: 'compared'; activityId: string; newPoints: number; needsCheck: number }
  | { kind: 'question_refined'; activityId: string; conditions: string[] }
  | { kind: 'verdict_recorded'; activityId: string; verdicts: { supported: number; contradicted: number; unverifiable: number } }
  | { kind: 'criteria_checked'; activityId: string; met: number; unmet: number }
  | { kind: 'reflection_saved'; activityId: string }
  | { kind: 'activity_completed'; activityId: string }

/** 알림. 위험 신호는 끌 수 없다. */
export type ClassAlert =
  | { kind: 'risk' }
  | { kind: 'answer_only'; count: number }
  | { kind: 'idle'; minutes: number }
  | { kind: 'help' }

/** 대화 메시지를 쓴 쪽. */
export type ClassMessageRole = 'student' | 'assistant' | 'teacher_hint' | 'activity'

/** 학생 앱이 올리는 사건. `clientEventId`는 대화 안에서 유일하고 다시 보내도 한 번만 쌓인다. */
export type RelayEvent = { clientEventId: string; at: IsoDateTime } & (
  | { type: 'stage'; stage: number; activityId: string | null }
  | { type: 'milestone'; milestone: ClassMilestone }
  | { type: 'alert'; alert: ClassAlert }
  | { type: 'message'; role: ClassMessageRole; text: string }
)

/** 사건 종류. */
export type RelayEventType = RelayEvent['type']

/** 반 전체 적용 상태. 지시를 id 순서로 접은 값이다. */
export interface ClassState {
  /** AI 멈춤. */
  aiPaused: boolean
  /** 함께 넘어간 활동. */
  activityOverride: string | null
  /** 잠깐 켠 도구, 이름 순. */
  toolGrants: string[]
}

/** 지시가 닿는 범위. */
export type TeacherControlScope =
  | { kind: 'student'; studentId: ClassUserId }
  | { kind: 'classroom'; classroomId: ClassroomId }
  | { kind: 'deployment' }

/** 지시 내용. 힌트는 상태에 들어가지 않는다. */
export type TeacherControlAction =
  | { type: 'hint'; text: string }
  | { type: 'pause_ai' }
  | { type: 'resume_ai' }
  | { type: 'goto_activity'; activityId: string }
  | { type: 'tool_on'; tool: string }
  | { type: 'tool_off'; tool: string }
  | { type: 'clear' }

/** 선생님 지시 하나. */
export type TeacherControl = { id: RelayCursor; createdAt: IsoDateTime; scope: TeacherControlScope } & TeacherControlAction

/** 중계 한 번: 올릴 사건과 받은 지시 커서. */
export interface SyncRequest {
  /** 사건(한도 `maxEventsPerSync`). */
  events: RelayEvent[]
  /** 지난 응답의 커서. 처음은 `null`. */
  controlCursor: RelayCursor | null
}

/** 중계 결과. 다음 중계는 `nextPollMs` 뒤에 한다. */
export interface SyncResult {
  /** 받은 사건 수. */
  accepted: number
  /** 보는 범위 밖이라 버린 사건 수. */
  rejected: number
  /** 커서 뒤에 온 지시. */
  controls: TeacherControl[]
  /** 다음 요청에 넘길 커서. */
  controlCursor: RelayCursor | null
  /** 지금 반 전체 적용 상태. */
  state: ClassState
  /** 다음 중계까지 기다릴 밀리초. */
  nextPollMs: number
}

/** 실시간 보기 학생 칸. */
export interface LiveStudent {
  /** 학생 id. */
  studentId: ClassUserId
  /** 이름. */
  name: string
  /** 출석 번호. */
  number: number | null
  /** 받은 길. */
  via: 'classroom' | 'code'
  /** 최근 대화. */
  sessionId: ClassSessionId | null
  /** 단계. `null`이면 아직 안 들어왔다. */
  stage: number | null
  /** 활동. */
  activityId: string | null
  /** 그 단계에 들어온 때. */
  stageSince: IsoDateTime | null
  /** 마지막 신호. */
  lastSeenAt: IsoDateTime | null
  /** 열린 알림. */
  openAlerts: ClassAlert[]
  /** 냈는지. */
  submitted: boolean
  /** 지금 AI 멈춤인지: 반 · 배포 멈춤 또는 학생 한 명 멈춤. 그 학생이 중계에서 받는 `state.aiPaused`와 같다. */
  aiPaused: boolean
  /** 학생 한 명 멈춤만. 반 멈춤 때문에 멈춘 학생은 `aiPaused: true, studentPaused: false`다. */
  studentPaused: boolean
}

/** 실시간 보기 새 알림. */
export interface LiveAlert {
  /** 알림 커서. */
  id: RelayCursor
  /** 학생. */
  studentId: ClassUserId
  /** 대화. */
  sessionId: ClassSessionId
  /** 때. */
  at: IsoDateTime
  /** 알림. */
  alert: ClassAlert
}

/** 실시간 보기 조회. */
export interface LiveQuery {
  /** 한 반만 볼 때. 생략하면 배포 전체. */
  classroomId?: ClassroomId
  /** 지난 응답의 알림 커서. */
  alertCursor?: RelayCursor | null
}

/** 반 전체 실시간 보기. */
export interface LiveView {
  /** 배포. */
  deploymentId: DeploymentId
  /** 버전 이름. */
  versionLabel: string
  /** 보는 범위. */
  watch: TeacherView
  /** 학생 칸. */
  students: LiveStudent[]
  /** 단계별 인원. */
  stageCounts: { stage: number | null; count: number }[]
  /** 커서 뒤 새 알림. */
  alerts: LiveAlert[]
  /** 다음 요청에 넘길 알림 커서. */
  alertCursor: RelayCursor | null
  /** 지금 반 전체 적용 상태. */
  state: ClassState
  /** 서버 시각. */
  serverTime: IsoDateTime
  /** 다음 조회까지 기다릴 밀리초. */
  nextPollMs: number
}

/** 학생 대화 메시지 하나. */
export interface ClassMessage {
  /** 메시지 커서. */
  id: RelayCursor
  /** 때. */
  at: IsoDateTime
  /** 쓴 쪽. */
  role: ClassMessageRole
  /** 본문. */
  text: string
}

/** 학생 한 명 대화 조회. */
export interface SessionMessagesQuery {
  /** 이 커서보다 앞의 메시지. */
  before?: RelayCursor
  /** 몇 개(1~50). */
  limit?: number
}

/** 학생 한 명의 최근 대화와 이정표. */
export interface SessionMessages {
  /** 대화. */
  session: {
    id: ClassSessionId
    studentId: ClassUserId
    studentName: string
    versionLabel: string
    stage: number | null
    activityId: string | null
  }
  /** 보는 범위. */
  watch: TeacherView
  /** 오래된 → 최근. 보는 범위가 `milestones`면 비어 있다. */
  messages: ClassMessage[]
  /** 이정표. */
  milestones: { id: RelayCursor; at: IsoDateTime; milestone: ClassMilestone }[]
  /** 더 이전을 받을 커서. */
  before: RelayCursor | null
}

/**
 * 선생님 지시 보내기: 학생 한 명에게 힌트 · AI 멈추기 · 다시 켜기, 또는 반(생략하면 배포 전체)에 적용.
 * 학생 한 명 지시에 `classroomId`를 함께 넣으면 `invalid_request`다.
 */
export type ControlRequest =
  | StudentControlRequest
  | ({ classroomId?: ClassroomId } & Exclude<TeacherControlAction, { type: 'hint' }>)

/** 학생 한 명에게 보내는 지시. */
export type StudentControlRequest =
  | { type: 'hint'; studentId: ClassUserId; text: string }
  | { type: 'pause_ai' | 'resume_ai'; studentId: ClassUserId }

/** 보낸 지시와 그 범위의 지금 상태. 학생 한 명 지시면 그 학생이 중계에서 받는 상태다. */
export interface ControlResult {
  /** 만든 지시. */
  control: TeacherControl
  /** 지금 상태. */
  state: ClassState
}

/** 제출 묶음. */
export interface SubmissionBundle {
  /** 대화 전체. */
  transcript: { at: IsoDateTime; role: ClassMessageRole; text: string }[]
  /** 예측. */
  predictions: { activityId: string; text: string }[]
  /** 질문 비교. */
  questionComparisons: { activityId: string; questionA: string; questionB: string; conditions: string[]; note: string }[]
  /** 검증 기록. */
  verifications: {
    activityId: string
    claims: { text: string; verdict: 'supported' | 'contradicted' | 'unverifiable'; evidence: string; reason: string }[]
    rewritten: string
  }[]
  /** 기준 확인. */
  criteriaChecks: { activityId: string; criteria: { text: string; met: boolean }[] }[]
  /** 배운 점. */
  reflection: string
}

/** 돌려준 피드백. */
export interface ClassFeedback {
  /** 기준 id → 수준. */
  levels: Record<string, ClassLevel>
  /** 한 줄 피드백. */
  comment: string
  /** 돌려준 때. */
  returnedAt: IsoDateTime
  /** 돌려준 선생님의 표시 이름(이름이 없으면 아이디). 이 칸이 생기기 전 응답에는 없고, 검토한 프로필이 없으면 `null`이다. */
  reviewerName?: string | null
}

/** 제출 요약. */
export interface ClassSubmission {
  /** 제출 id. */
  id: SubmissionId
  /** 대화. */
  sessionId: ClassSessionId
  /** 배포. */
  deploymentId: DeploymentId
  /** 수업 이름. */
  lessonTitle: string
  /** 버전 이름. */
  versionLabel: string
  /** 학생. */
  student: { id: ClassUserId; name: string }
  /** 낸 때. */
  submittedAt: IsoDateTime
  /** 영역. */
  domains: DomainId[]
  /** 기록에서 미리 채운 수준(`fromRecord` 기준만). */
  suggestedLevels: Record<string, ClassLevel>
  /** 피드백. 아직이면 `null`. */
  feedback: ClassFeedback | null
}

/** 제출 하나 전체. */
export interface ClassSubmissionDetail extends ClassSubmission {
  /** 묶음. */
  bundle: SubmissionBundle
  /** 그 버전의 평가 기준. */
  rubric: ClassRubricCriterion[]
}

/** 피드백 돌려주기. */
export interface ReviewRequest {
  /** 기준 id → 수준. 그 버전 rubric에 있는 id만. */
  levels: Record<string, ClassLevel>
  /** 한 줄 피드백(200자 이하). */
  comment: string
}

/** 수업 돌아보기 집계. */
export interface ReflectionView {
  /** 배포. */
  deploymentId: DeploymentId
  /** 명단 학생 수. */
  students: number
  /** 대화를 시작한 학생 수. */
  started: number
  /** 낸 학생 수. */
  submitted: number
  /** 활동별 머문 시간. */
  activities: { activityId: string; title: string; medianMinutes: number | null; students: number }[]
  /** 검증 판정 분포. */
  verdicts: { supported: number; contradicted: number; unverifiable: number }
  /** 질문에 더한 조건별 학생 수. */
  conditions: { condition: string; students: number }[]
  /** 알림 수. */
  alerts: { kind: ClassAlert['kind']; count: number }[]
  /** 판정 · 조건을 어디서 셌는지. */
  source: 'milestones' | 'submissions'
}

/** 나누는 범위: 같은 학교 선생님 / 모든 선생님. */
export type ShareAudience = 'school' | 'all'

/** 나누기. 같은 버전을 다시 나누면 범위를 바꾼다. */
export interface ShareRequest {
  /** 확정된 자기 수업 버전. */
  versionId: ClassVersionId
  /** 범위. */
  audience: ShareAudience
  /** 고쳐 쓰기(가져오기) 허용. */
  allowRemix: boolean
}

/** 나눈 수업. 학생 기록 · 제출물 · 배포 정보는 들어 있지 않다. */
export interface ClassShare {
  /** 나눔 id. */
  id: ShareId
  /** 수업 이름. */
  lessonTitle: string
  /** 버전. */
  versionId: ClassVersionId
  /** 버전 이름. */
  versionLabel: string
  /** 범위. */
  audience: ShareAudience
  /** 고쳐 쓰기 허용. */
  allowRemix: boolean
  /** 나눈 선생님. */
  author: { name: string; schoolName: string | null; mine: boolean }
  /** 수업 요약. */
  summary: ClassLessonSummary
  /** 나눈 때. */
  sharedAt: IsoDateTime
}

/** 나눈 수업 목록 조회. */
export interface ShareQuery {
  /** 범위. 생략하면 볼 수 있는 것 전부. */
  audience?: ShareAudience
  /** 지난 응답의 커서. */
  cursor?: ShareCursor
}

/** 나눈 수업 한 쪽. */
export interface ShareList {
  /** 최근 순. */
  shares: ClassShare[]
  /** 다음 쪽 커서. 끝이면 `null`. */
  cursor: ShareCursor | null
}

/** 가져와 만든 내 새 수업. */
export interface ImportResult {
  /** 수업 id. */
  lessonId: ClassLessonId
  /** 버전 id(1.0). */
  versionId: ClassVersionId
}

/** Remote `publishLessonFolder`: 선생님 수업 폴더를 새 버전으로 올릴 때의 선택값. 파일은 Host가 폴더에서 읽는다. */
export interface PublishFolderRequest {
  /** 버전 올림 폭. 기본은 `minor`. */
  bump?: 'minor' | 'major'
  /** 바뀐 점. */
  changes: string
  /** 수업 요약. */
  summary: ClassLessonSummary
}

/** Remote `installVersion`: 내려받은 버전을 둘 루트. 선생님은 수업 묶음 루트, 학생은 학생 수업 폴더 루트. */
export type InstallRoot = 'teacher' | 'student'

/** 폴더에 둔 버전. */
export interface InstalledVersion {
  /** 버전. */
  version: ClassVersion
  /** 수업 이름. */
  lessonTitle: string
  /** 둔 폴더(루트 바로 아래 이름). */
  folder: LessonId
  /** 둔 파일 수. */
  files: number
}

/** 반 서비스를 쓸 수 있는지. 레일 허브가 빈 상태 문구를 고르는 데 쓴다. */
export type ClassroomAvailability =
  /** 제공자가 응답했다. */
  | { kind: 'ready'; provider: string; profile: ClassroomProfile }
  /** 서버 스위치가 꺼져 있다('아직 쓸 수 없어요'). */
  | { kind: 'disabled'; provider: string }
  /** 로그인이 없거나 바뀌었거나 토큰이 거절됐다. */
  | { kind: 'signed-out'; provider: string }
  /** 반 서비스 제공자가 올라 있지 않다. */
  | { kind: 'unavailable' }

/** 서버 계약 `LiteracyErrorCode`(§9). */
export type ClassroomServerErrorCode =
  | 'literacy_disabled'
  | 'invalid_token'
  | 'invalid_request'
  | 'role_forbidden'
  | 'classroom_inactive'
  | 'classroom_forbidden'
  | 'not_found'
  | 'code_not_found'
  | 'file_type_blocked'
  | 'invalid_path'
  | 'lesson_manifest_missing'
  | 'too_large'
  | 'too_many_files'
  | 'upload_missing'
  | 'integrity'
  | 'version_expired'
  | 'version_not_ready'
  | 'lesson_locked'
  | 'lesson_not_added'
  | 'deployment_closed'
  | 'watch_scope'
  | 'submission_reviewed'
  | 'remix_forbidden'
  | 'rate_limited'
  | 'server_error'
  | 'backend_unavailable'

/** 데스크톱 쪽 실패. */
export type ClassroomClientErrorCode =
  /** `literacyClassroom` 제공자가 올라 있지 않다. */
  | 'classroom_unavailable'
  /** moran.school 로그인이 없다(로그인 없이 연 실행 포함). */
  | 'signed_out'
  /** 실행 중 다른 계정으로 로그인이 바뀌었다. */
  | 'account_changed'
  /** 응답이 설정한 서버 원점에서 오지 않았다. */
  | 'origin_mismatch'
  /** 서버에 닿지 못했다. */
  | 'network'
  /** 서버 응답이 계약 꼴이 아니다. */
  | 'invalid_response'
  /** 자료 저장소(presigned 주소)에 올리거나 받지 못했다. */
  | 'transfer_failed'
  /** 내려받은 자료의 크기 · sha256이 신고와 다르다. */
  | 'download_integrity'

/** 반 서비스 실패 코드. */
export type ClassroomErrorCode = ClassroomServerErrorCode | ClassroomClientErrorCode

/** 한 실패의 두 언어 문구. */
export interface ClassroomCopy {
  /** 한국어. */
  readonly ko: string
  /** 영어(sentence case). */
  readonly en: string
}
