import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import { prisma } from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { applyFGStockImport, type BulkFGStockRow } from "../bulk/bulk.upsert.js";
import {
  FG_STOCK_IMPORT_HEADERS,
  FGStockImportRowSchema,
  FGStockImportJobPayloadSchema,
  type FGStockImportJobPayload,
  type FGStockImportJobResult,
  type ResponseFGStockImportPreviewDTO,
} from "../import.schema.js";

const PREFIX = "fg:stock:import";

// Only the job data and progress are used, so tests drive the job without a queue.
export async function processFGStockImportJob(
  job: Pick<Job<FGStockImportJobPayload>, "data" | "updateProgress">,
): Promise<FGStockImportJobResult> {
  const { import_id, actorEmail, period_month } = FGStockImportJobPayloadSchema.parse(job.data);
  const [y, m] = period_month.split("-").map(Number);
  const periodMonthDate = new Date(Date.UTC(y!, m! - 1, 1));

  await job.updateProgress(10);

  await ImportCacheService.extendTTL(PREFIX, import_id, 1800);
  const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
    PREFIX,
    import_id,
    actorEmail,
  );
  if (!cache || cache.valid <= 0) {
    throw new Error("Cache tidak ditemukan atau tidak ada baris valid");
  }
  await job.updateProgress(20);

  const validRows = cache.rows.filter((r) => r.errors.length === 0);

  const skus = [...new Set(validRows.map((r) => r.sku))];
  const locations = [...new Set(validRows.map((r) => r.location))];

  // Items with the FG role outside Trash (IM2); the writer checks again under the item lock (N3).
  const [fgs, warehouses, outlets] = await Promise.all([
    prisma.item.findMany({
      where: { sku: { in: skus }, deleted_at: null, fg_detail: { is: { removed_at: null } } },
      select: { id: true, sku: true },
    }),
    prisma.warehouse.findMany({
      where: {
        slug: { in: locations },
        type: { has: "FINISH_GOODS" },
        // QC_INCOMING balances change only through QC documents.
        stock_role: "STANDARD",
        deleted_at: null,
      },
      select: { id: true, slug: true },
    }),
    prisma.outlet.findMany({
      where: { code: { in: locations }, deleted_at: null },
      select: { id: true, code: true },
    }),
  ]);
  const codeToId = new Map(fgs.map((f) => [f.sku, f.id]));
  const locToId = new Map<string, string>();
  for (const w of warehouses) locToId.set(w.slug, w.id);
  for (const o of outlets) locToId.set(o.code, o.id);

  await job.updateProgress(40);

  const warnings: string[] = [];
  const bulkRows: BulkFGStockRow[] = [];
  let skipped = 0;

  for (const r of validRows) {
    // The cache comes from Redis: each row is parsed again before it reaches the writer (SEC-BE-07).
    const row = FGStockImportRowSchema.safeParse({
      [FG_STOCK_IMPORT_HEADERS.sku]: r.sku,
      [FG_STOCK_IMPORT_HEADERS.location]: r.location,
      [FG_STOCK_IMPORT_HEADERS.condition]: r.condition,
      [FG_STOCK_IMPORT_HEADERS.qty]: r.qty,
    });
    if (!row.success) {
      skipped++;
      warnings.push(`Baris SKU=${r.sku} LOCATION=${r.location} dilewati — data cache tidak valid`);
      continue;
    }
    const fgId = codeToId.get(row.data[FG_STOCK_IMPORT_HEADERS.sku]);
    const locId = locToId.get(row.data[FG_STOCK_IMPORT_HEADERS.location]);
    if (!fgId || !locId) {
      skipped++;
      warnings.push(
        `Baris SKU=${r.sku} LOCATION=${r.location} dilewati — master hilang antara preview dan execute`,
      );
      continue;
    }
    bulkRows.push({
      item_id: fgId,
      location_id: locId,
      stock_condition: row.data[FG_STOCK_IMPORT_HEADERS.condition],
      qty: row.data[FG_STOCK_IMPORT_HEADERS.qty],
    });
  }

  await job.updateProgress(60);

  const result = await applyFGStockImport(bulkRows, actorEmail, periodMonthDate);
  warnings.push(...result.warnings);

  await ImportCacheService.remove(PREFIX, import_id);
  await redisClient.del(`${PREFIX}:lock:${import_id}`);

  await job.updateProgress(100);

  return {
    import_id,
    period_month,
    total: cache.total,
    applied: result.applied,
    unchanged: result.unchanged,
    skipped: skipped + result.skipped,
    warnings,
  };
}

export const createFGStockImportWorker = () => {
  const worker = new Worker<FGStockImportJobPayload, FGStockImportJobResult>(
    QUEUES.FG_STOCK_IMPORT,
    async (job) => processFGStockImportJob(job),
    { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
  );

  worker.on("error", (err) => {
    logger.error(`Worker error on queue '${QUEUES.FG_STOCK_IMPORT}'`, {
      error: err.message,
    });
  });

  worker.on("failed", async (job) => {
    if (!job) return;
    const payload = FGStockImportJobPayloadSchema.safeParse(job.data);
    // Without a valid payload there is no import_id, so no lock key to release.
    if (!payload.success) return;
    const importId = payload.data.import_id;
    await redisClient.del(`${PREFIX}:lock:${importId}`).catch((e: unknown) => {
      logger.error("FG stock import: gagal release lock saat job failed", {
        importId,
        error: e instanceof Error ? e.message : String(e),
      });
    });
  });

  return worker;
};
