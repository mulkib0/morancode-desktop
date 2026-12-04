/**
 * Host loader entry for `@morancode/desktop-brand`: contributes the MoRanCode
 * boot-screen rows (`boot-mark.ts`) to every index render and boot payload,
 * puts the MoRanCode name in model requests (`prompt-identity.ts`), and replaces
 * the upstream product-documentation skill (`doc-skill.ts`).
 */
import type { Context } from '@deepseek-ai/cordis'
// Type-only: pulls the `webserver/index-inject` event merge.
import type {} from '@deepseek-ai/dsh-host-webserver'
import { BOOT_MARK_INJECTIONS } from './boot-mark.ts'
import { applyDocSkill } from './doc-skill.ts'
import { applyPromptIdentity } from './prompt-identity.ts'

/**
 * Push the boot-screen rows ahead of later rows, so the Desktop page applies
 * them before it awaits any external script row.
 * @param ctx - Host plugin context; the listener is removed with its fiber.
 */
export function apply(ctx: Context): void {
  ctx.on('webserver/index-inject', (table) => { table.push(...BOOT_MARK_INJECTIONS) }, { prepend: true })
  applyDocSkill(ctx)
  ctx.inject(['systemPrompt', 'agents'], applyPromptIdentity)
}
