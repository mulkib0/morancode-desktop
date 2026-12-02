/**
 * 수업 묶음을 수업 파일 글로 다시 쓴다. 편집기가 고친 값을 파일로 돌려놓을 때 쓰고,
 * `parseLesson(serializeLesson(b))`는 자료 · 도구 목록을 빼고 `b`와 같은 값을 돌려준다.
 * @module @morancode/literacy/bundle/serialize
 */

import { stringify } from 'yaml'
import { LESSON_TOOL_IDS } from './catalog.ts'
import type { LessonActivity, LessonBundle } from './model.ts'
import { CARD_HEADING, PROMPT_HEADING } from './parse.ts'

/** YAML을 쓸 때 줄을 접지 않는다(긴 안내 문장이 여러 줄로 갈라지지 않게). */
const YAML_OPTIONS = { lineWidth: 0 } as const

/**
 * 활동 이름과 순서로 활동 파일 경로를 만든다.
 * @param order - 1부터 99까지의 순서.
 * @param name - 활동 이름. 공백은 `-`로, 경로에 쓸 수 없는 글자는 뺀다.
 * @returns `activities/01-예측-먼저.md` 꼴.
 */
export function activityFileName(order: number, name: string): string {
  const slug = name.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-')
  return `activities/${String(order).padStart(2, '0')}-${slug}.md`
}

/**
 * 수업 묶음을 글 파일로 쓴다. 자료와 도구는 글 파일이 아니라 다루지 않는다.
 * @param bundle - 쓸 수업 묶음.
 * @returns 묶음 상대 경로 → 파일 글. 활동 파일 경로는 각 활동의 `file`을 따른다.
 */
export function serializeLesson(bundle: LessonBundle): ReadonlyMap<string, string> {
  const files = new Map<string, string>()
  const { manifest } = bundle
  files.set('lesson.yml', stringify({
    name: manifest.name,
    grade: manifest.grade,
    subject: manifest.subject,
    sessions: manifest.sessions,
    ...manifest.parts === undefined ? {} : { parts: manifest.parts },
    ...manifest.minutes === undefined ? {} : { minutes: manifest.minutes },
    domains: manifest.domains,
    version: manifest.version,
    author: manifest.author,
    template: manifest.template,
    ...manifest.remixedFrom === undefined ? {} : { remixedFrom: manifest.remixedFrom },
    ...manifest.standards === undefined ? {} : { standards: manifest.standards },
  }, YAML_OPTIONS))
  const heading = bundle.agents.title === undefined ? [] : [`# ${bundle.agents.title}`, '']
  files.set('AGENTS.md', [...heading, ...bundle.agents.rules.map((rule, index) => `${String(index + 1)}. ${rule}`)].join('\n') + '\n')
  files.set('stages.yml', stringify({ stages: bundle.stages }, YAML_OPTIONS))
  for (const activity of bundle.activities) files.set(activity.file, serializeActivity(activity))
  const { scope } = bundle
  files.set('scope.yml', stringify({
    permission: scope.permission,
    tools: Object.fromEntries(LESSON_TOOL_IDS.map(tool => [tool, scope.tools[tool]])),
    model: scope.model,
    holdAnswers: scope.holdAnswers,
    teacherView: scope.teacherView,
    alerts: {
      risk: true,
      repeatedAnswer: scope.alerts.repeatedAnswer ?? false,
      idleMinutes: scope.alerts.idleMinutes ?? false,
      helpRequest: scope.alerts.helpRequest,
    },
  }, YAML_OPTIONS))
  files.set('rubric.md', [
    '| 기준 | 영역 | 기초 | 중간 | 심화 | 기록에서 채움 |',
    '|---|---|---|---|---|---|',
    ...bundle.rubric.map(row => `| ${[row.criterion, row.domain, ...row.levels, row.fromRecord ? '예' : '아니오'].map(cell => cell.replaceAll('|', '/')).join(' | ')} |`),
  ].join('\n') + '\n')
  if (bundle.tests.length > 0) files.set('tests.yml', stringify({ tests: bundle.tests.map(test => ({ say: test.say, expect: test.expect })) }, YAML_OPTIONS))
  return files
}

function serializeActivity(activity: LessonActivity): string {
  const head = stringify({
    name: activity.name,
    description: activity.description,
    kind: activity.kind,
    domains: activity.domains,
    stage: activity.stage,
  }, YAML_OPTIONS)
  return `---\n${head}---\n\n## ${CARD_HEADING}\n\n${activity.card}\n\n## ${PROMPT_HEADING}\n\n${activity.prompt}\n`
}
