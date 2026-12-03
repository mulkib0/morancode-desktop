import type { ReactNode } from 'react'
import { ICON_MEDIUM_STROKE, ICON_REGULAR_STROKE } from './icons/index.tsx'
import type { IconProps } from './icons/props.ts'
import {
  BrowseOutlineArtwork, ChatLinesOutlineArtwork, FolderCloseArtwork,
} from './icons/shared-artwork.tsx'

/**
 * Reference domains with distinct composer and transcript glyphs, plus the
 * file types (spreadsheet, text document, PDF) the reference menu tells apart.
 */
export type ReferenceIconKind = 'session' | 'file' | 'sheet' | 'doc' | 'pdf' | 'folder'

/** Props shared by inline reference glyphs. */
export interface ReferenceIconProps extends IconProps {
  kind: ReferenceIconKind
}

interface WeightedReferenceIconProps extends ReferenceIconProps {
  strokeWidth: number
}

/** File-type outlines on a 16px grid: a ruled sheet, a folded page with text lines, a folded page with a P. */
const FILE_TYPE_PATHS = {
  sheet: ['M4 2.5h8A1.5 1.5 0 0 1 13.5 4v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V4A1.5 1.5 0 0 1 4 2.5z', 'M2.5 6.2h11M2.5 9.8h11M6.2 2.5v11'],
  doc: ['M4 2.5h5.5L12 5v8.5H4z', 'M9.5 2.5V5H12M6 8h4M6 10.5h4'],
  pdf: ['M4 2.5h5.5L12 5v8.5H4z', 'M9.5 2.5V5H12M6.3 11.5V7.8h1.3a1.1 1.1 0 0 1 0 2.2H6.3'],
} as const

/** Props of one file-type outline. */
interface FileTypeArtworkProps {
  kind: keyof typeof FILE_TYPE_PATHS
  size: number
  className: string | undefined
  strokeWidth: number
}

/**
 * Render one file-type outline.
 * @param props - File type, size, optional CSS class, and stroke width.
 * @returns The decorative current-color SVG glyph.
 */
function FileTypeArtwork({ kind, size, className, strokeWidth }: FileTypeArtworkProps): ReactNode {
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {FILE_TYPE_PATHS[kind].map(d => <path key={d} d={d} />)}
    </svg>
  )
}

/**
 * Render the icon that identifies one inline reference domain.
 * @param props - Reference kind, optional size, and optional CSS class.
 * @returns The corresponding decorative current-color SVG glyph.
 */
function ReferenceIconArtwork({ kind, size = 16, className, strokeWidth }: WeightedReferenceIconProps): ReactNode {
  switch (kind) {
    case 'session': return <ChatLinesOutlineArtwork size={size} className={className} strokeWidth={strokeWidth} />
    case 'file': return <BrowseOutlineArtwork size={size} className={className} strokeWidth={strokeWidth} />
    case 'sheet':
    case 'doc':
    case 'pdf': return <FileTypeArtwork kind={kind} size={size} className={className} strokeWidth={strokeWidth} />
    case 'folder': return <FolderCloseArtwork size={size} className={className} strokeWidth={strokeWidth} />
  }
}

/**
 * Render a regular one-pixel reference icon.
 * @param props - Reference kind, size, and optional class.
 * @returns The regular decorative reference glyph.
 */
export function ReferenceIconRegular(props: ReferenceIconProps): ReactNode {
  return <ReferenceIconArtwork {...props} strokeWidth={ICON_REGULAR_STROKE} />
}

/**
 * Render a medium 1.3px reference icon.
 * @param props - Reference kind, size, and optional class.
 * @returns The medium decorative reference glyph.
 */
export function ReferenceIconMedium(props: ReferenceIconProps): ReactNode {
  return <ReferenceIconArtwork {...props} strokeWidth={ICON_MEDIUM_STROKE} />
}
