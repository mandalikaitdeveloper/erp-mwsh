import { Worker, type Job } from "bullmq";
import { Prisma } from "@prisma/client";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { prisma } from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { logger } from "../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { assignSupplierCodes } from "../../../../../lib/supplier-code.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
import { bulkUpsertSuppliers, chunkArray, type BulkSupplierRow } from "../bulk/bulk.upsert.js";
import {
    SupplierImportJobPayloadSchema,
    type SupplierImportJobPayload,
    type SupplierImportJobResult,
    type SupplierImportPreviewRow,
} from "../import.schema.js";
import { env } from "../../../../../config/env.js";
import { enqueueSupplierSheetResyncAll } from "../../../../../queues/supplier-sheet.queue.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../lib/locks.js";

const PREFIX = "supplier:import";
const IS_FRAGRANCE = false;

export async function processSupplierImportJob(
    job: Job<SupplierImportJobPayload>,
): Promise<SupplierImportJobResult> {
    const { import_id, mode, actorEmail } = SupplierImportJobPayloadSchema.parse(job.data);

    await job.updateProgress(5);

    const cache = await ImportCacheService.get<{
        rows:    SupplierImportPreviewRow[];
        total:   number;
        valid:   number;
        invalid: number;
    }>(PREFIX, import_id, actorEmail);

    if (!cache) throw new Error("Cache tidak ditemukan — sesi import mungkin sudah kadaluarsa");
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(10);

    const validRows = cache.rows.filter((r: SupplierImportPreviewRow) => r.errors.length === 0);
    if (validRows.length === 0) throw new Error("Tidak ada baris valid dalam cache");

    // Dedup by explicit slug (last occurrence wins); rows without slug pass through undeduped
    const rowMap = new Map<string, SupplierImportPreviewRow>();
    const noSlugRows: SupplierImportPreviewRow[] = [];
    for (const r of validRows) {
        if (r.slug) {
            rowMap.set(r.slug, r);
        } else {
            noSlugRows.push(r);
        }
    }
    const rowsToProcess = [...Array.from(rowMap.values()), ...noSlugRows];

    // Resolve slugs for rows that didn't supply one
    for (const r of rowsToProcess) {
        if (!r.slug) {
            r.slug = normalizeSlug(r.name);
        }
    }

    await job.updateProgress(20);

    await assignSupplierCodes(rowsToProcess, prisma);

    // Map to BulkSupplierRow (code + slug guaranteed non-null now)
    const bulkRows: BulkSupplierRow[] = rowsToProcess.map((r: SupplierImportPreviewRow) => ({
        slug:      r.slug!,
        code:      r.code!,
        name:      r.name,
        country:   r.country,
        phone:     r.phone,
        currency:  r.currency,
        source:    r.source,
        addresses: r.addresses,
    }));

    await job.updateProgress(35);

    const warnings: string[] = [];
    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks = chunkArray(bulkRows, 500);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const { upserted, skipped, restored, chunkWarnings } =
            await prisma.$transaction(
                async (tx: Prisma.TransactionClient) => {
                    // BR18: a chunk can change source, is_fragrance, or deleted_at of existing suppliers.
                    await takeDomainLock(tx, SUPPLIER_CATEGORY);
                    return bulkUpsertSuppliers(tx, chunk, mode, IS_FRAGRANCE);
                },
                { maxWait: 60_000, timeout: 120_000 },
            );

        counters.created  += upserted.filter((r) => r.op === "insert").length;
        counters.updated  += upserted.filter((r) => r.op === "update").length;
        counters.skipped  += skipped;
        counters.restored += restored;
        warnings.push(...chunkWarnings);

        await job.updateProgress(35 + Math.floor(((i + 1) / chunks.length) * 55));
    }

    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    if (env.SUPPLIER_SHEET_SYNC_ENABLED) {
        enqueueSupplierSheetResyncAll().catch((err: unknown) => {
            logger.warn("supplier import: gagal enqueue resync-all sheet", {
                error: err instanceof Error ? err.message : String(err),
            });
        });
    }

    return {
        import_id,
        total:    cache.total,
        ...counters,
        warnings: warnings.slice(0, 100),
    };
}

export const createSupplierImportWorker = () => {
    const worker = new Worker<SupplierImportJobPayload, SupplierImportJobResult>(
        QUEUES.SUPPLIER_IMPORT,
        async (job: Job<SupplierImportJobPayload>) => processSupplierImportJob(job),
        {
            connection:   bullConnection,
            concurrency:  1,
            lockDuration: 60_000,
        },
    );

    worker.on("error", (err: Error) => {
        logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, { error: err.message });
    });

    worker.on("failed", async (job) => {
        if (!job) return;
        const importId = (job.data as SupplierImportJobPayload).import_id;
        await redisClient.del(`${PREFIX}:lock:${importId}`).catch((e: unknown) => {
            logger.error("Supplier import: gagal release lock saat job failed", { importId, error: (e as Error).message });
        });
    });

    return worker;
};
