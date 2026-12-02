import type { Volatile } from '@deepseek-ai/cordis'
import type { PresetLocalizedText } from './display.ts'
/** Public preset roster and selection configuration. */
/** One declared preset and its current activation failure, if any. */
export interface AgentPreset {
  readonly id: string
  readonly name?: string
  readonly description?: string
  /** Name per display language. */
  readonly localizedName?: PresetLocalizedText
  /** Description per display language. */
  readonly localizedDescription?: PresetLocalizedText
  readonly order?: number
  /** Present and true when the declaration keeps itself out of selection. */
  readonly hidden?: true
  readonly broken?: string
}

/** Registry selection policy. */
export interface Config {
  /** Deployment default when the caller omits a preset. */
  default: string
  /** User-selected default; edited through Settings. */
  selectedDefault: Volatile<string | undefined>
}
