/** MoRanCode brand occupants: sidebar mark and name, the blank-home mark, and the layer hiding the home whale. */
import type { ReactNode } from 'react'
import type { HeroBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { MoranMark, MoranWordmark } from './Logo.tsx'

/**
 * Render the tile mark at the edge the sidebar shell requests (rail top: 28, wordmark row: 24).
 * @param props - Host-supplied mark presentation.
 * @returns the MoRanCode mark.
 */
export function MoranBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <MoranMark size={size} />
}

/**
 * Render the wordmark; its height follows the seat's font size.
 * @returns the MoRanCode wordmark.
 */
export function MoranBrandName() {
  return <MoranWordmark />
}

/**
 * Render the mark before the blank-home headline in place of the whale fish.
 * @param props - Requested edge and the host class keeping the headline geometry.
 * @returns the MoRanCode mark.
 */
export function MoranHeroMark({ size, className }: HeroBrandMarkOwnerProps) {
  return <MoranMark size={size} className={className} />
}

/**
 * Shadow the official `pixel-whale` home frame layer: pass the scroll body through unchanged.
 * @param props - The wrapped scroll body.
 * @returns the children without decoration.
 */
export function HeroFramePassThrough({ children }: { children?: ReactNode }) {
  return <>{children}</>
}
