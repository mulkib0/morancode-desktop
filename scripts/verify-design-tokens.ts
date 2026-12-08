/**
 * Reject forbidden pastel status/category tokens and hex literals listed in DESIGN.md
 * while ratcheting existing occurrences in `scripts/design-tokens.baseline.json`.
 * @module scripts/verify-design-tokens
 */

import { createHash } from 'node:crypto'
import { globSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const baselinePath = 'scripts/design-tokens.baseline.json'

const SCAN_GLOBS = [
  'packages/moran/**/*.{css,ts,tsx,html}',
  'packages/client/**/*.{css,ts,tsx,html}',
  'apps/desktop/renderer/**/*.{css,ts,tsx,html}',
] as const

const EXCLUDE_GLOBS = [
  '**/node_modules/**',
  '**/lib/**',
  '**/dist/**',
  '**/tests/**',
  '**/.dsh-build/**',
  'packages/client/ui-theme/src/styles/**',
] as const

/** Forbidden custom property names from DESIGN.md (`--dsw-*` theme-owned aliases and `--moran-logo-tile` excluded). */
const FORBIDDEN_TOKEN_RE = /--(?!dsw-)(?:[a-z0-9-]+-)?(?:ok-bg|warn-bg|err-bg|tile|d[1-4]-bg|math-bg|bio-bg|kor-bg)\b/gu

/** Forbidden pastel hex literals from DESIGN.md (light & dark pairs). */
const FORBIDDEN_HEX_CODES = [
  'edf7f1', '2e3f3d', 'fbf3df', '403d35',
  'fbeeed', '46302f', 'f6f1f2', '453840',
  'e6eef7', '24324a', 'ddf3de', '25382a',
  'dcf2ef', '213a39', 'f3e6f1', '3c2a3b',
] as const

const FORBIDDEN_HEX_RE = new RegExp(`#(?:${FORBIDDEN_HEX_CODES.join('|')})\\b`, 'giu')

/** Existing violation counts keyed by repository-relative file and rule/line fingerprint. */
export type DesignTokenBaseline = Record<string, Record<string, number>>

/** One forbidden design token or hex literal occurrence. */
export interface DesignTokenViolation {
  /** Repository-relative path with forward slashes. */
  file: string
  /** One-based source line. */
  line: number
  /** Matched token or hex literal. */
  token: string
  /** Rule identifier. */
  rule: 'forbidden-token' | 'forbidden-hex'
  /** Stable SHA-256 fingerprint of rule + normalized line content. */
  fingerprint: string
}

function fingerprintLine(rule: string, normalizedLine: string): string {
  return createHash('sha256').update(`${rule}:${normalizedLine}`).digest('hex')
}

function stripCommentsAndAllowedLogoTile(text: string): string[] {
  let inBlockComment = false
  const out: string[] = []
  for (const rawLine of text.split(/\r?\n/u)) {
    let line = ''
    let i = 0
    while (i < rawLine.length) {
      if (inBlockComment) {
        const close = rawLine.indexOf('*/', i)
        if (close === -1) {
          i = rawLine.length
          break
        }
        inBlockComment = false
        i = close + 2
        continue
      }
      if (rawLine[i] === '/' && rawLine[i + 1] === '*') {
        inBlockComment = true
        i += 2
        continue
      }
      if (rawLine[i] === '/' && rawLine[i + 1] === '/') {
        break
      }
      line += rawLine.charAt(i)
      i += 1
    }
    const sanitized = line
      .replace(/--moran-logo-tile\s*:\s*#f6f1f2\b/giu, '')
      .replace(/--moran-logo-tile\b/gu, '')
      .replace(/\blogoTile\s*:\s*['"]#f6f1f2['"]/giu, '')
    out.push(sanitized)
  }
  return out
}

/**
 * Scan one source or stylesheet string for DESIGN.md forbidden tokens and hex literals.
 * @param file - repository-relative path.
 * @param text - file contents.
 * @returns violations in source order.
 */
export function findDesignTokenViolations(file: string, text: string): DesignTokenViolation[] {
  const normalizedFile = file.replaceAll('\\', '/')
  const lines = stripCommentsAndAllowedLogoTile(text)
  const violations: DesignTokenViolation[] = []
  for (const [index, line] of lines.entries()) {
    const normalized = line.trim().replace(/\s+/gu, ' ')
    if (normalized === '') continue
    for (const match of line.matchAll(FORBIDDEN_TOKEN_RE)) {
      violations.push({
        file: normalizedFile,
        line: index + 1,
        token: match[0],
        rule: 'forbidden-token',
        fingerprint: fingerprintLine('forbidden-token', normalized),
      })
    }
    for (const match of line.matchAll(FORBIDDEN_HEX_RE)) {
      violations.push({
        file: normalizedFile,
        line: index + 1,
        token: match[0].toLowerCase(),
        rule: 'forbidden-hex',
        fingerprint: fingerprintLine('forbidden-hex', normalized),
      })
    }
  }
  return violations
}

/**
 * Scan all eligible UI stylesheets, components, and renderer HTML under a repository root.
 * @param repoRoot - repository root to scan.
 * @returns all discovered DESIGN.md token and color violations.
 * @throws when file discovery fails to find any client or moran source files.
 */
export function scanDesignTokens(repoRoot: string): DesignTokenViolation[] {
  const files = [...new Set(
    SCAN_GLOBS.flatMap(pattern => globSync(pattern, { cwd: repoRoot, exclude: [...EXCLUDE_GLOBS] })),
  )].map(file => file.replaceAll('\\', '/')).sort()
  if (!files.some(file => file.startsWith('packages/client/')) || !files.some(file => file.startsWith('packages/moran/'))) {
    throw new Error('verify-design-tokens: source discovery omitted packages/client/ or packages/moran/')
  }
  const present = files.filter((file) => {
    const stat = lstatSync(resolve(repoRoot, file), { throwIfNoEntry: false })
    return stat?.isFile() === true
  })
  return present.flatMap(file => findDesignTokenViolations(file, readFileSync(resolve(repoRoot, file), 'utf8')))
}

/**
 * Aggregate violations into a deterministic baseline map.
 * @param violations - scanned violations.
 * @returns sorted map of file -> fingerprint -> count.
 */
export function countDesignTokenViolations(violations: readonly DesignTokenViolation[]): DesignTokenBaseline {
  const counts: DesignTokenBaseline = {}
  for (const { file, fingerprint } of violations) {
    const entry = counts[file] ??= {}
    entry[fingerprint] = (entry[fingerprint] ?? 0) + 1
  }
  return Object.fromEntries(
    Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, map]) => [file, Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))]),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readBaseline(repoRoot: string): DesignTokenBaseline {
  const parsed: unknown = JSON.parse(readFileSync(resolve(repoRoot, baselinePath), 'utf8'))
  if (!isRecord(parsed)) throw new Error('verify-design-tokens: baseline must be a JSON object')
  const baseline: DesignTokenBaseline = {}
  for (const [file, counts] of Object.entries(parsed)) {
    if (!isRecord(counts) || Object.keys(counts).length === 0) {
      throw new Error(`verify-design-tokens: invalid baseline entry for ${file}`)
    }
    const entry: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`verify-design-tokens: invalid baseline count for ${file}:${fingerprint}`)
      }
      entry[fingerprint] = count
    }
    baseline[file] = entry
  }
  return baseline
}

/**
 * Enforce DESIGN.md token/color restrictions against the ratchet baseline.
 * @param repoRoot - repository root.
 * @param write - overwrite the baseline file with the current counts when true.
 * @returns total remaining baseline violations.
 * @throws on any unbaselined violation or stale baseline entry.
 */
export function verifyDesignTokens(repoRoot: string, write = false): number {
  const violations = scanDesignTokens(repoRoot)
  const current = countDesignTokenViolations(violations)
  if (write) {
    writeFileSync(resolve(repoRoot, baselinePath), `${JSON.stringify(current, null, 2)}\n`)
    return violations.length
  }
  const baseline = readBaseline(repoRoot)
  const remaining = structuredClone(baseline)
  const added: DesignTokenViolation[] = []
  for (const violation of violations) {
    const fileMap = remaining[violation.file]
    const allowance = fileMap?.[violation.fingerprint] ?? 0
    if (fileMap !== undefined && allowance > 0) fileMap[violation.fingerprint] = allowance - 1
    else added.push(violation)
  }
  if (added.length > 0) {
    throw new Error(
      'verify-design-tokens: forbidden DESIGN.md pastel tokens or hex literals detected. '
      + 'Use solid semantic status/domain fills with --on-primary (weight 500) or dashed --line2 borders.\n'
      + added.map(v => `  ${v.file}:${String(v.line)} [${v.rule}] ${v.token}`).join('\n'),
    )
  }
  const stale: string[] = []
  for (const [file, fileMap] of Object.entries(remaining)) {
    for (const [fp, left] of Object.entries(fileMap)) {
      if (left > 0) stale.push(`  ${file} (${fp}): ${String(left)} stale`)
    }
  }
  if (stale.length > 0) {
    throw new Error(
      'verify-design-tokens: baseline contains retired violations; run `pnpm run verify-design-tokens -- --write`.\n'
      + stale.join('\n'),
    )
  }
  return violations.length
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  const write = process.argv.includes('--write')
  const count = verifyDesignTokens(root, write)
  console.log(`verify-design-tokens: ok (${String(count)} legacy baseline violation(s) tracked).`)
}
