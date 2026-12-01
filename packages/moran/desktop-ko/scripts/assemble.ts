/**
 * 받은 번역(`<WORK>/ko/<ns>.json`, 모이지 않은 이름공간은 `<WORK>/ko-parts/`)에 문구 정본
 * (`scripts/copy-overrides.json`)과 검토 수정(`scripts/fixes.json`)을 덮어 언어팩 사전 `src/client/dicts/<ns>.json`을 쓰고,
 * 그것들을 모아 등록하는 `src/client/dicts/index.ts`를 만든다. 정본 대응표는
 * `<WORK>/copy-대응.md`에 쓴다.
 *
 * 실행: `pnpm exec tsx packages/moran/desktop-ko/scripts/assemble.ts`
 */
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DICTS, type Dict, PKG, WORK, nsFile, readJson, writeJson } from './lib.ts'

interface Index { [ns: string]: { pkg: string; keys: number; skip?: string } }
type Overrides = Record<string, Record<string, { ko: string; src: string }>>

const index = readJson<Index>(join(WORK, 'en', '_index.json'))
const overrides = readJson<Overrides & { _about?: unknown }>(join(PKG, 'scripts/copy-overrides.json'))
delete overrides._about
/** 검토 뒤 손으로 고친 키(정본이 아닌 것). 정본보다 나중에 덮는다. */
const fixes = readJson<Overrides>(join(PKG, 'scripts/fixes.json'))

for (const f of existsSync(DICTS) ? readdirSync(DICTS) : []) if (f.endsWith('.json')) rmSync(join(DICTS, f))

const rows: string[] = []
const written: string[] = []
let total = 0
for (const [ns, meta] of Object.entries(index)) {
  if (meta.skip) continue
  const en = readJson<Dict>(join(WORK, 'en', `${nsFile(ns)}.json`))
  const ko: Dict = {}
  const whole = join(WORK, 'ko', `${nsFile(ns)}.json`)
  if (existsSync(whole)) Object.assign(ko, readJson<Dict>(whole))
  else {
    for (let i = 1; ; i++) {
      const part = join(WORK, 'ko-parts', `${nsFile(ns)}-${i}.json`)
      if (!existsSync(part)) break
      Object.assign(ko, readJson<Dict>(part))
    }
  }
  for (const [key, o] of Object.entries(overrides[ns] ?? {})) {
    if (!(key in en)) { console.log(`정본 키가 영어 사전에 없다: ${ns}:${key}`); continue }
    rows.push(`| \`${ns}\` | \`${key}\` | ${en[key].replace(/\n/g, '\\n')} | ${ko[key]?.replace(/\n/g, '\\n') ?? '(없음)'} | ${o.ko} | ${o.src} |`)
    ko[key] = o.ko
  }
  for (const [key, fix] of Object.entries(fixes[ns] ?? {})) {
    if (key in en) ko[key] = fix.ko
    else console.log(`검토 키가 영어 사전에 없다: ${ns}:${key}`)
  }
  const ordered: Dict = {}
  for (const k of Object.keys(en)) if (typeof ko[k] === 'string') ordered[k] = ko[k]
  if (Object.keys(ordered).length === 0) continue
  writeJson(join(DICTS, `${nsFile(ns)}.json`), ordered)
  written.push(ns)
  total += Object.keys(ordered).length
}

const lines = [
  '/** 언어팩 사전 모음. `scripts/assemble.ts`가 만든다. 손으로 고치지 않는다. */',
  ...written.map((ns, i) => `import d${i} from './${nsFile(ns)}.json'`),
  '',
  '/** 이름공간 → 한국어 사전. */',
  'export const koDictionaries: Readonly<Record<string, Readonly<Record<string, string>>>> = {',
  ...written.map((ns, i) => `  '${ns}': d${i},`),
  '}',
  '',
]
writeFileSync(join(DICTS, 'index.ts'), lines.join('\n'))

writeFileSync(join(WORK, 'copy-대응.md'), [
  '# 문구 정본 → 웹 클라이언트 키 대응',
  '',
  '`scripts/copy-overrides.json`이 번역 결과 위에 덮어쓴 키. "번역"은 Neon이 낸 문구, "정본"은 실린 문구다.',
  '',
  '| 이름공간 | 키 | 영어 | 번역 | 정본 | 정본 자리 |',
  '|---|---|---|---|---|---|',
  ...rows,
  '',
].join('\n'))

console.log(`사전 ${written.length}개, 키 ${total}개, 정본으로 덮은 키 ${rows.length}개`)
