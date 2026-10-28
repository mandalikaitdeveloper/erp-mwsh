/**
 * Accounts whose profile photo gets the decorative SparkleFrame. This is a hard-coded
 * cosmetic list, not a permission: the backend knows nothing about it.
 */
const SPARKLE_FRAME_EMAILS: ReadonlySet<string> = new Set(["pian.purchaseexim@mandalika.web.id"]);

export function hasSparkleFrame(email: string | null | undefined): boolean {
    if (!email) return false;
    return SPARKLE_FRAME_EMAILS.has(email.trim().toLowerCase());
}
