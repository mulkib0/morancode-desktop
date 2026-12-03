/**
 * Agent-preset mode map (리브랜딩 settings-agent-preset 9번): the roster as points on two axes counted from each
 * preset's declared composition — more or fewer tools, one step at a time or all at once — with the picked point's
 * detail beside it. Every action of the ui-agent-preset section it shadows stays: making a preset the new-chat default,
 * the shipped-mode help, the read-only composition viewer, and the way into Creator mode.
 */
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, IconPlusOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { isBuiltInPreset, presetDisplayText, type PresetDisplaySource } from '@deepseek-ai/dsh-agent-preset-registry/display'
import type { MoranPresetMapProps } from './contract.ts'
import { layoutMap, presetAxes, type PresetAxes } from './preset-axes.ts'
import css from './PresetMap.module.css'

/** The help reader the shadowed section's face hands over. */
type Guide = NonNullable<MoranPresetMapProps['guide']>

/** Guide entry of one shipped preset. */
type GuideEntry = NonNullable<ReturnType<Guide['find']>>

/**
 * Whether a roster row is the built-in PTC or Minimal preset, which the Coding Tools preference hides; the same rule as
 * ui-agent-preset's own section, whose values a feature plugin does not import.
 * @param row - roster row.
 * @returns true for the shipped `ptc` and `minimal` presets only.
 */
function requiresCodingTools(row: PresetDisplaySource): boolean {
  return isBuiltInPreset(row) && (row.id === 'ptc' || row.id === 'minimal')
}

/** Counted axes per preset id; null when the composition could not be read. */
type AxesById = ReadonlyMap<string, PresetAxes | null>

/**
 * Render the mode map with the picked preset's detail and actions.
 * @param props - the shadowed section's actions and sources, the composition read, and both dictionaries.
 * @returns the agent-preset settings section.
 */
export function PresetMap({
  useAgentPresetSection, useDeveloperTools, load, view, closeView, makeDefault, startCreatorDraft, readComposition,
  close: closeSettings, resolveText, mapText, guide: help, t,
}: MoranPresetMapProps): ReactNode {
  const state = useAgentPresetSection(value => value)
  const developerTools = useDeveloperTools(enabled => enabled)
  const [axes, setAxes] = useState<AxesById>(new Map())
  const [picked, setPicked] = useState<string | undefined>(undefined)
  const [guide, setGuide] = useState<{ content: GuideEntry; page: Parameters<Guide['Dialog']>[0]['initialPage'] } | null>(null)
  /* jscpd:ignore-start -- the same roster load and viewer lifetime as ui-agent-preset's section. */
  const viewTrigger = useRef<HTMLButtonElement | null>(null)
  const closeViewOnUnmount = useRef(closeView)
  useEffect(() => { void load() }, [load])
  useLayoutEffect(() => { closeViewOnUnmount.current = closeView }, [closeView])
  useEffect(() => () => { closeViewOnUnmount.current() }, [])
  /* jscpd:ignore-end */

  const rows = state.rows.filter(row => developerTools || !requiresCodingTools(row))
  // Each opening reads every composition once; a roster reload reads only presets added since.
  const requested = useRef(new Set<string>())
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const unread = rows.filter(row => !requested.current.has(row.id)).map(row => row.id).join('\n')
  useEffect(() => {
    if (unread === '') return
    for (const id of unread.split('\n')) {
      if (requested.current.has(id)) continue
      requested.current.add(id)
      void readComposition(id).then(content => content === undefined ? null : presetAxes(content), (error: unknown) => {
        console.error('moran-shell: preset composition read failed', id, error)
        return null
      }).then((value) => {
        if (mounted.current) setAxes(previous => new Map(previous).set(id, value))
      })
    }
  }, [unread, readComposition])

  const placed = rows.flatMap((row) => {
    const counted = axes.get(row.id)
    return counted === undefined || counted === null ? [] : [{ id: row.id, axes: counted }]
  })
  const points = new Map(layoutMap(placed).map(point => [point.id, point]))
  const unplaced = rows.filter(row => axes.get(row.id) === null)
  const current = rows.find(row => row.id === picked) ?? rows.find(row => row.isDefault) ?? rows[0]

  /* jscpd:ignore-start -- the viewer and Creator entry mirror ui-agent-preset's section, whose values a feature plugin does not import. */
  const closeViewer = () => { closeView(); viewTrigger.current?.focus() }
  const viewed = state.view
  const viewedRow = viewed === null ? undefined : state.rows.find(row => row.id === viewed.id)
  const viewedTitle = viewed === null ? '' : viewedRow === undefined ? viewed.title : presetDisplayText(viewedRow, t, resolveText).name
  // Creator mode authors presets in conversation; it needs the flow to land a session in and the preset on the roster.
  const creator = startCreatorDraft !== undefined && state.rows.some(row => row.id === 'cordis') ? startCreatorDraft : undefined
  /* jscpd:ignore-end */

  const pointButton = (row: (typeof rows)[number], style?: CSSProperties): ReactNode => {
    const name = presetDisplayText(row, t, resolveText).name
    return <button key={row.id} type="button" data-agent-preset-id={row.id} style={style}
      className={[
        css.point, isBuiltInPreset(row) ? undefined : css.custom, row.isDefault ? css.isDefault : undefined,
        row.broken === undefined ? undefined : css.broken,
      ].filter(Boolean).join(' ')}
      aria-pressed={row.id === current?.id}
      aria-label={row.isDefault ? `${name} · ${t('inUse')}` : name}
      onClick={() => { setPicked(row.id) }}>
      <i className={css.dot} aria-hidden="true" />
      <span className={css.pointName}>{name}</span>
    </button>
  }

  const detail = (row: (typeof rows)[number]): ReactNode => {
    const display = presetDisplayText(row, t, resolveText)
    const entry = help?.find(row.id, isBuiltInPreset(row) ? 'system' : 'user')
    return <div key={row.id} className={css.detail}>
      <h3 className={css.detailName}>{display.name}</h3>
      {row.broken !== undefined
        ? <p className={css.brokenReason} role="alert"><b>{t('brokenBadge')}</b> {row.broken}</p>
        : row.isDefault
          ? <span className={css.inUse}><i className={css.pip} aria-hidden="true" />{t('inUse')}</span>
          : <button type="button" className={css.link} disabled={state.saving}
            onClick={() => { void makeDefault(row.id) }}>{t('setDefault')}</button>}
      <p className={css.description}>{display.description ?? t('noDescription')}</p>
      {entry === undefined ? null : <>
        <button type="button" className={css.link} aria-label={`${t('modeExplanation')}: ${display.name}`}
          onClick={() => { setGuide({ content: entry, page: 'explanation' }) }}>{t('modeExplanation')}</button>
        <button type="button" className={css.link} aria-label={`${t('howToUse')}: ${display.name}`}
          onClick={() => { setGuide({ content: entry, page: 'usage' }) }}>{t('howToUse')}</button>
      </>}
      {/* A broken preset's declaration is also where its diagnostic points, so the viewer stays available for it. */}
      <button type="button" className={css.link} aria-label={`${t('view')}: ${display.name}`}
        onClick={(event) => { viewTrigger.current = event.currentTarget; void view(row.id) }}>{t('view')}</button>
    </div>
  }

  return <section className={css.section}>
    <h2 className={css.title}>{t('nav')}</h2>
    {state.error === null ? null : <p className={css.error} role="alert">{state.error}</p>}
    {rows.length === 0 ? null : <div className={css.wrap}>
      <div className={css.map} role="group" aria-label={t('nav')}>
        <i className={css.gridX} aria-hidden="true" />
        <i className={css.gridY} aria-hidden="true" />
        <span className={`${css.axis} ${css.axisTop}`}>{mapText('presetMap.axMore')}</span>
        <span className={`${css.axis} ${css.axisBottom}`}>{mapText('presetMap.axLess')}</span>
        <span className={`${css.axis} ${css.axisLeft}`}>{mapText('presetMap.axDirect')}</span>
        <span className={`${css.axis} ${css.axisRight}`}>{mapText('presetMap.axCode')}</span>
        {rows.map((row) => {
          const point = points.get(row.id)
          return point === undefined ? null : pointButton(row, { left: `${point.x}%`, top: `${point.y}%` })
        })}
      </div>
      {current === undefined ? null : detail(current)}
    </div>}
    {unplaced.length === 0 ? null : <div className={css.unplaced}>{unplaced.map(row => pointButton(row))}</div>}
    {creator === undefined ? null : <button type="button" className={css.link} disabled={state.saving}
      onClick={() => { creator(); closeSettings() }}>
      <IconPlusOutlineRegular size={14} />
      {t('creatorDraft')}
    </button>}
    {guide === null || help === undefined ? null
      : <help.Dialog guide={guide.content} initialPage={guide.page} t={t} onClose={() => { setGuide(null) }} />}
    {/* jscpd:ignore-start -- the same read-only viewer as ui-agent-preset's section. */}
    <Modal open={viewed !== null} onClose={closeViewer} closeLabel={t('close')}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closeViewer()
        } else help?.trapTab(event)
      }}
      title={viewed === null ? '' : `${t('view')} · ${viewedTitle}`} className={css.dialog as string}
      footer={<Button variant="outline" autoFocus onClick={closeViewer}>{t('close')}</Button>}>
      {viewed === null ? null : <pre className={css.viewerCode}>{viewed.content}</pre>}
    </Modal>
    {/* jscpd:ignore-end */}
  </section>
}
