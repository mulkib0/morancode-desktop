/**
 * 언어팩 사전(`src/client/dicts/`)을 영어 사전(`<WORK>/en/`)과 견주어 `<WORK>/validate.md`를 쓴다.
 *
 * 잡는 것: 빠진·남는 키, 자리표시자·태그·줄바꿈 차이, 빈 값, 영어 그대로인 값(고유명사·단위·코드
 * 제외), 금지어(공동체, 커뮤니티), 제품 이름 잔류(dsh, Harness, DeepSeek. 예외는 `checks.ts`의 `PRODUCT_NAME_EXEMPT`),
 * 영어보다 2.5배 넘게 긴 값. 금지어나 제품 이름이 남으면 종료 코드 1이다.
 *
 * 실행: `pnpm exec tsx packages/moran/desktop-ko/scripts/validate.ts`
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Dict, PKG, WORK, nsFile, readJson, readKoDicts, writeJson } from './lib.ts'
import { FORBIDDEN, englishIsFine, hasHangul, hasProductName, placeholders, sameMultiset } from './checks.ts'

interface Index { [ns: string]: { pkg: string; keys: number; skip?: string } }
type Overrides = Record<string, Record<string, unknown>>

const index = readJson<Index>(join(WORK, 'en', '_index.json'))
const overrides = readJson<Overrides>(join(PKG, 'scripts/copy-overrides.json'))
/** 검토 수정. `drops`는 일부러 뺀 자리표시자, `empty`는 화면이 줄을 빼도록 일부러 비운 값이다. */
const fixes = readJson<Record<string, Record<string, { drops?: string[]; empty?: boolean }>>>(join(PKG, 'scripts/fixes.json'))
const ko = readKoDicts()

/** 영어로 남아야 맞는 값: 앱 이름 목록과 언어 태그(날짜 형식용). */
function isNameOrTag(ns: string, key: string, value: string): boolean {
  return (ns === 'open-in-app' && key.startsWith('app.')) || /^[a-z]{2}(-[A-Z]{2})?$/.test(value)
}

type Kind = '빠짐' | '남는 키' | '자리표시자' | '빈 값' | '영어 그대로' | '금지어' | '제품 이름' | '길이'
interface Issue { ns: string; key: string; kind: Kind; en: string; ko: string }
const issues: Issue[] = []
const table: string[] = []
const summary: Record<string, { en: number; ko: number; copy: number; fixed: number; issues: number }> = {}

for (const [ns, meta] of Object.entries(index)) {
  if (meta.skip) continue
  const en = readJson<Dict>(join(WORK, 'en', `${nsFile(ns)}.json`))
  const dict = ko.get(ns) ?? {}
  const before = issues.length
  for (const [key, e] of Object.entries(en)) {
    const k = dict[key]
    const push = (kind: Kind): void => { issues.push({ ns, key, kind, en: e, ko: k ?? '' }) }
    if (k === undefined) { push('빠짐'); continue }
    const fix = fixes[ns]?.[key]
    if (k.trim() === '' && e.trim() !== '' && fix?.empty !== true) push('빈 값')
    if (!sameMultiset(placeholders(e), [...placeholders(k), ...fix?.drops ?? []])) push('자리표시자')
    if (!hasHangul(k) && !englishIsFine(k) && !isNameOrTag(ns, key, k)) push('영어 그대로')
    if (FORBIDDEN.some(re => re.test(k))) push('금지어')
    if (hasProductName(ns, key, k)) push('제품 이름')
    if (e.length >= 4 && k.length > e.length * 2.5) push('길이')
  }
  for (const key of Object.keys(dict)) if (!(key in en)) issues.push({ ns, key, kind: '남는 키', en: '', ko: dict[key] })
  const count = issues.length - before
  const copy = Object.keys(overrides[ns] ?? {}).length
  const fixed = Object.keys(fixes[ns] ?? {}).length
  summary[ns] = { en: Object.keys(en).length, ko: Object.keys(dict).length, copy, fixed, issues: count }
  table.push(`| \`${ns}\` | ${meta.pkg} | ${Object.keys(en).length} | ${Object.keys(dict).length} | ${copy} | ${fixed} | ${count} |`)
}

const sum = Object.values(summary).reduce((a, s) => ({
  en: a.en + s.en, ko: a.ko + s.ko, copy: a.copy + s.copy, fixed: a.fixed + s.fixed, issues: a.issues + s.issues,
}), { en: 0, ko: 0, copy: 0, fixed: 0, issues: 0 })
const byKind = new Map<Kind, Issue[]>()
for (const i of issues) byKind.set(i.kind, [...(byKind.get(i.kind) ?? []), i])
const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, '\\n')

const out = [
  '# 한국어 언어팩 검증',
  '',
  '`scripts/validate.ts`가 쓴다. "번역"은 언어팩에 실린 키 수, "정본"은 문구 정본으로 덮은 키, "검토"는 검토 뒤 손으로 고친 키(`scripts/fixes.json`), "걸림"은 아래 검사에 걸린 항목 수다.',
  '',
  '| 이름공간 | 패키지 | 영어 | 번역 | 정본 | 검토 | 걸림 |',
  '|---|---|---|---|---|---|---|',
  ...table,
  `| **합계** | | **${sum.en}** | **${sum.ko}** | **${sum.copy}** | **${sum.fixed}** | **${sum.issues}** |`,
  '',
  '## 검사별',
  '',
  ...[...byKind].flatMap(([kind, list]) => [
    `### ${kind} (${list.length})`,
    '',
    '| 이름공간 | 키 | 영어 | 한국어 |',
    '|---|---|---|---|',
    ...list.map(i => `| \`${i.ns}\` | \`${i.key}\` | ${esc(i.en).slice(0, 160)} | ${esc(i.ko).slice(0, 160)} |`),
    '',
  ]),
]
writeFileSync(join(WORK, 'validate.md'), out.join('\n'))
writeJson(join(WORK, 'validate.json'), { summary, issues })
console.log(`영어 ${sum.en}, 번역 ${sum.ko}, 정본 ${sum.copy}, 검토 ${sum.fixed}, 걸림 ${sum.issues}`)
for (const [kind, list] of byKind) console.log(`  ${kind}: ${list.length}`)
if (byKind.has('금지어') || byKind.has('제품 이름')) process.exit(1)
