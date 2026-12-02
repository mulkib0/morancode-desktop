/**
 * 수업 편집 판이 묶음을 고치는 순수 함수. 모두 새 묶음을 돌려주고 받은 값을 바꾸지 않는다.
 * 활동 파일 이름(`file`)은 Host가 저장할 때 순서와 이름으로 다시 만들므로, 새 활동은 화면 key로만 쓰는 임시 이름을 단다.
 */

import type {
  ActivityKind, DomainId, LessonAlerts, LessonBundle, LessonDiagnostic, LessonManifest, LessonScope, LessonToolId, RubricCriterion,
} from '@morancode/literacy/types'
import { kindDomain, STUDIO_DOMAINS } from './catalog.ts'

/**
 * `lesson.yml` 칸을 바꾼다.
 * @param bundle - 묶음.
 * @param patch - 바꿀 칸.
 * @returns 새 묶음.
 */
export function withManifest(bundle: LessonBundle, patch: Partial<LessonManifest>): LessonBundle {
  return { ...bundle, manifest: { ...bundle.manifest, ...patch } }
}

/**
 * 차시 이름 하나를 고친다(`lesson.yml` `parts`). 끝의 빈 이름은 덜어 내고, 모두 비면 `parts` 칸을 뺀다.
 * 가운데 빈 이름은 남겨 묶음 진단(`field-invalid`)이 그 칸에 보이게 한다.
 * @param bundle - 묶음.
 * @param index - 차시 자리(0부터).
 * @param value - 새 이름.
 * @returns 새 묶음.
 */
export function withPart(bundle: LessonBundle, index: number, value: string): LessonBundle {
  const { parts: current, ...rest } = bundle.manifest
  const parts = Array.from({ length: Math.max(current?.length ?? 0, index + 1) }, (_, at) => at === index ? value : current?.[at] ?? '')
  while (parts.length > 0 && parts.at(-1)?.trim() === '') parts.pop()
  return { ...bundle, manifest: parts.length === 0 ? rest : { ...rest, parts } }
}

/**
 * 영역 하나를 켜거나 끈다. 마지막 하나는 끌 수 없다(`lesson.yml`의 영역은 비지 않는다).
 * @param bundle - 묶음.
 * @param domain - 영역.
 * @returns 새 묶음.
 */
export function toggleDomain(bundle: LessonBundle, domain: DomainId): LessonBundle {
  const { domains } = bundle.manifest
  if (domains.includes(domain)) {
    return domains.length === 1 ? bundle : withManifest(bundle, { domains: domains.filter(item => item !== domain) })
  }
  return withManifest(bundle, { domains: STUDIO_DOMAINS.filter(item => item === domain || domains.includes(item)) })
}

/**
 * 지침 줄 하나를 바꾼다.
 * @param bundle - 묶음.
 * @param index - 0부터 센 지침 줄.
 * @param text - 새 글.
 * @returns 새 묶음.
 */
export function withRule(bundle: LessonBundle, index: number, text: string): LessonBundle {
  return { ...bundle, agents: { ...bundle.agents, rules: bundle.agents.rules.map((rule, at) => at === index ? text : rule) } }
}

/**
 * 지침 줄 뒤에 빈 줄을 넣는다.
 * @param bundle - 묶음.
 * @param index - 이 줄 뒤에 넣는다. `-1`이면 맨 앞.
 * @returns 새 묶음.
 */
export function insertRule(bundle: LessonBundle, index: number): LessonBundle {
  const rules = [...bundle.agents.rules]
  rules.splice(index + 1, 0, '')
  return { ...bundle, agents: { ...bundle.agents, rules } }
}

/**
 * 지침 줄 하나를 뺀다.
 * @param bundle - 묶음.
 * @param index - 뺄 줄.
 * @returns 새 묶음.
 */
export function removeRule(bundle: LessonBundle, index: number): LessonBundle {
  return { ...bundle, agents: { ...bundle.agents, rules: bundle.agents.rules.filter((_rule, at) => at !== index) } }
}

/**
 * 저장할 묶음에서 빈 지침 줄을 뺀다. 빈 줄은 편집하는 동안만 둔다.
 * @param bundle - 묶음.
 * @returns 빈 줄이 없는 묶음.
 */
export function withoutEmptyRules(bundle: LessonBundle): LessonBundle {
  const rules = bundle.agents.rules.filter(rule => rule.trim() !== '')
  return rules.length === bundle.agents.rules.length ? bundle : { ...bundle, agents: { ...bundle.agents, rules } }
}

/**
 * 활동 하나를 옮긴다.
 * @param bundle - 묶음.
 * @param from - 옮길 활동의 0부터 센 자리.
 * @param to - 놓을 자리.
 * @returns 새 묶음. 순서 번호는 새 자리를 따른다.
 */
export function moveActivity(bundle: LessonBundle, from: number, to: number): LessonBundle {
  const activities = [...bundle.activities]
  const [moved] = activities.splice(from, 1)
  if (moved === undefined || from === to) return bundle
  activities.splice(to, 0, moved)
  return { ...bundle, activities: activities.map((activity, index) => ({ ...activity, order: index + 1 })) }
}

/**
 * 활동 하나를 맨 뒤에 더한다. 단계는 마지막 단계를 쓰고, 단계가 없으면 활동 이름으로 단계를 만든다.
 * 활동의 영역이 수업 영역에 없으면 수업 영역에도 더한다.
 * @param bundle - 묶음.
 * @param kind - 활동 종류.
 * @param copy - 새 활동의 이름과 한 줄 설명(화면 언어).
 * @returns 새 묶음.
 */
export function addActivity(
  bundle: LessonBundle,
  kind: ActivityKind,
  copy: { readonly name: string; readonly description: string },
): LessonBundle {
  const domain = kindDomain(kind)
  const stages = bundle.stages.length === 0 ? [copy.name] : bundle.stages
  const order = bundle.activities.length + 1
  const next: LessonBundle = {
    ...bundle,
    stages,
    activities: [...bundle.activities, {
      file: `new:${String(order)}:${kind}`,
      order,
      name: copy.name,
      description: copy.description,
      kind,
      domains: [domain],
      stage: stages[stages.length - 1] as string,
      card: copy.description,
      prompt: '',
    }],
  }
  return bundle.manifest.domains.includes(domain) ? next : toggleDomain(next, domain)
}

/**
 * 활동 하나를 뺀다.
 * @param bundle - 묶음.
 * @param index - 뺄 활동의 자리.
 * @returns 새 묶음.
 */
export function removeActivity(bundle: LessonBundle, index: number): LessonBundle {
  const activities = bundle.activities.filter((_activity, at) => at !== index)
  return { ...bundle, activities: activities.map((activity, at) => ({ ...activity, order: at + 1 })) }
}

/**
 * `scope.yml` 칸을 바꾼다.
 * @param bundle - 묶음.
 * @param patch - 바꿀 칸.
 * @returns 새 묶음.
 */
export function withScope(bundle: LessonBundle, patch: Partial<Omit<LessonScope, 'tools' | 'alerts'>>): LessonBundle {
  return { ...bundle, scope: { ...bundle.scope, ...patch } }
}

/**
 * 도구 하나를 켜거나 끈다.
 * @param bundle - 묶음.
 * @param tool - 도구.
 * @param on - 켤지.
 * @returns 새 묶음.
 */
export function withTool(bundle: LessonBundle, tool: LessonToolId, on: boolean): LessonBundle {
  return { ...bundle, scope: { ...bundle.scope, tools: { ...bundle.scope.tools, [tool]: on } } }
}

/**
 * 알림 기준을 바꾼다.
 * @param bundle - 묶음.
 * @param patch - 바꿀 칸.
 * @returns 새 묶음.
 */
export function withAlerts(bundle: LessonBundle, patch: Partial<LessonAlerts>): LessonBundle {
  return { ...bundle, scope: { ...bundle.scope, alerts: { ...bundle.scope.alerts, ...patch } } }
}

/** 평가 표의 고칠 수 있는 칸: 기준 문장, 기초 · 중간 · 심화. */
export type RubricCell = 'criterion' | 0 | 1 | 2

/**
 * 평가 표 칸 하나를 바꾼다.
 * @param bundle - 묶음.
 * @param row - 0부터 센 줄.
 * @param cell - 칸.
 * @param text - 새 글.
 * @returns 새 묶음.
 */
export function withRubricCell(bundle: LessonBundle, row: number, cell: RubricCell, text: string): LessonBundle {
  return {
    ...bundle,
    rubric: bundle.rubric.map((item, at) => {
      if (at !== row) return item
      if (cell === 'criterion') return { ...item, criterion: text }
      const levels = [...item.levels] as [string, string, string]
      levels[cell] = text
      return { ...item, levels }
    }),
  }
}

/**
 * 평가 기준의 '기록에서 채움'을 바꾼다.
 * @param bundle - 묶음.
 * @param row - 줄.
 * @returns 새 묶음.
 */
export function toggleFromRecord(bundle: LessonBundle, row: number): LessonBundle {
  return { ...bundle, rubric: bundle.rubric.map((item, at) => at === row ? { ...item, fromRecord: !item.fromRecord } : item) }
}

/**
 * 평가 기준 한 줄을 맨 뒤에 더한다. 영역은 수업의 첫 영역이다.
 * @param bundle - 묶음.
 * @param criterion - 새 기준 문장.
 * @returns 새 묶음.
 */
export function addCriterion(bundle: LessonBundle, criterion: string): LessonBundle {
  const row: RubricCriterion = { criterion, domain: bundle.manifest.domains[0] as DomainId, levels: ['', '', ''], fromRecord: false }
  return { ...bundle, rubric: [...bundle.rubric, row] }
}

/**
 * 지침 줄 가운데 새로 생기거나 바뀐 줄.
 * @param before - 앞 지침 줄.
 * @param after - 새 지침 줄.
 * @returns 바뀐 줄의 0부터 센 자리.
 */
export function changedRules(before: readonly string[], after: readonly string[]): readonly number[] {
  return after.flatMap((rule, index) => before[index] === rule ? [] : [index])
}

/**
 * 한 파일(과 칸)의 진단.
 * @param diagnostics - 모든 진단.
 * @param file - 묶음 상대 파일 경로, 또는 `activities/`처럼 앞부분.
 * @param field - 칸 이름. 주면 그 칸(과 그 아래 칸)의 진단만.
 * @returns 맞는 진단.
 */
export function diagnosticsAt(diagnostics: readonly LessonDiagnostic[], file: string, field?: string): readonly LessonDiagnostic[] {
  return diagnostics.filter(item => (file.endsWith('/') ? item.file.startsWith(file) : item.file === file)
    && (field === undefined || item.field === field || (item.field ?? '').startsWith(`${field}.`) || (item.field ?? '').startsWith(`${field}[`)))
}
