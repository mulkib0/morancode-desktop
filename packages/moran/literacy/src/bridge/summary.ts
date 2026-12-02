/**
 * 수업 묶음(`LessonBundle`)을 서버 계약 §3.2의 수업 요약(`ClassLessonSummary`)으로 바꾼다. 순수 함수다.
 * 배포(버전 올리기)와 나누기가 이 요약을 버전과 함께 보낸다. 서버는 YAML을 읽지 않고 이 요약으로 학생 확인 창 · 받은 수업 ·
 * 중계 허용 범위 · 돌아보기 · 나눔 목록을 만든다.
 *
 * 서버 길이 규칙(문자열 200자, 목록 50개, id 꼴 `[글자 · 숫자 _ . -]{1,80}`, 차시 1~40, 알림 횟수 1~50, 오래 멈춤 1~180분)을
 * 넘는 값은 서버가 받는 범위로 줄이고 진단을 하나씩 남긴다. id는 중계 사건의 `activityId`와 같아야 하므로 고치지 않고 진단만 남긴다.
 * 진단이 하나라도 있으면 배포 전에 고칠 것이다(원칙 6).
 * @module @morancode/literacy/bridge/summary
 */

import { LESSON_TOOL_IDS } from '../bundle/catalog.ts'
import type { LessonBundle } from '../bundle/model.ts'
import type { ClassActivitySummary, ClassLessonSummary, ClassRubricCriterion } from '../classroom/model.ts'
import type { LessonSummaryResult, SummaryDiagnostic } from './api.ts'

/** 서버가 받는 글 칸 길이. */
export const SUMMARY_TEXT_MAX = 200
/** 서버가 받는 목록 길이. */
export const SUMMARY_LIST_MAX = 50
/** 서버가 받는 id 꼴(활동 · 단계 · 기준). 중계 사건의 `activityId`도 같은 꼴이다. */
export const SUMMARY_ID_PATTERN = /^[\p{L}\p{N}_.-]{1,80}$/u

/** 숫자 칸의 서버 범위. */
const NUMBER_RANGES = {
  periods: [1, 40],
  'alerts.answerOnly.threshold': [1, 50],
  'alerts.idle.minutes': [1, 180],
} as const satisfies Record<string, readonly [number, number]>

/**
 * 확인 창의 '하지 않는 일' 표시 키: 정답을 바로 주지 않는다(`scope.yml` `holdAnswers`).
 * `aiDoes` · `aiDoesNot`은 글이 아니라 표시 키(도구 id와 이 키)라 화면 언어로 Client가 문구를 고른다.
 */
export const HOLDS_ANSWERS_KEY = 'answer-directly'

/**
 * 수업 묶음의 요약을 만든다.
 *
 * - 활동 id = 활동 파일 이름에서 `.md`를 뺀 것(수업 대화가 중계하는 `activityId`와 같다). 단계 id = `s<번호>`, 기준 id = `c<번호>`(1부터).
 * - `grade` · `subject`가 빈 글이면 `null`. `periods` = `lesson.yml` `sessions`.
 * - 끈 알림은 `enabled: false`이고 수는 서버 범위의 가장 작은 값(1)이다.
 * - `tools` · `aiDoes` = 켠 수업 도구 id(`LESSON_TOOL_IDS` 순서), `aiDoesNot` = 끈 도구 id와, `holdAnswers`면 {@link HOLDS_ANSWERS_KEY}.
 * @param bundle - 읽은 수업 묶음.
 * @returns 요약과 진단.
 */
export function lessonSummaryOf(bundle: LessonBundle): LessonSummaryResult {
  const diagnostics: SummaryDiagnostic[] = []
  const text = (field: string, value: string): string => {
    if (value.length <= SUMMARY_TEXT_MAX) return value
    diagnostics.push({ code: 'text-too-long', field, limit: SUMMARY_TEXT_MAX, actual: value.length })
    return cutText(value, SUMMARY_TEXT_MAX)
  }
  const list = <T>(field: string, values: readonly T[]): readonly T[] => {
    if (values.length <= SUMMARY_LIST_MAX) return values
    diagnostics.push({ code: 'list-too-long', field, limit: SUMMARY_LIST_MAX, actual: values.length })
    return values.slice(0, SUMMARY_LIST_MAX)
  }
  const id = (field: string, value: string): string => {
    if (!SUMMARY_ID_PATTERN.test(value)) diagnostics.push({ code: 'id-invalid', field, value })
    return value
  }
  const number = (field: keyof typeof NUMBER_RANGES, value: number): number => {
    const [min, max] = NUMBER_RANGES[field]
    if (value >= min && value <= max) return value
    diagnostics.push({ code: 'number-out-of-range', field, min, max, actual: value })
    return Math.min(max, Math.max(min, Math.round(value)))
  }
  const optional = (field: string, value: string): string | null => value.trim() === '' ? null : text(field, value)

  const { manifest, scope } = bundle
  const title = text('title', manifest.name)
  const grade = optional('grade', manifest.grade)
  const subject = optional('subject', manifest.subject)
  const periods = number('periods', manifest.sessions)
  const activities = list('activities', bundle.activities).map((activity, index): ClassActivitySummary => ({
    id: id(`activities[${index}].id`, activityIdOf(activity.file)),
    title: text(`activities[${index}].title`, activity.name),
    kind: activity.kind,
    domains: [...activity.domains],
  }))
  const stages = list('stages', bundle.stages).map((stage, index) => ({ id: `s${index + 1}`, title: text(`stages[${index}].title`, stage) }))
  const { repeatedAnswer, idleMinutes, helpRequest } = scope.alerts
  const alerts = {
    risk: true as const,
    answerOnly: { enabled: repeatedAnswer !== null, threshold: repeatedAnswer === null ? 1 : number('alerts.answerOnly.threshold', repeatedAnswer) },
    idle: { enabled: idleMinutes !== null, minutes: idleMinutes === null ? 1 : number('alerts.idle.minutes', idleMinutes) },
    help: { enabled: helpRequest },
  }
  const enabled = LESSON_TOOL_IDS.filter(tool => scope.tools[tool])
  // 도구 다섯 + 키 하나라 서버 한도(10줄) 안이다.
  const disabled: string[] = LESSON_TOOL_IDS.filter(tool => !scope.tools[tool])
  if (scope.holdAnswers) disabled.push(HOLDS_ANSWERS_KEY)
  const rubric = list('rubric', bundle.rubric).map((criterion, index): ClassRubricCriterion => {
    const [basic, mid, advanced] = criterion.levels
    return {
      id: `c${index + 1}`,
      title: text(`rubric[${index}].title`, criterion.criterion),
      domain: criterion.domain,
      levels: {
        basic: text(`rubric[${index}].levels.basic`, basic),
        mid: text(`rubric[${index}].levels.mid`, mid),
        advanced: text(`rubric[${index}].levels.advanced`, advanced),
      },
      fromRecord: criterion.fromRecord,
    }
  })
  const summary: ClassLessonSummary = {
    title,
    grade,
    subject,
    periods,
    domains: [...manifest.domains],
    activities,
    stages,
    watch: scope.teacherView,
    alerts,
    aiDoes: [...enabled],
    aiDoesNot: disabled,
    model: text('model', scope.model),
    tools: [...enabled],
    sandbox: scope.permission,
    rubric,
  }
  return { summary, diagnostics }
}

/**
 * 활동 파일의 묶음 상대 경로에서 활동 id를 뽑는다(`activities/01-예측-먼저.md` → `01-예측-먼저`).
 * 수업 대화 런타임이 `BoundActivity.id`를 만드는 규칙과 같다.
 * @param file - 활동 파일 경로.
 * @returns 활동 id.
 */
export function activityIdOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1).replace(/\.md$/, '')
}

/**
 * UTF-16 길이 `limit` 안으로 자른다. 대리 쌍 한가운데에서 끊지 않는다.
 * @param value - 글.
 * @param limit - 최대 UTF-16 길이.
 * @returns 자른 글(짧으면 그대로).
 */
export function cutText(value: string, limit: number): string {
  if (value.length <= limit) return value
  const code = value.charCodeAt(limit - 1)
  return value.slice(0, code >= 0xd800 && code <= 0xdbff ? limit - 1 : limit)
}
