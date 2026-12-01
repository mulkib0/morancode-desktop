/** The sidebar's app version mirrors the packaging constant until the shell supplies one at runtime. */
import { describe, expect, it } from 'vitest'
import { MORAN_DISPLAY_VERSION } from '../../../../apps/desktop/scripts/moran-app.mjs'
import { MORAN_APP_VERSION } from '../src/client/app-version.ts'

describe('MORAN_APP_VERSION', () => {
  it('matches MORAN_DISPLAY_VERSION of apps/desktop/scripts/moran-app.mjs', () => {
    expect(MORAN_APP_VERSION).toBe(MORAN_DISPLAY_VERSION)
  })
})
