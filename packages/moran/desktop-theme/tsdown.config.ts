import { clientBundle } from '../../client/tsdown.client.ts'
import { kopubFontFacePlugin } from './font-face-plugin.ts'

const base = clientBundle(import.meta.dirname, ['lib/types/index.js'])

/** The shared preset plus the KoPub face generator on the browser bundle. */
export default ((inline) => base(inline).map(config => config.platform === 'browser'
  ? { ...config, plugins: [kopubFontFacePlugin(import.meta.dirname), ...[config.plugins ?? []].flat()] }
  : config)) satisfies typeof base
