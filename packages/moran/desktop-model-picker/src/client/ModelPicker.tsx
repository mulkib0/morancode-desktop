/**
 * 모델 선택기 41번 '다섯 모두'. 닫힌 알약은 하프톤 공 + 모델 이름 + 단계 마침표이고,
 * 열린 판은 폭 304에 머리 92(점 글자 이름·하프톤 구·빛망울)와 그 아래 이름 줄이다.
 *
 * 지금 모델은 대화의 `modelSelection` 투영(기록된 선택)이고, 기록이 없으면 카탈로그
 * `default`를 따른다. 그래서 Host가 기본 모델을 저장하고 `llm/models-updated`를 보내면
 * 사용자가 고르기 전의 대화는 새 기본값으로 바뀐다.
 *
 * 다른 프로바이더(설정의 모델 탭에서 더한 것)의 모델이 있으면 줄을 프로바이더 묶음으로 나누고
 * 묶음마다 제목을 단다. 프로바이더가 하나뿐이면 제목이 없다. 다른 프로바이더의 모델이 있고 줄이 넷을
 * 넘으면 목록 위에 검색칸이 생긴다.
 * 모델이 하나도 없고 설정에 모델 탭이 있으면 알약이 '모델 제공자 추가'가 되어 모델 탭을 열고,
 * 모델이 있을 때는 목록 아래 같은 이름의 줄이 그 탭을 연다.
 *
 * 키보드: 알약에서 ↓·↑·Enter·Space로 연다. 판 안에서 ↑·↓·Home·End로 옮기고
 * Enter·Space로 고르며, 글자를 치면 그 글자로 시작하는 줄로 간다. 검색칸이 있으면 포커스는
 * 검색칸에 있고 ↑·↓로 줄을 옮겨 Enter로 고른다(글자와 Home·End·Space는 검색칸의 것이다).
 * Tab은 판 안에서만 돈다. Esc와 고르기는 판을 닫고 포커스를 알약으로 돌린다.
 */
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import type { ModelSelection } from '@deepseek-ai/dsh-api-session-controller/types'
import type { CatalogState, Observable } from './catalog.ts'
import type { ModelPickerProps, SelectOutcome } from './contract.ts'
import { Ball, ClearGlyph, LockGlyph, PlusGlyph } from './Glyphs.tsx'
import { PickerHeader } from './PickerHeader.tsx'
import { buildView, filterView, projectedLock, projectedSelection, type PickerRow } from './rows.ts'
import { canLed } from './dots.ts'
import css from './ModelPicker.module.css'

/** 판과 알약 사이 틈(px, 시안 값). */
const PANEL_GAP = 10
/** 판이 창 가장자리에서 떨어질 최소 거리(px). */
const VIEWPORT_MARGIN = 8
/** 판의 폭(px, 시안 값). */
const PANEL_WIDTH = 304
/** 고른 뒤 켜지는 움직임을 보여 주고 닫기까지(ms). 움직임 줄이기면 곧바로 닫는다. */
const CLOSE_AFTER_PICK_MS = 420
/**
 * 다른 프로바이더의 모델이 섞여 있고 줄이 이 수를 넘으면 검색칸을 보인다(수는 upstream `ui-model-selection`과 같다).
 * MoRan 모델만 있는 판은 41번 시안대로 검색칸 없이 둔다.
 */
const SEARCH_THRESHOLD = 4

/** 판의 자리(`position: fixed`). */
interface PanelPlacement {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly maxHeight: number
}

/** 구독할 값이 없을 때 쓰는 빈 구독. */
const NO_SELECTION: Observable<unknown> = {
  subscribe: () => () => {},
  getSnapshot: () => null,
}

/**
 * 알약 기준으로 판의 자리를 정한다. 위쪽에 들어가면 위로, 아니면 아래로 펴고, 둘 다 모자라면
 * 넓은 쪽에 펴서 목록을 스크롤한다. 가로는 알약 오른쪽 끝에 맞추되 창 밖으로 나가지 않는다.
 * @param anchor - 알약의 화면 사각형.
 * @param height - 판이 원하는 높이.
 * @param viewport - 창 크기.
 * @param viewport.width - 창 폭.
 * @param viewport.height - 창 높이.
 * @returns 판의 자리.
 */
export function placePanel(anchor: Pick<DOMRect, 'top' | 'bottom' | 'right'>, height: number, viewport: { width: number; height: number }): PanelPlacement {
  const width = Math.min(PANEL_WIDTH, viewport.width - VIEWPORT_MARGIN * 2)
  const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.right - width, viewport.width - VIEWPORT_MARGIN - width))
  const above = anchor.top - PANEL_GAP - VIEWPORT_MARGIN
  const below = viewport.height - anchor.bottom - PANEL_GAP - VIEWPORT_MARGIN
  if (height <= above) return { left, top: anchor.top - PANEL_GAP - height, width, maxHeight: above }
  if (height <= below) return { left, top: anchor.bottom + PANEL_GAP, width, maxHeight: below }
  return above >= below
    ? { left, top: VIEWPORT_MARGIN, width, maxHeight: above }
    : { left, top: anchor.bottom + PANEL_GAP, width, maxHeight: below }
}

function usePrefersReducedMotion(): boolean {
  const query = typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    ? undefined
    : window.matchMedia('(prefers-reduced-motion: reduce)')
  return useSyncExternalStore(
    (listener) => {
      query?.addEventListener('change', listener)
      return () => { query?.removeEventListener('change', listener) }
    },
    () => query?.matches ?? false,
  )
}

/**
 * 이름 줄의 글자: 합성어 마디 사이 가운뎃점.
 * @param row - 줄.
 * @returns 이름 노드.
 */
function compoundName(row: PickerRow): ReactNode {
  const [head, tail] = row.parts
  return tail === '' ? head : <>{head}<i className={css.mid} aria-hidden="true" />{tail}</>
}

/**
 * 마침표 한 개.
 * @param size - 지름(px).
 * @returns 장식 요소.
 */
function TierDot({ size }: { size: number }) {
  const style: CSSProperties & Record<'--s', string> = { '--s': `${size}px` }
  return <i className={css.dot} style={style} aria-hidden="true" />
}

/**
 * 컴포저의 모델 선택기.
 * @param props - 소유자 몫(locked), 주입된 카탈로그·선택, 자식 칸, 사전.
 * @returns 알약과 열렸을 때의 판. 이 대화에서 모델을 고를 수 없으면 null.
 */
export function ModelPicker({
  locked, available, catalog, selection, reload, providerSettings, addProvider, select, renderSlot, t,
}: ModelPickerProps) {
  const catalogState: CatalogState = useSyncExternalStore(catalog.subscribe, catalog.getSnapshot)
  const canAddProvider = useSyncExternalStore(providerSettings.subscribe, providerSettings.getSnapshot)
  const selectionFace = selection ?? NO_SELECTION
  const projection = useSyncExternalStore(selectionFace.subscribe, selectionFace.getSnapshot)
  const projected = projectedSelection(projection)
  // 선생님이 모델을 정한 대화: Host가 다른 모델을 거부하므로 알약을 열지 않는다.
  const pinned = projectedLock(projection) !== undefined
  const [pending, setPending] = useState<ModelSelection | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [query, setQuery] = useState('')
  const [flash, setFlash] = useState<{ count: number; key: string } | null>(null)
  const [placement, setPlacement] = useState<PanelPlacement | null>(null)
  const reducedMotion = usePrefersReducedMotion()
  const pillRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const id = useId().replaceAll(':', '')

  const recorded = projected === undefined && selection !== undefined ? undefined : projected ?? null
  const fallback = catalogState.value?.default ?? null
  const current: ModelSelection | null = pending ?? (recorded === undefined ? null : recorded ?? fallback)
  const view = useMemo(() => buildView(catalogState.value, current), [catalogState.value, current])
  const loading = catalogState.value === null
    ? catalogState.status !== 'error'
    : recorded === undefined
  const shown = view.selected
  const searchable = view.others.length > 0 && view.rows.length > SEARCH_THRESHOLD
  const listed = useMemo(() => searchable ? filterView(view, query) : view, [view, query, searchable])
  // 불러오기가 끝났는데 모델도, 불러오지 못한 프로바이더도 없다: 모델 제공자를 더해야 하는 상태.
  const addFromPill = canAddProvider && !loading && view.rows.length === 0 && view.failures.length === 0
    && catalogState.status !== 'error'

  // The projection catching up with the submitted selection settles it.
  useEffect(() => {
    if (pending !== null && projected != null && projected.provider === pending.provider
      && projected.model === pending.model && projected.reasoningEffort === pending.reasoningEffort) {
      setPending(null)
    }
  }, [pending, projected])

  useEffect(() => () => { clearTimeout(closeTimer.current) }, [])

  const close = useCallback((restoreFocus: boolean) => {
    clearTimeout(closeTimer.current)
    setOpen(false)
    setFlash(null)
    if (restoreFocus) pillRef.current?.focus()
  }, [])

  const show = (): void => {
    if (locked || pinned) return
    clearTimeout(closeTimer.current)
    setFailure(null)
    setQuery('')
    const selectedIndex = shown === undefined ? 0 : view.rows.indexOf(shown)
    setActiveIndex(Math.max(0, selectedIndex))
    setOpen(true)
    if (catalogState.status === 'error' || (catalogState.status === 'idle' && catalogState.value === null)) reload()
  }

  // Locking the composer closes the panel.
  useEffect(() => { if ((locked || pinned) && open) close(false) }, [locked, pinned, open, close])

  // Focus moves into the search field, else the listbox, else the first control, once the panel exists.
  useLayoutEffect(() => {
    if (!open) return
    const target = searchRef.current ?? listRef.current ?? panelRef.current?.querySelector<HTMLElement>('button')
    target?.focus({ preventScroll: true })
  }, [open, view.rows.length > 0, searchable])

  // Placement follows the pill through resizes and scrolls.
  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null)
      return
    }
    const update = (): void => {
      const pill = pillRef.current
      const panel = panelRef.current
      if (pill === null || panel === null) return
      setPlacement(placePanel(pill.getBoundingClientRect(), panel.offsetHeight, { width: window.innerWidth, height: window.innerHeight }))
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, listed.rows.length, view.failures.length, catalogState.status, failure, searchable, canAddProvider])

  // A press outside the pill and the panel closes without moving focus.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent | MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (pillRef.current?.contains(target) === true || panelRef.current?.contains(target) === true) return
      close(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => { document.removeEventListener('mousedown', onPointerDown) }
  }, [open, close])

  // Keep the active row in view.
  useEffect(() => {
    if (!open) return
    document.getElementById(`${id}-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, id])

  const settle = (outcome: SelectOutcome, submitted: ModelSelection): void => {
    if (outcome === undefined) {
      setPending(null)
      return
    }
    if (!outcome.ok) {
      setPending(current => current === submitted ? null : current)
      setFailure(outcome.error.code === 'session/writer-held'
        ? t('error.sessionInUse')
        : t('error.select', { message: `${outcome.error.code}: ${outcome.error.message}` }))
      return
    }
    // The projection normally settles `pending`; a Host that records nothing new still settles here.
    setTimeout(() => { setPending(current => current === submitted ? null : current) }, 2000)
  }

  const submit = (next: ModelSelection, key: string): void => {
    setFailure(null)
    setPending(next)
    setFlash(previous => ({ count: (previous?.count ?? 0) + 1, key }))
    clearTimeout(closeTimer.current)
    const started = performance.now()
    // The panel stays open until the Host answers so a refusal shows inside it; success closes
    // after the selection animation has had its time.
    const finish = (outcome: SelectOutcome): void => {
      settle(outcome, next)
      if (outcome !== undefined && !outcome.ok) return
      const wait = reducedMotion ? 0 : Math.max(0, CLOSE_AFTER_PICK_MS - (performance.now() - started))
      if (wait === 0) close(true)
      else closeTimer.current = setTimeout(() => { close(true) }, wait)
    }
    void select(next).then(finish, (error: unknown) => {
      finish({ ok: false, error: { code: 'error', message: error instanceof Error ? error.message : String(error) } })
    })
  }

  const choose = (row: PickerRow): void => {
    if (current !== null && current.provider === row.selection.provider && current.model === row.selection.model) {
      close(true)
      return
    }
    submit(row.selection, row.key)
  }

  const chooseEffort = (effort: string | undefined): void => {
    if (shown === undefined) return
    const next: ModelSelection = {
      provider: shown.selection.provider,
      model: shown.selection.model,
      ...effort === undefined ? {} : { reasoningEffort: effort },
    }
    submit(next, shown.key)
  }

  // 모델 탭을 열었으면 판을 닫고(포커스는 설정 창이 가져간다), 열 곳이 없으면 판 안에 길을 알린다.
  const openProviderSettings = (): void => {
    if (addProvider()) close(false)
    else setFailure(t('provider.hint'))
  }

  const onPillClick = (): void => {
    if (open) {
      close(true)
      return
    }
    if (addFromPill && addProvider()) return
    show()
    if (addFromPill) setFailure(t('provider.hint'))
  }

  const onPillKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      show()
    }
  }

  /**
   * 목록과 검색칸이 같이 쓰는 줄 옮기기·고르기.
   * @param event - 키 입력.
   * @returns 이 키를 처리했으면 true.
   */
  const onMoveKey = (event: ReactKeyboardEvent<HTMLElement>): boolean => {
    const count = listed.rows.length
    if (count === 0) return true
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + count) % count)
      return true
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const row = listed.rows[activeIndex]
      if (row !== undefined) choose(row)
      return true
    }
    return false
  }

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (onMoveKey(event)) return
    const count = listed.rows.length
    const move = (index: number): void => {
      event.preventDefault()
      setActiveIndex(index)
    }
    switch (event.key) {
      case 'Home': move(0); return
      case 'End': move(count - 1); return
      case ' ': {
        event.preventDefault()
        const row = listed.rows[activeIndex]
        if (row !== undefined) choose(row)
        return
      }
      default: {
        if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return
        const letter = event.key.toLowerCase()
        for (let step = 1; step <= count; step++) {
          const index = (activeIndex + step) % count
          if (listed.rows[index]?.model.name.toLowerCase().startsWith(letter) === true) {
            move(index)
            return
          }
        }
      }
    }
  }

  const onQueryChange = (next: string): void => {
    setQuery(next)
    setActiveIndex(0)
  }

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key !== 'Tab') return
    const panel = panelRef.current
    if (panel === null) return
    const focusables = [...panel.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter(node => !node.hasAttribute('hidden'))
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const renderName = (row: PickerRow, placement: 'trigger' | 'option'): ReactNode => renderSlot('conversation.input.model.label', {
    provider: row.provider,
    model: row.model,
    placement,
    selected: row === shown,
  }, { fallback: placement === 'trigger' || row.mark === undefined ? row.model.name : compoundName(row) })

  const pillTier = shown?.mark?.tier ?? 'none'
  const idleName = addFromPill ? t('provider.add') : t('pill.fallback')
  const pillLabel = loading
    ? t('loading')
    : shown === undefined
      ? idleName
      : t('pill.aria', { model: shown.model.name })

  if (!available) return null

  const effortSource = shown?.model.reasoning
  const effectiveEffort = current?.reasoningEffort ?? effortSource?.defaultEffort
  const efforts = effortSource === undefined
    ? []
    : [
      ...effortSource.defaultEffort === undefined ? [{ key: 'default', effort: undefined, label: t('effort.default') }] : [],
      ...effortSource.efforts.map(level => ({ key: level.id, effort: level.id, label: level.name })),
    ]

  const renderRow = (row: PickerRow, index: number): ReactNode => {
    const selected = row === shown
    return (
      <div
        key={row.key}
        id={`${id}-opt-${index}`}
        role="option"
        aria-selected={selected}
        aria-label={row.model.name}
        data-active={index === activeIndex ? '' : undefined}
        data-pop={flash !== null && flash.key === row.key && !reducedMotion ? '' : undefined}
        data-tier={row.mark?.tier ?? 'none'}
        data-model-id={row.model.id}
        className={`${css.row} ${css.tone}${row.mark === undefined ? ` ${css.plainRow}` : ''}`}
        onMouseDown={(event) => { event.preventDefault() }}
        onMouseMove={() => { if (index !== activeIndex) setActiveIndex(index) }}
        onClick={() => { choose(row) }}
      >
        {renderName(row, 'option')}
        {row.mark === undefined ? null : <TierDot size={row.mark.rowDot} />}
      </div>
    )
  }

  const statusBlock = (): ReactNode => {
    if (view.rows.length > 0) return null
    if (loading) return <div className={css.status} role="status">{t('loading')}</div>
    const messages = view.failures.map(item => item.message)
    if (catalogState.status === 'error' && catalogState.error !== null) messages.push(catalogState.error)
    return (
      <div className={css.status} role="status">
        <span>{messages.length > 0 ? t('error.load') : t('empty')}</span>
        {messages.map(message => <span key={message} className={css.statusDetail}>{message}</span>)}
        {canAddProvider
          ? <button type="button" className={css.retry} onClick={openProviderSettings}>{t('provider.add')}</button>
          : null}
        <button type="button" className={css.retry} onClick={() => { reload() }}>{t('retry')}</button>
      </div>
    )
  }

  let rowIndex = 0
  const panelStyle: CSSProperties = placement === null
    ? { visibility: 'hidden', left: 0, top: 0 }
    : { left: placement.left, top: placement.top, width: placement.width, maxHeight: placement.maxHeight }
  const headText = shown === undefined ? '' : canLed(shown.model.name) ? shown.model.name : shown.model.id
  // 묶음 제목은 모델이 있는 프로바이더가 둘 이상일 때만 단다. 목록의 첫 제목에는 위 구분선이 없다.
  const leadCaption = view.captioned ? view.lead?.name : undefined
  const caption = (name: string, first: boolean): ReactNode => (
    <div className={css.groupCaption} data-first={first ? '' : undefined} aria-hidden="true">{name}</div>
  )

  return (
    <div className={css.root}>
      <button
        ref={pillRef}
        type="button"
        className={`${css.pill} ${css.tone}`}
        data-tier={pillTier}
        data-muted={shown === undefined ? '' : undefined}
        data-model-id={shown?.model.id}
        aria-haspopup={addFromPill ? 'dialog' : 'listbox'}
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        aria-label={pillLabel}
        aria-busy={loading || pending !== null}
        title={pinned ? t('locked') : shown?.model.description ?? shown?.model.name}
        disabled={locked || pinned}
        data-pinned={pinned ? '' : undefined}
        onKeyDown={onPillKeyDown}
        onClick={onPillClick}
      >
        <Ball />
        <span className={css.pillName}>
          {shown === undefined ? (loading ? t('label') : idleName) : renderName(shown, 'trigger')}
        </span>
        {shown?.mark === undefined ? null : <TierDot size={shown.mark.pillDot} />}
        {pinned ? <LockGlyph /> : null}
      </button>
      {open && createPortal(
        <div
          ref={panelRef}
          id={`${id}-panel`}
          className={css.panel}
          style={panelStyle}
          role="dialog"
          aria-label={t('label')}
          onKeyDown={onPanelKeyDown}
        >
          {shown === undefined || headText === '' ? null : (
            <PickerHeader
              text={headText}
              tier={shown.mark?.tier}
              level={shown.mark?.level ?? 1}
              seed={shown.model.id}
              flash={flash?.count ?? 0}
              reducedMotion={reducedMotion}
            />
          )}
          {efforts.length === 0 ? null : (
            <div className={css.effort} role="radiogroup" aria-label={t('effort.label')}>
              <span className={css.effortLabel} aria-hidden="true">{t('effort.label')}</span>
              {efforts.map(choice => (
                <button
                  key={choice.key}
                  type="button"
                  role="radio"
                  aria-checked={effectiveEffort === choice.effort}
                  className={css.effortChoice}
                  onClick={() => { chooseEffort(choice.effort) }}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          )}
          {failure === null ? null : <div className={css.alert} role="alert">{failure}</div>}
          {!searchable ? null : (
            <div className={css.search}>
              <input
                ref={searchRef}
                type="text"
                role="combobox"
                className={css.searchInput}
                value={query}
                placeholder={t('search.placeholder')}
                aria-label={t('search.placeholder')}
                aria-autocomplete="list"
                aria-expanded={listed.rows.length > 0}
                aria-controls={`${id}-list`}
                aria-activedescendant={listed.rows.length > 0 ? `${id}-opt-${activeIndex}` : undefined}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => { onQueryChange(event.target.value) }}
                onKeyDown={(event) => { onMoveKey(event) }}
              />
              {query === '' ? null : (
                <button
                  type="button"
                  className={css.searchClear}
                  aria-label={t('search.clear')}
                  onClick={() => {
                    onQueryChange('')
                    searchRef.current?.focus()
                  }}
                >
                  <ClearGlyph />
                </button>
              )}
            </div>
          )}
          {statusBlock()}
          {view.rows.length > 0 && listed.rows.length === 0
            ? <div className={css.status} role="status">{t('search.empty')}</div>
            : null}
          {listed.rows.length === 0 ? null : (
            <div
              ref={listRef}
              id={`${id}-list`}
              className={css.list}
              role="listbox"
              tabIndex={0}
              aria-label={t('label')}
              aria-activedescendant={`${id}-opt-${activeIndex}`}
              aria-busy={pending !== null}
              onKeyDown={onListKeyDown}
            >
              {leadCaption === undefined
                ? listed.tiered.map(row => renderRow(row, rowIndex++))
                : listed.tiered.length === 0 ? null : (
                  <div role="group" aria-label={leadCaption}>
                    {caption(leadCaption, true)}
                    {listed.tiered.map(row => renderRow(row, rowIndex++))}
                  </div>
                )}
              {listed.others.map((group, at) => (
                <div key={group.provider.id} role="group" aria-label={group.provider.name}>
                  {view.captioned ? caption(group.provider.name, at === 0 && listed.tiered.length === 0) : null}
                  {group.rows.map(row => renderRow(row, rowIndex++))}
                </div>
              ))}
              {view.failures.length === 0 ? null : view.failures.map(item => (
                <div key={item.id} className={css.failureNote} role="note">{`${item.name}: ${item.message}`}</div>
              ))}
            </div>
          )}
          {canAddProvider && view.rows.length > 0 ? (
            <div className={css.footer}>
              <button type="button" className={css.addProvider} onClick={openProviderSettings}>
                <PlusGlyph />
                {t('provider.add')}
              </button>
            </div>
          ) : null}
          <div className={css.options}>
            {renderSlot('conversation.input.model.options', {
              locked: locked || pending !== null,
              dismiss: () => { close(true) },
              reportFailure: (message) => { setFailure(message) },
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
