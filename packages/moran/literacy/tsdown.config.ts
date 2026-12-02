import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname, ['lib/types/index.js', 'lib/types/authoring/index.js', 'lib/types/classroom/index.js', 'lib/types/runtime/lesson-scope.js'], { hostPhase: true })
