/** 피드 바탕 주소를 주는 패키징 환경 변수. */
export const MORAN_UPDATE_FEED_ENV: 'MORAN_DESKTOP_UPDATE_FEED_URL'

/** 피드를 둘 수 있는 유일한 호스트. */
export const MORAN_UPDATE_FEED_HOST: 'dl.moran.school'

/**
 * 서명된 빌드에 실을 자동 업데이트 피드.
 * @param env - 패키징 환경.
 * @param platform - 대상 플랫폼.
 * @param arch - 대상 아키텍처.
 * @param unsigned - 서명 없는 빌드인지.
 * @returns 서명된 빌드에 값이 있으면 피드 주소와 채널, 아니면 undefined.
 */
export function resolveMoranUpdateFeed(
  env: NodeJS.ProcessEnv, platform: NodeJS.Platform, arch: string, unsigned: boolean,
): { publicUrl: string; channel: 'nightly' | 'stable' } | undefined
