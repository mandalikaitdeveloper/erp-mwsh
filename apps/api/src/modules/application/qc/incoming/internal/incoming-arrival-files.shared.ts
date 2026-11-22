import { createHash } from "node:crypto";
import { assertDocumentFile, DOCUMENT_FILE_MAX_BYTES, type DocumentFileMime } from "../../../../../lib/document-file.js";
import { AppError, BadRequestError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { logger } from "../../../../../lib/logger.js";
import { deleteObject, putObject } from "../../../../../lib/s3.js";
import { sjDocumentRequired } from "../../internal/qc.shared.js";
import {
    QC_INCOMING_CREATE_MAX_FILES,
    QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES,
    QC_INCOMING_CREATE_MAX_TOTAL_BYTES,
} from "../incoming.schema.js";

// Internal primitives of the QC Incoming aggregate for the files of the Tracking arrival (README BR1, BR2, BR9; plan N9).
// The arrival command (purchase) checks the counts and sizes, reads and hashes the files, stores the objects, and then
// runs its transaction through `createArrivalIncoming`. Every failure after the store deletes the stored objects.

export type ArrivalFileKind = "SURAT_JALAN" | "PACKING_LIST";
/** The files of one arrival request: 1 to 5 Surat Jalan files at least one, 0 to 4 Packing List files, 5 files in all. */
export type ArrivalFilesInput = { sj_files: File[]; packing_list_files?: File[] | undefined };

type ArrivalFileEntry = { kind: ArrivalFileKind; field: string; index: number; file: File };
// SF3: a read file keeps its bytes, name, and size only. The File reference is not kept, so the service holds one copy.
export type ArrivalFile = { kind: ArrivalFileKind; name: string; size: number; buffer: Buffer; sha256: string; mime: DocumentFileMime; extension: string };
export type StoredArrivalFile = ArrivalFile & { key: string };
export type CheckedArrivalFiles = readonly ArrivalFileEntry[];

const arrivalFilesTooLarge = (message: string) => new PayloadTooLargeError(message, "DOCUMENT_FILE_TOO_LARGE");

// A per-file error names its part and its index inside that part; count and total errors have no path.
const atFile = (error: AppError, field: string, index: number) =>
    new ValidationError(error.message, [{ path: [field, index], message: error.message }], error.statusCode, error.code);

/**
 * Checks the count and the sizes before any byte is read: one Surat Jalan file at least (BR1), at most 5 files, 4 of them
 * Packing List, and 100 MB in total (BR9). The sizes come from the File objects, so an oversize request never reaches the
 * buffer copy.
 */
export function checkArrivalFiles(data: ArrivalFilesInput): CheckedArrivalFiles {
    const packing = data.packing_list_files ?? [];
    if (data.sj_files.length === 0) {
        // The path names the part, so the screen shows the message at the Surat Jalan area.
        const missing = sjDocumentRequired("File Surat Jalan wajib dilampirkan");
        throw new ValidationError(missing.message, [{ path: ["sj_files"], message: missing.message }], missing.statusCode, missing.code);
    }
    if (data.sj_files.length + packing.length > QC_INCOMING_CREATE_MAX_FILES || packing.length > QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES) {
        throw new BadRequestError(`Maksimal ${QC_INCOMING_CREATE_MAX_FILES} file per kedatangan`, "DOCUMENT_LIMIT_REACHED");
    }
    const entries = [
        ...data.sj_files.map((file, index) => ({ kind: "SURAT_JALAN" as const, field: "sj_files", index, file })),
        ...packing.map((file, index) => ({ kind: "PACKING_LIST" as const, field: "packing_list_files", index, file })),
    ];
    for (const { field, index, file } of entries) {
        if (file.size > DOCUMENT_FILE_MAX_BYTES) throw atFile(arrivalFilesTooLarge("Ukuran file maksimal 50 MB"), field, index);
    }
    if (entries.reduce((total, { file }) => total + file.size, 0) > QC_INCOMING_CREATE_MAX_TOTAL_BYTES) {
        throw arrivalFilesTooLarge("Total ukuran file per kedatangan maksimal 100 MB");
    }
    return entries;
}

/** Reads each file once and checks its content: PDF, JPEG, PNG, or WebP by its bytes. SF1: runs after the PO checks. */
export function readArrivalFiles(entries: CheckedArrivalFiles): Promise<ArrivalFile[]> {
    return Promise.all(entries.map(async ({ kind, field, index, file }): Promise<ArrivalFile> => {
        const buffer = Buffer.from(await file.arrayBuffer());
        try {
            const detected = assertDocumentFile(buffer, file.type, file.size);
            return { kind, name: file.name, size: file.size, buffer, sha256: createHash("sha256").update(buffer).digest("hex"), mime: detected.mime, extension: detected.extension };
        } catch (error) {
            throw error instanceof AppError ? atFile(error, field, index) : error;
        }
    }));
}

/** The files in the request hash: type, name, size, and the SHA-256 of the content, in a stable order (S11). */
export const arrivalFilesHash = (files: readonly ArrivalFile[]) =>
    files
        .map((item) => ({ kind: item.kind, original_name: item.name.slice(0, 255), mime_type: item.mime, size_bytes: item.size, sha256: item.sha256 }))
        .sort((left, right) => `${left.kind}:${left.sha256}:${left.original_name}`.localeCompare(`${right.kind}:${right.sha256}:${right.original_name}`));

export const discardArrivalObjects = (keys: readonly string[]) =>
    Promise.all(keys.map((key) => deleteObject(key).catch(() => logger.warn("orphan QC attachment object", { key }))));

/** Stores every file under the new arrival id. When one put fails, the objects already stored go away and the error rises. */
export async function storeArrivalFiles(incomingId: string, files: readonly ArrivalFile[]): Promise<StoredArrivalFile[]> {
    const stored = files.map((item): StoredArrivalFile => ({ ...item, key: `qc-attachments/incoming/${incomingId}/${crypto.randomUUID()}.${item.extension}` }));
    const settled = await Promise.allSettled(stored.map((item) => putObject(item.key, item.buffer, item.mime)));
    const failed = settled.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failed) {
        await discardArrivalObjects(stored.filter((_item, index) => settled[index]?.status === "fulfilled").map((item) => item.key));
        throw failed.reason;
    }
    return stored;
}
