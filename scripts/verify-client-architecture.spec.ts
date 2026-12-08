import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  countClientArchitectureViolations,
  findClientArchitectureViolations,
  scanClientArchitecture,
  verifyClientArchitecture,
} from './verify-client-architecture.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function write(root: string, file: string, content: string): void {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'dsh-client-arch-'))
  roots.push(root)
  write(root, 'packages/client/ui-sample/src/client/index.ts', "export const inject = ['slots']\nexport function apply() {}\n")
  write(root, 'packages/moran/sample/src/client/index.ts', "export const inject = ['slots']\nexport function apply() {}\n")
  write(root, 'scripts/client-architecture.baseline.json', '{}\n')
  return root
}

describe('verify-client-architecture', () => {
  it('flags React context and useSyncExternalStore outside ui-renderer', () => {
    const file = 'packages/moran/sample/src/client/View.tsx'
    const hits = findClientArchitectureViolations(
      file,
      [
        "import { createContext, useContext, useSyncExternalStore } from 'react'",
        'const Ctx = createContext(null)',
        'export function View() { useContext(Ctx); useSyncExternalStore(() => () => {}, () => 1); return <div /> }',
      ].join('\n'),
    )
    expect(hits.map(h => h.rule)).toContain('no-react-context')
    expect(hits.map(h => h.rule)).toContain('no-use-sync-external-store')

    const rendererHits = findClientArchitectureViolations(
      'packages/client/ui-renderer/src/client/Bridge.tsx',
      "import { createContext, useContext, useSyncExternalStore } from 'react'\n",
    )
    expect(rendererHits).toEqual([])
  })

  it('flags module-level store handles while allowing store factory functions', () => {
    const file = 'packages/client/ui-sample/src/client/store.ts'
    const bad = findClientArchitectureViolations(
      file,
      "import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'\nexport const store = createSnapshotStore({ count: 0 })\n",
    )
    expect(bad.map(h => h.rule)).toEqual(['no-module-store-handle'])

    const good = findClientArchitectureViolations(
      file,
      "import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'\nexport const createSampleStore = () => createSnapshotStore({ count: 0 })\n",
    )
    expect(good).toEqual([])
  })

  it('flags presentation components receiving Cordis Context while allowing apply(ctx)', () => {
    const file = 'packages/moran/sample/src/client/Row.tsx'
    const bad = findClientArchitectureViolations(
      file,
      [
        "import type { Context } from '@deepseek-ai/cordis'",
        'export function Row({ ctx }: { ctx: Context }) { return <div /> }',
        'export function RowDirect(ctx: Context) { return <span>{String(Boolean(ctx))}</span> }',
      ].join('\n'),
    )
    expect(bad.map(h => h.rule)).toEqual(['no-ctx-in-tsx', 'no-ctx-in-tsx'])

    const good = findClientArchitectureViolations(
      file,
      [
        "import type { Context } from '@deepseek-ai/cordis'",
        'export function Row() { return <div /> }',
        'export function apply(ctx: Context) { return ctx }',
      ].join('\n'),
    )
    expect(good).toEqual([])
  })

  it('flags extra value exports from /client/index.ts while allowing plugin contract & store factories', () => {
    const entry = 'packages/moran/sample/src/client/index.ts'
    const bad = findClientArchitectureViolations(
      entry,
      [
        "export const inject = ['slots']",
        'export function apply() {}',
        'export const HELPER_CONSTANT = 123',
        "export { helperFn } from './helper.ts'",
      ].join('\n'),
    )
    expect(bad.map(h => [h.rule, h.detail])).toEqual([
      ['client-entry-exports', 'HELPER_CONSTANT'],
      ['client-entry-exports', 'helperFn'],
    ])

    const good = findClientArchitectureViolations(
      entry,
      [
        "export type { RowProps } from './contract.ts'",
        "export const name = 'sample'",
        "export const inject = ['slots']",
        'export function apply() {}',
        "export { createSampleStore } from './store.ts'",
        'export class SampleError extends Error {}',
      ].join('\n'),
    )
    expect(good).toEqual([])
  })

  it('ratchets baseline strictly across temporary repositories', () => {
    const root = fixture()
    expect(verifyClientArchitecture(root)).toBe(0)

    write(root, 'packages/moran/sample/src/client/index.ts', 'export function apply() {}\nexport const EXTRA = 1\n')
    const initial = countClientArchitectureViolations(scanClientArchitecture(root))
    write(root, 'scripts/client-architecture.baseline.json', `${JSON.stringify(initial, null, 2)}\n`)
    expect(verifyClientArchitecture(root)).toBe(1)

    write(root, 'packages/moran/sample/src/client/index.ts', 'export function apply() {}\n')
    expect(() => verifyClientArchitecture(root)).toThrow(/stale/)
    expect(verifyClientArchitecture(root, true)).toBe(0)
    expect(JSON.parse(readFileSync(join(root, 'scripts/client-architecture.baseline.json'), 'utf8'))).toEqual({})
  })
})
