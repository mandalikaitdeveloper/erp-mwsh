import prisma from "../../../../../../../config/prisma.js";
import { logger } from "../../../../../../../lib/logger.js";
import { deleteObject } from "../../../../../../../lib/s3.js";

export type PurgeTombstonedAttachmentsInput = { olderThanDays: number; limit: number };
export type PurgeTombstonedAttachmentsResult = { purged: number; failed: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes the S3 object of each attachment tombstone older than the retention and marks the row
 * (#136). The row stays for audit. One batch read, then one S3 delete and one guarded update per
 * row (external IO per row, not an N+1 read). A failed delete leaves the row for the next run.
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

    let purged = 0;
    let failed = 0;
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
        const marked = await prisma.stockDocumentAttachment.updateMany({
            where: { id: row.id, object_purged_at: null },
            data: { object_purged_at: new Date() },
        });
        purged += marked.count;
    }
    logger.info("stock attachment purge finished", { scanned: batch.length, purged, failed });
    return { purged, failed };
}
