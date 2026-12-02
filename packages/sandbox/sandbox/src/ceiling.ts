/**
 * The sandbox-mode order and the ceiling failure. A session ceiling is the
 * widest {@link SandboxMode} any call in that session may run under; the
 * policy owner (`dsh-sandbox-policy`) records it and every enforcing family
 * reads the clamped result. The order lives with the mode vocabulary so the
 * policy owner, permission presets, and clients compare modes the same way.
 *
 * @module @deepseek-ai/dsh-sandbox/ceiling
 */

import { HarnessError } from '@deepseek-ai/dsh-error'
import type { SandboxMode } from './index.ts'

/** Each mode's width: a larger rank permits strictly more file effects. */
const SANDBOX_MODE_RANK: Readonly<Record<SandboxMode, number>> = {
  'read-only': 0,
  'workspace-write': 1,
  'danger-full-access': 2,
}

/**
 * Whether a mode permits more file effects than a ceiling allows.
 * @param mode - the mode a call or switch would use.
 * @param ceiling - the session ceiling, or `undefined` when none is recorded.
 * @returns `true` only when a ceiling exists and `mode` is strictly wider.
 */
export function exceedsSandboxCeiling(mode: SandboxMode, ceiling: SandboxMode | undefined): boolean {
  return ceiling !== undefined && SANDBOX_MODE_RANK[mode] > SANDBOX_MODE_RANK[ceiling]
}

/**
 * Narrow a mode to a ceiling.
 * @param mode - the requested mode.
 * @param ceiling - the session ceiling, or `undefined` when none is recorded.
 * @returns `ceiling` when `mode` exceeds it; otherwise `mode` unchanged.
 */
export function clampSandboxMode(mode: SandboxMode, ceiling: SandboxMode | undefined): SandboxMode {
  return ceiling !== undefined && SANDBOX_MODE_RANK[mode] > SANDBOX_MODE_RANK[ceiling] ? ceiling : mode
}

/**
 * An explicit request for a mode wider than the session ceiling. Nothing
 * executed or changed. Code `SANDBOX_CEILING_EXCEEDED`.
 */
export class SandboxCeilingError extends HarnessError {
  override readonly code = 'SANDBOX_CEILING_EXCEEDED'
  /** The rejected mode. */
  readonly mode: SandboxMode
  /** The session ceiling the mode exceeds. */
  readonly ceiling: SandboxMode

  /**
   * @param mode - the rejected mode.
   * @param ceiling - the session ceiling.
   * @param subject - what asked for the mode, as the message names it.
   */
  constructor(mode: SandboxMode, ceiling: SandboxMode, subject: string) {
    super(`${subject} "${mode}" exceeds this session's sandbox ceiling "${ceiling}". Whoever set up this session (for example a teacher for a lesson) fixed that ceiling and no approval can lift it, so continue within "${ceiling}" or explain the limit to the user`, 'SANDBOX_CEILING_EXCEEDED')
    this.name = 'SandboxCeilingError'
    this.mode = mode
    this.ceiling = ceiling
  }
}
