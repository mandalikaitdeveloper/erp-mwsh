// BR7 (docs/plans/2026-11-24-auth-credential-hardening.md, A08): the one access rule of an SSO app.
// The authorize step, the app list, and the code exchange call this function, so they can never disagree.
// The caller passes the account's Jabatan keys and `is_system`, never the access token claims.

export type SsoAccessAccount = {
    role: { permissions: string[]; position: { is_system: boolean } };
};

/**
 * True when the account may open the app that holds `accessPermission` (`sso:<code>:access`):
 * a system position always may, any other position only while its Jabatan holds the key.
 * A client without an access key is opens to nobody but a system account.
 */
export function mayOpenApp(account: SsoAccessAccount, accessPermission: string | null): boolean {
    return account.role.position.is_system || (accessPermission !== null && account.role.permissions.includes(accessPermission));
}
