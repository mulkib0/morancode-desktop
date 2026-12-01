/**
 * 클라이언트 이름공간마다 영어 사전을 뽑아 `<WORK>/en/<이름공간>.json`에 쓰고
 * `<WORK>/en/_index.json`(이름공간 → 패키지·파일·키 수, 번역 여부)을 남긴다.
 *
 * 실행: `pnpm exec tsx packages/moran/desktop-ko/scripts/extract.ts`
 */
import { join } from 'node:path'
import { SKIP_PACKAGES, WORK, extractEnglish, nsFile, writeJson } from './lib.ts'

const { namespaces, unresolved } = await extractEnglish()
const index: Record<string, { pkg: string; file: string; keys: number; skip?: string }> = {}
let total = 0
let clientTotal = 0
for (const n of namespaces) {
  writeJson(join(WORK, 'en', `${nsFile(n.ns)}.json`), n.dict)
  const keys = Object.keys(n.dict).length
  index[n.ns] = { pkg: n.pkg, file: n.file, keys, ...(SKIP_PACKAGES[n.pkg] ? { skip: SKIP_PACKAGES[n.pkg] } : {}) }
  total += keys
  if (n.file.startsWith('packages/client/')) clientTotal += keys
}
writeJson(join(WORK, 'en', '_index.json'), index)
const byPkg = new Map<string, number>()
for (const n of namespaces) if (n.file.startsWith('packages/client/')) byPkg.set(n.pkg, (byPkg.get(n.pkg) ?? 0) + Object.keys(n.dict).length)
for (const [pkg, keys] of [...byPkg].sort((a, b) => b[1] - a[1])) console.log(`${String(keys).padStart(5)}  ${pkg}`)
console.log(`이름공간 ${namespaces.length}개, 키 ${total}개 (packages/client ${clientTotal}개)`)
if (unresolved.length > 0) console.log(`풀지 못한 등록 ${unresolved.length}곳:\n  ${unresolved.join('\n  ')}`)
