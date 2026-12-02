/**
 * '여는 때' 칸: 날짜와 교시(또는 '바로'). 배포 창과 여는 때 바꾸기 창이 같이 쓴다. 교시는 교시 표의 시작 시각으로 바뀐다.
 */

import type { ReactNode } from 'react'
import type { DeploySchedule } from '@morancode/literacy/types'
import css from './Class.module.css'
import { opensAtOf } from './schedule.ts'
import type { ClassT } from './text.ts'

/** 고른 여는 때. 교시 `0`은 '바로'. */
export interface WhenValue {
  /** `YYYY-MM-DD`. */
  readonly date: string
  /** 교시(1부터). `0`이면 바로. */
  readonly period: number
}

/**
 * 고른 값을 여는 때로 바꾼다.
 * @param value - 고른 값.
 * @param schedule - 교시 표.
 * @returns ISO 시각. 바로면 `null`.
 */
export function opensAtOfValue(value: WhenValue, schedule: DeploySchedule): string | null {
  return value.period === 0 ? null : opensAtOf(value.date, value.period, schedule)
}

/**
 * 여는 때 칸.
 * @param props - 값, 바꾸기, 교시 표, 번역 함수.
 * @returns 날짜 입력과 교시 고르기.
 */
export function WhenField(props: {
  readonly value: WhenValue
  readonly onChange: (value: WhenValue) => void
  readonly schedule: DeploySchedule
  readonly t: ClassT
}): ReactNode {
  const { value, onChange, schedule, t } = props
  return (
    <fieldset className={css.field}>
      <legend>{t('deploy.opensAt')}</legend>
      <div className={css.row}>
        <input
          className={`${css.box} ${css.grow}`}
          type="date"
          aria-label={t('deploy.opensAt.date')}
          value={value.date}
          disabled={value.period === 0}
          onChange={(event) => { if (event.target.value !== '') onChange({ ...value, date: event.target.value }) }}
        />
        <select
          className={css.box}
          aria-label={t('deploy.opensAt.period')}
          value={value.period}
          onChange={(event) => { onChange({ ...value, period: Number(event.target.value) }) }}
        >
          <option value={0}>{t('deploy.opensAt.now')}</option>
          {schedule.periods.map((time, index) => <option key={time} value={index + 1}>{t('period.option', { period: index + 1 })}</option>)}
        </select>
      </div>
    </fieldset>
  )
}
