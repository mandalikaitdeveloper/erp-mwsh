import type { Context } from "hono";
import { BadRequestError } from "./errors.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_CSV_MIME = [
    "text/csv",
    "application/csv",
    "text/plain",
    "application/octet-stream", // some OS/browsers send this for .csv
];

export async function GetUploadedFile(c: Context): Promise<Buffer> {
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
        throw new BadRequestError("File CSV wajib dilampirkan");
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
        throw new BadRequestError("Ukuran file melebihi batas 10 MB");
    }
    return Buffer.from(await file.arrayBuffer());
}
