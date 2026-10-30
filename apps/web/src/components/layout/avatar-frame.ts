/**
 * Accounts whose profile photo gets the decorative ZeusFrame. This is a hard-coded
 * cosmetic list, not a permission: the backend knows nothing about it.
 */
const ZEUS_FRAME_EMAILS: ReadonlySet<string> = new Set(["pian.purchaseexim@mandalika.web.id"]);

export function hasZeusFrame(email: string | null | undefined): boolean {
    if (!email) return false;
    return ZEUS_FRAME_EMAILS.has(email.trim().toLowerCase());
}
