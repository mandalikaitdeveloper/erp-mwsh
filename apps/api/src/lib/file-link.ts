import { env } from "../config/env.js";
import { buildContentDisposition, presignUrl } from "./s3.js";

/**
 * A short-lived link to a private object, with its end time (S19). The browser shows or saves it under its original name.
 * buildContentDisposition encodes that name for the header and shortens it when the presign would refuse it.
 */
export function presignedFileLink(file: { file_key: string; original_name: string | null }, disposition: "inline" | "attachment" = "inline"): { url: string; expires_at: Date } {
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    const contentDisposition = buildContentDisposition(disposition, file.original_name ?? "", "lampiran");
    return {
        url: presignUrl(file.file_key, ttl, { contentDisposition }),
        expires_at: new Date(Date.now() + ttl * 1000),
    };
}
