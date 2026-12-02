/**
 * YAML 문서 하나에서 칸을 읽으며 위치(줄)와 이유가 있는 진단을 모으는 도구.
 * @module @morancode/literacy/bundle/fields
 */

import { isMap, isNode, LineCounter, parseDocument } from 'yaml'
import type { Document } from 'yaml'
import type { LessonDiagnostic, LessonDiagnosticCode, LessonDiagnosticSeverity } from './model.ts'

/** 진단을 위치 순서대로 모은다. */
export class DiagnosticSink {
  private readonly items: LessonDiagnostic[] = []

  /**
   * 진단 하나를 더한다.
   * @param severity - 무게.
   * @param code - 이유 코드.
   * @param file - 묶음 상대 파일 경로.
   * @param message - 개발자용 영어 설명.
   * @param where - 칸 경로와 줄 번호. 모르면 비운다.
   */
  add(
    severity: LessonDiagnosticSeverity, code: LessonDiagnosticCode, file: string, message: string,
    where: { readonly field?: string; readonly line?: number } = {},
  ): void {
    this.items.push({
      severity, code, file,
      ...where.field === undefined ? {} : { field: where.field },
      ...where.line === undefined ? {} : { line: where.line },
      message,
    })
  }

  /**
   * 모은 진단에 오류가 있는지 읽는다.
   * @returns 지금까지 모은 진단 가운데 `error`가 있는지.
   */
  hasErrors(): boolean {
    return this.items.some(item => item.severity === 'error')
  }

  /**
   * 모은 진단을 정렬해 돌려준다.
   * @returns 파일 경로 · 줄 순으로 정렬한 진단. 같은 자리는 더한 순서를 지킨다.
   */
  sorted(): readonly LessonDiagnostic[] {
    return this.items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => a.item.file.localeCompare(b.item.file) || (a.item.line ?? 0) - (b.item.line ?? 0) || a.index - b.index)
      .map(entry => entry.item)
  }
}

/** 칸 경로 한 토막. */
type Segment = string | number

/**
 * YAML 문서 하나. 칸을 읽는 메서드는 잘못된 값에 진단을 남기고 `undefined`를 돌려준다.
 * 머리말처럼 파일 중간에서 시작하는 YAML은 `lineOffset`으로 줄 번호를 파일 기준으로 맞춘다.
 */
export class YamlSource {
  private readonly lines = new LineCounter()
  private readonly doc: Document
  /** 문서 꼭대기 매핑. 문법 오류이거나 매핑이 아니면 빈 매핑이고 `valid`가 거짓이다. */
  readonly root: Readonly<Record<string, unknown>>
  /** 문서가 YAML 매핑으로 읽혔는지. */
  readonly valid: boolean

  /**
   * @param file - 묶음 상대 파일 경로.
   * @param text - YAML 글.
   * @param sink - 진단을 모을 곳.
   * @param lineOffset - 이 글이 파일에서 시작하는 줄 앞에 있는 줄 수.
   */
  constructor(readonly file: string, text: string, private readonly sink: DiagnosticSink, private readonly lineOffset = 0) {
    this.doc = parseDocument(text, { lineCounter: this.lines, prettyErrors: false })
    const [syntax] = this.doc.errors
    if (syntax !== undefined) {
      sink.add('error', 'yaml-invalid', file, syntax.message, { line: this.lines.linePos(syntax.pos[0]).line + lineOffset })
      this.root = {}
      this.valid = false
      return
    }
    const contents = this.doc.contents
    this.valid = contents === null || isMap(contents)
    this.root = isMap(contents) ? contents.toJSON() as Record<string, unknown> : {}
    if (!this.valid) sink.add('error', 'yaml-invalid', file, 'top level must be a mapping', { line: 1 + lineOffset })
  }

  /**
   * 칸이 놓인 줄.
   * @param path - 칸 경로.
   * @returns 1부터 세는 줄 번호. 칸이 없으면 그 칸을 담을 가장 가까운 윗칸의 줄, 그것도 없으면 문서 첫 줄.
   */
  line(path: readonly Segment[]): number {
    for (let depth = path.length; depth > 0; depth--) {
      const node: unknown = this.doc.getIn(path.slice(0, depth), true)
      if (isNode(node) && node.range) return this.lines.linePos(node.range[0]).line + this.lineOffset
    }
    return 1 + this.lineOffset
  }

  /**
   * 잘못된 칸 진단을 남긴다.
   * @param path - 칸 경로.
   * @param code - 이유 코드.
   * @param message - 개발자용 영어 설명.
   * @param severity - 무게. 기본은 `error`.
   */
  report(path: readonly Segment[], code: LessonDiagnosticCode, message: string, severity: LessonDiagnosticSeverity = 'error'): void {
    this.sink.add(severity, code, this.file, message, { field: fieldName(path), line: this.line(path) })
  }

  /**
   * 꼭대기에서 모르는 키마다 경고를 남긴다.
   * @param known - 아는 키.
   */
  warnUnknown(known: readonly string[]): void {
    for (const key of Object.keys(this.root)) {
      if (!known.includes(key)) this.report([key], 'field-unknown', `unknown key "${key}"`, 'warning')
    }
  }

  /**
   * 값 하나를 읽는다.
   * @param path - 칸 경로.
   * @returns 그 자리의 값. 없으면 `undefined`.
   */
  value(path: readonly Segment[]): unknown {
    let current: unknown = this.root
    for (const segment of path) {
      if (typeof current !== 'object' || current === null) return undefined
      current = (current as Record<Segment, unknown>)[segment]
    }
    return current
  }

  /**
   * 비지 않은 글 칸을 읽는다.
   * @param path - 칸 경로.
   * @param required - 없을 때 `field-missing` 오류를 남길지.
   * @returns 앞뒤 공백을 뺀 글. 없거나 잘못되면 `undefined`.
   */
  text(path: readonly Segment[], required = true): string | undefined {
    const value = this.value(path)
    if (value === undefined || value === null) {
      if (required) this.report(path, 'field-missing', `"${fieldName(path)}" is required`)
      return undefined
    }
    if (typeof value === 'number') return String(value)
    if (typeof value !== 'string' || value.trim() === '') {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be a non-empty string`)
      return undefined
    }
    return value.trim()
  }

  /**
   * 1 이상의 정수 칸을 읽는다.
   * @param path - 칸 경로.
   * @param required - 없을 때 `field-missing` 오류를 남길지.
   * @returns 정수. 없거나 잘못되면 `undefined`.
   */
  count(path: readonly Segment[], required = true): number | undefined {
    const value = this.value(path)
    if (value === undefined || value === null) {
      if (required) this.report(path, 'field-missing', `"${fieldName(path)}" is required`)
      return undefined
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be a whole number of at least 1`)
      return undefined
    }
    return value
  }

  /**
   * 참 · 거짓 칸을 읽는다.
   * @param path - 칸 경로.
   * @param fallback - 칸이 없을 때의 값. `undefined`면 없을 때 `field-missing` 오류.
   * @returns 값. 잘못되면 `undefined`.
   */
  flag(path: readonly Segment[], fallback?: boolean): boolean | undefined {
    const value = this.value(path)
    if (value === undefined || value === null) {
      if (fallback === undefined) this.report(path, 'field-missing', `"${fieldName(path)}" is required`)
      return fallback
    }
    if (typeof value !== 'boolean') {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be true or false`)
      return undefined
    }
    return value
  }

  /**
   * 정해진 값 가운데 하나인 칸을 읽는다.
   * @param path - 칸 경로.
   * @param allowed - 허용하는 값.
   * @returns 값. 없거나 잘못되면 `undefined`.
   */
  choice<T extends string>(path: readonly Segment[], allowed: readonly T[]): T | undefined {
    const value = this.text(path)
    if (value === undefined) return undefined
    if (!(allowed as readonly string[]).includes(value)) {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be one of ${allowed.join(', ')}`)
      return undefined
    }
    return value as T
  }

  /**
   * 정해진 값의 목록 칸을 읽는다. 잘못된 항목은 진단을 남기고 뺀다.
   * @param path - 칸 경로.
   * @param allowed - 허용하는 값.
   * @returns 중복을 뺀 값 목록. 칸이 없거나 목록이 아니거나 비면 `undefined`.
   */
  choices<T extends string>(path: readonly Segment[], allowed: readonly T[]): readonly T[] | undefined {
    const value = this.value(path)
    if (value === undefined || value === null) {
      this.report(path, 'field-missing', `"${fieldName(path)}" is required`)
      return undefined
    }
    if (!Array.isArray(value) || value.length === 0) {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be a non-empty list`)
      return undefined
    }
    const picked: T[] = []
    value.forEach((_item, index) => {
      const item = this.choice([...path, index], allowed)
      if (item !== undefined && !picked.includes(item)) picked.push(item)
    })
    return picked.length === 0 ? undefined : picked
  }

  /**
   * 목록 칸의 길이를 읽는다.
   * @param path - 칸 경로.
   * @returns 항목 수. 칸이 없으면 0, 목록이 아니면 진단을 남기고 0.
   */
  listLength(path: readonly Segment[]): number {
    const value = this.value(path)
    if (value === undefined || value === null) return 0
    if (!Array.isArray(value)) {
      this.report(path, 'field-invalid', `"${fieldName(path)}" must be a list`)
      return 0
    }
    return value.length
  }
}

/**
 * 칸 경로를 사람이 읽는 꼴로 바꾼다.
 * @param path - 칸 경로.
 * @returns `alerts.idleMinutes`, `stages[2]` 꼴.
 */
export function fieldName(path: readonly Segment[]): string {
  return path.reduce<string>((name, segment) => typeof segment === 'number' ? `${name}[${String(segment)}]` : name === '' ? segment : `${name}.${segment}`, '')
}
