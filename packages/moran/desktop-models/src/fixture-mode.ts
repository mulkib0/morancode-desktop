/** 개발용 fixture 모드 판정(플러그인 진입점 밖의 내부 모듈). */
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * 개발용 fixture 모드를 켤 수 있는지. `MORAN_MODELS_FIXTURE=1`이고, `NODE_ENV`가 `production`이 아니고,
 * 이 모듈이 git 체크아웃 안에서 로드됐을 때만 켠다. 설치된 앱(위쪽에 `.git`이 없음)에서는 켜지지 않는다.
 * @param env - 환경 변수.
 * @param modulePath - 이 모듈 파일 경로.
 * @returns 켤 수 있으면 true.
 */
export function fixtureModeAllowed(env: Readonly<Record<string, string | undefined>>, modulePath: string): boolean {
  if (env.MORAN_MODELS_FIXTURE !== '1' || env.NODE_ENV === 'production' || modulePath.includes('.asar')) return false
  for (let dir = dirname(modulePath); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return true
    if (dirname(dir) === dir) return false
  }
}
