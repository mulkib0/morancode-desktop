/**
 * Enforce client component, reactivity, store, and `/client` entrypoint rules from
 * `packages/client/AGENTS.md` and `docs/defensive-patterns/client-components.md`
 * using TypeScript AST analysis and a strict ratchet baseline.
 * @module scripts/verify-client-architecture
 */

import { createHash } from 'node:crypto'
import { globSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const baselinePath = 'scripts/client-architecture.baseline.json'

const SCAN_GLOBS = [
  'packages/client/*/src/client/**/*.{ts,tsx}',
  'packages/moran/*/src/client/**/*.{ts,tsx}',
] as const

const EXCLUDE_GLOBS = [
  '**/node_modules/**',
  '**/lib/**',
  '**/tests/**',
] as const

const RENDERER_PREFIX = 'packages/client/ui-renderer/'
const ALLOWED_FUNCTION_PLUGIN_EXPORTS = new Set(['apply', 'inject', 'Config', 'name'])

/** Existing violation counts keyed by repository-relative file and syntax fingerprint. */
export type ClientArchBaseline = Record<string, Record<string, number>>

/** Rule identifiers enforced by this verifier. */
export type ClientArchRule =
  | 'no-react-context'
  | 'no-use-sync-external-store'
  | 'no-module-store-handle'
  | 'no-ctx-in-tsx'
  | 'client-entry-exports'

/** One client architecture violation. */
export interface ClientArchViolation {
  /** Repository-relative path with forward slashes. */
  file: string
  /** One-based source line. */
  line: number
  /** Violated rule identifier. */
  rule: ClientArchRule
  /** Short diagnostic detail naming the offending symbol or export. */
  detail: string
  /** SHA-256 of rule + syntax tokens (whitespace/comment insensitive). */
  fingerprint: string
}

function syntaxFingerprint(rule: ClientArchRule, node: ts.Node, source: ts.SourceFile): string {
  const tokens: string[] = [rule]
  const visit = (child: ts.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) tokens.push(child.getText(source))
    else child.getChildren(source).forEach(visit)
  }
  visit(node)
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex')
}

function detailFingerprint(rule: ClientArchRule, detail: string): string {
  return createHash('sha256').update(`${rule}:${detail}`).digest('hex')
}

function isModuleScopeStatement(node: ts.Node): boolean {
  let cur: ts.Node = node.parent
  while (!ts.isSourceFile(cur)) {
    if (ts.isFunctionLike(cur) || ts.isClassDeclaration(cur) || ts.isClassExpression(cur)) return false
    cur = cur.parent
  }
  return true
}

function isStoreCallExpression(expr: ts.Expression): string | undefined {
  const unwrapped = ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isTypeAssertionExpression(expr)
    ? expr.expression
    : expr
  if (!ts.isCallExpression(unwrapped)) return undefined
  const callee = unwrapped.expression
  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? callee.name.text
      : undefined
  if (name === undefined) return undefined
  if (name === 'createSnapshotStore' || name === 'defineStore' || /^create[A-Z]\w*Store$/u.test(name)) {
    return name
  }
  return undefined
}

function isContextTypeNode(typeNode: ts.TypeNode | undefined): boolean {
  if (typeNode === undefined) return false
  if (ts.isParenthesizedTypeNode(typeNode)) return isContextTypeNode(typeNode.type)
  if (ts.isUnionTypeNode(typeNode) || ts.isIntersectionTypeNode(typeNode)) {
    return typeNode.types.some(isContextTypeNode)
  }
  if (ts.isTypeLiteralNode(typeNode)) {
    return typeNode.members.some(member => ts.isPropertySignature(member) && isContextTypeNode(member.type))
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    const name = ts.isIdentifier(typeNode.typeName)
      ? typeNode.typeName.text
      : ts.isQualifiedName(typeNode.typeName)
        ? typeNode.typeName.right.text
        : ''
    return name === 'Context' || name === 'ClientContext'
  }
  return false
}

function hasJsxReturn(node: ts.Node): boolean {
  let found = false
  const visit = (child: ts.Node): void => {
    if (found) return
    if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child) || ts.isJsxFragment(child)) {
      found = true
      return
    }
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

function enclosingFunctionName(fn: ts.FunctionLikeDeclarationBase): string | undefined {
  if (ts.isFunctionDeclaration(fn) || ts.isMethodDeclaration(fn)) {
    return fn.name !== undefined && ts.isIdentifier(fn.name) ? fn.name.text : undefined
  }
  const parent = fn.parent
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text
  if (ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) return parent.name.text
  return undefined
}

function isPluginRegistrationHelper(name: string | undefined): boolean {
  if (name === undefined) return false
  return name === 'apply' || /^register[A-Z]/u.test(name)
}

function checkReactContextAndStores(
  file: string,
  source: ts.SourceFile,
  isRenderer: boolean,
  violations: ClientArchViolation[],
): void {
  const push = (rule: ClientArchRule, node: ts.Node, detail: string): void => {
    violations.push({
      file,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      rule,
      detail,
      fingerprint: syntaxFingerprint(rule, node, source),
    })
  }

  const visit = (node: ts.Node): void => {
    // 1 & 2. React context and useSyncExternalStore outside ui-renderer.
    if (!isRenderer) {
      if (ts.isImportDeclaration(node) && node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword) {
        const spec = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : ''
        if (spec === 'react' && node.importClause?.namedBindings !== undefined
          && ts.isNamedImports(node.importClause.namedBindings)) {
          for (const el of node.importClause.namedBindings.elements) {
            if (el.isTypeOnly) continue
            const orig = (el.propertyName ?? el.name).text
            if (orig === 'createContext' || orig === 'useContext') {
              push('no-react-context', el, orig)
            } else if (orig === 'useSyncExternalStore') {
              push('no-use-sync-external-store', el, orig)
            }
          }
        }
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression
        const name = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? callee.name.text
            : undefined
        if (name === 'createContext' || name === 'useContext') {
          push('no-react-context', node, name)
        } else if (name === 'useSyncExternalStore') {
          push('no-use-sync-external-store', node, name)
        }
      }
    }

    // 3. Module-level store handle (de-facto singleton).
    if (ts.isVariableDeclaration(node) && node.initializer !== undefined && isModuleScopeStatement(node)) {
      const storeCall = isStoreCallExpression(node.initializer)
      if (storeCall !== undefined) {
        const varName = ts.isIdentifier(node.name) ? node.name.text : '<destructured>'
        push('no-module-store-handle', node, `${varName} = ${storeCall}(...)`)
      }
    }

    // 4. Presentation components / hooks in .tsx must not receive Cordis Context.
    if (!isRenderer && file.endsWith('.tsx')
      && (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node))) {
      const fnName = enclosingFunctionName(node)
      const looksLikeComponentOrHook = (fnName !== undefined && (/^[A-Z]/u.test(fnName) || /^use[A-Z]/u.test(fnName)))
        || hasJsxReturn(node)
      if (looksLikeComponentOrHook && !isPluginRegistrationHelper(fnName)) {
        for (const param of node.parameters) {
          if (isContextTypeNode(param.type)) {
            push('no-ctx-in-tsx', param, `Context parameter in ${fnName ?? '<component>'}`)
          }
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(source)
}

function hasModifier(node: ts.HasModifiers, kind: ts.SyntaxKind): boolean {
  return ts.getModifiers(node)?.some(m => m.kind === kind) === true
}

function checkClientEntryExports(file: string, source: ts.SourceFile, violations: ClientArchViolation[]): void {
  const isEntry = /^packages\/(?:client|moran)\/[^/]+\/src\/client\/index\.ts$/u.test(file)
  if (!isEntry) return

  const pushExport = (node: ts.Node, exportName: string): void => {
    violations.push({
      file,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      rule: 'client-entry-exports',
      detail: exportName,
      fingerprint: detailFingerprint('client-entry-exports', exportName),
    })
  }

  // Determine whether this entrypoint is a function plugin (`apply`) or default-exported service class.
  let hasApply = false
  let hasDefault = false
  const topExports: Array<{ name: string; node: ts.Node; allowedByKind: boolean }> = []

  for (const stmt of source.statements) {
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      hasDefault = true
      const isClassExpr = ts.isClassExpression(stmt.expression)
      topExports.push({ name: 'default', node: stmt, allowedByKind: isClassExpr || ts.isIdentifier(stmt.expression) })
      continue
    }
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly) continue
      if (stmt.exportClause === undefined) {
        topExports.push({ name: '*', node: stmt, allowedByKind: false })
        continue
      }
      if (ts.isNamespaceExport(stmt.exportClause)) {
        topExports.push({ name: `* as ${stmt.exportClause.name.text}`, node: stmt, allowedByKind: false })
        continue
      }
      for (const spec of stmt.exportClause.elements) {
        if (spec.isTypeOnly) continue
        const name = spec.name.text
        if (name === 'apply') hasApply = true
        if (name === 'default') hasDefault = true
        const allowed = /^create[A-Z]\w*Store$/u.test(name) || ALLOWED_FUNCTION_PLUGIN_EXPORTS.has(name)
        topExports.push({ name, node: spec, allowedByKind: allowed })
      }
      continue
    }
    if (!ts.canHaveModifiers(stmt) || !hasModifier(stmt, ts.SyntaxKind.ExportKeyword)) continue
    if (ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)) continue
    const isDefaultDecl = hasModifier(stmt, ts.SyntaxKind.DefaultKeyword)
    if (isDefaultDecl) hasDefault = true

    if (ts.isFunctionDeclaration(stmt) && stmt.name !== undefined) {
      const name = isDefaultDecl ? 'default' : stmt.name.text
      if (name === 'apply') hasApply = true
      const allowed = ALLOWED_FUNCTION_PLUGIN_EXPORTS.has(name) || /^create[A-Z]\w*Store$/u.test(name)
      topExports.push({ name, node: stmt, allowedByKind: allowed })
    } else if (ts.isClassDeclaration(stmt)) {
      const name = isDefaultDecl ? 'default' : (stmt.name?.text ?? '<anonymous class>')
      topExports.push({ name, node: stmt, allowedByKind: true })
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue
        const name = decl.name.text
        if (name === 'apply') hasApply = true
        const allowed = ALLOWED_FUNCTION_PLUGIN_EXPORTS.has(name) || /^create[A-Z]\w*Store$/u.test(name)
        topExports.push({ name, node: decl, allowedByKind: allowed })
      }
    }
  }

  // Only validate plugin entries (entries exporting `apply` or a default export).
  if (!hasApply && !hasDefault) return

  for (const exp of topExports) {
    if (hasApply && exp.name === 'default') {
      pushExport(exp.node, 'default alongside apply')
      continue
    }
    if (hasDefault && !hasApply && exp.name === 'default') continue
    if (!exp.allowedByKind) {
      pushExport(exp.node, exp.name)
    }
  }
}

/**
 * Inspect one client TypeScript/TSX file for client architecture violations.
 * @param file - repository-relative path with forward slashes.
 * @param text - source contents.
 * @returns violations in AST order.
 */
export function findClientArchitectureViolations(file: string, text: string): ClientArchViolation[] {
  const normalized = file.replaceAll('\\', '/')
  const isRenderer = normalized.startsWith(RENDERER_PREFIX)
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const violations: ClientArchViolation[] = []
  checkReactContextAndStores(normalized, source, isRenderer, violations)
  checkClientEntryExports(normalized, source, violations)
  return violations
}

/**
 * Scan all `packages/client` and `packages/moran` client source files under `repoRoot`.
 * @param repoRoot - repository root.
 * @returns all discovered client architecture violations.
 * @throws when file discovery fails to find client and moran source files.
 */
export function scanClientArchitecture(repoRoot: string): ClientArchViolation[] {
  const files = [...new Set(
    SCAN_GLOBS.flatMap(pattern => globSync(pattern, { cwd: repoRoot, exclude: [...EXCLUDE_GLOBS] })),
  )].map(file => file.replaceAll('\\', '/')).sort()
  if (!files.some(file => file.startsWith('packages/client/')) || !files.some(file => file.startsWith('packages/moran/'))) {
    throw new Error('verify-client-architecture: source discovery omitted packages/client/ or packages/moran/')
  }
  const present = files.filter((file) => {
    const stat = lstatSync(resolve(repoRoot, file), { throwIfNoEntry: false })
    return stat?.isFile() === true
  })
  return present.flatMap(file => findClientArchitectureViolations(file, readFileSync(resolve(repoRoot, file), 'utf8')))
}

/**
 * Count violations per file and fingerprint in deterministic order.
 * @param violations - scanned violations.
 * @returns sorted baseline map.
 */
export function countClientArchitectureViolations(violations: readonly ClientArchViolation[]): ClientArchBaseline {
  const counts: ClientArchBaseline = {}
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

function readBaseline(repoRoot: string): ClientArchBaseline {
  const parsed: unknown = JSON.parse(readFileSync(resolve(repoRoot, baselinePath), 'utf8'))
  if (!isRecord(parsed)) throw new Error('verify-client-architecture: baseline must be a JSON object')
  const baseline: ClientArchBaseline = {}
  for (const [file, counts] of Object.entries(parsed)) {
    if (!isRecord(counts) || Object.keys(counts).length === 0) {
      throw new Error(`verify-client-architecture: invalid baseline entry for ${file}`)
    }
    const entry: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`verify-client-architecture: invalid baseline count for ${file}:${fingerprint}`)
      }
      entry[fingerprint] = count
    }
    baseline[file] = entry
  }
  return baseline
}

/**
 * Enforce client architecture rules against the ratchet baseline.
 * @param repoRoot - repository root.
 * @param write - overwrite baseline file with current counts when true.
 * @returns total remaining baseline violations.
 * @throws on any unbaselined violation or stale baseline entry.
 */
export function verifyClientArchitecture(repoRoot: string, write = false): number {
  const violations = scanClientArchitecture(repoRoot)
  const current = countClientArchitectureViolations(violations)
  if (write) {
    writeFileSync(resolve(repoRoot, baselinePath), `${JSON.stringify(current, null, 2)}\n`)
    return violations.length
  }
  const baseline = readBaseline(repoRoot)
  const remaining = structuredClone(baseline)
  const added: ClientArchViolation[] = []
  for (const violation of violations) {
    const fileMap = remaining[violation.file]
    const allowance = fileMap?.[violation.fingerprint] ?? 0
    if (fileMap !== undefined && allowance > 0) fileMap[violation.fingerprint] = allowance - 1
    else added.push(violation)
  }
  if (added.length > 0) {
    throw new Error(
      'verify-client-architecture: new client architecture violations detected:\n'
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
      'verify-client-architecture: baseline contains retired violations; run `pnpm run verify-client-architecture -- --write`.\n'
      + stale.join('\n'),
    )
  }
  return violations.length
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  const write = process.argv.includes('--write')
  const count = verifyClientArchitecture(root, write)
  console.log(`verify-client-architecture: ok (${String(count)} legacy baseline violation(s) tracked).`)
}
