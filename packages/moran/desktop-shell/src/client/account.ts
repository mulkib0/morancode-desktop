/**
 * The MoRan account bridge the Desktop preload exposes as `window.moran`
 * (apps/desktop/src/preload-app.ts). It exists only in the work window's
 * top frame; browsers and tests see `undefined`, and the shell then draws
 * no avatar and no name row.
 */

/** Account facts the sidebar draws. Tokens and addresses never cross the bridge. */
export interface MoranAccountInfo {
  /** Display name; null when the server sent none. */
  readonly name: string | null
  /** Account role. The alpha admits only teachers. */
  readonly role: 'teacher' | 'student'
  /** MoRan user id. */
  readonly username: string
  /** School name; null when absent. */
  readonly organization: string | null
}

/** Outcome of the shell-owned sign-out and switch-account confirmation dialogs. */
export type MoranAccountActionResult = 'cancelled' | 'restarting'

/** Methods of `window.moran`; every call goes through IPC to the main process. */
export interface MoranDesktopApi {
  /** Account of this run, fixed at app start. */
  account(): Promise<MoranAccountInfo | null>
  /** Confirm, then revoke the token, delete credentials, and restart the app. */
  signOut(): Promise<MoranAccountActionResult>
  /** Same as signOut with switch-account wording; the restart lands on the welcome window. */
  switchAccount(): Promise<MoranAccountActionResult>
  /** After a model call is rejected with 401: confirm, delete this computer's sign-in, and restart to the welcome window. */
  reauthenticate(): Promise<MoranAccountActionResult>
  /** The Desktop app version for display: `app.getVersion()` with the patch padded to three digits (`1.0.051`). */
  appVersion(): Promise<string>
}

declare global {
  interface Window {
    /** MoRan account bridge; present only in the Desktop work window. */
    moran?: MoranDesktopApi
  }
}

/**
 * Read the run's account once and hand it to the publisher.
 * @param api - `window.moran`.
 * @param publish - receives the account, or null when the bridge has none or refuses the caller.
 */
export function loadAccount(api: MoranDesktopApi, publish: (account: MoranAccountInfo | null) => void): void {
  api.account().then(publish, (error: unknown) => {
    // The main process rejects only an untrusted sender; draw no account rather than guess one.
    console.error('moran-shell: account bridge failed', error)
    publish(null)
  })
}

/**
 * First visible character of the display name, falling back to the user id.
 * @param account - account to abbreviate.
 * @returns one grapheme for the avatar.
 */
export function accountInitial(account: MoranAccountInfo): string {
  const source = account.name?.trim() || account.username.trim()
  const first = new Intl.Segmenter().segment(source)[Symbol.iterator]().next()
  return first.done === true ? '' : first.value.segment
}
