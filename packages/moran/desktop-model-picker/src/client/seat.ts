/** Seat declaration and Host signals of the MoRan model picker. */

/** Child seats of `conversation.input.model`; must match ui-model-selection's declaration. */
export const MODEL_SEAT_CHILDREN = {
  'conversation.input.model.label': { kind: 'single', scope: 'session', inline: true },
  'conversation.input.model.options': { kind: 'list', scope: 'session' },
} as const

/** Host signals after which the catalog may differ (the same set ui-model-selection follows). */
export const CATALOG_SIGNALS = [
  'llm/adapters-updated',
  'llm/models-updated',
  'settings/document-updated',
  'credentials/record-updated',
  'credentials/reference-updated',
] as const
