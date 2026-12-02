/**
 * 점검 줄 만들기. 정적 점검은 수업 묶음과 형식 진단만 읽어 활동 · 단계 · 평가 기준 · 허용 범위가 서로 맞는지 본다.
 * @module @morancode/literacy/check/static
 */

import type { LessonBundle, LessonDiagnostic } from '../bundle/model.ts'
import type { CheckItem } from './model.ts'
import { activityToolUses } from './tool-use.ts'

/**
 * 점검 줄을 화면 순서(활동 · 평가 기준 · 시험 문장 · 허용 범위 · 형식 진단)로 만든다.
 * @param bundle - 수업 묶음. 오류 진단이 있어 읽지 못했으면 `undefined`.
 * @param diagnostics - 형식 진단.
 * @param tests - 시험 문장 줄(`testItems`).
 * @returns 점검 줄.
 */
export function checkItems(
  bundle: LessonBundle | undefined, diagnostics: readonly LessonDiagnostic[], tests: readonly CheckItem[],
): CheckItem[] {
  const items: CheckItem[] = []
  if (bundle !== undefined) {
    items.push(bundle.activities.length === 0
      ? { kind: 'warn', code: 'activities-missing' }
      : { kind: 'ok', code: 'activities-staged', count: bundle.activities.length })
    items.push(...rubricChecks(bundle), ...tests, ...scopeChecks(bundle))
  }
  for (const diagnostic of diagnostics) items.push({ kind: 'warn', code: 'diagnostic', diagnostic })
  return items
}

function rubricChecks(bundle: LessonBundle): CheckItem[] {
  if (bundle.rubric.length === 0) return [{ kind: 'warn', code: 'rubric-missing' }]
  const domains = new Set(bundle.activities.flatMap(activity => activity.domains))
  const unlinked: CheckItem[] = bundle.rubric
    .filter(row => !domains.has(row.domain))
    .map(row => ({ kind: 'warn', code: 'rubric-unlinked', criterion: row.criterion, domain: row.domain }))
  return unlinked.length === 0 ? [{ kind: 'ok', code: 'rubric-linked', count: bundle.rubric.length }] : unlinked
}

function scopeChecks(bundle: LessonBundle): CheckItem[] {
  const items: CheckItem[] = []
  for (const activity of bundle.activities) {
    for (const tool of activityToolUses(activity)) {
      if (!bundle.scope.tools[tool]) items.push({ kind: 'warn', code: 'tool-off', activity: activity.order, name: activity.name, tool })
    }
  }
  if (bundle.scope.tools['write-files'] && bundle.scope.permission === 'read-only') items.push({ kind: 'warn', code: 'write-read-only' })
  return items.length === 0 ? [{ kind: 'ok', code: 'tools-in-scope' }] : items
}
