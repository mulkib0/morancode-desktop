/**
 * `morancode` 명령이 받는 인자. 플러그인 관리(`plugin`)와 도움말·버전만 받는다(사용자 결정 2026-12-04).
 * upstream 프로필(web·headless·acp·sdk)은 MoRan 레이어 없이 뜨므로 실행하지 않는다.
 */

import { MORAN_COMMAND_NAME } from './command-name.ts'

/** 인자를 읽은 결과. `reject`의 줄은 stderr로 나간다. */
export type MoranCliInvocation =
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  /** `args`는 `plugin` 뒤의 인자에서 `--profile desktop`을 뺀 것이다. */
  | { readonly kind: 'plugin'; readonly args: readonly string[] }
  | { readonly kind: 'reject'; readonly lines: readonly string[] }

/** 앱이 쓰는 유일한 프로필. */
export const MORAN_PROFILE = 'desktop'

/** 앱에 로그인하지 않아 홈을 정할 수 없을 때. */
export const MORAN_CLI_SIGN_IN = '먼저 MoRanCode 앱에서 로그인해 주세요.'

/** `morancode --help`. */
export const MORAN_CLI_HELP = `MoRanCode 앱의 플러그인을 관리해요.

사용법
  ${MORAN_COMMAND_NAME} plugin <명령> [이름]

명령
  plugin list             설치된 목록을 봐요
  plugin add <이름>       새로 설치해요
  plugin remove <이름>    삭제해요
  plugin update [이름]    업데이트해요

옵션
  -h, --help              도움말을 봐요
  -V, --version           버전을 확인해요

설치·삭제·업데이트는 앱을 완전히 끈 뒤 실행해 주세요.
`

const reject = (...lines: string[]): MoranCliInvocation => ({ kind: 'reject', lines })

/**
 * @param argv - 실행 파일과 스크립트 뒤의 인자.
 * @returns 할 일, 또는 거부 이유.
 */
export function parseMoranCliArgs(argv: readonly string[]): MoranCliInvocation {
  const [first, ...rest] = argv
  if (first === '-h' || first === '--help') return { kind: 'help' }
  if (first === '-V' || first === '--version') return { kind: 'version' }
  if (first !== 'plugin') {
    return reject('플러그인만 관리할 수 있어요. 대화는 MoRanCode 앱에서 해 주세요.', `사용법: ${MORAN_COMMAND_NAME} --help`)
  }
  const args: string[] = []
  // 프로필은 위치와 상관없이 본다. pnpm에는 --profile이 없어 넘길 것이 없다.
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index] as string
    const profile = argument === '--profile' ? rest[++index] ?? '' : argument.startsWith('--profile=') ? argument.slice('--profile='.length) : undefined
    if (profile === undefined) args.push(argument)
    else if (profile.toLowerCase() !== MORAN_PROFILE) return reject('다른 프로필은 고를 수 없어요.', `사용법: ${MORAN_COMMAND_NAME} --help`)
  }
  if (args[0] === '-h' || args[0] === '--help') return { kind: 'help' }
  if (args.length === 0) return reject(`plugin 뒤에 명령을 적어 주세요. 예: ${MORAN_COMMAND_NAME} plugin list`)
  return { kind: 'plugin', args }
}
