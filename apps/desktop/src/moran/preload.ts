/**
 * 작업 창 preload의 `window.moran`(계정 정보, 로그아웃·계정 전환·다시 로그인, 앱 버전). `dsh-app://app/` 맨 위 프레임에서만 노출한다.
 * 계정 정보에는 토큰과 원점을 넣지 않는다. main 쪽 처리기가 보낸 창·프레임을 다시 검사한다.
 */

import { contextBridge, ipcRenderer } from 'electron'
import type { MoranAccountInfo } from './account.ts'
import { MORAN_IPC, type MoranAccountActionResult } from './ipc.ts'

/** 웹 클라이언트가 보는 API. */
export interface MoranDesktopApi {
  account(): Promise<MoranAccountInfo | null>
  signOut(): Promise<MoranAccountActionResult>
  switchAccount(): Promise<MoranAccountActionResult>
  /** 모델 호출이 401을 받은 뒤: 확인 대화상자 → 이 컴퓨터의 로그인 정보 삭제 → 재시작(환영 창). */
  reauthenticate(): Promise<MoranAccountActionResult>
  /** 화면용 앱 버전(main의 `app.getVersion()`, 마지막 자리 세 자리: `1.0.051`). */
  appVersion(): Promise<string>
}

/** 작업 창 문서일 때만 `window.moran`을 단다. */
export function installMoranPreload(): void {
  if (location.protocol !== 'dsh-app:' || location.hostname !== 'app' || !process.isMainFrame) return
  const api: MoranDesktopApi = {
    account: () => ipcRenderer.invoke(MORAN_IPC.account) as Promise<MoranAccountInfo | null>,
    signOut: () => ipcRenderer.invoke(MORAN_IPC.signOut) as Promise<MoranAccountActionResult>,
    switchAccount: () => ipcRenderer.invoke(MORAN_IPC.switchAccount) as Promise<MoranAccountActionResult>,
    reauthenticate: () => ipcRenderer.invoke(MORAN_IPC.reauthenticate) as Promise<MoranAccountActionResult>,
    appVersion: () => ipcRenderer.invoke(MORAN_IPC.appVersion) as Promise<string>,
  }
  contextBridge.exposeInMainWorld('moran', api)
}
