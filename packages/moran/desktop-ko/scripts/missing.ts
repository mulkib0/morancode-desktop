/**
 * 지금 upstream 소스의 영어 사전에는 있는데 언어팩 `ko`에 없는 키를 센다(번역하지 않는
 * 이름공간은 빼고). 다음 upstream 태그로 올린 뒤 돌려 새로 번역할 키를 찾는다.
 * `--write`면 빠진 키만 담은 영어 사전을 `<WORK>/missing/<ns>.json`에 쓴다.
 *
 * 실행: `pnpm exec tsx packages/moran/desktop-ko/scripts/missing.ts [--write]`
 */
import { join } from 'node:path'
import { type Dict, SKIP_PACKAGES, WORK, extractEnglish, nsFile, readKoDicts, writeJson } from './lib.ts'

const write = process.argv.includes('--write')
const { namespaces, unresolved } = await extractEnglish()
const ko = readKoDicts()
let missingTotal = 0
let enTotal = 0
const rows: string[] = []
for (const n of namespaces) {
  if (SKIP_PACKAGES[n.pkg]) continue
  const dict = ko.get(n.ns) ?? {}
  const missing: Dict = {}
  for (const [k, v] of Object.entries(n.dict)) if (!(k in dict)) missing[k] = v
  const count = Object.keys(missing).length
  enTotal += Object.keys(n.dict).length
  missingTotal += count
  if (count > 0) {
    rows.push(`${String(count).padStart(5)}  ${n.ns} (${n.pkg})`)
    if (write) writeJson(join(WORK, 'missing', `${nsFile(n.ns)}.json`), missing)
  }
}
const stale = [...ko.keys()].filter(ns => !namespaces.some(n => n.ns === ns))
console.log(rows.join('\n'))
console.log(`번역할 이름공간의 영어 키 ${enTotal}개 가운데 ko에 없는 키 ${missingTotal}개`)
if (stale.length > 0) console.log(`upstream에 없어진 이름공간(언어팩에서 지울 것): ${stale.join(', ')}`)
if (unresolved.length > 0) console.log(`뽑지 못한 등록(손으로 볼 것): ${unresolved.join('; ')}`)
