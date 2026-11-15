import { Worker, type Job } from "bullmq";
import { Prisma } from "@prisma/client";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { prisma } from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
    getOrCreateRMCategory,
    getOrCreateUnit,
} from "../../../../../../lib/get-or-create.js";
import {
    bulkUpsertRawMaterials,
    bulkUpsertSupplierMaterials,
    bulkUpsertRMForecastParams,
    chunkArray,
    type UpsertedRM,
} from "../bulk/bulk.upsert.js";
import {
    RMImportWorkerPayloadSchema,
    type RMImportWorkerPayload,
    type RMImportJobResult,
    type RMImportPreviewRow,
} from "../import.schema.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { enqueueImportSheetResync, importActorOf } from "../../../shared/item-import.shared.js";

const PREFIX = "rm:import";

export async function processRMImportJob(
    job: Job<RMImportWorkerPayload>,
): Promise<RMImportJobResult> {
    // J06: parse first; actor_keys holds only the role keys of ITEM_IMPORT_ACTOR_KEYS.
    const { import_id, mode, actorEmail, can_read_fragrance, actor_keys } = RMImportWorkerPayloadSchema.parse(job.data);
    // A job enqueued before actor_keys existed carries only can_read_fragrance.
    const keys = can_read_fragrance === true && !actor_keys.includes(PERMISSIONS.supplier.fragranceRead)
        ? [...actor_keys, PERMISSIONS.supplier.fragranceRead]
        : actor_keys;
    const actor = importActorOf(actorEmail, keys);

    await job.updateProgress(5);

    const cache = await ImportCacheService.get<{
        rows:    RMImportPreviewRow[];
        total:   number;
        valid:   number;
        invalid: number;
    }>(PREFIX, import_id, actorEmail);

    if (!cache) throw new Error("Cache tidak ditemukan — session import mungkin sudah kadaluarsa");
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(10);

    // Normalize cached previews before deduplication and SKU/SLUG routing.
    const validRows = cache.rows
        .filter((r) => r.errors.length === 0)
        .map((r) => ({ ...r, slug: r.slug?.trim() || null }));
    if (validRows.length === 0) throw new Error("Tidak ada baris valid dalam cache");

    // Deduplicate by SKU (last occurrence wins); key = slug ?? sku
    const rowMap = new Map<string, RMImportPreviewRow>();
    for (const r of validRows) rowMap.set(r.slug ?? r.sku, r);
    const rowsToProcess = Array.from(rowMap.values());

    const categoryNames = new Set<string>();
    const unitNames     = new Set<string>();
    const supplierCodes = new Set<string>();

    for (const r of rowsToProcess) {
        categoryNames.add(r.category);
        unitNames.add(r.unit);
        if (r.supplier) supplierCodes.add(r.supplier);
    }

    await job.updateProgress(20);

    // Resolve master data (category + unit) in one tx
    const categoryMap: Record<string, number> = {};
    const unitMap:     Record<string, number> = {};
    const warnings:    string[]               = [];

    await prisma.$transaction(async (tx) => {
        await Promise.all([
            ...[...categoryNames].map(async (name) => {
                const { id } = await getOrCreateRMCategory(tx, name);
                categoryMap[name] = id;
            }),
            ...[...unitNames].map(async (name) => {
                const { id } = await getOrCreateUnit(tx, name);
                unitMap[name] = id;
            }),
        ]);
    }, { maxWait: 60000, timeout: 120000 });

    // Resolve supplier IDs by code — lookup only
    const supplierMap: Record<string, number> = {};
    if (supplierCodes.size > 0) {
        const found = await prisma.supplier.findMany({
            where:  { code: { in: [...supplierCodes] }, deleted_at: null },
            select: { id: true, code: true },
        });
        for (const s of found) supplierMap[s.code] = s.id;
        for (const code of supplierCodes) {
            if (!supplierMap[code]) warnings.push(`Supplier code "${code}" tidak ditemukan, diabaikan`);
        }
    }

    await job.updateProgress(35);

    const counters = { created: 0, updated: 0, skipped: 0, restored: 0 };
    const chunks   = chunkArray(rowsToProcess, 500);
    const saved: UpsertedRM[] = [];

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;

        try {
            const { upserted, skipped, restored, chunkWarnings } =
                await prisma.$transaction(async (tx) => {
                    const result = await bulkUpsertRawMaterials(tx, chunk, mode, categoryMap, unitMap, actor, supplierMap);
                    await bulkUpsertSupplierMaterials(tx, result.upserted, chunk, supplierMap);
                    await bulkUpsertRMForecastParams(tx, result.upserted, chunk);
                    return result;
                }, { maxWait: 10000, timeout: 60000 });

            counters.created  += upserted.filter((r) => r.op === "insert").length;
            counters.updated  += upserted.filter((r) => r.op === "update").length;
            counters.skipped  += skipped;
            counters.restored += restored;
            warnings.push(...chunkWarnings);
            saved.push(...upserted);
        } catch (err) {
            if (
                err instanceof Prisma.PrismaClientKnownRequestError &&
                err.code === "P2002"
            ) {
                warnings.push(`Chunk ${i + 1} dilewati karena konflik unik — coba import ulang`);
                continue;
            }
            throw err;
        }

        await job.updateProgress(35 + Math.floor(((i + 1) / chunks.length) * 55));
    }

    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    // IM20: one resync-all per sheet the import touched (RM always; FG when a saved item has the FG role).
    for (const sheet of await enqueueImportSheetResync(saved.map((row) => ({
        before: row.before ?? { fg_role: false, rm_role: true },
        after: row.after ?? { fg_role: false, rm_role: true },
    })))) {
        warnings.push(`Sheet ${sheet} resync-all di-enqueue otomatis setelah import`);
    }

    return {
        import_id,
        total:    cache.total,
        ...counters,
        warnings: warnings.slice(0, 100),
    };
}

export const createRMImportWorker = () => {
    const worker = new Worker<RMImportWorkerPayload, RMImportJobResult>(
        QUEUES.RM_IMPORT,
        async (job) => processRMImportJob(job),
        {
            connection:   bullConnection,
            concurrency:  1,
            lockDuration: 60_000,
        },
    );

    worker.on("error", (err) => {
        logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, { error: err.message });
    });

    worker.on("failed", async (job) => {
        if (!job) return;
        const importId = job.data.import_id;
        await redisClient.del(`${PREFIX}:lock:${importId}`).catch((e: unknown) => {
            logger.error("RM import: gagal release lock saat job failed", { importId, error: (e as Error).message });
        });
    });

    return worker;
};
