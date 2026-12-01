/**
 * 터미널 명령 관리가 설치하는 명령 이름. 원본 dsh와 겹치지 않게 `morancode`로 둔다(사용자 결정 2026-12-01).
 *
 * 이름이 박힌 곳: macOS 링크 `/usr/local/bin/morancode`, 앱 안 실행기 `runtime/cli/bin/morancode`(`.cmd`, 원본은 `cli/morancode*`),
 * 소유 기록 `.morancode-desktop-command.json`(`command-installation.ts`가 명령 이름으로 짓는다),
 * Windows PATH 검사(`scripts/command-path.ps1`), 셸 문구(`locale.ts`의 `cliCommand*`).
 * 원본 dsh가 쓰는 `/usr/local/bin/dsh`와 `.dsh-desktop-command.json`은 읽지도 쓰지도 않는다.
 * 명령 관리 작업자(`command-manager-entry.ts`)가 묶어 가므로 다른 모듈을 가져오지 않는다.
 */

/** 사용자가 터미널에 치는 이름. `scripts/moran-app.mjs`의 `MORAN_COMMAND_NAME`과 같아야 한다(`tests/moran-command.spec.ts`가 본다). */
export const MORAN_COMMAND_NAME = 'morancode'
