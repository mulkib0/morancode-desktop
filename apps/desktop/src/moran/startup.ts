/**
 * Host보다 앞서는 MoRan 로그인 단계. `main.ts`의 부트스트랩이 `main()` 전에 부른다.
 * 1. `credentials.json`만 보고(네트워크 없음) 앱을 열 수 있는 계정인지 판정한다.
 * 2. 아니면 환영 창에서 기기 로그인을 받는다. 창을 닫으면 앱을 끝낸다.
 * 3. `process.env.DSH_HOME`을 `<MORAN_HOME>/accounts/<key>/dsh`로 정한다. `main()`의 `resolveDesktopPaths()`와 Host가 이 값을 그대로 쓴다.
 * 로그인 뒤 환영 창은 "로그인을 마무리하는 중" 상태로 남아 있다가 작업 창이 처음 보일 때 닫힌다.
 */

import { app, BrowserWindow, clipboard, shell } from 'electron'
import type { DesktopLocale } from '../locale.ts'
import { WELCOME_IPC } from '../welcome-api.ts'
import { openWelcomeWindow } from '../welcome-window.ts'
import { decideMoranStartup, moranDshHome, type MoranAccountInfo, type MoranActiveAccount } from './account.ts'
import { getMoranPublicUrl, resolveMoranHome } from './config.ts'
import { moranCredentialsPath, readMoranCredentials } from './credentials.ts'
import { MoranLoginController } from './login-controller.ts'

let activeAccount: MoranActiveAccount | undefined

/** @returns 이 실행이 쓰는 계정. `ensureMoranAccount`가 끝나기 전에는 null. */
export function moranAccountInfo(): MoranAccountInfo | null {
  return activeAccount?.info ?? null
}

/**
 * 앱을 열 수 있는 계정을 정하고 `DSH_HOME`을 그 계정 폴더로 둔다.
 * 실행 중에 바깥에서 준 `DSH_HOME`도 덮는다(계정마다 대화가 섞이지 않게 하려는 것).
 * @param locale - 환영 창 문구를 고를 셸 로케일.
 * @returns 계정이 정해진 뒤. 사용자가 환영 창을 닫으면 끝나지 않고 앱이 종료된다.
 */
export async function ensureMoranAccount(locale: DesktopLocale): Promise<void> {
  const moranHome = resolveMoranHome()
  const credentialsPath = moranCredentialsPath(moranHome)
  const decision = decideMoranStartup(readMoranCredentials(credentialsPath))
  const account = decision.kind === 'ready' ? decision.account : await signInThroughWelcome(locale, credentialsPath)
  activeAccount = account
  process.env.DSH_HOME = moranDshHome(moranHome, account)
}

async function signInThroughWelcome(locale: DesktopLocale, credentialsPath: string): Promise<MoranActiveAccount> {
  // 창이 열리기 전에 만든 상태도 열린 뒤의 창으로 보낸다.
  const target: { window?: BrowserWindow } = {}
  const controller = new MoranLoginController({
    publicUrl: getMoranPublicUrl(),
    credentialsPath,
    // 개발 실행에서 MORAN_DESKTOP_OPEN_BROWSER=0이면 브라우저를 열지 않는다(화면 확인용, DSH_DESKTOP_OPEN_DEVTOOLS와 같은 꼴).
    openExternal: url => !app.isPackaged && process.env.MORAN_DESKTOP_OPEN_BROWSER === '0' ? Promise.resolve() : shell.openExternal(url),
    writeClipboard: text => clipboard.writeText(text),
    publish: (view) => {
      const window = target.window
      if (window !== undefined && !window.isDestroyed()) window.webContents.send(WELCOME_IPC.state, view)
    },
  })
  let signedIn = false
  const welcome = await openWelcomeWindow(locale, {
    analyticsEnabled: () => Promise.resolve(false),
    takeNotice: () => Promise.resolve(undefined),
    startSignIn: () => controller.start(),
    cancelSignIn: id => controller.cancel(id),
    copySignInLink: id => controller.copyLink(id),
    // MoRan 환영 창에는 API 키 입력과 건너뛰기가 없다.
    saveApiKey: () => Promise.resolve({ ok: false }),
    skip: () => Promise.reject(new Error('moran welcome: sign-in is required')),
  })
  target.window = welcome
  const focus = (): void => {
    if (welcome.isDestroyed()) return
    if (welcome.isMinimized()) welcome.restore()
    welcome.show()
    welcome.focus()
  }
  // main()의 단일 인스턴스 처리기는 아직 없다. 두 번째 실행은 이 창을 앞으로 가져온다.
  app.on('second-instance', focus)
  welcome.once('closed', () => {
    app.off('second-instance', focus)
    controller.dispose()
    if (!signedIn) app.quit()
  })
  const account = await controller.signedIn
  signedIn = true
  closeWhenWorkspaceShows(welcome)
  return account
}

/** 작업 창(다음에 보이는 BrowserWindow)이 뜨면 환영 창을 닫는다. 그 사이 Host가 뜨는 동안 대기 화면이 보인다. */
function closeWhenWorkspaceShows(welcome: BrowserWindow): void {
  const watch = (_event: Electron.Event, created: BrowserWindow): void => {
    created.once('show', () => {
      app.off('browser-window-created', watch)
      if (!welcome.isDestroyed()) welcome.close()
    })
  }
  app.on('browser-window-created', watch)
  welcome.once('closed', () => { app.off('browser-window-created', watch) })
}
