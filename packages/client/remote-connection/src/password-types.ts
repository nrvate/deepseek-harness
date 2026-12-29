/** Username and password sign-in values shared by the Host and the settings panel. */

/** Password sign-in state visible to an owner; it never contains the password or its hash. */
export interface PasswordLoginStatus {
  /** Username accepted by the sign-in page, or null while password sign-in is off. */
  readonly username: string | null
  /** Whether this login must supply the current password to change or remove it. */
  readonly currentPasswordRequired: boolean
  /** Fewest characters accepted for a new password. */
  readonly minLength: number
}

/** Reason a password change was refused without modifying the stored password. */
export type PasswordChangeRefusal = 'current-password' | 'slow-down' | 'username' | 'password'

/** Outcome of setting or removing the password. */
export type PasswordChangeResult =
  | { readonly status: 'refused'; readonly reason: PasswordChangeRefusal }
  | {
    readonly status: 'changed'
    /** Whether every other QR, pairing, and password login was confirmed signed out. */
    readonly otherLogins: 'signed-out' | 'unconfirmed'
  }
