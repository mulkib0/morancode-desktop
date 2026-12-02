/**
 * 수업 대화 화면의 조각: 단계 표시줄(시안 `stagebar()`), 활동 카드 틀(`act()`), 끝난 활동 한 줄(`done()`),
 * 고르는 칩(`cx()`), 칸(`field()`), 나눔 단추(`.seg`), 남기기 줄(`.ask-actions`).
 * 뒤 작업이 자기 카드를 만들 때 같은 틀을 쓰도록 내보낸다.
 */

import { Fragment, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DomainId } from '@morancode/literacy/types'
import { LessonIcon, type LessonIconName } from './icons.tsx'
import css from './Lesson.module.css'
import type { LessonT } from './model.ts'

/** 영역 꼬리표 글(시안 `DOM`). 허브 사전과 같은 이름을 이 화면 사전 밖에서 받는다. */
export type DomainLabel = (domain: DomainId) => string

/**
 * 단계 표시줄: 지난 단계는 체크, 지금 단계는 강조.
 * @param props - 단계 이름, 지금 단계 번호(0부터), 번역 함수.
 * @returns 단계 목록.
 */
export function StageBar(props: { readonly stages: readonly string[]; readonly current: number; readonly t: LessonT }): ReactNode {
  const { stages, current, t } = props
  return (
    <ol className={css.stagebar} aria-label={t('stage.aria')}>
      {stages.map((name, index) => (
        <Fragment key={name}>
          {index > 0 && <li className={css.sep} aria-hidden="true"><LessonIcon name="chevR" size={12} /></li>}
          <li
            className={`${css.stg} ${index < current ? css.done : index === current ? css.cur : ''}`}
            aria-current={index === current ? 'step' : undefined}
          >
            {index < current && <LessonIcon name="check" size={12} />}
            {name}
          </li>
        </Fragment>
      ))}
    </ol>
  )
}

/**
 * 활동 카드 틀: 머리(아이콘 · 활동 n/전체 · 이름 · 영역 꼬리표)와 몸.
 * @param props - 활동 번호 · 전체 수 · 이름 · 영역, 머리 아이콘, 머리 글을 바꿀 때 `title`, 몸.
 * @returns 카드.
 */
export function ActivityFrame(props: {
  readonly n: number
  readonly total: number
  readonly name: string
  readonly domains: readonly DomainId[]
  readonly domainLabel: DomainLabel
  readonly t: LessonT
  readonly icon?: LessonIconName
  readonly title?: string
  readonly children: ReactNode
}): ReactNode {
  const title = props.title ?? props.t('activity.head', { n: props.n, total: props.total, name: props.name })
  return (
    <section className={css.act} aria-label={title}>
      <h3 className={css.actHead}>
        <LessonIcon name={props.icon ?? 'target'} size={15} />
        <span className={css.grow}>{title}</span>
        {props.domains.map(domain => <span key={domain} className={`${css.dtag} ${css[domain]}`}>{props.domainLabel(domain)}</span>)}
      </h3>
      <div className={css.actBody}>{props.children}</div>
    </section>
  )
}

/**
 * 끝난 활동 한 줄.
 * @param props - 글.
 * @returns 체크 아이콘이 앞에 붙은 한 줄.
 */
export function ResolvedLine({ text }: { readonly text: string }): ReactNode {
  return <div className={css.resolved} role="note"><LessonIcon name="checkC" size={14} />{text}</div>
}

/**
 * 고르는 칩 하나.
 * @param props - 글, 골랐는지, 누를 때.
 * @returns 눌림 상태가 있는 단추.
 */
export function ToggleChip(props: { readonly label: string; readonly on: boolean; readonly onToggle: () => void }): ReactNode {
  const { label, on, onToggle } = props
  return (
    <button type="button" className={css.cx} aria-pressed={on} title={label} onClick={onToggle}>
      {on && <LessonIcon name="check" size={12} />}
      <span className={css.cxText}>{label}</span>
    </button>
  )
}

/**
 * 칩 묶음: 이름표와 여러 칩.
 * @param props - 이름표, 칩 글, 고른 글, 바뀐 고름.
 * @returns 칩 묶음.
 */
export function ChipField(props: {
  readonly label: string
  readonly options: readonly string[]
  readonly selected: readonly string[]
  readonly onChange: (next: readonly string[]) => void
}): ReactNode {
  const toggle = (option: string): void => {
    props.onChange(props.selected.includes(option) ? props.selected.filter(item => item !== option) : [...props.selected, option])
  }
  return (
    <fieldset className={css.field}>
      <legend>{props.label}</legend>
      <div className={css.chips}>
        {props.options.map(option => (
          <ToggleChip key={option} label={option} on={props.selected.includes(option)} onToggle={() => { toggle(option) }} />
        ))}
      </div>
    </fieldset>
  )
}

/**
 * 글 칸: 이름표와 여러 줄 입력.
 * @param props - 이름표(없으면 자리 글을 이름으로), 자리 글, 값, 바뀐 값, 줄 수.
 * @returns 칸.
 */
export function TextField(props: {
  readonly label?: string
  readonly placeholder?: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly rows?: number
}): ReactNode {
  return (
    <label className={css.field}>
      {props.label !== undefined && <span className={css.label}>{props.label}</span>}
      <textarea
        className={css.box}
        rows={props.rows ?? 2}
        value={props.value}
        placeholder={props.placeholder}
        aria-label={props.label ?? props.placeholder}
        onChange={(event) => { props.onChange(event.target.value) }}
      />
    </label>
  )
}

/**
 * 나눔 단추: 여러 값 가운데 하나를 고른다.
 * @param props - 묶음 이름, 값과 글, 고른 값, 고를 때.
 * @returns 단추 묶음.
 */
export function Segmented<V extends string>(props: {
  readonly label: string
  readonly options: readonly { readonly value: V; readonly label: string }[]
  readonly value: V | null
  readonly onChange: (value: V) => void
}): ReactNode {
  return (
    <span className={css.seg} role="group" aria-label={props.label}>
      {props.options.map(option => (
        <button key={option.value} type="button" className={css.segBtn} aria-pressed={props.value === option.value} onClick={() => { props.onChange(option.value) }}>
          {option.label}
        </button>
      ))}
    </span>
  )
}

/** 남기기 동작의 상태. */
export interface SaveState {
  /** 남기는 중인지. */
  readonly busy: boolean
  /** 앞 시도가 실패했는지. */
  readonly failed: boolean
  /**
   * 동작을 부르고 결과를 상태에 남긴다. 남기는 중에는 다시 부르지 않는다.
   * @param run - 동작.
   */
  readonly run: (run: () => Promise<boolean>) => void
}

/**
 * 남기기 동작 상태 훅.
 * @returns 상태와 부르는 함수.
 */
export function useSave(): SaveState {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return {
    busy,
    failed,
    run: (run) => {
      if (busy) return
      setBusy(true)
      setFailed(false)
      void run().then((ok) => {
        setBusy(false)
        setFailed(!ok)
      })
    },
  }
}

/**
 * 남기기 줄: 실패 글과 주 단추.
 * @param props - 단추 글, 잠금, 상태, 누를 때, 번역 함수, 앞에 둘 단추.
 * @returns 단추 줄.
 */
export function SaveRow(props: {
  readonly label: string
  readonly disabled: boolean
  readonly save: SaveState
  readonly onSave: () => Promise<boolean>
  readonly t: LessonT
  readonly extra?: ReactNode
}): ReactNode {
  return (
    <div className={css.actions}>
      {props.save.failed && <span className={css.error} role="alert">{props.t('action.failed')}</span>}
      {props.extra}
      <Button variant="primary" size="sm" disabled={props.disabled || props.save.busy} onClick={() => { props.save.run(props.onSave) }}>
        {props.label}
      </Button>
    </div>
  )
}
