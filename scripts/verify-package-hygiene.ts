/**
 * Enforce package-level hygiene rules previously stated only in prose
 * (`AGENTS.md`, `packages/AGENTS.md`, `packages/client/AGENTS.md`):
 * 1. `no-src-tests`: tests live under `tests/`, never `src/__tests__/` or `src/*.spec.*`.
 * 2. `reasoned-v8-ignore`: `v8 ignore` directives (excluding `stop`) require `-- <reason>`.
 * 3. `no-silent-empty-catch`: empty `catch` blocks require an explanatory comment.
 * 4. `no-global-state-bypass`: forbid new `Symbol.for(...)`, `globalThis.* = ...`, or `window.__* = ...` bypasses.
 * @module scripts/verify-package-hygiene
 */

import { createHash } from 'node:crypto'
import { globSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const baselinePath = 'scripts/package-hygiene.baseline.json'

const SOURCE_GLOB = 'packages/*/*/src/**/*.{ts,tsx,mts,cts}'
const TEST_GLOB = 'packages/*/*/tests/**/*.{ts,tsx,mts,cts}'
const EXCLUDE_GLOBS = ['**/node_modules/**', '**/lib/**', '**/dist/**'] as const

const CTX_RECEIVER_NAMES = new Set(['ctx', 'context', 'scope', 'root'])
const DRAIN_RESPONSE_MEMBERS = new Set(['body', 'text', 'json', 'arrayBuffer', 'bytes', 'blob'])
const PROCESS_LISTENER_METHODS = new Set(['on', 'addListener', 'prependListener'])
const GLOBAL_FAILURE_EVENTS = new Set(['unhandledRejection', 'uncaughtException'])

/** Existing violation counts keyed by repository-relative file and rule/syntax fingerprint. */
export type PackageHygieneBaseline = Record<string, Record<string, number>>

/** Rule identifiers enforced by `verify-package-hygiene`. */
export type PackageHygieneRule =
  | 'no-src-tests'
  | 'reasoned-v8-ignore'
  | 'no-silent-empty-catch'
  | 'no-global-state-bypass'
  | 'no-ctx-get-cast'
  | 'no-cross-package-src-import'
  | 'no-test-global-process-listener'
  | 'drain-http-error-body'

/** One package hygiene violation. */
export interface PackageHygieneViolation {
  /** Repository-relative path with forward slashes. */
  file: string
  /** One-based source line. */
  line: number
  /** Violated rule identifier. */
  rule: PackageHygieneRule
  /** Concise diagnostic description. */
  detail: string
  /** Stable SHA-256 fingerprint for ratchet baselining. */
  fingerprint: string
}

function hashFingerprint(rule: PackageHygieneRule, text: string): string {
  return createHash('sha256').update(`${rule}:${text.trim().replace(/\s+/gu, ' ')}`).digest('hex')
}

function isSrcTestPath(file: string): boolean {
  return /\/src\/(?:.*\/)?__tests__\//u.test(file)
    || /\/src\/.*\.(?:spec|test)\.[cm]?[jt]sx?$/u.test(file)
}

function isGlobalRoot(expr: ts.Expression): boolean {
  const unwrapped = ts.isParenthesizedExpression(expr)
    ? expr.expression
    : ts.isAsExpression(expr) || ts.isTypeAssertionExpression(expr)
      ? expr.expression
      : expr
  return ts.isIdentifier(unwrapped) && (unwrapped.text === 'globalThis' || unwrapped.text === 'window')
}

function isWindowDunderAccess(expr: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(expr)) {
    return isGlobalRoot(expr.expression)
      && (expr.expression.getText().trim() === 'globalThis' || expr.name.text.startsWith('__'))
  }
  if (ts.isElementAccessExpression(expr)) {
    return isGlobalRoot(expr.expression)
  }
  return false
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment
}

function hasCommentBetween(text: string, start: number, end: number): boolean {
  const slice = text.slice(start, end)
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, slice)
  let token = scanner.scan()
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      return true
    }
    token = scanner.scan()
  }
  return false
}

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr
  while (ts.isParenthesizedExpression(current)) current = current.expression
  return current
}

function isCtxReceiver(expr: ts.Expression): boolean {
  const unwrapped = unwrapParens(expr)
  if (ts.isIdentifier(unwrapped)) return CTX_RECEIVER_NAMES.has(unwrapped.text)
  if (ts.isPropertyAccessExpression(unwrapped)
    && unwrapped.expression.kind === ts.SyntaxKind.ThisKeyword) {
    return unwrapped.name.text === 'ctx' || unwrapped.name.text === 'context'
  }
  return false
}

function extractNotOkResponseIdent(cond: ts.Expression): string | undefined {
  const unwrapped = unwrapParens(cond)
  if (ts.isPrefixUnaryExpression(unwrapped) && unwrapped.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = unwrapParens(unwrapped.operand)
    if (ts.isPropertyAccessExpression(inner) && inner.name.text === 'ok' && ts.isIdentifier(inner.expression)) {
      return inner.expression.text
    }
    return undefined
  }
  if (ts.isBinaryExpression(unwrapped)
    && (unwrapped.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
      || unwrapped.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken)) {
    const checkPair = (propSide: ts.Expression, literalSide: ts.Expression): string | undefined => {
      const prop = unwrapParens(propSide)
      const lit = unwrapParens(literalSide)
      if (lit.kind === ts.SyntaxKind.FalseKeyword
        && ts.isPropertyAccessExpression(prop)
        && prop.name.text === 'ok'
        && ts.isIdentifier(prop.expression)) {
        return prop.expression.text
      }
      return undefined
    }
    return checkPair(unwrapped.left, unwrapped.right) ?? checkPair(unwrapped.right, unwrapped.left)
  }
  return undefined
}

function inspectHttpErrorBranch(stmt: ts.Statement, identName: string): { hasThrow: boolean; hasDrain: boolean } {
  let hasThrow = false
  let hasDrain = false
  const walk = (node: ts.Node): void => {
    if (node !== stmt && (ts.isFunctionLike(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node))) {
      return
    }
    if (ts.isThrowStatement(node)) hasThrow = true
    if (ts.isPropertyAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && node.expression.text === identName
      && DRAIN_RESPONSE_MEMBERS.has(node.name.text)) {
      hasDrain = true
    }
    ts.forEachChild(node, walk)
  }
  walk(stmt)
  return { hasThrow, hasDrain }
}

/**
 * Inspect one package source or test file for hygiene violations.
 * @param file - repository-relative path with forward slashes.
 * @param text - source contents.
 * @returns violations discovered in path, comments, and AST.
 */
export function findPackageHygieneViolations(file: string, text: string): PackageHygieneViolation[] {
  const normalized = file.replaceAll('\\', '/')
  const isSrcFile = /\/src\//u.test(normalized)
  const isTestDir = /\/tests\//u.test(normalized)
  const isTestSpecFile = /\/tests\/.*\.(?:spec|test)\.[cm]?[jt]sx?$/u.test(normalized)
  const violations: PackageHygieneViolation[] = []

  // 1. No test files under src/.
  if (isSrcTestPath(normalized)) {
    violations.push({
      file: normalized,
      line: 1,
      rule: 'no-src-tests',
      detail: 'tests must live under package tests/, not src/',
      fingerprint: hashFingerprint('no-src-tests', normalized),
    })
  }

  // 2. Reasoned v8 ignore comments (source files only, avoiding string/regex false positives).
  const scriptKind = normalized.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true, scriptKind)
  if (isSrcFile) {
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text)
    let tok = scanner.scan()
    while (tok !== ts.SyntaxKind.EndOfFileToken) {
      if (tok === ts.SyntaxKind.SingleLineCommentTrivia || tok === ts.SyntaxKind.MultiLineCommentTrivia) {
        const raw = scanner.getTokenText()
        const body = raw.startsWith('//')
          ? raw.slice(2).trim()
          : raw.slice(2, raw.endsWith('*/') ? -2 : undefined).trim()
        const match = /^v8\s+ignore\s+(next|start|if|else|file)\b(.*)$/iu.exec(body)
        if (match !== null) {
          const afterDirective = match[2] ?? ''
          const dashIdx = afterDirective.indexOf('--')
          const reason = dashIdx >= 0 ? afterDirective.slice(dashIdx + 2).trim() : ''
          if (reason === '') {
            const line = source.getLineAndCharacterOfPosition(scanner.getTokenStart()).line + 1
            violations.push({
              file: normalized,
              line,
              rule: 'reasoned-v8-ignore',
              detail: raw,
              fingerprint: hashFingerprint('reasoned-v8-ignore', raw),
            })
          }
        }
      }
      tok = scanner.scan()
    }
  }

  // 3..8. AST checks scoped by source vs test path.
  const visit = (node: ts.Node): void => {
    if (isSrcFile && ts.isCatchClause(node) && node.block.statements.length === 0) {
      const openPos = node.block.getStart(source) + 1
      const closePos = node.block.getEnd() - 1
      if (!hasCommentBetween(text, openPos, closePos)) {
        violations.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          rule: 'no-silent-empty-catch',
          detail: 'empty catch block requires an inline comment explaining why',
          fingerprint: hashFingerprint('no-silent-empty-catch', node.getText(source)),
        })
      }
    }

    if (isSrcFile && ts.isCallExpression(node)) {
      const callee = node.expression
      if (ts.isPropertyAccessExpression(callee)
        && ts.isIdentifier(callee.expression)
        && callee.expression.text === 'Symbol'
        && callee.name.text === 'for') {
        violations.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          rule: 'no-global-state-bypass',
          detail: node.getText(source),
          fingerprint: hashFingerprint('no-global-state-bypass', node.getText(source)),
        })
      }
      if (ts.isPropertyAccessExpression(callee)
        && ((ts.isIdentifier(callee.expression) && callee.expression.text === 'Reflect' && callee.name.text === 'set')
          || (ts.isIdentifier(callee.expression) && callee.expression.text === 'Object'
            && callee.name.text === 'defineProperty'))
        && node.arguments.length >= 1
        && node.arguments[0] !== undefined
        && isGlobalRoot(node.arguments[0])) {
        violations.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          rule: 'no-global-state-bypass',
          detail: node.getText(source),
          fingerprint: hashFingerprint('no-global-state-bypass', node.getText(source)),
        })
      }
    }

    if (isSrcFile
      && ts.isBinaryExpression(node)
      && isAssignmentOperator(node.operatorToken.kind)
      && isWindowDunderAccess(node.left)) {
      violations.push({
        file: normalized,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        rule: 'no-global-state-bypass',
        detail: node.left.getText(source),
        fingerprint: hashFingerprint('no-global-state-bypass', node.getText(source)),
      })
    }

    if (isSrcFile && (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node))) {
      const inner = unwrapParens(node.expression)
      if (ts.isCallExpression(inner)
        && ts.isPropertyAccessExpression(inner.expression)
        && inner.expression.name.text === 'get'
        && isCtxReceiver(inner.expression.expression)) {
        violations.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          rule: 'no-ctx-get-cast',
          detail: node.getText(source),
          fingerprint: hashFingerprint('no-ctx-get-cast', node.getText(source)),
        })
      }
    }

    if (isSrcFile && ts.isIfStatement(node)) {
      const identName = extractNotOkResponseIdent(node.expression)
      if (identName !== undefined) {
        const { hasThrow, hasDrain } = inspectHttpErrorBranch(node.thenStatement, identName)
        if (hasThrow && !hasDrain) {
          violations.push({
            file: normalized,
            line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
            rule: 'drain-http-error-body',
            detail: `!${identName}.ok throws without draining or cancelling response body`,
            fingerprint: hashFingerprint('drain-http-error-body', node.getText(source)),
          })
        }
      }
    }

    if ((isSrcFile || isTestDir) && (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))) {
      const spec = node.moduleSpecifier
      if (spec !== undefined && ts.isStringLiteralLike(spec)) {
        const target = spec.text
        if (/^@(?:deepseek-ai|morancode)\/[^/]+\/src\//u.test(target)
          || /^(?:\.\.\/){2,}.*\/src\//u.test(target)) {
          violations.push({
            file: normalized,
            line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
            rule: 'no-cross-package-src-import',
            detail: target,
            fingerprint: hashFingerprint('no-cross-package-src-import', target),
          })
        }
      }
    }

    if (isTestSpecFile
      && ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && ts.isIdentifier(node.expression.expression)
      && node.expression.expression.text === 'process'
      && PROCESS_LISTENER_METHODS.has(node.expression.name.text)
      && node.arguments.length >= 1
      && node.arguments[0] !== undefined
      && ts.isStringLiteralLike(node.arguments[0])
      && GLOBAL_FAILURE_EVENTS.has(node.arguments[0].text)) {
      violations.push({
        file: normalized,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        rule: 'no-test-global-process-listener',
        detail: node.getText(source),
        fingerprint: hashFingerprint('no-test-global-process-listener', node.getText(source)),
      })
    }

    ts.forEachChild(node, visit)
  }

  visit(source)
  return violations
}

/**
 * Scan all package `src/` and `tests/` directories under `repoRoot`.
 * @param repoRoot - repository root.
 * @returns all discovered package hygiene violations.
 * @throws when file discovery fails to find any package sources.
 */
export function scanPackageHygiene(repoRoot: string): PackageHygieneViolation[] {
  const files = [...new Set(
    globSync([SOURCE_GLOB, TEST_GLOB], { cwd: repoRoot, exclude: [...EXCLUDE_GLOBS] })
      .map(file => file.replaceAll('\\', '/')),
  )].sort()
  if (files.length === 0) {
    throw new Error('verify-package-hygiene: source discovery found no package source files')
  }
  const present = files.filter((file) => {
    const stat = lstatSync(resolve(repoRoot, file), { throwIfNoEntry: false })
    return stat?.isFile() === true
  })
  return present.flatMap(file => findPackageHygieneViolations(file, readFileSync(resolve(repoRoot, file), 'utf8')))
}

/**
 * Aggregate violations into a sorted baseline map.
 * @param violations - scanned violations.
 * @returns sorted map of file -> fingerprint -> count.
 */
export function countPackageHygieneViolations(violations: readonly PackageHygieneViolation[]): PackageHygieneBaseline {
  const counts: PackageHygieneBaseline = {}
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

function readBaseline(repoRoot: string): PackageHygieneBaseline {
  const parsed: unknown = JSON.parse(readFileSync(resolve(repoRoot, baselinePath), 'utf8'))
  if (!isRecord(parsed)) throw new Error('verify-package-hygiene: baseline must be a JSON object')
  const baseline: PackageHygieneBaseline = {}
  for (const [file, counts] of Object.entries(parsed)) {
    if (!isRecord(counts) || Object.keys(counts).length === 0) {
      throw new Error(`verify-package-hygiene: invalid baseline entry for ${file}`)
    }
    const entry: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`verify-package-hygiene: invalid baseline count for ${file}:${fingerprint}`)
      }
      entry[fingerprint] = count
    }
    baseline[file] = entry
  }
  return baseline
}

/**
 * Enforce package hygiene rules against the ratchet baseline.
 * @param repoRoot - repository root.
 * @param write - overwrite baseline file with current counts when true.
 * @returns total remaining baseline violations.
 * @throws on any unbaselined violation or stale baseline entry.
 */
export function verifyPackageHygiene(repoRoot: string, write = false): number {
  const violations = scanPackageHygiene(repoRoot)
  const current = countPackageHygieneViolations(violations)
  if (write) {
    writeFileSync(resolve(repoRoot, baselinePath), `${JSON.stringify(current, null, 2)}\n`)
    return violations.length
  }
  const baseline = readBaseline(repoRoot)
  const remaining = structuredClone(baseline)
  const added: PackageHygieneViolation[] = []
  for (const violation of violations) {
    const fileMap = remaining[violation.file]
    const allowance = fileMap?.[violation.fingerprint] ?? 0
    if (fileMap !== undefined && allowance > 0) fileMap[violation.fingerprint] = allowance - 1
    else added.push(violation)
  }
  if (added.length > 0) {
    throw new Error(
      'verify-package-hygiene: new package hygiene violations detected:\n'
      + added.map(v => `  ${v.file}:${String(v.line)} [${v.rule}] ${v.detail}`).join('\n'),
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
      'verify-package-hygiene: baseline contains retired violations; run `pnpm run verify-package-hygiene -- --write`.\n'
      + stale.join('\n'),
    )
  }
  return violations.length
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  const write = process.argv.includes('--write')
  const count = verifyPackageHygiene(root, write)
  console.log(`verify-package-hygiene: ok (${String(count)} legacy baseline violation(s) tracked).`)
}
