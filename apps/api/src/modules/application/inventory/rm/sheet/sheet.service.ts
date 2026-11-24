import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { NotFoundError, ServiceUnavailableError, ConflictError } from "../../../../../lib/errors.js";
import { rmToDataRow } from "./sheet.utils.js";
import { enqueueRMSheetSync, enqueueRMSheetResyncAll, RESYNC_ALL_JOB_ID, getQueue } from "./sheet.queue.js";
import { RMSheetSyncJobSchema } from "./sheet.schema.js";
import { RM_INCLUDE } from "../rm.service.js";

import type {
    RMSheetRecordSyncJobDTO,
    ResponseEnqueueRMSheetSyncDTO,
    ResponseResyncFailedRMSheetDTO,
    ResponseResyncAllRMSheetDTO,
    ResponseResyncAllStatusRMSheetDTO,
    ResyncAllProgress,
    RMSheetResyncState,
} from "./sheet.schema.js";

const EXPECTED_HEADERS  = ["BARCODE", "CATEGORY", "MATERIAL NAME", "UOM", "SUPPLIER", "CURRENCY", "PRICE", "MOQ", "LEAD TIME", "MIN STOCK", "LOCAL/IMPORT", "OTHERS"];
const HEADER_RANGE      = "B1:M1";
const SLUG_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR     = "A:M";
const rowDataRange = (n: number) => `B${n}:M${n}`;
const RESYNC_CHUNK = 5000;

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(
        env.GOOGLE_RM_SHEET_ID || "dummy-id",
        env.GOOGLE_RM_TAB_NAME || "RM",
    );
}

export const handle = async (payload: RMSheetRecordSyncJobDTO): Promise<void> => {
    const client = getClient();

    const headers    = await client.readRange(HEADER_RANGE);
    const headerRow  = headers[0] ?? [];
    if (JSON.stringify(headerRow) !== JSON.stringify(EXPECTED_HEADERS)) {
        throw new ServiceUnavailableError(
            `Sheet header mismatch. Expected: ${JSON.stringify(EXPECTED_HEADERS)} Got: ${JSON.stringify(headerRow)}`,
        );
    }

    if (payload.action === "upsert") {
        const rm = await prisma.rawMaterial.findFirst({
            where:   { id: payload.rawMaterialId },
            include: RM_INCLUDE,
        });
        if (!rm) throw new NotFoundError(`Raw material ${payload.rawMaterialId} not found in DB`);

        const slugs    = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === rm.slug);
        const dataRow  = rmToDataRow(rm);

        if (rowIndex === -1) {
            await client.appendRange(APPEND_ANCHOR, [[rm.slug, ...dataRow]]);
        } else {
            await client.writeRange(rowDataRange(rowIndex + 2), [dataRow]);
        }
    } else {
        // delete — use slug from payload (survives hardDelete)
        const slugs    = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === payload.slug);
        if (rowIndex !== -1) {
            await client.deleteRow(rowIndex + 2);
        }
    }

    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { raw_material_id: payload.rawMaterialId, resolved_at: null },
        data:  { resolved_at: new Date() },
    });
};

export const processResyncAll = async (job: Job): Promise<ResyncAllProgress> => {
    const client = getClient();
    const rms = await prisma.rawMaterial.findMany({
        where:   { deleted_at: null },
        include: RM_INCLUDE,
        orderBy: { slug: "asc" },
    });
    const total = rms.length;

    await client.writeRange("A1:M1", [["SLUG", ...EXPECTED_HEADERS]]);

    const matrix = rms.map((rm) => [rm.slug, ...rmToDataRow(rm)]);
    const chunks: (typeof matrix)[] = [];
    for (let i = 0; i < matrix.length; i += RESYNC_CHUNK) {
        chunks.push(matrix.slice(i, i + RESYNC_CHUNK));
    }

    let synced    = 0;
    let rowCursor = 2;
    for (const chunk of chunks) {
        await client.writeRange(`A${rowCursor}:M${rowCursor + chunk.length - 1}`, chunk);
        rowCursor += chunk.length;
        synced    += chunk.length;
        const percent = total === 0 ? 100 : Math.round((synced / total) * 1000) / 10;
        await job.updateProgress({ synced, total, percent });
    }

    await client.clearRange(`A${total + 2}:M`);

    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { resolved_at: null },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncOne = async (slug: string): Promise<ResponseEnqueueRMSheetSyncDTO> => {
    if (!env.RM_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    const action  = rm.deleted_at !== null ? "delete" : "upsert";
    const payload = action === "delete"
        ? { action: "delete" as const, rawMaterialId: rm.id, slug: rm.slug }
        : { action: "upsert" as const, rawMaterialId: rm.id };
    await enqueueRMSheetSync(payload);
    return { rawMaterialId: rm.id, jobId: `${action}-${rm.id}`, state: "queued" };
};

export const resyncFailed = async (): Promise<ResponseResyncFailedRMSheetDTO> => {
    if (!env.RM_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");
    const failures = await prisma.rawMaterialSheetSyncFailure.findMany({
        where:  { resolved_at: null },
        take:   1000,
        select: { raw_material_id: true, action: true },
    });
    const total = failures.length;
    if (total === 0) return { enqueued: 0, total: 0 };

    const ids       = [...new Set(failures.map((f) => f.raw_material_id))];
    const existing  = await prisma.rawMaterial.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, deleted_at: true } });
    const existMap  = new Map(existing.map((rm) => [rm.id, rm]));
    const orphanIds = ids.filter((id) => !existMap.has(id));

    if (orphanIds.length > 0) {
        await prisma.rawMaterialSheetSyncFailure.updateMany({
            where: { raw_material_id: { in: orphanIds }, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    }

    const toEnqueue = [];
    for (const f of failures) {
        const rm = existMap.get(f.raw_material_id);
        if (!rm) continue;
        const action  = f.action as "upsert" | "delete";
        const payload = action === "delete"
            ? { action: "delete" as const, rawMaterialId: rm.id, slug: rm.slug }
            : { action: "upsert" as const, rawMaterialId: rm.id };
        const parsed = RMSheetSyncJobSchema.safeParse(payload);
        if (!parsed.success || parsed.data.action === "resync_all") continue;
        toEnqueue.push(parsed.data);
    }
    await Promise.all(toEnqueue.map(p => enqueueRMSheetSync(p)));
    return { enqueued: toEnqueue.length, total };
};

export const resyncAll = async (): Promise<ResponseResyncAllRMSheetDTO> => {
    const result = await enqueueRMSheetResyncAll();
    if (result === "disabled")        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseResyncAllStatusRMSheetDTO> => {
    const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const rawState = await job.getState();
    // reason: BullMQ JobState superset — semua varian selain "waiting" tercakup RMSheetResyncState
    const state = (rawState === "waiting" ? "queued" : rawState) as RMSheetResyncState;
    if (state === "completed" && job.returnvalue) {
        // reason: BullMQ returnvalue bertipe any — processResyncAll satu-satunya penulis, selalu ResyncAllProgress
        return { jobId: RESYNC_ALL_JOB_ID, state, ...(job.returnvalue as ResyncAllProgress) };
    }
    const p = job.progress;
    const progress: ResyncAllProgress =
        typeof p === "object" && p !== null
            ? // reason: BullMQ progress bertipe number|object — object hanya ditulis processResyncAll
              (p as ResyncAllProgress)
            : { synced: 0, total: 0, percent: 0 };
    return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
};

// BR9 (ADR 0012): a row resolved at least 30 days ago is past its window. An open row has no window.
const SHEET_FAILURE_RETENTION_DAYS = 30;
const SHEET_FAILURE_PRUNE_BATCH = 1_000;
const DAY_MS = 86_400_000;

export type PruneSheetFailuresOptions = {
    /** Ownership gate, run before every batch. A false answer or a throw stops the run (security review finding 2). */
    keepLock?: () => boolean | Promise<boolean>;
};

export type PruneSheetFailuresResult = {
    deleted: number;
    batches: number;
    /** True when the gate refused before a batch, so older rows remain. */
    interrupted: boolean;
};

/** A gate that throws answers false: a renewal that failed no longer proves we own the lock. */
async function gateAllows(gate: () => boolean | Promise<boolean>): Promise<boolean> {
    try {
        return await gate();
    } catch {
        return false;
    }
}

/**
 * BR9, AC16: deletes the RM sheet failure rows whose `resolved_at` is older than 30 days, in batches of 1000
 * (D11). The delete repeats the cutoff guard, so a row resolved during the run stays. deleteMany never raises
 * P2025/P2002 → no try/catch (R007 N/A). The processor (`src/queues/sheet-failure-cleanup.processor.ts`) owns the
 * lock and passes a `keepLock` gate that renews it before every batch.
 */
export const pruneRMSheetFailures = async (options: PruneSheetFailuresOptions = {}): Promise<PruneSheetFailuresResult> => {
    const cutoff = new Date(Date.now() - SHEET_FAILURE_RETENTION_DAYS * DAY_MS);
    const { keepLock } = options;
    let deleted = 0;
    let batches = 0;
    for (;;) {
        if (keepLock && !(await gateAllows(keepLock))) return { deleted, batches, interrupted: true };
        const rows = await prisma.rawMaterialSheetSyncFailure.findMany({
            where:  { resolved_at: { lt: cutoff } },
            select: { id: true },
            take:   SHEET_FAILURE_PRUNE_BATCH,
        });
        if (rows.length === 0) break;
        const result = await prisma.rawMaterialSheetSyncFailure.deleteMany({
            where: { id: { in: rows.map((row) => row.id) }, resolved_at: { lt: cutoff } },
        });
        deleted += result.count;
        batches += 1;
        if (rows.length < SHEET_FAILURE_PRUNE_BATCH) break;
    }
    return { deleted, batches, interrupted: false };
};
