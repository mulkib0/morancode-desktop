/**
 * 한국어 언어팩 도구가 같이 쓰는 것: 경로, 영어 사전 뽑기, 번역하지 않는 이름공간 목록.
 *
 * 영어 사전은 TypeScript 컴파일러로 `ctx.locale.register(ns, …)` 호출을 찾아 이름공간과
 * `en` 사전이 선언된 모듈을 알아낸 뒤, 그 모듈을 tsx로 불러 실제 값을 읽는다.
 * 스크립트는 `pnpm exec tsx`로 돈다(저장소 루트에서).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

/** 저장소 루트. */
export const ROOT = resolve(import.meta.dirname, '../../../..')
/** 언어팩 패키지 폴더. */
export const PKG = resolve(import.meta.dirname, '..')
/** 언어팩에 실리는 한국어 사전 폴더(이름공간마다 JSON 하나). */
export const DICTS = join(PKG, 'src/client/dicts')
/** 중간 산출물 폴더(뽑은 영어, Neon 원문, 검증 보고). `MORAN_KO_WORK`로 바꾼다. */
export const WORK = resolve(ROOT, process.env.MORAN_KO_WORK ?? '.review/orchestration/desktop-app/work/p2-ko')

/**
 * 사전을 찾는 패키지 폴더. 데스크톱 구성에서 켜지는 클라이언트 쪽과, 교사가 켤 수 있는 실험 번들
 * 가운데 번역한 것(음성 입력, 맞춤 추천, 컴퓨터 제어)의 클라이언트 쪽만 둔다.
 */
export const SCAN_ROOTS = [
  'packages/client',
  'packages/extensions/ui-cordis',
  'packages/session/message-quotes',
  'packages/session-query/session-log-export',
  'packages/experimental/client-ui-action-cards',
  'packages/experimental/client-ui-creation-recommendations',
  'packages/experimental/client-ui-plugin-recommendations',
  'packages/experimental/client-ui-voice-input',
  'packages/experimental/cua',
]

/**
 * 번역하지 않는 이름공간과 까닭. 레이어(`desktop-models/moran.patch.yml`)가 끈 행의 것이다.
 * 패키지 이름으로 적는다(이름공간 이름이 패키지 이름과 다르다).
 */
export const SKIP_PACKAGES: Record<string, string> = {
  'ui-settings-account': '레이어가 끈 행(DeepSeek 계정)',
  'ui-account-notifications': '레이어가 끈 행',
  'ui-brand-official': '레이어가 끈 행(moran-brand가 대신한다)',
  'ui-sidebar': '레이어가 끈 행(moran-shell이 대신한다)',
  'ui-model-selection': '레이어가 끈 행(moran-model-picker가 대신한다)',
  'ui-directory-picker-browse': '웹 시험용 덧씌우기에서만 켜진다(데스크톱은 운영체제 폴더 선택 창)',
}

/** 사전 하나: 키 → 문구. */
export type Dict = Record<string, string>

/** 뽑은 이름공간 하나. */
export interface Extracted {
  ns: string
  pkg: string
  file: string
  dict: Dict
}

/** 정적으로 찾은 `en` 사전의 자리. */
interface DictRef {
  file: string
  exportName: string
  path: string[]
}

function listSourceFiles(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'lib' || entry.name === 'tests') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) listSourceFiles(full, out)
    else if (/\.tsx?$/.test(entry.name) && !/\.(spec|test)\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      if (full.includes('/src/') && readFileSync(full, 'utf8').includes('locale.register(')) out.push(full)
    }
  }
}

/** 등록 파일이 속한 패키지 폴더 이름(`packages/client/ui-chat/...` → `ui-chat`). */
function packageOf(file: string): string {
  const rel = relative(ROOT, file).split('/')
  return rel[0] === 'packages' ? rel[2] : rel[1]
}

/**
 * 모든 클라이언트 이름공간의 영어 사전을 뽑는다.
 * @returns 이름공간 목록과 풀지 못한 등록 호출 목록.
 */
export async function extractEnglish(): Promise<{ namespaces: Extracted[]; unresolved: string[] }> {
  const files: string[] = []
  for (const root of SCAN_ROOTS) listSourceFiles(join(ROOT, root), files)
  const program = ts.createProgram(files, {
    allowImportingTsExtensions: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    skipLibCheck: true,
    types: [],
  })
  const checker = program.getTypeChecker()
  const unresolved: string[] = []
  const found: { ns: string; ref: DictRef; at: string }[] = []

  const aliased = (sym: ts.Symbol): ts.Symbol => (sym.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(sym) : sym

  /** Resolves an object literal holding an `en` property to the English dictionary. */
  const resolveLiteral = (expr: ts.Expression): DictRef | undefined => {
    if (ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isParenthesizedExpression(expr)) {
      return resolveLiteral(expr.expression)
    }
    if (!ts.isObjectLiteralExpression(expr)) return undefined
    const prop = expr.properties.find(p => p.name !== undefined && ts.isIdentifier(p.name) && p.name.text === 'en')
    if (prop === undefined) return undefined
    if (ts.isShorthandPropertyAssignment(prop)) {
      const sym = checker.getShorthandAssignmentValueSymbol(prop)
      return sym ? fromSymbol(sym, []) : undefined
    }
    if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.initializer)) {
      const sym = checker.getSymbolAtLocation(prop.initializer)
      return sym ? fromSymbol(sym, []) : undefined
    }
    return undefined
  }
  /** The second register argument: a locale map literal or an identifier naming one. */
  const resolveDict = (expr: ts.Expression): DictRef | undefined => {
    if (ts.isIdentifier(expr)) {
      const sym = checker.getSymbolAtLocation(expr)
      return sym ? fromSymbol(sym, ['en']) : undefined
    }
    return resolveLiteral(expr)
  }

  const fromSymbol = (input: ts.Symbol, path: string[]): DictRef | undefined => {
    const sym = aliased(input)
    const decl = sym.declarations?.[0]
    if (decl === undefined) return undefined
    if (ts.isVariableDeclaration(decl)) {
      const stmt = decl.parent.parent
      const exported = ts.isVariableStatement(stmt) && stmt.parent === decl.getSourceFile()
        && stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)
      if (exported) return { file: decl.getSourceFile().fileName, exportName: sym.name, path }
      if (decl.initializer && path[0] === 'en' && path.length === 1) {
        const init = decl.initializer
        return resolveLiteral(init)
      }
    }
    return undefined
  }

  for (const sf of program.getSourceFiles()) {
    if (!files.includes(sf.fileName)) continue
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'register' && /locale$/.test(node.expression.expression.getText(sf))) {
        const at = `${relative(ROOT, sf.fileName)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`
        const [nsArg, dictArg] = node.arguments
        const nsType = nsArg ? checker.getTypeAtLocation(nsArg) : undefined
        const ns = nsType?.isStringLiteral() ? nsType.value : undefined
        if (ns === undefined || dictArg === undefined || node.arguments.length !== 2) {
          unresolved.push(`${at} (${node.getText(sf).slice(0, 80)})`)
        } else {
          const ref = resolveDict(dictArg)
          if (ref) found.push({ ns, ref, at })
          else unresolved.push(`${at} (${ns})`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  const namespaces: Extracted[] = []
  for (const { ns, ref, at } of found) {
    const mod = await import(pathToFileURL(ref.file).href) as Record<string, unknown>
    let value: unknown = mod[ref.exportName]
    for (const key of ref.path) value = (value as Record<string, unknown> | undefined)?.[key]
    if (value === null || typeof value !== 'object') {
      unresolved.push(`${at} (${ns}: ${relative(ROOT, ref.file)}#${ref.exportName}.${ref.path.join('.')} 값 없음)`)
      continue
    }
    const dict: Dict = {}
    for (const [k, v] of Object.entries(value)) if (typeof v === 'string') dict[k] = v
    namespaces.push({ ns, pkg: packageOf(ref.file), file: relative(ROOT, ref.file), dict })
  }
  namespaces.sort((a, b) => a.ns.localeCompare(b.ns))
  return { namespaces, unresolved }
}

/** 이름공간 이름을 파일 이름으로(점은 그대로 둔다). */
export function nsFile(ns: string): string {
  return ns.replace(/[^\w.-]/g, '_')
}

/** JSON 읽기. */
export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T
}

/** JSON 쓰기(폴더를 만들고 끝에 줄바꿈 하나). */
export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

/** 언어팩에 실린 한국어 사전들(이름공간 → 사전). */
export function readKoDicts(): Map<string, Dict> {
  const out = new Map<string, Dict>()
  if (!existsSync(DICTS)) return out
  for (const f of readdirSync(DICTS)) if (f.endsWith('.json')) out.set(f.slice(0, -'.json'.length), readJson<Dict>(join(DICTS, f)))
  return out
}
