import { describe, expect, it } from 'vitest'
import { resolveClientBuildEnvironment } from '../../../scripts/client-build-environment.ts'
import { MORAN_CLIENT_TITLE } from '../scripts/moran-app.mjs'

const metadata = { DSH_CLIENT_COMMIT_HASH: '1234567', DSH_CLIENT_VERSION: '0.2.2-rc.5' }

describe('MoRanCode 창 제목', () => {
  it.each(['local', 'official'] as const)('%s 프로필 빌드가 DSH_CLIENT_TITLE을 싣는다', (profile) => {
    expect(resolveClientBuildEnvironment(metadata, profile).DSH_CLIENT_TITLE).toBe(MORAN_CLIENT_TITLE)
  })

  it('프로필 없는 빌드도 창 제목을 싣고, 상속한 값이 있으면 그것을 쓴다', () => {
    expect(resolveClientBuildEnvironment({}, undefined)).toEqual({ DSH_CLIENT_TITLE: MORAN_CLIENT_TITLE })
    expect(resolveClientBuildEnvironment({ DSH_CLIENT_TITLE: 'Other' }, undefined)).toEqual({ DSH_CLIENT_TITLE: 'Other' })
  })

  it('local 프로필은 공식 브랜드 프로필 값을 싣지 않는다', () => {
    expect(resolveClientBuildEnvironment(metadata, 'local').DSH_CLIENT_BUILD_PROFILE).toBe('local')
  })
})
