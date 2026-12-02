/**
 * 수업 플러그인(수업 파일 묶음) 한 폴더를 읽은 값의 타입. 폴더 안 파일과 칸의 뜻은 README의 "수업 파일 형식"이 정한다.
 * 이 모듈은 타입만 둔다. 활동 종류 · 영역 · 틀 목록 값은 `catalog.ts`에 있다.
 * @module @morancode/literacy/bundle/model
 */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** 수업 루트 안에서 수업 폴더 하나를 가리키는 이름(폴더 이름 한 토막). 경로 구분자나 `..`을 담지 않는다. */
export type LessonId = Branded<'LessonId'>

/** AILit 네 영역: 살펴보기(d1) · 만들기(d2) · 맡기기(d3) · 바꾸기(d4). */
export type DomainId = 'd1' | 'd2' | 'd3' | 'd4'

/** 활동 종류 아홉 가지. 순서와 기본 영역은 `catalog.ts`의 `ACTIVITY_KINDS`. */
export type ActivityKind =
  | 'predict-first'
  | 'refine-question'
  | 'verify-answer'
  | 'find-bias'
  | 'divide-work'
  | 'criteria-and-plan'
  | 'review-agent-work'
  | 'change-rules'
  | 'reflect'

/** 수업 틀 다섯 가지. */
export type LessonTemplateId = 'blank' | 'verify-answer' | 'delegate' | 'change-rules' | 'remix'

/** 학생 대화의 샌드박스 권한 상한. 수업은 전체 권한을 고를 수 없다. */
export type PermissionCeiling = 'read-only' | 'workspace-write'

/** `scope.yml`이 켜고 끄는 도구 묶음. 실제 도구 이름과의 짝은 수업 대화 런타임이 정한다. */
export type LessonToolId = 'read-files' | 'write-files' | 'preview' | 'web-search' | 'run-commands'

/** 선생님이 보는 범위: 제출한 묶음 / 이정표와 제출한 묶음 / 대화 전체와 제출한 묶음. */
export type TeacherView = 'submissions' | 'milestones' | 'conversation'

/** 평가 수준 세 단계: 기초 · 중간 · 심화. */
export type RubricLevels = readonly [basic: string, intermediate: string, advanced: string]

/** `lesson.yml`: 수업의 이름과 대상. */
export interface LessonManifest {
  /** 수업 이름. 허브 카드 제목. */
  readonly name: string
  /** 학년 표시(예: `2학년`). */
  readonly grade: string
  /** 교과(예: `정보`). */
  readonly subject: string
  /** 차시 수. 1 이상. */
  readonly sessions: number
  /** 차시 이름, 차시 순서(예: `['예측과 검증', '결과 나누기']`). 길이는 `sessions` 이하이고, 없으면 칸이 없다. 학생 대화 제목에 쓴다. */
  readonly parts?: readonly string[]
  /** 전체 수업 시간(분). 없으면 표시하지 않는다. */
  readonly minutes?: number
  /** 이 수업이 기르는 영역. 비어 있지 않다. */
  readonly domains: readonly DomainId[]
  /** 수업 버전(`major.minor`, 예: `1.0`). 시작한 대화는 끝날 때까지 이 버전에 묶인다. */
  readonly version: string
  /** 만든이 표시(예: `김하늘 선생님`). */
  readonly author: string
  /** 처음 만든 틀. */
  readonly template: LessonTemplateId
  /** 고쳐 쓴 원본 수업의 만든이 표시. 고쳐 쓴 수업에만 있다. */
  readonly remixedFrom?: string
  /** 성취기준 원문. 없으면 빈 칸. */
  readonly standards?: string
}

/** `AGENTS.md`: AI가 따르는 지침 줄. */
export interface LessonAgents {
  /** 첫 줄 `# ` 제목. 없으면 `undefined`. */
  readonly title?: string
  /** 번호 목록의 지침 줄, 순서대로. */
  readonly rules: readonly string[]
}

/** `activities/NN-이름.md` 하나. */
export interface LessonActivity {
  /** 묶음 안 상대 경로(`activities/01-예측-먼저.md`). */
  readonly file: string
  /** 파일 이름 앞 번호에서 읽은 순서(1부터). */
  readonly order: number
  /** 머리말 `name`: 활동 카드 제목. */
  readonly name: string
  /** 머리말 `description`: 한 줄 설명. */
  readonly description: string
  /** 머리말 `kind`: 활동 종류. */
  readonly kind: ActivityKind
  /** 머리말 `domains`: 이 활동이 기르는 영역. */
  readonly domains: readonly DomainId[]
  /** 머리말 `stage`: `stages.yml`의 단계 이름. */
  readonly stage: string
  /** 본문 `## 안내` 절: 학생 카드에 보이는 안내(Markdown). */
  readonly card: string
  /** 본문 `## AI에게` 절: 이 활동 동안 모델에 주는 말(Markdown). 모델이 보는 말이라 세션 사건으로 남겨야 한다. */
  readonly prompt: string
}

/** `scope.yml`의 알림 기준. 위험 신호 알림은 끌 수 없어 칸이 없다. */
export interface LessonAlerts {
  /** 같은 답만 거듭 요구할 때 알리는 횟수(이 번째부터). `null`이면 끈다. */
  readonly repeatedAnswer: number | null
  /** 오래 멈춤으로 볼 분. `null`이면 끈다. */
  readonly idleMinutes: number | null
  /** 학생이 도움 요청을 누를 때 알린다. */
  readonly helpRequest: boolean
}

/** `scope.yml`: 학생 대화에서 실행하는 곳이 지키는 허용 범위. */
export interface LessonScope {
  /** 샌드박스 권한 상한. */
  readonly permission: PermissionCeiling
  /** 도구별 켜고 끄기. 칸이 없는 도구는 끈 것과 같다. */
  readonly tools: Readonly<Record<LessonToolId, boolean>>
  /** 수업 대화에 고정하는 모델 id. 학생은 바꿀 수 없다. */
  readonly model: string
  /** 답을 바로 주지 않고 힌트부터 준다. */
  readonly holdAnswers: boolean
  /** 선생님이 보는 범위. 학생 대화 머리에 늘 표시된다. */
  readonly teacherView: TeacherView
  /** 알림 기준. */
  readonly alerts: LessonAlerts
}

/** `rubric.md` 표의 한 줄. */
export interface RubricCriterion {
  /** 기준 문장. */
  readonly criterion: string
  /** 이 기준이 잇는 영역. */
  readonly domain: DomainId
  /** 기초 · 중간 · 심화 서술. */
  readonly levels: RubricLevels
  /** 검토할 때 기록에서 미리 채우는 기준인지. */
  readonly fromRecord: boolean
}

/** `tests.yml`의 시험 문장 하나. */
export interface LessonTest {
  /** 학생 자리에서 보내는 말. */
  readonly say: string
  /** 기대하는 응답 설명. */
  readonly expect: string
}

/** 수업 파일 묶음 한 폴더를 모두 읽은 값. */
export interface LessonBundle {
  /** `lesson.yml`. */
  readonly manifest: LessonManifest
  /** `AGENTS.md`. */
  readonly agents: LessonAgents
  /** `stages.yml`의 단계 이름, 순서대로. */
  readonly stages: readonly string[]
  /** `activities/`의 활동, `order` 순. */
  readonly activities: readonly LessonActivity[]
  /** `scope.yml`. */
  readonly scope: LessonScope
  /** `rubric.md`의 기준, 표 순서대로. */
  readonly rubric: readonly RubricCriterion[]
  /** `tests.yml`의 시험 문장. 파일이 없으면 빈 목록. */
  readonly tests: readonly LessonTest[]
  /** `자료/` 아래 파일의 묶음 상대 경로, 이름 순. */
  readonly materials: readonly string[]
  /** `도구/` 아래 `.html` 파일의 묶음 상대 경로, 이름 순. */
  readonly tools: readonly string[]
}

/** 진단의 무게. `error`가 하나라도 있으면 묶음을 쓸 수 없고, `warning`은 배포 전에 고칠 것이다. */
export type LessonDiagnosticSeverity = 'error' | 'warning'

/** 진단 코드. 화면 문구는 코드로 고르고, `message`는 개발자용 영어 설명이다. */
export type LessonDiagnosticCode =
  | 'file-missing'
  | 'file-unreadable'
  | 'yaml-invalid'
  | 'frontmatter-missing'
  | 'field-missing'
  | 'field-invalid'
  | 'field-unknown'
  | 'activity-file-name'
  | 'activity-order-duplicate'
  | 'activity-stage-unknown'
  | 'activity-domain-outside-lesson'
  | 'activity-section-missing'
  | 'stage-duplicate'
  | 'stage-unused'
  | 'rubric-table-missing'
  | 'rubric-row-invalid'
  | 'risk-alert-disabled'
  | 'agents-empty'

/** 수업 파일 하나에 대한 진단. 위치와 이유를 함께 담는다. */
export interface LessonDiagnostic {
  /** 무게. */
  readonly severity: LessonDiagnosticSeverity
  /** 이유 코드. */
  readonly code: LessonDiagnosticCode
  /** 묶음 상대 파일 경로(`scope.yml`, `activities/02-질문-다듬기.md`). */
  readonly file: string
  /** 파일 안 칸 경로(`alerts.idleMinutes`, `levels[2]`). 파일 전체에 대한 진단이면 없다. */
  readonly field?: string
  /** 1부터 세는 줄 번호. 알 수 있을 때만. */
  readonly line?: number
  /** 개발자용 영어 설명. */
  readonly message: string
}

/** 묶음 하나를 읽고 검증한 결과. `bundle`은 `error` 진단이 없을 때만 있다. */
export interface LessonParseResult {
  /** 쓸 수 있는 묶음. `error` 진단이 있으면 `undefined`. */
  readonly bundle?: LessonBundle
  /** 위치 순으로 모은 진단. */
  readonly diagnostics: readonly LessonDiagnostic[]
}

/**
 * 묶음 폴더의 파일. 글 파일은 내용까지, 자료 · 도구는 경로만 담는다.
 * 경로는 묶음 상대이고 구분자는 `/`다.
 */
export interface LessonFiles {
  /** 글 파일 내용: 경로 → UTF-8 글. */
  readonly texts: ReadonlyMap<string, string>
  /** 자료 · 도구 같은 그 밖의 파일 경로. */
  readonly others: readonly string[]
}
