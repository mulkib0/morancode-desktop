/**
 * 화면에 보이는 앱 버전. 앱은 semver(`1.0.51`)로 버전을 들고 비교하고, 사람에게는 마지막 자리를 세 자리로 채워(`1.0.051`) 보인다.
 * 규칙은 `apps/desktop/scripts/moran-app.mjs`의 `moranDisplayVersion`과 같다(`tests/moran-version.spec.ts`가 맞춰 본다).
 */

/**
 * @param version - `app.getVersion()` 같은 semver 앱 버전.
 * @returns 마지막 자리를 세 자리로 채운 버전. semver 꼴이 아니면 그대로.
 */
export function moranDisplayVersion(version: string): string {
  const match = /^(\d+\.\d+\.)(\d+)(.*)$/.exec(version)
  if (match === null) return version
  const [, head = '', patch = '', rest = ''] = match
  return `${head}${patch.padStart(3, '0')}${rest}`
}

/**
 * 실행 중인 앱의 semver 버전. 개발 실행의 `app.getVersion()`은 `apps/desktop/package.json`의 dsh 버전(`0.2.2-rc.5`)이라
 * 빌드가 main 묶음에 넣은 `MORAN_APP_VERSION`(`apps/desktop/tsdown.config.ts`)을 쓴다. 패키징 앱은 빌더가 같은 값을 넣은 `app.getVersion()`이다.
 * @param packaged - `app.isPackaged`.
 * @param appVersion - `app.getVersion()`.
 * @param buildVersion - 묶음에 들어간 `process.env.MORAN_APP_VERSION`. 묶지 않은 소스(테스트)에서는 없다.
 * @returns 앱 버전.
 */
export function resolveMoranAppVersion(packaged: boolean, appVersion: string, buildVersion: string | undefined): string {
  if (packaged || buildVersion === undefined) return appVersion
  return buildVersion
}
