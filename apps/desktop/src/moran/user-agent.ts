/**
 * 바깥 서버(모델 제공자, MoRan 게이트웨이, web_fetch)에 알리는 앱의 User-Agent. Host에 `DSH_USER_AGENT`로 넘기면
 * `packages/llm/llm/src/attribution.ts`가 기본 값(`deepseek-harness/…`) 대신 이 값을 통째로 쓴다.
 */

/** Host가 User-Agent를 읽는 환경 변수. */
export const MORAN_USER_AGENT_ENV = 'DSH_USER_AGENT'

/**
 * @param version - 앱의 semver 버전(`1.0.<n>`).
 * @returns `MoRanCode-Desktop/<버전> (+https://www.moran.school)`.
 */
export function moranUserAgent(version: string): string {
  return `MoRanCode-Desktop/${version} (+https://www.moran.school)`
}
