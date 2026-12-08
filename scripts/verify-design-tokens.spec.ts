import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  countDesignTokenViolations,
  findDesignTokenViolations,
  scanDesignTokens,
  verifyDesignTokens,
} from './verify-design-tokens.ts'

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
  const root = mkdtempSync(join(tmpdir(), 'dsh-design-tokens-'))
  roots.push(root)
  write(root, 'packages/client/ui-sample/src/client/Sample.module.css', '.root { color: var(--dsw-alias-label-primary); }\n')
  write(root, 'packages/moran/sample/src/client/Sample.module.css', '.root { background: var(--dsw-alias-bg-base); }\n')
  write(root, 'scripts/design-tokens.baseline.json', '{}\n')
  return root
}

describe('verify-design-tokens', () => {
  it('flags forbidden pastel tokens and hex literals', () => {
    const hits = findDesignTokenViolations(
      'packages/moran/sample/src/client/Badge.module.css',
      [
        '.ok { background: var(--ok-bg); }',
        '.lit { background: var(--lit-tile); }',
        '.hex { background: #edf7f1; }',
        '.d1 { background: #24324a; }',
        '.dsw { background: var(--dsw-alias-card-tile); }',
        '.logo { --moran-logo-tile: #f6f1f2; }',
      ].join('\n'),
    )
    expect(hits.map(h => h.token)).toEqual(['--ok-bg', '--lit-tile', '#edf7f1', '#24324a'])
  })

  it('allows logoTile brand hex and ignores comments', () => {
    const hits = findDesignTokenViolations(
      'packages/moran/desktop-brand/src/boot-mark.ts',
      [
        '// --ok-bg #edf7f1 in comment',
        '/* --tile #fbeeed */',
        "export const PALETTE = { logoTile: '#f6f1f2', accent: '#b7465a' }",
      ].join('\n'),
    )
    expect(hits).toEqual([])
  })

  it('rejects new forbidden token or hex and passes on clean CSS', () => {
    const root = fixture()
    expect(verifyDesignTokens(root)).toBe(0)

    write(root, 'packages/moran/sample/src/client/New.module.css', '.badge { background: #fbf3df; }\n')
    expect(() => verifyDesignTokens(root)).toThrow(/forbidden-hex.*#fbf3df/)

    write(root, 'packages/moran/sample/src/client/New.module.css', '.badge { background: var(--warn-bg); }\n')
    expect(() => verifyDesignTokens(root)).toThrow(/forbidden-token.*--warn-bg/)
  })

  it('ratchets baseline strictly and detects stale allowances', () => {
    const root = fixture()
    write(root, 'packages/moran/sample/src/client/Legacy.module.css', '.badge { background: var(--lit-ok-bg); }\n')
    const initial = countDesignTokenViolations(scanDesignTokens(root))
    write(root, 'scripts/design-tokens.baseline.json', `${JSON.stringify(initial, null, 2)}\n`)
    expect(verifyDesignTokens(root)).toBe(1)

    // Removing the violation must fail until baseline is pruned with --write.
    write(root, 'packages/moran/sample/src/client/Legacy.module.css', '.badge { background: var(--dsw-alias-state-success-primary); }\n')
    expect(() => verifyDesignTokens(root)).toThrow(/stale/)

    expect(verifyDesignTokens(root, true)).toBe(0)
    expect(JSON.parse(readFileSync(join(root, 'scripts/design-tokens.baseline.json'), 'utf8'))).toEqual({})
  })
})
