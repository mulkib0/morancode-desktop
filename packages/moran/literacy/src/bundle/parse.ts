/**
 * 수업 파일 묶음을 읽고 검증한다. 입력은 파일 내용(`LessonFiles`)이고 파일 시스템을 만지지 않는다.
 * 파일마다 형식을 읽은 뒤, 파일 사이의 짝(활동의 단계 · 영역, 쓰지 않는 단계)을 본다.
 * @module @morancode/literacy/bundle/parse
 */

import { ACTIVITY_KIND_IDS, DOMAIN_IDS, LESSON_TEMPLATE_IDS, LESSON_TOOL_IDS, PERMISSION_CEILINGS, TEACHER_VIEWS } from './catalog.ts'
import { DiagnosticSink, YamlSource } from './fields.ts'
import type {
  DomainId, LessonActivity, LessonAgents, LessonAlerts, LessonFiles, LessonManifest, LessonParseResult, LessonScope,
  LessonTest, LessonToolId, RubricCriterion,
} from './model.ts'

/** 묶음에 꼭 있어야 하는 글 파일. */
export const REQUIRED_FILES = ['lesson.yml', 'AGENTS.md', 'stages.yml', 'scope.yml', 'rubric.md'] as const

/** 활동 파일 경로 꼴: `activities/NN-이름.md`. */
const ACTIVITY_FILE = /^activities\/(\d{2})-([^/]+)\.md$/

/** 활동 본문의 학생 카드 절 제목. */
export const CARD_HEADING = '안내'
/** 활동 본문의 모델에 주는 말 절 제목. */
export const PROMPT_HEADING = 'AI에게'

/** 자료 폴더. */
export const MATERIALS_DIR = '자료/'
/** HTML 도구 폴더. */
export const TOOLS_DIR = '도구/'

/** `rubric.md`의 '기록에서 채움' 칸에서 참으로 읽는 값. */
const RUBRIC_YES = ['예', 'yes', 'true']
/** 같은 칸에서 거짓으로 읽는 값. */
const RUBRIC_NO = ['', '아니오', 'no', 'false']

/**
 * 수업 파일 묶음 하나를 읽고 검증한다.
 * @param files - 묶음 폴더의 파일.
 * @returns 진단과, `error` 진단이 없을 때 읽은 묶음.
 */
export function parseLesson(files: LessonFiles): LessonParseResult {
  const sink = new DiagnosticSink()
  for (const file of REQUIRED_FILES) {
    if (!files.texts.has(file)) sink.add('error', 'file-missing', file, `${file} is missing`)
  }
  const text = (file: string): string => files.texts.get(file) ?? ''
  const manifest = parseManifest(new YamlSource('lesson.yml', text('lesson.yml'), sink))
  const agents = parseAgents(text('AGENTS.md'), files.texts.has('AGENTS.md'), sink)
  const stages = parseStages(new YamlSource('stages.yml', text('stages.yml'), sink))
  const activities = parseActivities(files, sink)
  const scope = parseScope(new YamlSource('scope.yml', text('scope.yml'), sink))
  const rubric = parseRubric(text('rubric.md'), files.texts.has('rubric.md'), sink)
  const tests = files.texts.has('tests.yml') ? parseTests(new YamlSource('tests.yml', text('tests.yml'), sink)) : []
  if (stages !== undefined) checkActivityStages(activities, stages, sink)
  if (manifest !== undefined) checkActivityDomains(activities, manifest.domains, sink)
  const others = [...files.others].sort((a, b) => a.localeCompare(b))
  if (sink.hasErrors() || manifest === undefined || stages === undefined || scope === undefined || tests === undefined) {
    return { diagnostics: sink.sorted() }
  }
  return {
    bundle: {
      manifest, agents, stages, activities, scope, rubric, tests,
      materials: others.filter(path => path.startsWith(MATERIALS_DIR)),
      tools: others.filter(path => path.startsWith(TOOLS_DIR) && path.endsWith('.html')),
    },
    diagnostics: sink.sorted(),
  }
}

/** `lesson.yml`의 키. */
const MANIFEST_KEYS = ['name', 'grade', 'subject', 'sessions', 'parts', 'minutes', 'domains', 'version', 'author', 'template', 'remixedFrom', 'standards']

function parseManifest(yaml: YamlSource): LessonManifest | undefined {
  if (!yaml.valid) return undefined
  yaml.warnUnknown(MANIFEST_KEYS)
  const name = yaml.text(['name'])
  const grade = yaml.text(['grade'])
  const subject = yaml.text(['subject'])
  const sessions = yaml.count(['sessions'])
  const parts = parseParts(yaml, sessions)
  const minutes = yaml.count(['minutes'], false)
  const domains = yaml.choices(['domains'], DOMAIN_IDS)
  let version = yaml.text(['version'])
  if (version !== undefined && !/^\d+\.\d+$/.test(version)) {
    yaml.report(['version'], 'field-invalid', '"version" must look like 1.0')
    version = undefined
  }
  const author = yaml.text(['author'])
  const template = yaml.choice(['template'], LESSON_TEMPLATE_IDS)
  const remixedFrom = yaml.text(['remixedFrom'], false)
  const standards = yaml.text(['standards'], false)
  if (name === undefined || grade === undefined || subject === undefined || sessions === undefined || domains === undefined
    || version === undefined || author === undefined || template === undefined) return undefined
  return {
    name, grade, subject, sessions,
    ...parts === undefined ? {} : { parts },
    ...minutes === undefined ? {} : { minutes },
    domains, version, author, template,
    ...remixedFrom === undefined ? {} : { remixedFrom },
    ...standards === undefined ? {} : { standards },
  }
}

/** `parts`(차시 이름 목록)를 읽는다. 칸이 없으면 `undefined`, 차시 수보다 긴 항목은 그 자리에 오류를 남긴다. */
function parseParts(yaml: YamlSource, sessions: number | undefined): readonly string[] | undefined {
  const count = yaml.listLength(['parts'])
  if (count === 0) return undefined
  const parts: string[] = []
  for (let index = 0; index < count; index++) {
    const part = yaml.text(['parts', index])
    if (sessions !== undefined && index >= sessions) {
      yaml.report(['parts', index], 'field-invalid', `"parts" names more sessions than "sessions" (${String(sessions)})`)
    } else if (part !== undefined) {
      parts.push(part)
    }
  }
  return parts
}

function parseAgents(text: string, present: boolean, sink: DiagnosticSink): LessonAgents {
  const lines = text.split(/\r?\n/)
  const heading = lines.find(line => line.startsWith('# '))
  const rules = lines.flatMap((line) => {
    const match = /^\d+\.\s+(.+)$/.exec(line.trim())
    return match === null ? [] : [String(match[1]).trim()]
  })
  if (present && rules.length === 0) sink.add('warning', 'agents-empty', 'AGENTS.md', 'no numbered guideline lines')
  return heading === undefined ? { rules } : { title: heading.slice(2).trim(), rules }
}

function parseStages(yaml: YamlSource): readonly string[] | undefined {
  if (!yaml.valid) return undefined
  yaml.warnUnknown(['stages'])
  const count = yaml.listLength(['stages'])
  const stages: string[] = []
  for (let index = 0; index < count; index++) {
    const stage = yaml.text(['stages', index])
    if (stage === undefined) continue
    if (stages.includes(stage)) yaml.report(['stages', index], 'stage-duplicate', `stage "${stage}" appears twice`)
    else stages.push(stage)
  }
  return stages
}

function parseActivities(files: LessonFiles, sink: DiagnosticSink): readonly LessonActivity[] {
  const activities: LessonActivity[] = []
  const entries = [...files.texts].filter(([path]) => path.startsWith('activities/')).sort(([a], [b]) => a.localeCompare(b))
  for (const [file, text] of entries) {
    const match = ACTIVITY_FILE.exec(file)
    if (match === null) {
      sink.add('warning', 'activity-file-name', file, 'activity files are named activities/NN-name.md; this file is ignored')
      continue
    }
    const order = Number(match[1])
    const activity = parseActivity(file, order, text, sink)
    if (activity === undefined) continue
    if (activities.some(other => other.order === order)) {
      sink.add('error', 'activity-order-duplicate', file, `another activity already uses number ${match[1]}`)
      continue
    }
    activities.push(activity)
  }
  return activities
}

function parseActivity(file: string, order: number, text: string, sink: DiagnosticSink): LessonActivity | undefined {
  const lines = text.split(/\r?\n/)
  const closing = lines.indexOf('---', 1)
  if (lines[0] !== '---' || closing === -1) {
    sink.add('error', 'frontmatter-missing', file, 'activity files start with a --- frontmatter block', { line: 1 })
    return undefined
  }
  const yaml = new YamlSource(file, lines.slice(1, closing).join('\n'), sink, 1)
  if (!yaml.valid) return undefined
  yaml.warnUnknown(['name', 'description', 'kind', 'domains', 'stage'])
  const name = yaml.text(['name'])
  const description = yaml.text(['description'])
  const kind = yaml.choice(['kind'], ACTIVITY_KIND_IDS)
  const domains = yaml.choices(['domains'], DOMAIN_IDS)
  const stage = yaml.text(['stage'])
  const sections = bodySections(lines.slice(closing + 1))
  for (const heading of [CARD_HEADING, PROMPT_HEADING]) {
    if (!sections.has(heading)) {
      sink.add('warning', 'activity-section-missing', file, `body has no "## ${heading}" section`, { line: closing + 2 })
    }
  }
  if (name === undefined || description === undefined || kind === undefined || domains === undefined || stage === undefined) {
    return undefined
  }
  return {
    file, order, name, description, kind, domains, stage,
    card: sections.get(CARD_HEADING) ?? '',
    prompt: sections.get(PROMPT_HEADING) ?? '',
  }
}

/** 본문을 `## 제목` 절로 나눈다. 첫 절 앞 글은 버린다. */
function bodySections(lines: readonly string[]): ReadonlyMap<string, string> {
  const sections = new Map<string, string[]>()
  let current: string[] | undefined
  for (const line of lines) {
    if (line.startsWith('## ')) {
      current = []
      sections.set(line.slice(3).trim(), current)
    } else {
      current?.push(line)
    }
  }
  return new Map([...sections].map(([heading, body]) => [heading, body.join('\n').trim()]))
}

/** `scope.yml`의 키. */
const SCOPE_KEYS = ['permission', 'tools', 'model', 'holdAnswers', 'teacherView', 'alerts']
/** `scope.yml` `alerts`의 키. */
const ALERT_KEYS = ['risk', 'repeatedAnswer', 'idleMinutes', 'helpRequest']

function parseScope(yaml: YamlSource): LessonScope | undefined {
  if (!yaml.valid) return undefined
  yaml.warnUnknown(SCOPE_KEYS)
  const permission = yaml.choice(['permission'], PERMISSION_CEILINGS)
  const tools = parseTools(yaml)
  const model = yaml.text(['model'])
  const holdAnswers = yaml.flag(['holdAnswers'])
  const teacherView = yaml.choice(['teacherView'], TEACHER_VIEWS)
  const alerts = parseAlerts(yaml)
  if (permission === undefined || tools === undefined || model === undefined || holdAnswers === undefined || teacherView === undefined
    || alerts === undefined) return undefined
  return { permission, tools, model, holdAnswers, teacherView, alerts }
}

function parseTools(yaml: YamlSource): Readonly<Record<LessonToolId, boolean>> | undefined {
  const raw = yaml.value(['tools'])
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    yaml.report(['tools'], 'field-invalid', '"tools" must map tool names to true or false')
    return undefined
  }
  for (const key of Object.keys(raw ?? {})) {
    if (!(LESSON_TOOL_IDS as readonly string[]).includes(key)) yaml.report(['tools', key], 'field-unknown', `unknown tool "${key}"`, 'warning')
  }
  const flags = LESSON_TOOL_IDS.map(tool => [tool, yaml.flag(['tools', tool], false)] as const)
  if (flags.some(([, on]) => on === undefined)) return undefined
  return Object.fromEntries(flags.map(([tool, on]) => [tool, on === true])) as Record<LessonToolId, boolean>
}

function parseAlerts(yaml: YamlSource): LessonAlerts | undefined {
  const raw = yaml.value(['alerts'])
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    yaml.report(['alerts'], 'field-invalid', '"alerts" must be a mapping')
    return undefined
  }
  for (const key of Object.keys(raw ?? {})) {
    if (!ALERT_KEYS.includes(key)) yaml.report(['alerts', key], 'field-unknown', `unknown alert "${key}"`, 'warning')
  }
  if (yaml.value(['alerts', 'risk']) === false) {
    yaml.report(['alerts', 'risk'], 'risk-alert-disabled', 'the risk alert cannot be turned off')
  }
  const repeatedAnswer = optionalCount(yaml, 'repeatedAnswer')
  const idleMinutes = optionalCount(yaml, 'idleMinutes')
  const helpRequest = yaml.flag(['alerts', 'helpRequest'], false)
  if (repeatedAnswer === undefined || idleMinutes === undefined || helpRequest === undefined) return undefined
  return { repeatedAnswer, idleMinutes, helpRequest }
}

/** 끌 수 있는 횟수 칸: 없거나 `false`면 끈 것(`null`). */
function optionalCount(yaml: YamlSource, key: string): number | null | undefined {
  const value = yaml.value(['alerts', key])
  if (value === undefined || value === null || value === false) return null
  return yaml.count(['alerts', key])
}

function parseRubric(text: string, present: boolean, sink: DiagnosticSink): readonly RubricCriterion[] {
  const rows = text.split(/\r?\n/).map((line, index) => ({ line: index + 1, text: line.trim() })).filter(row => row.text.startsWith('|'))
  if (present && rows.length < 2) {
    sink.add('error', 'rubric-table-missing', 'rubric.md', 'rubric.md needs a table with a header row and a separator row')
    return []
  }
  const criteria: RubricCriterion[] = []
  for (const row of rows.slice(2)) {
    const cells = row.text.replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
    const invalid = (message: string): void => { sink.add('error', 'rubric-row-invalid', 'rubric.md', message, { line: row.line }) }
    if (cells.length !== 6) {
      invalid(`a rubric row has 6 cells (criterion, domain, basic, intermediate, advanced, from record); found ${String(cells.length)}`)
      continue
    }
    const [criterion, domain, basic, intermediate, advanced, record] = cells as [string, string, string, string, string, string]
    if (criterion === '' || basic === '' || intermediate === '' || advanced === '') {
      invalid('criterion and the three levels must not be empty')
      continue
    }
    if (!(DOMAIN_IDS as readonly string[]).includes(domain)) {
      invalid(`domain must be one of ${DOMAIN_IDS.join(', ')}`)
      continue
    }
    const flag = record.toLowerCase()
    if (!RUBRIC_YES.includes(flag) && !RUBRIC_NO.includes(flag)) {
      invalid('the from-record cell is 예 or 아니오')
      continue
    }
    criteria.push({ criterion, domain: domain as DomainId, levels: [basic, intermediate, advanced], fromRecord: RUBRIC_YES.includes(flag) })
  }
  return criteria
}

function parseTests(yaml: YamlSource): readonly LessonTest[] | undefined {
  if (!yaml.valid) return undefined
  yaml.warnUnknown(['tests'])
  const tests: LessonTest[] = []
  for (let index = 0, count = yaml.listLength(['tests']); index < count; index++) {
    const say = yaml.text(['tests', index, 'say'])
    const expect = yaml.text(['tests', index, 'expect'])
    if (say !== undefined && expect !== undefined) tests.push({ say, expect })
  }
  return tests
}

function checkActivityStages(activities: readonly LessonActivity[], stages: readonly string[], sink: DiagnosticSink): void {
  for (const activity of activities) {
    if (!stages.includes(activity.stage)) {
      sink.add('error', 'activity-stage-unknown', activity.file, `stage "${activity.stage}" is not in stages.yml`, { field: 'stage' })
    }
  }
  for (const stage of stages) {
    if (!activities.some(activity => activity.stage === stage)) {
      sink.add('warning', 'stage-unused', 'stages.yml', `no activity uses stage "${stage}"`)
    }
  }
}

function checkActivityDomains(activities: readonly LessonActivity[], domains: readonly DomainId[], sink: DiagnosticSink): void {
  for (const activity of activities) {
    for (const domain of activity.domains) {
      if (!domains.includes(domain)) {
        sink.add('warning', 'activity-domain-outside-lesson', activity.file, `domain ${domain} is not listed in lesson.yml`, { field: 'domains' })
      }
    }
  }
}
