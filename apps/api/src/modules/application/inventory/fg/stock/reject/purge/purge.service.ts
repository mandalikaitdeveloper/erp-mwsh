import type { Prisma } from "@prisma/client";
import prisma from "../../../../../../../config/prisma.js";
import { logger } from "../../../../../../../lib/logger.js";
import { deleteObject } from "../../../../../../../lib/s3.js";

export type PurgeTombstonedAttachmentsInput = { olderThanDays: number; limit: number };
export type PurgeTombstonedAttachmentsResult = { purged: number; failed: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes the S3 object of each attachment tombstone older than the retention and marks the row
 * (#136). The row stays for audit. One batch read, one S3 delete per row (external IO, not an N+1 read),
 * then one guarded update for the batch. A failed delete leaves the row for the next run.
 * Idempotent: a marked row never returns to the batch, and the update only marks an unmarked row.
 */
export async function purgeTombstonedAttachments(
    input: PurgeTombstonedAttachmentsInput,
): Promise<PurgeTombstonedAttachmentsResult> {
    // A zero, negative, or fractional retention would purge objects of attachments deleted moments ago.
    if (!Number.isInteger(input.olderThanDays) || input.olderThanDays < 1) {
        throw new RangeError("Stock attachment retention must be a whole number of days, at least 1");
    }
    if (!Number.isInteger(input.limit) || input.limit < 1) {
        throw new RangeError("Stock attachment purge limit must be a whole number, at least 1");
    }
    const cutoff = new Date(Date.now() - input.olderThanDays * DAY_MS);
    const batch = await prisma.stockDocumentAttachment.findMany({
        where: { deleted_at: { lt: cutoff }, object_purged_at: null },
        orderBy: [{ deleted_at: "asc" }, { id: "asc" }],
        take: input.limit,
        select: { id: true, file_key: true },
    });

    const { purged, failed } = await purgeAttachmentBatch(batch);
    logger.info("stock attachment purge finished", { scanned: batch.length, purged, failed });
    return { purged, failed };
}

/**
 * Deletes the S3 object of each tombstone of the batch and marks the rows that it deleted (A05: the client is an
 * argument). External IO stays one call per row; the mark is one `updateMany` for the batch (D09).
 */
export async function purgeAttachmentBatch(
    batch: ReadonlyArray<{ id: string; file_key: string }>,
    db: Prisma.TransactionClient = prisma,
): Promise<PurgeTombstonedAttachmentsResult> {
    let failed = 0;
    const deletedIds: string[] = [];
    for (const row of batch) {
        try {
            await deleteObject(row.file_key);
        } catch (err) {
            failed += 1;
            logger.warn("stock attachment purge: S3 delete failed", {
                attachmentId: row.id,
                error: err instanceof Error ? err.message : String(err),
            });
            continue;
        }
        deletedIds.push(row.id);
    }
    // One guarded update marks every deleted object. A crash before it leaves the rows unmarked: the next run deletes the
    // same objects again, and a delete of a missing object is a no-op (idempotent).
    if (deletedIds.length === 0) return { purged: 0, failed };
    const marked = await db.stockDocumentAttachment.updateMany({
        where: { id: { in: deletedIds }, object_purged_at: null },
        data: { object_purged_at: new Date() },
    });
    return { purged: marked.count, failed };
}
