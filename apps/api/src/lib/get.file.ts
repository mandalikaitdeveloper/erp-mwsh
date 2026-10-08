import type { Context } from "hono";
import { BadRequestError, PayloadTooLargeError } from "./errors.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

const ALLOWED_CSV_MIME = [
    "text/csv",
    "application/csv",
    "text/plain",
    "application/octet-stream", // some OS/browsers send this for .csv
];

export async function GetUploadedFile(c: Context, sizeErrorStatus: 400 | 413 = 400): Promise<Buffer> {
    const throwSizeError = (message: string): never => {
        if (sizeErrorStatus === 413) throw new PayloadTooLargeError(message);
        throw new BadRequestError(message);
    };
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
        throw new BadRequestError("File CSV wajib dilampirkan");
    }
    const contentLength = Number(c.req.header("content-length") ?? 0);
    if (contentLength > MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES) {
        throwSizeError("Ukuran multipart melebihi batas 10 MB");
    }
    const formData = await c.req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
        throw new BadRequestError("File CSV wajib dilampirkan");
    }
    if (!ALLOWED_CSV_MIME.includes(file.type)) {
        throw new BadRequestError("Format file tidak valid. Hanya .csv yang diterima");
    }
    if (file.size > MAX_FILE_BYTES) {
        throwSizeError("Ukuran file melebihi batas 10 MB");
    }
    return Buffer.from(await file.arrayBuffer());
}

const ALLOWED_JSON_MIME = [
    "application/json",
    "text/plain",
    "application/octet-stream", // some OS/browsers send this for .json
];

/**
 * JSON-specific multipart boundary for the Outlet Sales/BARDAT upload endpoints.
 * Kept separate from `GetUploadedFile` so the CSV helper's MIME allowlist and
 * error messages stay byte-for-byte unchanged. Content is parsed as JSON later
 * regardless of MIME; only the `.json` extension and actual file size gate here.
 */
export async function GetUploadedJsonFile(c: Context, sizeErrorStatus: 400 | 413 = 400): Promise<File> {
    const throwSizeError = (message: string): never => {
        if (sizeErrorStatus === 413) throw new PayloadTooLargeError(message);
        throw new BadRequestError(message);
    };
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
        throw new BadRequestError("File JSON wajib dilampirkan");
    }
    const contentLength = Number(c.req.header("content-length") ?? 0);
    if (contentLength > MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES) {
        throwSizeError("Ukuran multipart melebihi batas 10 MB");
    }
    const formData = await c.req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
        throw new BadRequestError("File JSON wajib dilampirkan");
    }
    if (!file.name.toLowerCase().endsWith(".json")) {
        throw new BadRequestError("Format file tidak valid. Hanya .json yang diterima");
    }
    const mime = file.type.toLowerCase().split(";")[0]!.trim();
    if (mime.length > 0 && !ALLOWED_JSON_MIME.includes(mime)) {
        throw new BadRequestError("Format file tidak valid. Hanya .json yang diterima");
    }
    if (file.size > MAX_FILE_BYTES) {
        throwSizeError("Ukuran file melebihi batas 10 MB");
    }
    return file;
}
