import { env } from "../config/env.js";
import { presignUrl } from "./s3.js";

/**
 * A short-lived link to a private object, with its end time (S19). The browser shows or saves it under its original name.
 * RFC 5987 encoding keeps quotes, CR/LF, and other control characters of that name out of the header.
 */
export function presignedFileLink(file: { file_key: string; original_name: string | null }, disposition: "inline" | "attachment" = "inline"): { url: string; expires_at: Date } {
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // encodeURIComponent keeps ' ( ) * raw; RFC 5987 attr-char excludes them, so encode these four too.
    const encodedName = encodeURIComponent(file.original_name || "lampiran")
        .replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return {
        url: presignUrl(file.file_key, ttl, { contentDisposition: `${disposition}; filename*=UTF-8''${encodedName}` }),
        expires_at: new Date(Date.now() + ttl * 1000),
    };
}
