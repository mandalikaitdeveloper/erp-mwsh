/**
 * The browser may open this file link: never a `javascript:` or `data:` address. A signed link carries a short-lived
 * credential, so plain `http:` is accepted only on an `http:` page (local development).
 */
export function isSafeFileUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || (protocol === "http:" && window.location.protocol === "http:");
  } catch {
    return false;
  }
}
