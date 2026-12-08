import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  countPackageHygieneViolations,
  findPackageHygieneViolations,
  scanPackageHygiene,
  verifyPackageHygiene,
} from './verify-package-hygiene.ts'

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
  const root = mkdtempSync(join(tmpdir(), 'dsh-pkg-hygiene-'))
  roots.push(root)
  write(root, 'packages/group/pkg/src/index.ts', 'export const ok = true\n')
  write(root, 'scripts/package-hygiene.baseline.json', '{}\n')
  return root
}

describe('verify-package-hygiene', () => {
  it('flags tests placed under src/', () => {
    const hits = findPackageHygieneViolations('packages/group/pkg/src/__tests__/foo.ts', 'export {}\n')
    expect(hits.map(h => h.rule)).toEqual(['no-src-tests'])
    const specHits = findPackageHygieneViolations('packages/group/pkg/src/foo.spec.ts', 'export {}\n')
    expect(specHits.map(h => h.rule)).toEqual(['no-src-tests'])
  })

  it('requires a -- reason on v8 ignore directives while allowing stop and reasoned directives', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/src/a.ts',
      [
        '/* v8 ignore next */',
        '/* v8 ignore start */',
        '/* v8 ignore stop */',
        '/* v8 ignore next -- defensive branch unreachable under invariant */',
        "const text = '/* v8 ignore next */'",
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['reasoned-v8-ignore', 1],
      ['reasoned-v8-ignore', 2],
    ])
  })

  it('flags silent empty catch blocks while allowing commented catches', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/src/a.ts',
      [
        'try { a() } catch {}',
        'try { b() } catch (err) { /* intentional no-op during teardown */ }',
        'try { c() } catch (_e) {}',
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['no-silent-empty-catch', 1],
      ['no-silent-empty-catch', 3],
    ])
  })

  it('flags global state bypasses while allowing standard reads', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/src/a.ts',
      [
        "export const k = Symbol.for('global-singleton')",
        'globalThis.activeSession = null',
        'window.__MY_STATE__ = 1',
        'const s = globalThis.location.href',
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['no-global-state-bypass', 1],
      ['no-global-state-bypass', 2],
      ['no-global-state-bypass', 3],
    ])
  })

  it('flags ctx.get(...) casts while allowing typed ctx access', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/src/a.ts',
      [
        "const a = ctx.get('connection') as ConnectionHandle",
        "const b = (this.ctx.get('connection')) as ConnectionHandle",
        "const c = ctx.get('clientConnection')",
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['no-ctx-get-cast', 1],
      ['no-ctx-get-cast', 2],
    ])
  })

  it('flags throwing on !res.ok without draining or cancelling the response body', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/src/a.ts',
      [
        'if (!res.ok) throw new Error(String(res.status))',
        'if (res.ok === false) { await res.body?.cancel(); throw new Error(String(res.status)) }',
        'if (!response.ok) { const msg = await response.text(); throw new Error(msg) }',
        'if (!res.ok) { throw new Error("undrained") }',
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['drain-http-error-body', 1],
      ['drain-http-error-body', 4],
    ])
  })

  it('flags cross-package /src/ imports while allowing entrypoint and own-src test imports', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/tests/a.spec.ts',
      [
        "import { x } from '@deepseek-ai/dsh-other/src/internal.ts'",
        "import { y } from '../../other/src/internal.ts'",
        "import { own } from '../src/index.ts'",
        "import { pub } from '@deepseek-ai/dsh-other'",
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['no-cross-package-src-import', 1],
      ['no-cross-package-src-import', 2],
    ])
  })

  it('flags global process unhandledRejection/uncaughtException listeners in test specs', () => {
    const hits = findPackageHygieneViolations(
      'packages/group/pkg/tests/a.spec.ts',
      [
        "process.on('unhandledRejection', spy)",
        "process.prependListener('uncaughtException', spy)",
        "process.on('SIGTERM', () => {})",
      ].join('\n'),
    )
    expect(hits.map(h => [h.rule, h.line])).toEqual([
      ['no-test-global-process-listener', 1],
      ['no-test-global-process-listener', 2],
    ])
  })

  it('ratchets baseline strictly across temporary repositories', () => {
    const root = fixture()
    expect(verifyPackageHygiene(root)).toBe(0)

    write(root, 'packages/group/pkg/src/bad.ts', 'try {} catch {}\n')
    const initial = countPackageHygieneViolations(scanPackageHygiene(root))
    write(root, 'scripts/package-hygiene.baseline.json', `${JSON.stringify(initial, null, 2)}\n`)
    expect(verifyPackageHygiene(root)).toBe(1)

    write(root, 'packages/group/pkg/src/bad.ts', 'try {} catch { /* documented */ }\n')
    expect(() => verifyPackageHygiene(root)).toThrow(/stale/)
    expect(verifyPackageHygiene(root, true)).toBe(0)
    expect(JSON.parse(readFileSync(join(root, 'scripts/package-hygiene.baseline.json'), 'utf8'))).toEqual({})
  })
})
