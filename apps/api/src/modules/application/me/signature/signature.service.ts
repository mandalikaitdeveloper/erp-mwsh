import prisma from "../../../../config/prisma.js";
import {
    AppError,
    ConflictError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { toWebp } from "../../../../lib/image.js";
import {
    generateKey,
    putObject,
    deleteObject,
    presignUrl,
} from "../../../../lib/s3.js";
import type { ResponseSignatureDTO } from "./signature.schema.js";

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

export interface SignatureOwner {
    accountId: string;
    userId: string;
}

type SignatureRow = { id: string; file_key: string; created_at: Date };
const signatureSelect = { id: true, file_key: true, created_at: true } as const;

export async function getSignature(userId: string): Promise<ResponseSignatureDTO | null> {
    const row = await prisma.userSignature.findFirst({
        where: { user_id: userId, deactivated_at: null },
        select: signatureSelect,
    });
    return row ? toSignatureDTO(row) : null;
}

export async function uploadSignature(
    owner: SignatureOwner,
    file: File,
): Promise<ResponseSignatureDTO> {
    if (!ALLOWED_MIME.includes(file.type)) {
        throw new ValidationError("Format tanda tangan harus PNG, JPEG, atau WebP");
    }
    if (file.size > MAX_SIGNATURE_BYTES) {
        throw new AppError("Ukuran tanda tangan maksimal 2 MB", 413, "IMAGE_TOO_LARGE");
    }

    const webp = await toWebp(Buffer.from(await file.arrayBuffer()), { maxSize: 800, quality: 90 });
    const key = generateKey("signatures", owner.accountId, "webp");

    // S3 first: the DB row is a permanent reference and must never point at a missing object.
    await putObject(key, webp, "image/webp");

    let row: SignatureRow;
    try {
        row = await prisma.$transaction(async (tx) => {
            await tx.userSignature.updateMany({
                where: { user_id: owner.userId, deactivated_at: null },
                data: { deactivated_at: new Date() },
            });
            return tx.userSignature.create({
                data: { user_id: owner.userId, file_key: key },
                select: signatureSelect,
            });
        });
    } catch (err) {
        // Cleanup is limited to transaction failure: after commit the row references this object.
        deleteObject(key).catch(() => {});
        if (isPrismaUniqueError(err)) {
            throw new ConflictError(
                "Upload tanda tangan lain sedang diproses, coba lagi",
                "SIGNATURE_UPLOAD_CONFLICT",
            );
        }
        throw err;
    }
    // Built outside the try: a presign failure after commit must never delete the committed object.
    return toSignatureDTO(row);
}

export async function deleteSignature(userId: string): Promise<{ ok: true }> {
    // updateMany never raises P2025/P2002; the count is the not-found signal.
    const { count } = await prisma.userSignature.updateMany({
        where: { user_id: userId, deactivated_at: null },
        data: { deactivated_at: new Date() },
    });
    if (count === 0) throw new NotFoundError("Tanda tangan tidak ditemukan");
    return { ok: true as const };
}

function toSignatureDTO(row: SignatureRow): ResponseSignatureDTO {
    return { id: row.id, url: presignUrl(row.file_key), created_at: row.created_at };
}
