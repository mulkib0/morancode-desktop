/**
 * MoRanCode brand: fills the sidebar brand seats and the blank-home mark that
 * ui-brand-official and ui-conversation filled upstream, hides the home whale
 * frame layer, and shows the app version in General settings.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the locale plugin's Context merge (ctx.locale) the settings row's `locale` option resolves through.
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the SlotRegistry service merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the sidebar.brand.* SlotMap merges.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the conversation.hero.* SlotMap merges.
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the settings.general.item SlotMap merge and the `settings` namespace.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-general/client'
import appVersion from 'moran:app-version'
import { HeroFramePassThrough, MoranBrandMark, MoranBrandName, MoranHeroMark } from './Brand.tsx'
import type { MoranVersionInjected } from './contract.ts'
import { MoranAppVersionRow } from './SettingsRows.tsx'

/** Shadowing rank below the shipped occupants (lower renders). */
const SHADOW = -10

/** Required services. */
export const inject = ['slots', 'locale']

/**
 * Register the brand occupants, the whale-hiding layer, and the settings version row.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, MoranBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, MoranBrandName)
    }))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
    name: 'conversation.hero.brand.mark', priority: SHADOW,
  }, MoranHeroMark))
  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
    name: 'conversation.hero.frame', id: 'pixel-whale', priority: SHADOW,
  }, HeroFramePassThrough))
  // The Desktop shell's app.getVersion() wins once window.moran answers; browsers keep the build-time copy.
  // Both come from apps/desktop/scripts/moran-app.mjs. The settings row reads it when it renders.
  let currentAppVersion = appVersion
  const bridge = (window as { moran?: { appVersion?: () => Promise<string> } }).moran
  bridge?.appVersion?.().then((value) => { currentAppVersion = value }, (error: unknown) => {
    console.error('moran-brand: app version bridge failed', error)
  })
  const versions = (): MoranVersionInjected => ({ appVersion: currentAppVersion })
  // Same id and order as ui-settings-general's row; the lower priority shadows it.
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item', id: 'current-version', order: 100, priority: SHADOW, locale: 'settings', inject: versions,
  }, MoranAppVersionRow))
}
