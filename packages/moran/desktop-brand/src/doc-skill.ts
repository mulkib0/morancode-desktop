/**
 * 프리셋의 `skill-filesystem` 행이 싣는 upstream 제품 문서 스킬(`dsh-doc`) 폴더를 MoRanCode의 것(`morancode-doc`)으로 바꾼다.
 *
 * 프리셋 안 행에는 패치가 닿지 않아(`moran.patch.yml`은 Loader 행의 id만 덮는다) 설정이 풀린 뒤의 `internal/config`
 * waterfall에서 값만 바꾼다. 원본 설정은 그대로라 프리셋 보기와 저장은 upstream과 같다. `moran.patch.yml`이 프리셋 행에
 * `inject: [moranDocSkill]`을 더해, 프리셋이 이 리스너보다 먼저 뜨지 않게 한다.
 */
import type { Context } from '@deepseek-ai/cordis'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'

/** 프리셋 행이 기다리는 서비스 이름. 값에는 뜻이 없고 리스너가 올라갔다는 표시다. */
export const MORAN_DOC_SKILL_SERVICE = 'moranDocSkill'

/** upstream 제품 문서 스킬을 싣는 패키지. 스킬은 그 패키지의 `skills` 폴더에 있다. */
const UPSTREAM_PACKAGE = '@deepseek-ai/dsh-agent-preset'

/** 이 플러그인이 올린 표시. */
export interface MoranDocSkill {
  /** 대신 싣는 스킬 폴더의 절대 경로. */
  readonly root: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** `morancode-doc`이 실리는 폴더. */
    moranDocSkill: MoranDocSkill
  }
}

/**
 * @param dir - 설정된 스킬 폴더.
 * @returns upstream 패키지의 `skills` 폴더인지.
 */
function isUpstreamSkillRoot(dir: string): boolean {
  if (!isAbsolute(dir) || basename(resolve(dir)) !== 'skills') return false
  let manifest: string
  try {
    manifest = readFileSync(join(dirname(resolve(dir)), 'package.json'), 'utf8')
  } catch {
    // 사용자가 더한 폴더처럼 패키지가 아닌 자리는 upstream 폴더가 아니다.
    return false
  }
  return (JSON.parse(manifest) as { name?: unknown }).name === UPSTREAM_PACKAGE
}

/**
 * `customSkillDirs`에 든 upstream 폴더를 이 패키지의 `skills` 폴더로 바꾼다.
 * @param ctx - 플러그인 컨텍스트. 리스너와 서비스는 이 fiber와 함께 없어진다.
 */
export function applyDocSkill(ctx: Context): void {
  const root = join(dirname(createRequire(import.meta.url).resolve('@morancode/desktop-brand/package.json')), 'skills')
  ctx.on('internal/config', (_fiber, next) => {
    const config: unknown = next()
    if (typeof config !== 'object' || config === null || !('customSkillDirs' in config)) return config
    const dirs: unknown = config.customSkillDirs
    if (!Array.isArray(dirs) || !dirs.some(dir => typeof dir === 'string' && isUpstreamSkillRoot(dir))) return config
    return { ...config, customSkillDirs: dirs.map((dir: unknown) => typeof dir === 'string' && isUpstreamSkillRoot(dir) ? root : dir) }
  }, { prepend: true })
  ctx.provide(MORAN_DOC_SKILL_SERVICE, { root } satisfies MoranDocSkill)
}
