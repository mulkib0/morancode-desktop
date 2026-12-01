/** Props composition of the MoRan composer model picker. */
import type { ModelSelection } from '@deepseek-ai/dsh-api-session-controller/types'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { CatalogState, Observable } from './catalog.ts'
import type { ModelPickerKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** MoRan model picker copy. */
    'moran-model-picker': ModelPickerKey
  }
}

/** Outcome of one selection write; undefined when this Session cannot select. */
export type SelectOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }
  | undefined

/** Session-bound catalog read and selection write. */
export interface ModelPickerInjected {
  /** Whether this Session may inspect and select models (addressed subagent sessions may not). */
  available: boolean
  /** Host-generation catalog shared by every Session's picker. */
  catalog: Observable<CatalogState>
  /** The Session's durable `modelSelection` projection; undefined when the Session has no binding. */
  selection: Observable<unknown> | undefined
  /** Load the catalog again after a failure. */
  reload: () => void
  /** Whether the settings dialog has a Models section (`ui-settings-models`) where providers are added. */
  providerSettings: Observable<boolean>
  /**
   * Open the settings dialog on its Models section.
   * @returns false when nothing on this page could open it; the picker then shows a hint instead.
   */
  addProvider: () => boolean
  /**
   * Select one model for this Session.
   * @param selection - provider, model, and optional reasoning effort from the catalog.
   * @returns the Host outcome.
   */
  select: (selection: ModelSelection) => Promise<SelectOutcome>
}

/** Full props of the `conversation.input.model` occupant. */
export type ModelPickerProps =
  PropsRuntime<'conversation.input.model'>
  & PropsRenderSlots<'conversation.input.model.label' | 'conversation.input.model.options'>
  & InjectFace<ModelPickerInjected>
  & PropsLocale<'moran-model-picker'>
