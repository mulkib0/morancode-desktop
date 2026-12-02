/** The shell executor's settings page: the limits every command the agent runs is bound by. */

import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { SettingsChoiceField, SettingsForm, type SettingsChoice } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { formLabels } from './locales.ts'
import type { ShellCardFace } from './shell-card-controller.ts'

/** Props the renderer binds for the shell page. */
export type ShellCardProps =
  PropsRuntime<'plugins.item'>
  & PropsLocale<'settings.shell'>
  & InjectFace<ShellCardFace>

type Translate = ShellCardProps['t']

/** Command timeouts the page offers, in milliseconds. */
const TIMEOUT_CHOICES = [30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000] as const
/** Per-stream output caps the page offers, in bytes (decimal kilobytes, as the executor's default is). */
const OUTPUT_CHOICES = [16_000, 32_000, 64_000, 128_000, 256_000, 1_000_000] as const

/**
 * A duration in the largest whole unit people read.
 * @param ms - milliseconds.
 * @param t - the page's locale reader.
 * @returns the localized duration.
 */
export function formatDuration(ms: number, t: Translate): string {
  if (ms >= 60_000 && ms % 60_000 === 0) return t('minutes', { count: String(ms / 60_000) })
  if (ms >= 1_000 && ms % 1_000 === 0) return t('seconds', { count: String(ms / 1_000) })
  return t('milliseconds', { count: String(ms) })
}

/**
 * A byte count in the largest whole decimal unit.
 * @param bytes - byte count.
 * @param t - the page's locale reader.
 * @returns the localized size.
 */
export function formatSize(bytes: number, t: Translate): string {
  if (bytes >= 1_000_000 && bytes % 1_000_000 === 0) return t('megabytes', { count: String(bytes / 1_000_000) })
  if (bytes >= 1_000 && bytes % 1_000 === 0) return t('kilobytes', { count: String(bytes / 1_000) })
  return t('bytes', { count: String(bytes) })
}

/** The whole number a field's text holds, or undefined while it holds none. */
function wholeNumber(text: string): number | undefined {
  return /^\d+$/.test(text) ? Number(text) : undefined
}

/** The offered choices, plus the stored value as its own choice when it is none of them. */
function choicesFor(values: readonly number[], text: string, label: (value: number) => string): SettingsChoice[] {
  const current = wholeNumber(text)
  const all = current === undefined || values.includes(current) ? values : [...values, current].sort((a, b) => a - b)
  return all.map(value => ({ text: String(value), label: label(value) }))
}

/**
 * Render the shell executor's one-liner, its current limits, or its settings form, as the Plugins page asks.
 * @param props - the view asked for, locale copy, the form snapshot, and its actions.
 * @returns the one-liner, the limits phrase (or nothing while a limit is unset), or the form.
 */
export function ShellCard(props: ShellCardProps) {
  const { t } = props
  const state = props.useShellCard(snapshot => snapshot)
  if (props.view === 'summary') return t('description')
  if (props.view === 'value') {
    const ms = wholeNumber(state.timeoutMs.text), bytes = wholeNumber(state.maxOutputBytes.text)
    return ms === undefined || bytes === undefined ? null : t('valueSummary', { time: formatDuration(ms, t), size: formatSize(bytes, t) })
  }
  const disabled = !state.writable
  return (
    <SettingsForm labels={formLabels(t)} state={state} onSave={props.save} onDiscard={props.discard}>
      <SettingsChoiceField
        id="plugin-config-shell-timeout"
        label={t('timeoutMs')}
        hint={t('timeoutMsHint')}
        overriddenLabel={t('overridden')}
        resetLabel={t('reset')}
        disabled={disabled}
        choices={choicesFor(TIMEOUT_CHOICES, state.timeoutMs.text, ms => formatDuration(ms, t))}
        text={state.timeoutMs.text}
        overridden={state.timeoutMs.overridden}
        onEdit={(text) => { props.edit('timeoutMs', text) }}
        onReset={() => { props.resetField('timeoutMs') }}
      />
      <SettingsChoiceField
        id="plugin-config-shell-output"
        label={t('maxOutputBytes')}
        hint={t('maxOutputBytesHint')}
        overriddenLabel={t('overridden')}
        resetLabel={t('reset')}
        disabled={disabled}
        choices={choicesFor(OUTPUT_CHOICES, state.maxOutputBytes.text, bytes => formatSize(bytes, t))}
        text={state.maxOutputBytes.text}
        overridden={state.maxOutputBytes.overridden}
        onEdit={(text) => { props.edit('maxOutputBytes', text) }}
        onReset={() => { props.resetField('maxOutputBytes') }}
      />
    </SettingsForm>
  )
}
