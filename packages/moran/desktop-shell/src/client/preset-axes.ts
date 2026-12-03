/**
 * Axis values of the agent-preset mode map, counted from one preset's declared composition (the entry-list YAML
 * `agentPresets.read` returns). The count reads the declaration, not the running session: an entry whose `disabled`
 * is a `!!js` expression counts as on, so a platform pair such as bash and pwsh counts twice in every preset alike.
 */

/** Where one preset sits on the mode map. */
export interface PresetAxes {
  /** Whether the composition turns on the code executor, so the agent calls tools from a program. */
  code: boolean
  /** Entries that contribute tools: `dsh-tool-*` plugins and `…/tools` exports. */
  tools: number
}

/** The PTC executor: its presence moves a preset to the "all at once" side. */
const CODE_EXECUTOR = '@deepseek-ai/dsh-tool-executor-ptc'

const ITEM = /^(\s*)- ?(.*)$/
const KEY = /^([\w-]+):\s*(.*)$/

function scalar(raw: string): string {
  const value = raw.replace(/\s+#.*$/, '').trim()
  return /^(['"]).*\1$/.test(value) ? value.slice(1, -1) : value
}

function isToolPlugin(name: string): boolean {
  return /(^|\/)dsh-tool-/.test(name) || name.endsWith('/tools')
}

/**
 * Count the mode-map axes of one declared composition.
 * @param content - the preset's entry-list YAML.
 * @returns the axes; descendants of an entry declared `disabled: true` do not count.
 */
export function presetAxes(content: string): PresetAxes {
  const items: { indent: number; name?: string; disabled: boolean }[] = []
  let current: (typeof items)[number] | undefined
  for (const line of content.split('\n')) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const indent = line.length - line.trimStart().length
    const item = ITEM.exec(line)
    let keyLine: string | undefined
    if (item !== null) {
      const [, lead = '', rest] = item
      current = { indent: lead.length, disabled: false }
      items.push(current)
      keyLine = rest
    } else if (current !== undefined && indent === current.indent + 2) keyLine = line.trim()
    const key = keyLine === undefined ? null : KEY.exec(keyLine)
    if (current === undefined || key === null) continue
    const [, field, raw = ''] = key
    if (field === 'name') current.name = scalar(raw)
    else if (field === 'disabled') current.disabled = scalar(raw) === 'true'
  }
  let tools = 0
  let code = false
  let offBelow: number | undefined
  for (const entry of items) {
    if (offBelow !== undefined && entry.indent > offBelow) continue
    offBelow = undefined
    if (entry.disabled) { offBelow = entry.indent; continue }
    if (entry.name === undefined || !isToolPlugin(entry.name)) continue
    tools++
    if (entry.name === CODE_EXECUTOR) code = true
  }
  return { code, tools }
}

/** One preset's point on the map, in percent of the map box (left edge of the dot, vertical center). */
export interface MapPoint {
  id: string
  x: number
  y: number
}

/** Vertical band the points use, in percent; the rest keeps clear of the axis labels. */
const TOP = 14
const BOTTOM = 86
/** Left edge of the first point on each side, in percent. */
const DIRECT_X = 14
const CODE_X = 60
/** Presets with the same height on one side alternate this far sideways, then drop by ROW_DROP every second one. */
const STEP = 16
const ROW_DROP = 7

/**
 * Lay presets out on the map: code callers on the right half, more tools higher. Heights follow the rank of each tool
 * count among the roster's distinct counts, evenly spaced, so the map shows order rather than proportion.
 * @param presets - each placed preset with its counted axes, in roster order.
 * @returns one point per preset.
 */
export function layoutMap(presets: readonly { id: string; axes: PresetAxes }[]): MapPoint[] {
  const levels = [...new Set(presets.map(preset => preset.axes.tools))].sort((a, b) => b - a)
  const gap = levels.length > 1 ? (BOTTOM - TOP) / (levels.length - 1) : 0
  const seen = new Map<string, number>()
  return presets.map(({ id, axes }) => {
    const level = levels.indexOf(axes.tools)
    const key = `${axes.code}:${level}`
    const crowd = seen.get(key) ?? 0
    seen.set(key, crowd + 1)
    const y = (levels.length > 1 ? TOP + level * gap : 50) + Math.floor(crowd / 2) * ROW_DROP
    return { id, x: (axes.code ? CODE_X : DIRECT_X) + (crowd % 2) * STEP, y }
  })
}
