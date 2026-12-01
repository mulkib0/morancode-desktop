/**
 * 작업 창이 부르는 MoRan 계정 동작(`window.moran`): 계정 정보 읽기, 로그아웃, 계정 전환, 다시 로그인, 앱 버전.
 * 로그아웃과 계정 전환은 같은 순서다: 확인 대화상자 → 서버 토큰 끊기(실패해도 진행) → `credentials.json` 삭제 → 앱 재시작.
 * `credentials.json`은 moran CLI와 같이 쓰므로 CLI도 함께 로그아웃된다.
 * 다시 로그인(모델 호출 401 뒤)은 서버가 이미 토큰을 거절했으므로 토큰 끊기를 건너뛴다. 그 사이 CLI가 다른 계정으로
 * 로그인해 `credentials.json`이 이 실행의 계정과 다르면 지우지 않고 재시작만 한다(새 계정으로 열린다).
 */

import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { UpdateDialogOptions } from '../update-dialog.ts'
import type { MoranAccountInfo } from './account.ts'
import { clearMoranCredentials, moranCredentialsPath, readMoranCredentials } from './credentials.ts'
import { revokeMoranToken } from './device-flow.ts'
import type { MoranShellMessages } from './messages.ts'
import { MORAN_IPC, type MoranAccountActionResult } from './ipc.ts'
import { moranDisplayVersion } from './version.ts'

/** main.ts가 넘기는 것. */
export interface MoranAccountActionsOptions {
  /** 작업 창의 맨 위 프레임이 아니면 던진다. */
  assertSender(event: IpcMainInvokeEvent): unknown
  /** 셸 대화상자(업데이트 대화상자와 같은 꼴). */
  show(options: UpdateDialogOptions): Promise<Electron.MessageBoxReturnValue>
  messages(): MoranShellMessages
  account(): MoranAccountInfo | null
  /** 확인 없이 앱을 다시 시작한다. */
  restart(): void
  /** 실행 중인 앱의 semver 버전(`resolveMoranAppVersion`). 작업 창에는 화면용 세 자리로 넘긴다. */
  readonly appVersion: string
  /** 테스트가 바꿔 끼우는 `credentials.json` 경로. */
  readonly credentialsPath?: () => string
}

/** 확인 대화상자를 거쳐 재시작으로 끝나는 계정 동작. */
export type MoranAccountActionKind = 'sign-out' | 'switch' | 'reauthenticate'

/**
 * @param options - 보낸 쪽 검사, 대화상자, 재시작.
 * @param kind - 대화상자 문구와 서버 토큰 끊기 여부.
 * @returns 사용자가 고른 결과.
 */
export async function runMoranSignOut(
  options: MoranAccountActionsOptions, kind: MoranAccountActionKind,
): Promise<MoranAccountActionResult> {
  const m = options.messages()
  const copy = {
    'sign-out': { title: m.signOutTitle, detail: m.signOutBody, confirm: m.signOutConfirm },
    'switch': { title: m.switchTitle, detail: m.switchBody, confirm: m.switchConfirm },
    'reauthenticate': { title: m.reauthTitle, detail: m.reauthBody, confirm: m.reauthConfirm },
  }[kind]
  const { title } = copy
  const result = await options.show({
    type: kind === 'reauthenticate' ? 'warning' : 'question', title, message: title,
    detail: copy.detail,
    buttons: [copy.confirm, m.cancel],
    defaultId: 0, cancelId: 1,
  })
  if (result.response !== 0) return 'cancelled'
  const path = options.credentialsPath?.() ?? moranCredentialsPath()
  const stored = readMoranCredentials(path)
  if (kind === 'reauthenticate') {
    const running = options.account()?.username
    if (stored === undefined || (running !== undefined && stored.username?.trim() !== running)) {
      options.restart()
      return 'restarting'
    }
  } else if (stored !== undefined) {
    await revokeMoranToken({ publicUrl: stored.publicUrl, token: stored.token })
  }
  try {
    clearMoranCredentials(path)
  } catch (error) {
    console.error('moran sign-out: could not delete credentials', error instanceof Error ? error.message : String(error))
    await options.show({ type: 'error', title, message: m.accountActionFailed, buttons: [m.cancel], cancelId: 0 })
    return 'cancelled'
  }
  options.restart()
  return 'restarting'
}

/**
 * 작업 창용 IPC 처리기를 단다.
 * @param options - 보낸 쪽 검사, 대화상자, 재시작.
 * @returns 처리기를 떼는 함수.
 */
export function installMoranAccountActions(options: MoranAccountActionsOptions): () => void {
  let running: Promise<MoranAccountActionResult> | undefined
  const once = (kind: MoranAccountActionKind): Promise<MoranAccountActionResult> => {
    // 두 번 눌러도 대화상자는 하나만 뜬다.
    running ??= runMoranSignOut(options, kind).finally(() => { running = undefined })
    return running
  }
  ipcMain.handle(MORAN_IPC.account, (event) => { options.assertSender(event); return options.account() })
  ipcMain.handle(MORAN_IPC.signOut, (event) => { options.assertSender(event); return once('sign-out') })
  ipcMain.handle(MORAN_IPC.switchAccount, (event) => { options.assertSender(event); return once('switch') })
  ipcMain.handle(MORAN_IPC.reauthenticate, (event) => { options.assertSender(event); return once('reauthenticate') })
  ipcMain.handle(MORAN_IPC.appVersion, (event) => { options.assertSender(event); return moranDisplayVersion(options.appVersion) })
  return () => {
    for (const channel of Object.values(MORAN_IPC)) ipcMain.removeHandler(channel)
  }
}
