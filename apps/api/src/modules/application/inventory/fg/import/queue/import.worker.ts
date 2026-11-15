import { Worker, type Job } from "bullmq";
import { Prisma } from "@prisma/client";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { prisma } from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { normalizeSlug } from "../../../../../../lib/utils/normalize-slug.js";
import { bulkUpsertFG, chunkArray, type BulkFGRow, type SavedFGRow } from "../bulk/bulk.upsert.js";
import { enqueueImportSheetResync, importActorOf } from "../../../shared/item-import.shared.js";
import { FGImportWorkerPayloadSchema, type FGImportWorkerPayload, type FGImportJobResult, type FGImportPreviewRow } from "../import.schema.js";

const PREFIX = "fg:import";

/** Distinct values per INSERT ... ON CONFLICT statement (D09, L145); one parameter per column per chunk. */
export const MASTER_UPSERT_CHUNK = 1000;

export type FGImportMasterInput = {
    categoryNames: Set<string>;
    sizes: Set<number>;
    uomNames: Set<string>;
};

export type FGImportMasterMaps = {
    categoryMap: Map<string, number>;
    sizeMap: Map<number, number>;
    unitMap: Map<string, number>;
};

/** Names that share a slug map to one row; the last name wins, like the former per-row upsert. */
const namesBySlug = (names: Set<string>): Map<string, string> => {
    const bySlug = new Map<string, string>();
    for (const name of names) bySlug.set(normalizeSlug(name), name);
    return bySlug;
};

/**
 * Upserts the categories (one `item_categories` list, IM16), sizes, and units of an import with one
 * statement per chunk and kind.
 */
export async function upsertFGImportMasters(
    tx: Prisma.TransactionClient,
    input: FGImportMasterInput,
    chunkSize: number = MASTER_UPSERT_CHUNK,
): Promise<FGImportMasterMaps> {
    const categoryIdBySlug = new Map<string, number>();
    for (const chunk of chunkArray([...namesBySlug(input.categoryNames)], chunkSize)) {
        const rows = await tx.$queryRaw<Array<{ id: number; slug: string }>>`
            INSERT INTO item_categories (slug, name, created_at, updated_at)
            SELECT slug, name, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC') FROM unnest(${chunk.map(([slug]) => slug)}::varchar[], ${chunk.map(([, name]) => name)}::varchar[]) AS c(slug, name)
            ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, updated_at = (NOW() AT TIME ZONE 'UTC')
            RETURNING id, slug
        `;
        for (const row of rows) categoryIdBySlug.set(row.slug, row.id);
    }

    const sizeIdBySize = new Map<number, number>();
    for (const chunk of chunkArray([...input.sizes], chunkSize)) {
        const rows = await tx.$queryRaw<Array<{ id: number; size: number }>>`
            INSERT INTO finish_good_sizes (size)
            SELECT unnest(${chunk}::int[])
            ON CONFLICT (size) DO UPDATE SET size = EXCLUDED.size
            RETURNING id, size
        `;
        for (const row of rows) sizeIdBySize.set(row.size, row.id);
    }

    const unitIdBySlug = new Map<string, number>();
    for (const chunk of chunkArray([...namesBySlug(input.uomNames)], chunkSize)) {
        const rows = await tx.$queryRaw<Array<{ id: number; slug: string }>>`
            INSERT INTO units (slug, name)
            SELECT * FROM unnest(${chunk.map(([slug]) => slug)}::varchar[], ${chunk.map(([, name]) => name)}::varchar[])
            ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
            RETURNING id, slug
        `;
        for (const row of rows) unitIdBySlug.set(row.slug, row.id);
    }

    return {
        categoryMap: new Map([...input.categoryNames].map((name) => [name, categoryIdBySlug.get(normalizeSlug(name))!])),
        sizeMap: new Map([...input.sizes].map((size) => [size, sizeIdBySize.get(size)!])),
        unitMap: new Map([...input.uomNames].map((name) => [name, unitIdBySlug.get(normalizeSlug(name))!])),
    };
}

export async function processFGImportJob(
    job: Job<FGImportWorkerPayload>,
): Promise<FGImportJobResult> {
    // J06: parse first; actor_keys holds only the role keys of ITEM_IMPORT_ACTOR_KEYS.
    const { import_id, mode, actorEmail, actor_keys } = FGImportWorkerPayloadSchema.parse(job.data);
    const actor = importActorOf(actorEmail, actor_keys);

    await job.updateProgress(10);

    const cache = await ImportCacheService.get<{
        rows: FGImportPreviewRow[];
        total: number;
        valid: number;
        invalid: number;
    }>(PREFIX, import_id, actorEmail);

    if (!cache || cache.valid <= 0) {
        throw new Error("Cache tidak ditemukan atau tidak ada baris valid");
    }

    // Extend TTL 30m during processing
    await ImportCacheService.extendTTL(PREFIX, import_id, 1800);

    await job.updateProgress(20);

    // Normalize older cached previews too: empty slugs must use the SKU path.
    const validRows = cache.rows
        .filter((r) => r.errors.length === 0)
        .map((r) => ({ ...r, slug: r.slug?.trim() || null }));

    // Deduplicate by slug or SKU (keep last occurrence)
    const rowMap = new Map<string, FGImportPreviewRow>();
    for (const row of validRows) {
        rowMap.set(row.slug ?? row.sku, row);
    }
    const rowsToProcess = Array.from(rowMap.values());

    await job.updateProgress(30);

    const categoryNames = new Set<string>();
    const sizes = new Set<number>();
    const uomNames = new Set<string>();
    for (const r of rowsToProcess) {
        if (r.category) categoryNames.add(r.category);
        sizes.add(r.size);
        if (r.uom) uomNames.add(r.uom);
    }

    const { categoryMap, sizeMap, unitMap } = await prisma.$transaction(
        (tx) => upsertFGImportMasters(tx, { categoryNames, sizes, uomNames }),
        { maxWait: 10000, timeout: 60000 },
    );

    const bulkRows: BulkFGRow[] = rowsToProcess.map((r) => ({
        slug:                    r.slug ?? null,
        sku:                     r.sku,
        name:                    r.name,
        gender:                  r.gender,
        category_id:             r.category ? categoryMap.get(r.category)! : null,
        size_id:                 sizeMap.get(r.size)!,
        unit_id:                 r.uom ? unitMap.get(r.uom)! : null,
        safety_percentage:       r.safety_percentage,
        distribution_percentage: r.distribution_percentage,
        is_others:               r.is_others,
        z_value:                 r.z_value,
        lead_time:               r.lead_time,
        updated_by:              "SYSTEM_IMPORT",
    }));

    let created = 0;
    let updated = 0;
    let restored = 0;
    const warnings: string[] = validRows.flatMap((r) => r.warnings);
    const saved: SavedFGRow[] = [];

    let done = 0;
    for (const chunk of chunkArray(bulkRows, 500)) {
        try {
            const res = await prisma.$transaction(
                (tx) => bulkUpsertFG(tx, chunk, mode, actor),
                { maxWait: 10000, timeout: 60000 },
            );
            // A refused row (BR12 Prodev, IM5 keys, IM19, IM9, AB18, SKU taken) is skipped, not failed; other rows save.
            for (const row of res.skipped) warnings.push(`FG ${row.sku}: ${row.reason}`);
            for (const row of res.saved) {
                if (row.op === "insert") created++;
                else updated++;
                if (row.revived) {
                    restored++;
                    warnings.push(`FG ${row.sku} dipulihkan dari trash`);
                }
                if (row.role_added) warnings.push(`FG ${row.sku}: peran FG ditambahkan`);
            }
            saved.push(...res.saved);
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
                warnings.push(`Chunk ${chunk.length} baris gagal: duplikasi SKU atau slug (race) — baris dilewati`);
            } else {
                throw err;
            }
        }
        done += chunk.length;
        await job.updateProgress(30 + Math.floor((done / (bulkRows.length || 1)) * 60));
    }

    await job.updateProgress(90);

    // Remove cache and release lock after success
    await ImportCacheService.remove(PREFIX, import_id);
    await redisClient.del(`${PREFIX}:lock:${import_id}`);

    // IM20: one resync-all per sheet the import touched (FG always; RM when a saved item has the RM role).
    for (const sheet of await enqueueImportSheetResync(saved)) {
        warnings.push(`Sheet ${sheet} resync-all di-enqueue otomatis setelah import`);
    }

    await job.updateProgress(100);

    return {
        import_id,
        total: cache.total,
        created,
        updated,
        skipped: cache.total - created - updated,
        restored,
        warnings,
    };
}


export const createFGImportWorker = () => {
    const worker = new Worker<FGImportWorkerPayload, FGImportJobResult>(
        QUEUES.FG_IMPORT,
        async (job) => processFGImportJob(job),
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: 60_000,
        },
    );

    worker.on("error", (err) => {
        logger.error(`Worker error on queue '${QUEUES.FG_IMPORT}'`, { error: err.message });
    });

    worker.on("failed", async (job) => {
        if (!job) return;
        const importId = job.data.import_id;
        await redisClient.del(`${PREFIX}:lock:${importId}`).catch((e: unknown) => {
            logger.error("FG import: gagal release lock saat job failed", { importId, error: (e as Error).message });
        });
    });

    return worker;
};
