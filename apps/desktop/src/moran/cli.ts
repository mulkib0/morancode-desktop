/**
 * `morancode` 명령의 실행. 인자를 먼저 보고(`cli-args.ts`), 플러그인 관리만 Host 패키지의 CLI로 넘긴다.
 * 홈은 앱과 같은 규칙으로 정한다: `credentials.json`으로 계정·로컬을 판정하고 폴더 자리는 `desktop-home.ts`에서 받는다.
 * 폴더 이름은 앱이 시작할 때만 옮기므로 여기서는 지금 있는 폴더를 쓴다.
 */

import { decideMoranStartup } from './account.ts'
import { MORAN_COMMAND_NAME } from './command-name.ts'
import { MORAN_CLI_HELP, MORAN_CLI_SIGN_IN, MORAN_PROFILE, parseMoranCliArgs } from './cli-args.ts'
import { resolveMoranHome } from './config.ts'
import { moranCredentialsPath, readMoranCredentials } from './credentials.ts'
import { currentMoranDesktopHome, moranDesktopHomePaths } from './desktop-home.ts'
import { moranLocalStartPath, readMoranLocalStart } from './local-start.ts'
import { MORAN_NAME_ENVIRONMENT } from './product-names.ts'

/** 명령이 쓰는 바깥 것. */
export interface MoranCliOptions {
  readonly argv: readonly string[]
  readonly version: string
  readonly env: NodeJS.ProcessEnv
  readonly stdout: (text: string) => void
  readonly stderr: (text: string) => void
  /** 준비된 환경에서 upstream CLI를 `plugin` 인자로 실행한다. 프로세스를 스스로 끝낸다. */
  readonly runPlugin: (args: readonly string[]) => Promise<void>
}

/**
 * 앱이 지금 쓰는 홈.
 * @param env - `MORAN_HOME`·`QWEN_HOME`을 읽을 환경.
 * @returns 절대 경로. 앱이 환영 창을 띄울 상태(로그인 없음)면 undefined.
 */
export function resolveMoranCliHome(env: NodeJS.ProcessEnv): string | undefined {
  const moranHome = resolveMoranHome(env)
  const decision = decideMoranStartup(
    readMoranCredentials(moranCredentialsPath(moranHome)), readMoranLocalStart(moranLocalStartPath(moranHome)),
  )
  if (decision.kind === 'sign-in') return undefined
  return currentMoranDesktopHome(moranDesktopHomePaths(moranHome, decision.kind === 'local' ? 'local' : decision.account))
}

/**
 * @param options - 인자, 버전, 환경, 출력, 플러그인 실행기.
 * @returns 종료 코드: 성공 0, 로그인 없음·플러그인 명령 오류 1, 받지 않는 인자 2.
 */
export async function runMoranCli(options: MoranCliOptions): Promise<number> {
  const invocation = parseMoranCliArgs(options.argv)
  switch (invocation.kind) {
    case 'help':
      options.stdout(MORAN_CLI_HELP)
      return 0
    case 'version':
      options.stdout(`${options.version}\n`)
      return 0
    case 'reject':
      options.stderr(`${MORAN_COMMAND_NAME}: ${invocation.lines.join('\n')}\n`)
      return 2
    case 'plugin': {
      const home = resolveMoranCliHome(options.env)
      if (home === undefined) {
        options.stderr(`${MORAN_COMMAND_NAME}: ${MORAN_CLI_SIGN_IN}\n`)
        return 1
      }
      Object.assign(options.env, MORAN_NAME_ENVIRONMENT, { DSH_HOME: home })
      try {
        await options.runPlugin(['plugin', '--profile', MORAN_PROFILE, ...invocation.args])
      } catch (error) {
        // 잡지 않으면 Node가 설치 경로가 담긴 스택을 그대로 찍는다.
        const message = error instanceof Error ? error.message : String(error)
        options.stderr(`${message.startsWith(`${MORAN_COMMAND_NAME}: `) ? '' : `${MORAN_COMMAND_NAME}: `}${message}\n`)
        return 1
      }
      return 0
    }
    default:
      invocation satisfies never
      throw new Error('morancode: 알 수 없는 인자 판정')
  }
}
