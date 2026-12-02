/**
 * wire 응답(계약 §9) → 반 서비스 정의 타입. 서버 응답은 프로세스 밖에서 온 값이라 zod로 꼴을 검사하고, id는 브랜드 타입으로,
 * 영역(`engage` · `create` · `manage` · `design`)은 수업 파일 형식의 `d1`~`d4`로, 보는 범위 `submission`은 `submissions`로 바꾼다.
 * 각 스키마는 `z.ZodType<정의, wire>`로 적어 두 타입이 어긋나면 타입 검사가 실패한다. 요청 쪽 바꾸기는 `summaryToWire`.
 * @module @morancode/literacy-moran-school/schemas
 */

import type { Branded } from '@deepseek-ai/dsh-brand'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {
  ClassLessonId,
  ClassSessionId,
  ClassUserId,
  ClassVersionId,
  ClassroomId,
  DeploymentId,
  OrganizationId,
  RelayCursor,
  ShareCursor,
  ShareId,
  SubmissionId,
  ClassAlert,
  ClassDeployment,
  ClassDeploymentSummary,
  ClassLesson,
  ClassLessonSummary,
  ClassMilestone,
  ClassroomProfile,
  ClassSession,
  ClassShare,
  ClassState,
  ClassSubmission,
  ClassSubmissionDetail,
  ClassVersion,
  ControlResult,
  DomainId,
  ImportResult,
  Inbox,
  InboxItem,
  LiveView,
  ReflectionView,
  SessionMessages,
  ShareList,
  SubmissionBundle,
  SyncResult,
  TeacherControl,
  TeacherView,
} from '@morancode/literacy'
import { classControlActionSchema } from '@morancode/literacy/classroom'
import { z } from 'zod'
import type * as Wire from './wire.ts'

/** 계약 영역 이름 → 수업 파일 영역 id. */
export const DOMAIN_FROM_WIRE: Readonly<Record<Wire.LiteracyDomain, DomainId>> = { engage: 'd1', create: 'd2', manage: 'd3', design: 'd4' }
/** 수업 파일 영역 id → 계약 영역 이름. */
export const DOMAIN_TO_WIRE: Readonly<Record<DomainId, Wire.LiteracyDomain>> = { d1: 'engage', d2: 'create', d3: 'manage', d4: 'design' }
/** 계약 보는 범위 → 정의 보는 범위. */
export const WATCH_FROM_WIRE: Readonly<Record<Wire.LiteracyWatchScope, TeacherView>> = {
  submission: 'submissions', milestones: 'milestones', conversation: 'conversation',
}
/** 정의 보는 범위 → 계약 보는 범위. */
export const WATCH_TO_WIRE: Readonly<Record<TeacherView, Wire.LiteracyWatchScope>> = {
  submissions: 'submission', milestones: 'milestones', conversation: 'conversation',
}

const id = <T extends Branded<string>>() => z.string().min(1).transform(value => brandString<T>(value))
const nullableId = <T extends Branded<string>>() => id<T>().nullable()
const time = z.string()
const count = z.number().int().nonnegative()
const domain = z.enum(['engage', 'create', 'manage', 'design']).transform(value => DOMAIN_FROM_WIRE[value])

/** 평가 기준 한 줄(수업 요약 · 제출 상세가 같은 꼴). */
const rubricItem = z.object({
  id: z.string(),
  title: z.string(),
  domain,
  levels: z.object({ basic: z.string(), mid: z.string(), advanced: z.string() }),
  fromRecord: z.boolean(),
})
const watch = z.enum(['submission', 'milestones', 'conversation']).transform(value => WATCH_FROM_WIRE[value])
const level = z.enum(['basic', 'mid', 'advanced'])
const messageRole = z.enum(['student', 'assistant', 'teacher_hint', 'activity'])
const ref = z.object({ id: id<ClassroomId>(), name: z.string() })

const summary: z.ZodType<ClassLessonSummary, Wire.LiteracyLessonSummary> = z.object({
  title: z.string(),
  grade: z.string().nullable(),
  subject: z.string().nullable(),
  periods: z.number().nullable(),
  domains: z.array(domain),
  activities: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string(), domains: z.array(domain) })),
  stages: z.array(z.object({ id: z.string(), title: z.string() })),
  watch,
  alerts: z.object({
    risk: z.literal(true),
    answerOnly: z.object({ enabled: z.boolean(), threshold: z.number() }),
    idle: z.object({ enabled: z.boolean(), minutes: z.number() }),
    help: z.object({ enabled: z.boolean() }),
  }),
  aiDoes: z.array(z.string()),
  aiDoesNot: z.array(z.string()),
  model: z.string().nullable(),
  tools: z.array(z.string()),
  sandbox: z.enum(['read-only', 'workspace-write']),
  rubric: z.array(rubricItem),
})

const limits = z.object({
  maxFiles: count,
  maxTextFileBytes: count,
  maxTextTotalBytes: count,
  maxBlobFileBytes: count,
  maxBlobTotalBytes: count,
  textExtensions: z.array(z.string()),
  blobExtensions: z.array(z.string()),
  maxEventsPerSync: count,
  maxSubmissionBytes: count,
})

/** `GET me`. */
export const profileSchema: z.ZodType<ClassroomProfile, Wire.LiteracyMeResponse> = z.object({
  user: z.object({ id: id<ClassUserId>(), username: z.string(), role: z.enum(['teacher', 'student']) }),
  organization: z.object({ id: id<OrganizationId>(), name: z.string() }).nullable(),
  classrooms: z.array(z.object({ id: id<ClassroomId>(), name: z.string(), studentCount: count })).nullable(),
  classroom: ref.nullable(),
  limits,
})

/** `LiteracyVersionSummary`. */
export const versionSchema: z.ZodType<ClassVersion, Wire.LiteracyVersionSummary> = z.object({
  id: id<ClassVersionId>(),
  lessonId: id<ClassLessonId>(),
  label: z.string(),
  changes: z.string(),
  status: z.enum(['uploading', 'ready']),
  createdAt: time,
  readyAt: time.nullable(),
  summary,
  totalBytes: count,
})

const deploymentSummaryShape = {
  id: id<DeploymentId>(),
  versionId: id<ClassVersionId>(),
  versionLabel: z.string(),
  classrooms: z.array(ref),
  code: z.string(),
  joinUrl: z.string(),
  opensAt: time.nullable(),
  closedAt: time.nullable(),
  createdAt: time,
}
const deploymentSummary: z.ZodType<ClassDeploymentSummary, Wire.LiteracyDeploymentSummary> = z.object(deploymentSummaryShape)

const lesson: z.ZodType<ClassLesson, Wire.LiteracyLesson> = z.object({
  id: id<ClassLessonId>(),
  title: z.string(),
  createdAt: time,
  updatedAt: time,
  forkedFrom: z.object({ shareId: id<ShareId>(), title: z.string(), authorName: z.string() }).nullable(),
  versions: z.array(versionSchema),
  deployments: z.array(deploymentSummary),
})

/** `GET lessons`. */
export const lessonsSchema: z.ZodType<{ lessons: ClassLesson[] }, Wire.LiteracyLessonsResponse> = z.object({ lessons: z.array(lesson) })
/** `POST lessons`. */
export const lessonCreateSchema: z.ZodType<{ lesson: ClassLesson }, Wire.LiteracyLessonCreateResponse> = z.object({ lesson })

/** `POST lessons/:id/versions`. 올릴 자리는 http(s) 주소만 받는다. */
export const prepareSchema = z.object({
  version: versionSchema,
  uploads: z.array(z.object({
    path: z.string(),
    url: z.url({ protocol: /^https?$/ }),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
  })),
  expiresAt: time,
}) satisfies z.ZodType<unknown, Wire.LiteracyVersionPrepareResponse>

/** `GET versions/:id`. 자료 주소는 http(s)만 받는다. */
export const downloadSchema = z.object({
  version: versionSchema,
  lessonTitle: z.string(),
  files: z.array(z.discriminatedUnion('kind', [
    z.object({ path: z.string(), kind: z.literal('text'), bytes: count, sha256: z.string(), content: z.string() }),
    z.object({ path: z.string(), kind: z.literal('blob'), bytes: count, sha256: z.string(), contentType: z.string(), url: z.url({ protocol: /^https?$/ }) }),
  ])),
  urlsExpireAt: time,
}) satisfies z.ZodType<unknown, Wire.LiteracyVersionDownload>

/** `POST deployments` · `PATCH deployments/:id`. */
export const deploymentSchema: z.ZodType<ClassDeployment, Wire.LiteracyDeployment> = z.object({
  ...deploymentSummaryShape,
  lessonId: id<ClassLessonId>(),
  lessonTitle: z.string(),
})

const inboxItem: z.ZodType<InboxItem, Wire.LiteracyInboxItem> = z.object({
  deploymentId: id<DeploymentId>(),
  lessonTitle: z.string(),
  teacherName: z.string(),
  via: z.enum(['classroom', 'code']),
  version: z.object({ id: id<ClassVersionId>(), label: z.string(), changes: z.string() }),
  summary,
  opensAt: time.nullable(),
  locked: z.boolean(),
  isNew: z.boolean(),
  hasNewVersion: z.boolean(),
  addedAt: time.nullable(),
})

/** `GET inbox`. */
export const inboxSchema: z.ZodType<Inbox, Wire.LiteracyInboxResponse> = z.object({ items: z.array(inboxItem), serverTime: time })
/** `POST inbox/redeem` · `POST inbox/:id/add`. */
export const inboxItemSchema: z.ZodType<{ item: InboxItem }, Wire.LiteracyRedeemResponse> = z.object({ item: inboxItem })

/** `POST sessions`. */
export const sessionSchema: z.ZodType<{ session: ClassSession }, Wire.LiteracySessionStartResponse> = z.object({
  session: z.object({
    id: id<ClassSessionId>(),
    deploymentId: id<DeploymentId>(),
    versionId: id<ClassVersionId>(),
    versionLabel: z.string(),
    watch,
    startedAt: time,
  }),
})

const milestone: z.ZodType<ClassMilestone, Wire.LiteracyMilestone> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('prediction_saved'), activityId: z.string() }),
  z.object({ kind: z.literal('compared'), activityId: z.string(), newPoints: count, needsCheck: count }),
  z.object({ kind: z.literal('question_refined'), activityId: z.string(), conditions: z.array(z.string()) }),
  z.object({
    kind: z.literal('verdict_recorded'),
    activityId: z.string(),
    verdicts: z.object({ supported: count, contradicted: count, unverifiable: count }),
  }),
  z.object({ kind: z.literal('criteria_checked'), activityId: z.string(), met: count, unmet: count }),
  z.object({ kind: z.literal('reflection_saved'), activityId: z.string() }),
  z.object({ kind: z.literal('activity_completed'), activityId: z.string() }),
])

const alert: z.ZodType<ClassAlert, Wire.LiteracyAlert> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('risk') }),
  z.object({ kind: z.literal('answer_only'), count }),
  z.object({ kind: z.literal('idle'), minutes: z.number() }),
  z.object({ kind: z.literal('help') }),
])

const classState: z.ZodType<ClassState, Wire.LiteracyClassState> = z.object({
  aiPaused: z.boolean(),
  activityOverride: z.string().nullable(),
  toolGrants: z.array(z.string()),
})

const control: z.ZodType<TeacherControl, Wire.LiteracyControl> = z.intersection(
  z.object({
    id: id<RelayCursor>(),
    createdAt: time,
    scope: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('student'), studentId: id<ClassUserId>() }),
      z.object({ kind: z.literal('classroom'), classroomId: id<ClassroomId>() }),
      z.object({ kind: z.literal('deployment') }),
    ]),
  }),
  classControlActionSchema,
)

const pollMs = z.number().int().positive()

/** `POST sessions/:id/sync`. */
export const syncSchema: z.ZodType<SyncResult, Wire.LiteracySyncResponse> = z.object({
  accepted: count,
  rejected: count,
  controls: z.array(control),
  controlCursor: nullableId<RelayCursor>(),
  state: classState,
  nextPollMs: pollMs,
})

/** `GET deployments/:id/live`. */
export const liveSchema: z.ZodType<LiveView, Wire.LiteracyLiveResponse> = z.object({
  deploymentId: id<DeploymentId>(),
  versionLabel: z.string(),
  watch,
  students: z.array(z.object({
    studentId: id<ClassUserId>(),
    name: z.string(),
    number: z.number().nullable(),
    via: z.enum(['classroom', 'code']),
    sessionId: nullableId<ClassSessionId>(),
    stage: z.number().nullable(),
    activityId: z.string().nullable(),
    stageSince: time.nullable(),
    lastSeenAt: time.nullable(),
    openAlerts: z.array(alert),
    submitted: z.boolean(),
    aiPaused: z.boolean(),
    studentPaused: z.boolean(),
  })),
  stageCounts: z.array(z.object({ stage: z.number().nullable(), count })),
  alerts: z.array(z.object({
    id: id<RelayCursor>(),
    studentId: id<ClassUserId>(),
    sessionId: id<ClassSessionId>(),
    at: time,
    alert,
  })),
  alertCursor: nullableId<RelayCursor>(),
  state: classState,
  serverTime: time,
  nextPollMs: pollMs,
})

/** `GET sessions/:id/messages`. */
export const messagesSchema: z.ZodType<SessionMessages, Wire.LiteracyMessagesResponse> = z.object({
  session: z.object({
    id: id<ClassSessionId>(),
    studentId: id<ClassUserId>(),
    studentName: z.string(),
    versionLabel: z.string(),
    stage: z.number().nullable(),
    activityId: z.string().nullable(),
  }),
  watch,
  messages: z.array(z.object({ id: id<RelayCursor>(), at: time, role: messageRole, text: z.string() })),
  milestones: z.array(z.object({ id: id<RelayCursor>(), at: time, milestone })),
  before: nullableId<RelayCursor>(),
})

/** `POST deployments/:id/controls`. */
export const controlResultSchema: z.ZodType<ControlResult, Wire.LiteracyControlResponse> = z.object({ control, state: classState })

const bundle: z.ZodType<SubmissionBundle, Wire.LiteracySubmissionBundle> = z.object({
  transcript: z.array(z.object({ at: time, role: messageRole, text: z.string() })),
  predictions: z.array(z.object({ activityId: z.string(), text: z.string() })),
  questionComparisons: z.array(z.object({
    activityId: z.string(),
    questionA: z.string(),
    questionB: z.string(),
    conditions: z.array(z.string()),
    note: z.string(),
  })),
  verifications: z.array(z.object({
    activityId: z.string(),
    claims: z.array(z.object({
      text: z.string(),
      verdict: z.enum(['supported', 'contradicted', 'unverifiable']),
      evidence: z.string(),
      reason: z.string(),
    })),
    rewritten: z.string(),
  })),
  criteriaChecks: z.array(z.object({ activityId: z.string(), criteria: z.array(z.object({ text: z.string(), met: z.boolean() })) })),
  reflection: z.string(),
})

const submissionShape = {
  id: id<SubmissionId>(),
  sessionId: id<ClassSessionId>(),
  deploymentId: id<DeploymentId>(),
  lessonTitle: z.string(),
  versionLabel: z.string(),
  student: z.object({ id: id<ClassUserId>(), name: z.string() }),
  submittedAt: time,
  domains: z.array(domain),
  suggestedLevels: z.record(z.string(), level),
  feedback: z.object({
    levels: z.record(z.string(), level), comment: z.string(), returnedAt: time, reviewerName: z.string().nullable().exactOptional(),
  }).nullable(),
}

/** `PUT sessions/:id/submission` · `PUT submissions/:id/review`. */
export const submissionSchema: z.ZodType<ClassSubmission, Wire.LiteracySubmissionSummary> = z.object(submissionShape)
/** `GET me/submissions` · `GET deployments/:id/submissions`. */
export const submissionListSchema: z.ZodType<{ submissions: ClassSubmission[] }, Wire.LiteracySubmissionListResponse> = z.object({
  submissions: z.array(submissionSchema),
})
/** `GET submissions/:id`. */
export const submissionDetailSchema: z.ZodType<ClassSubmissionDetail, Wire.LiteracySubmissionDetail> = z.object({
  ...submissionShape,
  bundle,
  rubric: z.array(rubricItem),
})

/** `GET deployments/:id/reflection`. */
export const reflectionSchema: z.ZodType<ReflectionView, Wire.LiteracyReflectionResponse> = z.object({
  deploymentId: id<DeploymentId>(),
  students: count,
  started: count,
  submitted: count,
  activities: z.array(z.object({ activityId: z.string(), title: z.string(), medianMinutes: z.number().nullable(), students: count })),
  verdicts: z.object({ supported: count, contradicted: count, unverifiable: count }),
  conditions: z.array(z.object({ condition: z.string(), students: count })),
  alerts: z.array(z.object({ kind: z.enum(['risk', 'answer_only', 'idle', 'help']), count })),
  source: z.enum(['milestones', 'submissions']),
})

const share: z.ZodType<ClassShare, Wire.LiteracyShare> = z.object({
  id: id<ShareId>(),
  lessonTitle: z.string(),
  versionId: id<ClassVersionId>(),
  versionLabel: z.string(),
  audience: z.enum(['school', 'all']),
  allowRemix: z.boolean(),
  author: z.object({ name: z.string(), schoolName: z.string().nullable(), mine: z.boolean() }),
  summary,
  sharedAt: time,
})

/** `POST shares`. */
export const shareSchema: z.ZodType<{ share: ClassShare }, Wire.LiteracyShareResponse> = z.object({ share })
/** `GET shares`. */
export const sharesSchema: z.ZodType<ShareList, Wire.LiteracySharesResponse> = z.object({
  shares: z.array(share),
  cursor: nullableId<ShareCursor>(),
})
/** `POST shares/:id/import`. */
export const importSchema: z.ZodType<ImportResult, Wire.LiteracyImportResponse> = z.object({
  lessonId: id<ClassLessonId>(),
  versionId: id<ClassVersionId>(),
})

/**
 * 수업 요약을 wire 이름으로 바꾼다(버전 올리기 본문).
 * @param value - 정의 요약.
 * @returns 계약 §9 `LiteracyLessonSummary`.
 */
export function summaryToWire(value: ClassLessonSummary): Wire.LiteracyLessonSummary {
  return {
    ...value,
    domains: value.domains.map(item => DOMAIN_TO_WIRE[item]),
    activities: value.activities.map(activity => ({ ...activity, domains: activity.domains.map(item => DOMAIN_TO_WIRE[item]) })),
    watch: WATCH_TO_WIRE[value.watch],
    rubric: value.rubric.map(criterion => ({ ...criterion, domain: DOMAIN_TO_WIRE[criterion.domain] })),
  }
}
