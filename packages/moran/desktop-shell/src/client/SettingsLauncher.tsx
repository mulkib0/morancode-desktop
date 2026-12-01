/**
 * Rail settings tile. Occupies `settings.launcher`, the seat ui-settings-general's
 * settings shell renders in place of its own trigger, so the gear opens the
 * same settings dialog the upstream sidebar row opened. The seat is the only
 * place the shell hands out its opener, so the tile also lends that opener
 * to the plugin for the account menu's settings row.
 */
import { useEffect, useRef } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MoranSettingsLauncherProps } from './contract.ts'
import { ShellIcon } from './icons.tsx'
import css from './MoranSidebar.module.css'

/**
 * Render the gear tile; it reads as selected while the settings dialog is open.
 * @param props - launcher owner share (open state, opener, effective shortcut), the opener binding, and the locale seat.
 * @returns the tile.
 */
export function SettingsLauncher({ settingsOpen, openSettings, settingsShortcut, bindOpenSettings, t }: MoranSettingsLauncherProps) {
  // The bound function stays the same while mounted and calls whichever opener the latest render received.
  const latest = useRef(openSettings)
  latest.current = openSettings
  useEffect(() => {
    bindOpenSettings((sectionId) => { latest.current(sectionId) })
    return () => { bindOpenSettings(null) }
  }, [bindOpenSettings])
  return (
    <Tooltip label={t('settings')} shortcutKeys={settingsShortcut?.keys} delayMs={500} side="right" portal disabled={settingsOpen}>
      <button
        type="button"
        className={css.tile}
        data-on={settingsOpen || undefined}
        aria-label={t('settings')}
        aria-keyshortcuts={settingsShortcut?.aria}
        aria-haspopup="dialog"
        aria-expanded={settingsOpen}
        onClick={() => { openSettings() }}
      >
        <ShellIcon name="gear" size={18} />
      </button>
    </Tooltip>
  )
}
