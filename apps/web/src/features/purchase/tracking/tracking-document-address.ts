/**
 * The address of a stored document comes from the API (a presigned URL). https always opens; http opens only on an http
 * page (local development). Any other address returns null: the caller shows no link.
 */
export function trackingDocumentAddress(address: string): string | null {
    try {
        const { protocol } = new URL(address);
        return protocol === "https:" || (protocol === "http:" && window.location.protocol === "http:") ? address : null;
    } catch {
        return null;
    }
}
