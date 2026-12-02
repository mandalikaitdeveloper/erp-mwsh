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

// ADR 0024 §5. Excel on Windows can send a plain .csv as `application/vnd.ms-excel`.
const EXCEL_CSV_MIME = "application/vnd.ms-excel";
// ZIP local file header. Every .xlsx file starts with it.
const XLSX_ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
// OLE2 compound file header. Every legacy .xls file starts with it.
const XLS_OLE2_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export type GetUploadedFileOptions = {
    /**
     * Opt in to the upload gate of ADR 0024 §5: accept the type `application/vnd.ms-excel` and refuse a file that starts
     * with the ZIP (.xlsx) or OLE2 (.xls) signature (400 `XLSX_NOT_SUPPORTED`) after the size check. The default is false: the other CSV
     * imports keep the old gate.
     */
    excelCompat?: boolean;
};

export async function GetUploadedFile(
    c: Context,
    sizeErrorStatus: 400 | 413 = 400,
    options: GetUploadedFileOptions = {},
): Promise<Buffer> {
    const { excelCompat = false } = options;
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
    if (!ALLOWED_CSV_MIME.includes(file.type) && !(excelCompat && file.type === EXCEL_CSV_MIME)) {
        throw new BadRequestError("Format file tidak valid. Hanya .csv yang diterima");
    }
    if (file.size > MAX_FILE_BYTES) {
        throwSizeError("Ukuran file melebihi batas 10 MB");
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (excelCompat) {
        const isZip = bytes.subarray(0, XLSX_ZIP_SIGNATURE.length).equals(XLSX_ZIP_SIGNATURE);
        const isOle2 = bytes.subarray(0, XLS_OLE2_SIGNATURE.length).equals(XLS_OLE2_SIGNATURE);
        if (isZip || isOle2) {
            throw new BadRequestError("File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.", "XLSX_NOT_SUPPORTED");
        }
    }
    return bytes;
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
