/** 앱 버전 = 1.0.<달라진 기능·수정 개수>. 화면에는 마지막 자리를 세 자리로 채워 보인다. */
import { valid } from 'semver'
import { describe, expect, it } from 'vitest'
import { MORAN_CHANGES } from '../scripts/moran-changes.mjs'
import { MORAN_APP_VERSION, MORAN_DISPLAY_VERSION, moranDisplayVersion as buildDisplayVersion } from '../scripts/moran-app.mjs'
import { moranDisplayVersion, resolveMoranAppVersion } from '../src/moran/version.ts'

describe('MoRanCode Desktop 앱 버전', () => {
  it('마지막 자리는 달라진 기능·수정 목록의 개수이고 semver로 읽힌다', () => {
    expect(MORAN_APP_VERSION).toBe(`1.0.${String(MORAN_CHANGES.length)}`)
    expect(valid(MORAN_APP_VERSION)).toBe(MORAN_APP_VERSION)
  })

  it('목록의 줄은 기능 또는 수정이고 제목이 겹치지 않는다', () => {
    for (const change of MORAN_CHANGES) {
      expect(['feature', 'fix']).toContain(change.kind)
      expect(change.title.trim()).not.toBe('')
    }
    expect(new Set(MORAN_CHANGES.map(change => change.title)).size).toBe(MORAN_CHANGES.length)
  })

  it('화면용 버전은 마지막 자리를 세 자리로 채운다', () => {
    expect(moranDisplayVersion('1.0.0')).toBe('1.0.000')
    expect(moranDisplayVersion('1.0.7')).toBe('1.0.007')
    expect(moranDisplayVersion('1.0.51')).toBe('1.0.051')
    expect(moranDisplayVersion('1.0.1234')).toBe('1.0.1234')
    expect(moranDisplayVersion('1.0.5-rc.1')).toBe('1.0.005-rc.1')
    expect(moranDisplayVersion('dev')).toBe('dev')
  })

  it('빌드 쪽과 셸 쪽 규칙이 같다', () => {
    for (const version of ['1.0.0', '1.0.51', '1.0.1234', '1.0.5-rc.1', 'dev']) {
      expect(buildDisplayVersion(version)).toBe(moranDisplayVersion(version))
    }
    expect(MORAN_DISPLAY_VERSION).toBe(moranDisplayVersion(MORAN_APP_VERSION))
  })

  it('개발 실행은 빌드가 넣은 버전을, 패키징 앱은 app.getVersion()을 쓴다', () => {
    expect(resolveMoranAppVersion(false, '0.2.2-rc.5', '1.0.53')).toBe('1.0.53')
    expect(resolveMoranAppVersion(true, '1.0.53', '1.0.53')).toBe('1.0.53')
    // 묶지 않은 소스(테스트)에는 빌드 값이 없다.
    expect(resolveMoranAppVersion(false, '0.2.2-rc.5', undefined)).toBe('0.2.2-rc.5')
  })
})
