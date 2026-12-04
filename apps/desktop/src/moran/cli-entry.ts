/**
 * 앱에 실리는 `morancode` 진입점(`runtime/cli/moran-cli.js`). 실행기(`cli/morancode`, `.cmd`)가 이 파일을 Electron의 Node 모드로 띄운다.
 * `app.asar/dsh`의 Host CLI는 플러그인 관리일 때만 불러온다.
 */

import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runMoranCli } from './cli.ts'

const runtimeDir = join(resolve(import.meta.dirname, '../..'), 'app.asar', 'dsh')

process.exitCode = await runMoranCli({
  argv: process.argv.slice(2),
  // 빌드가 앱 버전을 넣는다(tsdown.config.ts). 묶지 않은 소스에는 값이 없다.
  version: process.env.MORAN_APP_VERSION ?? '0.0.0',
  env: process.env,
  stdout: (text) => { process.stdout.write(text) },
  stderr: (text) => { process.stderr.write(text) },
  runPlugin: async (args) => {
    process.argv = [...process.argv.slice(0, 2), ...args]
    const entry = join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
    const host = await import(pathToFileURL(entry).href) as { launchDesktopCli(runtimeDir: string): Promise<void> }
    await host.launchDesktopCli(runtimeDir)
  },
})
