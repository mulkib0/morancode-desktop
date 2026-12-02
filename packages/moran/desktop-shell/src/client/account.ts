/**
 * The MoRan account bridge the Desktop preload exposes as `window.moran`
 * (apps/desktop/src/preload-app.ts). It exists only in the work window's
 * top frame; browsers and tests see `undefined`, and the shell then draws
 * no account control. A run started without signing in (API key only)
 * has the bridge but no account.
 */

/** Account facts the sidebar draws. Tokens and addresses never cross the bridge. */
export interface MoranAccountInfo {
  /** Display name; null when the server sent none. */
  readonly name: string | null
  /** Account role; the Desktop shell admits only these two. */
  readonly role: 'teacher' | 'student'
  /** MoRan user id. */
  readonly username: string
  /** School name; null when absent. */
  readonly organization: string | null
  /** Name of the student's classroom; null for teachers, students without one, and sign-ins saved by the moran CLI. */
  readonly classroom: string | null
}

/** What the shell knows about this run's sign-in. */
export type MoranAccountState =
  /** No bridge, no answer yet, or the main process refused the caller: no account control is drawn. */
  | { readonly kind: 'unknown' }
  /** The bridge answered that this run started without signing in. */
  | { readonly kind: 'local' }
  /** The run's signed-in account. */
  | { readonly kind: 'account'; readonly account: MoranAccountInfo }

/** The state before the bridge answers, and the lasting state in browsers. */
export const ACCOUNT_UNKNOWN: MoranAccountState = { kind: 'unknown' }

/** Outcome of the shell-owned sign-in, sign-out, and switch-account confirmation dialogs. */
export type MoranAccountActionResult = 'cancelled' | 'restarting'

/** Methods of `window.moran`; every call goes through IPC to the main process. */
export interface MoranDesktopApi {
  /** Account of this run, fixed at app start; null when the run started without signing in. */
  account(): Promise<MoranAccountInfo | null>
  /**
   * In a run without an account: confirm, forget the choice to start without signing in, and restart to the welcome
   * window. Resolves `cancelled` in a signed-in run.
   */
  signIn(): Promise<MoranAccountActionResult>
  /** Confirm, then revoke the token, delete credentials, and restart the app. */
  signOut(): Promise<MoranAccountActionResult>
  /** Same as signOut with switch-account wording; the restart lands on the welcome window. */
  switchAccount(): Promise<MoranAccountActionResult>
  /** After a model call is rejected with 401: confirm, delete this computer's sign-in, and restart to the welcome window. */
  reauthenticate(): Promise<MoranAccountActionResult>
  /** The Desktop app version for display: `app.getVersion()` with the patch padded to three digits (`1.0.051`). */
  appVersion(): Promise<string>
}

/** Restart actions of the Desktop shell that the account controls call. */
export type MoranAccountActions = Pick<MoranDesktopApi, 'signIn' | 'signOut' | 'switchAccount'>

/** One restart action an account control starts. */
export type MoranAccountAction = 'signIn' | 'switch' | 'signOut'

declare global {
  interface Window {
    /** MoRan account bridge; present only in the Desktop work window. */
    moran?: MoranDesktopApi
  }
}

/**
 * Read the run's sign-in state once and hand it to the publisher.
 * @param api - `window.moran`.
 * @param publish - receives the account, `local` when the bridge has none, or `unknown` when it refuses the caller.
 */
export function loadAccount(api: Pick<MoranDesktopApi, 'account'>, publish: (state: MoranAccountState) => void): void {
  api.account().then((account) => {
    publish(account === null ? { kind: 'local' } : { kind: 'account', account })
  }, (error: unknown) => {
    // The main process rejects only an untrusted sender; draw no account control rather than guess one.
    console.error('moran-shell: account bridge failed', error)
    publish(ACCOUNT_UNKNOWN)
  })
}

/**
 * Start one restart action. The shell shows its own confirmation dialog and restarts on confirm, so the outcome needs
 * no handling here; a rejection means the main process refused this frame and is logged.
 * @param actions - the Desktop shell's account actions.
 * @param action - which action to start.
 */
export function runAccountAction(actions: MoranAccountActions, action: MoranAccountAction): void {
  const result = action === 'signIn' ? actions.signIn() : action === 'switch' ? actions.switchAccount() : actions.signOut()
  result.catch((error: unknown) => { console.error('moran-shell: account action failed', error) })
}

/**
 * The name the account controls show: the display name, falling back to the user id.
 * @param account - account to name.
 * @returns the trimmed display name, or the trimmed user id when the name is absent or blank.
 */
export function accountDisplayName(account: MoranAccountInfo): string {
  return account.name?.trim() || account.username.trim()
}

/**
 * First visible character of the display name, falling back to the user id.
 * @param account - account to abbreviate.
 * @returns one grapheme for the avatar.
 */
export function accountInitial(account: MoranAccountInfo): string {
  const first = new Intl.Segmenter().segment(accountDisplayName(account))[Symbol.iterator]().next()
  return first.done === true ? '' : first.value.segment
}
