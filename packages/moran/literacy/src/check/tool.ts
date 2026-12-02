/**
 * 수업 제작 프리셋의 `review_lesson` 도구: 선생님이 '점검해 줘'라고 하면 에이전트가 부른다. 스튜디오 '점검' 탭과 같은
 * 점검(정적 점검과 시험 문장 다시 묻기)을 돌리고 결과를 남긴다. 결과는 배포 잠금에 쓰인다.
 * @module @morancode/literacy/check/tool
 */

import { basename, dirname, isAbsolute, resolve } from 'node:path'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { brandString } from '@deepseek-ai/dsh-brand'
import { defineTool, type GenericCallView, type GenericResultView } from '@deepseek-ai/dsh-tools'
import type { LessonId } from '../bundle/model.ts'
import type { CheckItem, LessonCheckReport, LessonReviewMeta } from './model.ts'
import type {} from './service.ts'

/** 도구 이름. Web 줄(`tool.call.toolview`)도 이 이름으로 붙는다. */
export const REVIEW_LESSON_TOOL = 'review_lesson'

/** 오류 코드: 점검 서비스가 없다. */
export const LESSON_REVIEW_UNAVAILABLE = 'LITERACY_LESSON_REVIEW_UNAVAILABLE'
/** 오류 코드: 경로가 수업 묶음 루트 바로 아래 폴더가 아니다. */
export const LESSON_REVIEW_PATH_INVALID = 'LITERACY_LESSON_REVIEW_PATH_INVALID'

const DESCRIPTION = 'Review a lesson before the teacher deploys it: check that every activity has a stage, that every rubric criterion '
  + 'is covered by an activity, that activities only rely on tools allowed in scope.yml, and re-ask every sentence in tests.yml '
  + 'with the lesson settings and judge the reply against its expectation. Takes a while when the lesson has many test sentences. '
  + 'The teacher can deploy only when no warning is left. Run it when the teacher asks to check or review the lesson.'

/**
 * 점검 줄 하나를 모델이 읽는 글로 쓴다.
 * @param item - 점검 줄.
 * @returns 한 줄.
 */
export function renderCheckItem(item: CheckItem): string {
  const head = item.kind === 'warn' ? '- warning' : item.kind === 'ok' ? '- ok' : '- note'
  switch (item.code) {
    case 'activities-staged': return `${head}: all ${String(item.count)} activities have a stage.`
    case 'activities-missing': return `${head}: the lesson has no activities.`
    case 'rubric-linked': return `${head}: all ${String(item.count)} rubric criteria are covered by activities.`
    case 'rubric-missing': return `${head}: rubric.md has no criteria.`
    case 'rubric-unlinked': return `${head}: no activity covers domain ${item.domain} of rubric criterion "${item.criterion}".`
    case 'tools-in-scope': return `${head}: activities only rely on tools allowed in scope.yml.`
    case 'tool-off': return `${head}: activity ${String(item.activity)} "${item.name}" relies on ${item.tool}, which is off in scope.yml. Remove it from the activity or turn the tool on.`
    case 'write-read-only': return `${head}: write-files is on but the permission ceiling is read-only.`
    case 'diagnostic': {
      const { diagnostic } = item
      return `${head}: ${diagnostic.file}${diagnostic.line === undefined ? '' : `:${String(diagnostic.line)}`} ${diagnostic.code}: ${diagnostic.message}`
    }
    case 'tests-passed': return `${head}: all ${String(item.count)} test sentences got the expected reply.`
    case 'test-failed': return `${head}: test "${item.say}" expected "${item.expect}", but ${item.reason}`
    case 'test-unjudged': return `${head}: test "${item.say}" could not be judged (${item.reason}).`
    case 'tests-none': return `${head}: tests.yml has no test sentences.`
    case 'tests-skipped': return `${head}: ${String(item.count)} test sentences were not re-asked.`
  }
}

/**
 * 점검 결과를 모델이 읽는 글로 쓴다.
 * @param report - 점검 결과.
 * @returns 한 줄 요약 뒤에 점검 줄 하나씩.
 */
export function renderReview(report: Pick<LessonCheckReport, 'items' | 'warnings' | 'tests'>): string {
  const head = report.warnings === 0
    ? `Lesson review passed. Re-asked ${String(report.tests.length)} test sentence(s).`
    : `Lesson review: ${String(report.warnings)} warning(s) block deployment. Re-asked ${String(report.tests.length)} test sentence(s).`
  return [head, ...report.items.map(renderCheckItem)].join('\n')
}

/** `review_lesson` 도구 정의. 수업 제작 프리셋 안의 `@morancode/literacy/authoring` 행이 등록한다. */
export const reviewLessonTool = defineTool({
  name: REVIEW_LESSON_TOOL,
  description: DESCRIPTION,
  parameters: {
    path: { type: 'string', required: true, description: 'Absolute path of the lesson folder (the workspace folder while authoring a lesson).' },
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        state: { type: 'string', enum: ['unchecked', 'stale', 'warnings', 'tests-pending', 'ready'], required: true },
        warnings: { type: 'integer', required: true },
        tests: { type: 'integer', required: true },
        text: { type: 'string', required: true },
      },
    },
    render: (_args, value) => [{ type: 'text', text: value.text }],
    presentationMeta: (_args, value): LessonReviewMeta => ({ state: value.state, warnings: value.warnings, tests: value.tests }),
  },
  async execute(args, exec) {
    const service = exec.agent?.ctx.get('lessonCheck')
    if (service === undefined) throw new HarnessError('lesson review is not available in this session', LESSON_REVIEW_UNAVAILABLE)
    if (!isAbsolute(args.path) || resolve(dirname(args.path)) !== resolve(service.spec.lessonsRoot)) {
      throw new HarnessError(`path must be a lesson folder directly inside ${service.spec.lessonsRoot}, got "${args.path}"`, LESSON_REVIEW_PATH_INVALID)
    }
    const status = await service.checkLesson({ lessonId: brandString<LessonId>(basename(args.path)), dynamic: true })
    const report = status.report as LessonCheckReport
    return { state: status.gate.state, warnings: report.warnings, tests: report.tests.length, text: renderReview(report) }
  },
  presentCall: (args): GenericCallView => ({ card: 'generic', title: 'Review lesson', kind: 'read', locations: [{ path: args.path }] }),
  presentResult: (_args, result): GenericResultView => ({ card: 'generic', title: result.isError ? 'Lesson review failed' : 'Reviewed lesson' }),
})
