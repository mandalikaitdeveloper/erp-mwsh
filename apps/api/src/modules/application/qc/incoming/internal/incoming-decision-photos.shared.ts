import { createHash } from "node:crypto";
import type { QCDefectSource } from "@prisma/client";
import type { z } from "zod";
import {
    QC_DECISION_MAX_PHOTO_BYTES,
    QC_DECISION_MAX_PHOTOS,
    QC_DECISION_MAX_TOTAL_PHOTO_BYTES,
    QC_DECISION_PHOTO_MIME_TYPES,
    QC_DECISION_PHOTOS_FIELD,
    qcDecisionPhotoRuleIssues,
    type QCDecisionDefectInputSchema,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCQualityCheckResultDTO } from "@erp/shared/enums";
import { detectDocumentFile, type DetectedDocumentFile } from "../../../../../lib/document-file.js";
import { BadRequestError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import type { QCClient } from "../../internal/qc.shared.js";
import { atFile, storeFiles } from "./incoming-arrival-files.shared.js";

// The photos of the baris cacat of one decision (lot-inspection BR45, BR48; api.md -> Decision request). Order: sizes and
// references, then the content, then the store. The earlier photos are read under the lot lock.

export type DefectInput = z.output<typeof QCDecisionDefectInputSchema>;
export type DecisionPhoto = { name: string; size: number; buffer: Buffer; sha256: string; mime: DetectedDocumentFile["mime"]; extension: string };
export type StoredDecisionPhoto = DecisionPhoto & { key: string };

const photoInvalid = (message: string, path: Array<string | number>) =>
    new ValidationError(message, [{ path, message }], 422, "QC_DEFECT_PHOTO_INVALID");

/** Checks the sizes, and that the baris cacat name each new file and each earlier photo exactly once. No byte is read here. */
export function checkDecisionPhotos(defects: readonly DefectInput[], files: readonly File[]): void {
    files.forEach((file, index) => {
        if (file.size > QC_DECISION_MAX_PHOTO_BYTES) throw atFile(new PayloadTooLargeError("Ukuran foto maksimal 10 MB", "DOCUMENT_FILE_TOO_LARGE"), QC_DECISION_PHOTOS_FIELD, index);
    });
    if (files.reduce((total, file) => total + file.size, 0) > QC_DECISION_MAX_TOTAL_PHOTO_BYTES) {
        throw new PayloadTooLargeError("Total ukuran foto maksimal 100 MB", "DOCUMENT_FILE_TOO_LARGE");
    }
    const named = new Set<string>();
    defects.forEach((defect, defectIndex) => defect.photos.forEach((photo, photoIndex) => {
        const path = ["decision_items", 0, "defects", defectIndex, "photos", photoIndex];
        if ("file_position" in photo && photo.file_position > files.length) throw photoInvalid("File foto tidak ada di permintaan", path);
        const name = "file_position" in photo ? `file:${photo.file_position}` : `photo:${photo.photo_slug}`;
        if (named.has(name)) throw photoInvalid("Satu foto hanya untuk satu baris cacat", path);
        named.add(name);
    }));
    if (named.size > QC_DECISION_MAX_PHOTOS) throw photoInvalid(`Maksimal ${QC_DECISION_MAX_PHOTOS} foto per keputusan`, ["decision_items", 0, "defects"]);
    const unnamed = files.findIndex((_file, index) => !named.has(`file:${index + 1}`));
    if (unnamed >= 0) throw photoInvalid("Foto ini tidak dipakai baris cacat", [QC_DECISION_PHOTOS_FIELD, unnamed]);
}

/**
 * The photo rules of final-decision BR50 and BR53: a Hold line has a photo, and a decision has at most 5 photos. They run under the
 * lot lock after the replay read, so a resend of a request saved before the rules still replays (AB26, L578).
 */
export function assertDecisionPhotoRules(item: { result: QCQualityCheckResultDTO; defects?: readonly DefectInput[] | undefined }): void {
    const issues = qcDecisionPhotoRuleIssues(item);
    if (issues.length === 0) return;
    const details = issues.map((issue) => ({ path: ["decision_items", 0, ...issue.path], message: issue.message }));
    throw new ValidationError(issues[0]!.message, details, 422, issues[0]!.code);
}

/** Reads each photo once. The bytes decide the type, so a PDF or another file with a photo extension is refused (S19, AB10). */
export const readDecisionPhotos = (files: readonly File[]): Promise<DecisionPhoto[]> =>
    Promise.all(files.map(async (file, index) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        const detected = detectDocumentFile(buffer, file.type);
        if (!detected || !QC_DECISION_PHOTO_MIME_TYPES.some((mime) => mime === detected.mime)) {
            throw atFile(new BadRequestError("Foto harus JPEG, PNG, atau WebP dan isinya sesuai format", "DOCUMENT_FILE_INVALID"), QC_DECISION_PHOTOS_FIELD, index);
        }
        return { name: file.name.slice(0, 255), size: file.size, buffer, sha256: createHash("sha256").update(buffer).digest("hex"), ...detected };
    }));

export const storeDecisionPhotos = (incomingId: string, photos: readonly DecisionPhoto[]): Promise<StoredDecisionPhoto[]> =>
    storeFiles(`qc-attachments/decision-defects/${incomingId}`, photos);

type PhotoFileRow = { file_key: string; original_name: string; mime_type: string; size_bytes: number; sha256: string };
const photoFileSelect = { file_key: true, original_name: true, mime_type: true, size_bytes: true, sha256: true } as const;

/** The earlier photos that the baris cacat name, by slug. Each one is of a corrected decision of this lot (AB11). */
async function loadEarlierPhotos(tx: QCClient, lotId: string, defects: readonly DefectInput[]): Promise<Map<string, PhotoFileRow>> {
    const slugs = defects.flatMap((defect) => defect.photos.flatMap((photo) => ("photo_slug" in photo ? [photo.photo_slug] : [])));
    if (slugs.length === 0) return new Map();
    const rows = await tx.qCDecisionDefectPhoto.findMany({
        where: { slug: { in: slugs }, defect: { decision: { lot_id: lotId, corrections: { some: {} } } } },
        select: { slug: true, ...photoFileSelect },
    });
    return new Map(rows.map(({ slug, ...file }) => [slug, file]));
}

/** Writes the baris cacat of a decision with their photos (BR41, BR45). An earlier photo gets its own row for the same object. */
export async function createDefects(
    tx: QCClient, decision: { id: string; lot_id: string }, source: QCDefectSource, defects: readonly DefectInput[], stored: readonly StoredDecisionPhoto[],
): Promise<void> {
    if (defects.length === 0) return;
    const earlier = await loadEarlierPhotos(tx, decision.lot_id, defects);
    const rows = defects.map((defect, defectIndex) => ({
        defect: { id: crypto.randomUUID(), decision_id: decision.id, position: defectIndex + 1, source, defect_qty: defect.defect_qty, reason: defect.reason },
        photos: defect.photos.map((photo, photoIndex): PhotoFileRow => {
            if ("photo_slug" in photo) {
                const file = earlier.get(photo.photo_slug);
                if (!file) throw photoInvalid("Foto lama harus dari keputusan lot ini yang sudah dikoreksi", ["decision_items", 0, "defects", defectIndex, "photos", photoIndex]);
                return file;
            }
            const file = stored[photo.file_position - 1]!;
            return { file_key: file.key, original_name: file.name, mime_type: file.mime, size_bytes: file.size, sha256: file.sha256 };
        }),
    }));
    await tx.qCDecisionDefect.createMany({ data: rows.map(({ defect }) => defect) });
    await tx.qCDecisionDefectPhoto.createMany({
        data: rows.flatMap(({ defect, photos }) => photos.map((file, index) => ({ slug: `qdp-${crypto.randomUUID()}`, defect_id: defect.id, position: index + 1, ...file }))),
    });
}
