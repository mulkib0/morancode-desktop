/**
 * In-memory pin choices for the rail's global panel tiles. Behaves as
 * ui-sidebar's panel pins do (packages/client/ui-sidebar/src/client/panel-pins.ts),
 * whose row the MoRan layer disables: every panel starts pinned, the choice
 * lasts until the page reloads, and the Plugins panel never unpins.
 */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

/** Panel whose tile always shows and never enters the More menu. */
export const FIXED_PANEL_ID = 'plugins'

/** The pin choices of one page load. */
export class PanelPins {
  /** Unpinned panel ids; ids of panels that are not registered stay listed. The snapshot keeps its reference until the list changes. */
  readonly unpinned = createSnapshotStore<readonly string[]>([])

  /**
   * Pin or unpin one panel tile; the fixed panel and a request that changes nothing are ignored.
   * @param id - Panel id.
   * @param pinned - Whether the tile shows on the rail.
   */
  readonly setPinned = (id: string, pinned: boolean): void => {
    const current = this.unpinned.getSnapshot()
    if (id === FIXED_PANEL_ID || pinned !== current.includes(id)) return
    this.unpinned.set(pinned ? current.filter(entry => entry !== id) : [...current, id])
  }
}
