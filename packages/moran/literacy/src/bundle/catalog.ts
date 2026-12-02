/**
 * 수업 파일 형식이 아는 값의 목록: 영역 넷, 활동 종류 아홉, 도구 다섯, 수업 틀 다섯.
 * 시안 `#anatomy`와 `ACT_TYPES` · `STAGES_L1/L2`를 옮겼다. 이름은 수업 파일에 쓰는 기본 글이고,
 * 화면 문구는 Client 사전이 같은 id로 고른다.
 * @module @morancode/literacy/bundle/catalog
 */

import type { ActivityKind, DomainId, LessonTemplateId, LessonToolId, PermissionCeiling, TeacherView } from './model.ts'

/** 영역 id, 표시 순서대로. */
export const DOMAIN_IDS: readonly DomainId[] = ['d1', 'd2', 'd3', 'd4']

/** 활동 종류 하나의 기본 값. */
export interface ActivityKindInfo {
  /** 종류 id. */
  readonly kind: ActivityKind
  /** 기본으로 기르는 영역. */
  readonly domain: DomainId
  /** 새 활동 파일에 쓰는 기본 이름. */
  readonly name: string
  /** 새 활동 파일에 쓰는 기본 한 줄 설명. */
  readonly description: string
}

/** 활동 종류 아홉 가지, '활동 더하기' 메뉴 순서대로. */
export const ACTIVITY_KINDS: readonly ActivityKindInfo[] = [
  { kind: 'predict-first', domain: 'd1', name: '예측 먼저', description: 'AI에게 묻기 전에 내 생각을 남겨요' },
  { kind: 'refine-question', domain: 'd2', name: '질문 다듬기', description: '같은 질문을 조건만 바꿔 두 번 물어요' },
  { kind: 'verify-answer', domain: 'd1', name: 'AI 답 검증', description: '주장마다 자료에서 근거를 찾아요' },
  { kind: 'find-bias', domain: 'd1', name: '편향 찾기', description: '사람만 바꾼 두 질문의 답을 견줘요' },
  { kind: 'divide-work', domain: 'd3', name: '맡길 일 나누기', description: '일마다 나 · 함께 · AI를 정해요' },
  { kind: 'criteria-and-plan', domain: 'd3', name: '완료 기준과 계획', description: '기준을 먼저 쓰고 계획을 승인해요' },
  { kind: 'review-agent-work', domain: 'd3', name: 'AI가 한 일 보기', description: '도구 호출을 읽고 계획과 견줘요' },
  { kind: 'change-rules', domain: 'd4', name: '규칙 바꿔 보기', description: '내 지침으로 AI의 행동을 바꿔 봐요' },
  { kind: 'reflect', domain: 'd1', name: '돌아보기', description: 'AI를 쓴 방식을 돌아봐요' },
]

/** 활동 종류 id, `ACTIVITY_KINDS` 순서대로. */
export const ACTIVITY_KIND_IDS: readonly ActivityKind[] = ACTIVITY_KINDS.map(info => info.kind)

/** 권한 상한 값. 수업은 전체 권한을 고를 수 없다. */
export const PERMISSION_CEILINGS: readonly PermissionCeiling[] = ['read-only', 'workspace-write']

/** `scope.yml`의 도구 id, 허용 범위 탭 순서대로. */
export const LESSON_TOOL_IDS: readonly LessonToolId[] = ['read-files', 'write-files', 'preview', 'web-search', 'run-commands']

/** 선생님이 보는 범위 값, 좁은 것부터. */
export const TEACHER_VIEWS: readonly TeacherView[] = ['submissions', 'milestones', 'conversation']

/** 수업 틀 하나. */
export interface LessonTemplateInfo {
  /** 틀 id. */
  readonly id: LessonTemplateId
  /** 새 수업에 미리 넣는 생각 단계 이름. */
  readonly stages: readonly string[]
  /** 새 수업에 미리 넣는 활동 종류와 그 단계, 순서대로. */
  readonly activities: readonly { readonly kind: ActivityKind; readonly stage: string }[]
  /** 다른 선생님의 나눈 수업을 복사해 시작하는 틀인지. 이 틀은 자기 활동이 없다. */
  readonly copiesSharedLesson: boolean
}

/** 시안 L1 수업의 생각 단계. */
const STAGES_VERIFY = ['예측하기', '시도하기', '설명하기', '돌아보기'] as const
/** 시안 L2 수업의 생각 단계. */
const STAGES_DELEGATE = ['나누기', '맡기기', '확인하기', '돌아보기'] as const
/** '규칙 바꿔 보기' 틀의 생각 단계. 시안에 이 틀의 단계 이름이 없어 L1 단계에서 셋을 골랐다. */
const STAGES_CHANGE_RULES = ['예측하기', '시도하기', '돌아보기'] as const

/**
 * 수업 틀 다섯 가지, '수업 플러그인 만들기' 창의 순서대로. 창에 보이는 넷(빈 수업 · AI 답 검증 · AI에게 맡기기 ·
 * 다른 선생님 수업 고쳐 쓰기)에, 선생님 허브의 '‘규칙 바꿔 보기’ 틀로 만들기' 단추가 가리키는 틀을 더했다.
 */
export const LESSON_TEMPLATES: readonly LessonTemplateInfo[] = [
  { id: 'blank', stages: [], activities: [], copiesSharedLesson: false },
  {
    id: 'verify-answer',
    stages: STAGES_VERIFY,
    activities: [
      { kind: 'predict-first', stage: '예측하기' },
      { kind: 'refine-question', stage: '시도하기' },
      { kind: 'verify-answer', stage: '설명하기' },
      { kind: 'reflect', stage: '돌아보기' },
    ],
    copiesSharedLesson: false,
  },
  {
    id: 'delegate',
    stages: STAGES_DELEGATE,
    activities: [
      { kind: 'divide-work', stage: '나누기' },
      { kind: 'criteria-and-plan', stage: '맡기기' },
      { kind: 'review-agent-work', stage: '확인하기' },
      { kind: 'reflect', stage: '돌아보기' },
    ],
    copiesSharedLesson: false,
  },
  {
    id: 'change-rules',
    stages: STAGES_CHANGE_RULES,
    activities: [
      { kind: 'predict-first', stage: '예측하기' },
      { kind: 'change-rules', stage: '시도하기' },
      { kind: 'reflect', stage: '돌아보기' },
    ],
    copiesSharedLesson: false,
  },
  { id: 'remix', stages: [], activities: [], copiesSharedLesson: true },
]

/** 수업 틀 id, `LESSON_TEMPLATES` 순서대로. */
export const LESSON_TEMPLATE_IDS: readonly LessonTemplateId[] = LESSON_TEMPLATES.map(template => template.id)

/**
 * 활동 종류의 기본 값.
 * @param kind - 활동 종류.
 * @returns 그 종류의 기본 영역 · 이름 · 설명.
 */
export function activityKindInfo(kind: ActivityKind): ActivityKindInfo {
  return ACTIVITY_KINDS.find(info => info.kind === kind) as ActivityKindInfo
}
