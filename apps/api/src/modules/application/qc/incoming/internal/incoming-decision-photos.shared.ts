import { createHash } from "node:crypto";
import type { QCDefectSource } from "@prisma/client";
import type { z } from "zod";
import {
    QC_DECISION_MAX_PHOTO_BYTES,
    QC_DECISION_MAX_PHOTOS,
    QC_DECISION_MAX_TOTAL_PHOTO_BYTES,
    QC_DECISION_PHOTO_LIMIT,
    QC_DECISION_PHOTO_MIME_TYPES,
    QC_DECISION_PHOTOS_FIELD,
    qcDecisionPhotoRuleIssues,
    type QCDecisionDefectInputSchema,
    type QCDecisionPhotoRuleIssue,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCQualityCheckResultDTO } from "@erp/shared/enums";
import { detectDocumentFile, type DetectedDocumentFile } from "../../../../../lib/document-file.js";
import { BadRequestError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import type { QCClient } from "../../internal/qc.shared.js";
import { atFile, storeFiles } from "./incoming-arrival-files.shared.js";

// The photos of the baris cacat of one decision (lot-inspection BR45, BR48; api.md -> Decision request), in the visual test and in
// the special tests (special-test BR10, plan N2, N4). Order: sizes and references, then the replay lookup, then the counts per test,
// then the content and the store. The earlier photos are read under the lot lock.

export type DefectInput = z.output<typeof QCDecisionDefectInputSchema>;
/** The baris of one check: the visual lines, and the lines of each special test. A special-test line has the same shape. */
export type DecisionLinesInput = {
    defects?: readonly DefectInput[] | undefined;
    special_tests?: ReadonlyArray<{ defects?: readonly DefectInput[] | undefined }> | undefined;
};
type CheckedLinesInput = DecisionLinesInput & { result: QCQualityCheckResultDTO };
/** One baris of a check with its path in the request, and its special test (the index in `special_tests`, or null for visual). */
export type DecisionLine = { defect: DefectInput; path: Array<string | number>; test: number | null };

/** The baris of one check in their stored order: the visual lines first, then the lines of tests 1 to 3 (plan N2). */
const decisionLines = (item: DecisionLinesInput): DecisionLine[] => [
    ...(item.defects ?? []).map((defect, index) => ({ defect, path: ["decision_items", 0, "defects", index], test: null })),
    ...(item.special_tests ?? []).flatMap((test, testIndex) => (test.defects ?? []).map((defect, index) => ({
        defect, path: ["decision_items", 0, "special_tests", testIndex, "defects", index], test: testIndex,
    }))),
];
export type DecisionPhoto = { name: string; size: number; buffer: Buffer; sha256: string; mime: DetectedDocumentFile["mime"]; extension: string };
export type StoredDecisionPhoto = DecisionPhoto & { key: string };

const photoInvalid = (message: string, path: Array<string | number>) =>
    new ValidationError(message, [{ path, message }], 422, "QC_DEFECT_PHOTO_INVALID");

/**
 * Checks the sizes, and that the baris cacat of every test name each new file and each earlier photo exactly once. No byte is read
 * here.
 */
export function checkDecisionPhotos(item: DecisionLinesInput, files: readonly File[]): void {
    files.forEach((file, index) => {
        if (file.size > QC_DECISION_MAX_PHOTO_BYTES) throw atFile(new PayloadTooLargeError("Ukuran foto maksimal 10 MB", "DOCUMENT_FILE_TOO_LARGE"), QC_DECISION_PHOTOS_FIELD, index);
    });
    if (files.reduce((total, file) => total + file.size, 0) > QC_DECISION_MAX_TOTAL_PHOTO_BYTES) {
        throw new PayloadTooLargeError("Total ukuran foto maksimal 100 MB", "DOCUMENT_FILE_TOO_LARGE");
    }
    const named = new Set<string>();
    decisionLines(item).forEach((line) => line.defect.photos.forEach((photo, photoIndex) => {
        const path = [...line.path, "photos", photoIndex];
        if ("file_position" in photo && photo.file_position > files.length) throw photoInvalid("File foto tidak ada di permintaan", path);
        const name = "file_position" in photo ? `file:${photo.file_position}` : `photo:${photo.photo_slug}`;
        if (named.has(name)) throw photoInvalid("Satu foto hanya untuk satu baris cacat", path);
        named.add(name);
    }));
    if (named.size > QC_DECISION_MAX_PHOTOS) throw photoInvalid(`Maksimal ${QC_DECISION_MAX_PHOTOS} foto per keputusan`, ["decision_items", 0, "defects"]);
    const unnamed = files.findIndex((_file, index) => !named.has(`file:${index + 1}`));
    if (unnamed >= 0) throw photoInvalid("Foto ini tidak dipakai baris cacat", [QC_DECISION_PHOTOS_FIELD, unnamed]);
}

const toDetails = (issues: readonly QCDecisionPhotoRuleIssue[]) => issues.map((issue) => ({ path: ["decision_items", 0, ...issue.path], message: issue.message }));

/**
 * The photo limits of special-test BR10 (final-decision BR53): at most 5 photos in the visual test and in each special test. The
 * visual test keeps the message of today.
 */
function photoLimitIssues(item: DecisionLinesInput): QCDecisionPhotoRuleIssue[] {
    const special = (item.special_tests ?? []).flatMap((test, index): QCDecisionPhotoRuleIssue[] =>
        (test.defects ?? []).reduce((total, defect) => total + defect.photos.length, 0) > QC_DECISION_PHOTO_LIMIT
            ? [{ code: "QC_DEFECT_PHOTO_LIMIT", path: ["special_tests", index, "defects"], message: `Paling banyak ${QC_DECISION_PHOTO_LIMIT} foto per uji` }]
            : []);
    // A Release has no Hold rule, so the shared function gives only the limit of the visual test.
    return [...qcDecisionPhotoRuleIssues({ result: "RELEASED", defects: item.defects }), ...special];
}

/**
 * special-test N4, S19: a check above a photo limit stores no file. The service still takes the locks and looks up the replay
 * again before `assertDecisionPhotoRules` refuses it, so a first request that committed meanwhile replays.
 */
export const exceedsPhotoLimits = (item: DecisionLinesInput): boolean => photoLimitIssues(item).length > 0;

/**
 * The photo rules of final-decision BR50 and BR53 and special-test BR10: each test has at most 5 photos, and a Hold line of any test
 * has a photo. They run under the lot lock after the replay read, so a resend of a request saved before the rules still replays
 * (AB26, L578).
 */
export function assertDecisionPhotoRules(item: CheckedLinesInput): void {
    const limits = photoLimitIssues(item);
    const issues = limits.length > 0 ? limits : [
        ...qcDecisionPhotoRuleIssues({ result: item.result, defects: item.defects }),
        ...(item.result === "HOLD" ? (item.special_tests ?? []).flatMap((test, testIndex) => (test.defects ?? []).flatMap((defect, index): QCDecisionPhotoRuleIssue[] =>
            (defect.photos.length > 0 ? [] : [{ code: "QC_HOLD_PHOTO_REQUIRED", path: ["special_tests", testIndex, "defects", index, "photos"], message: "Foto wajib untuk Hold" }]))) : []),
    ];
    if (issues.length === 0) return;
    throw new ValidationError(issues[0]!.message, toDetails(issues), 422, issues[0]!.code);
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

/** The earlier photos that the baris cacat of every test name, by slug. Each one is of a corrected decision of this lot (AB11). */
async function loadEarlierPhotos(tx: QCClient, lotId: string, lines: ReadonlyArray<{ defect: DefectInput }>): Promise<Map<string, PhotoFileRow>> {
    const slugs = lines.flatMap((line) => line.defect.photos.flatMap((photo) => ("photo_slug" in photo ? [photo.photo_slug] : [])));
    if (slugs.length === 0) return new Map();
    const rows = await tx.qCDecisionDefectPhoto.findMany({
        where: { slug: { in: slugs }, defect: { decision: { lot_id: lotId, corrections: { some: {} } } } },
        select: { slug: true, ...photoFileSelect },
    });
    return new Map(rows.map(({ slug, ...file }) => [slug, file]));
}

/** A stored special test with its lines, in the order of the request. */
export type SpecialTestLines = { id: string; defects?: readonly DefectInput[] | undefined };

/**
 * Writes the baris cacat of a decision with their photos (BR41, BR45) in one batch: the visual lines, then the lines of each special
 * test with its `special_test_id`, so the positions are one sequence per decision (special-test N2, N10). `specialTests` is a defaulted
 * last argument, so a caller without special tests keeps its call. An earlier photo gets its own row for the same object.
 */
export async function createDefects(
    tx: QCClient, decision: { id: string; lot_id: string }, source: QCDefectSource, defects: readonly DefectInput[], stored: readonly StoredDecisionPhoto[],
    specialTests: readonly SpecialTestLines[] = [],
): Promise<void> {
    const lines = decisionLines({ defects, special_tests: specialTests });
    if (lines.length === 0) return;
    const earlier = await loadEarlierPhotos(tx, decision.lot_id, lines);
    const rows = lines.map(({ defect, path, test }, lineIndex) => ({
        defect: {
            id: crypto.randomUUID(), decision_id: decision.id, position: lineIndex + 1, source, defect_qty: defect.defect_qty, reason: defect.reason,
            special_test_id: test === null ? null : specialTests[test]!.id,
        },
        photos: defect.photos.map((photo, photoIndex): PhotoFileRow => {
            if ("photo_slug" in photo) {
                const file = earlier.get(photo.photo_slug);
                if (!file) throw photoInvalid("Foto lama harus dari keputusan lot ini yang sudah dikoreksi", [...path, "photos", photoIndex]);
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
