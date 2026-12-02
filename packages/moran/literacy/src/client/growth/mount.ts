/**
 * 학생 허브 성장 지도 · 선생님 피드백 원천을 붙인다. 반 서비스 Remote `literacyClassroom`이 올라 있는 동안,
 * 허브가 학생 계정으로 다시 읽힐 때마다 내 제출(`mySubmissions`)을 다시 읽는다.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@morancode/literacy/remote'
import { hubRole, type HubSnapshot } from '../hub-source.ts'
import { createGrowthSource, type GrowthSource } from './source.ts'

/**
 * 성장 원천을 만들고 허브 읽기에 잇는다.
 * @param ctx - Client 플러그인 수명.
 * @param hub - 허브 스냅숏.
 * @returns 원천. 낸 뒤 `refresh`로 다시 읽는다.
 */
export function mountGrowth(ctx: Context, hub: HostObservable<HubSnapshot>): GrowthSource {
  const source = createGrowthSource()
  ctx.inject(['remote.literacyClassroom'], (scope) => {
    source.setRemote(scope.remote.literacyClassroom)
    scope.effect(() => () => { source.setRemote(null) }, 'moran-literacy: growth remote')
    const follow = (): void => {
      if (hubRole(hub.getSnapshot()) === 'student') void source.refresh()
    }
    scope.effect(() => hub.subscribe(follow), 'moran-literacy: growth follows hub')
    follow()
  })
  return source
}
