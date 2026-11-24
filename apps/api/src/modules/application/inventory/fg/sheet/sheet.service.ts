import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { NotFoundError, ServiceUnavailableError, ConflictError } from "../../../../../lib/errors.js";
import { fgToDataRow } from "./sheet.utils.js";
import { chunkArray } from "../import/bulk/bulk.upsert.js";
import { enqueueFGSheetResyncAll, RESYNC_ALL_JOB_ID, getQueue } from "./sheet.queue.js";
import { enqueueFGSheetSync } from "../../../../../queues/fg-sheet.queue.js";
import { FGSheetSyncJobSchema } from "./sheet.schema.js";
import { FG_SHEET_HEADERS } from "../import/import.schema.js";

import type {
    FGSheetRecordSyncJobDTO,
    ResponseEnqueueFGSheetSyncDTO,
    ResponseResyncFailedFGSheetDTO,
    ResyncAllProgress,
    ResponseResyncAllFGSheetDTO,
    ResponseResyncAllStatusFGSheetDTO,
    FGSheetResyncState,
} from "./sheet.schema.js";

const EXPECTED_HEADERS  = [...FG_SHEET_HEADERS];
const HEADER_RANGE      = "A1:J1";
const SLUG_COLUMN_RANGE = "A2:A";
const APPEND_ANCHOR     = "A:J";
const rowDataRange = (n: number) => `B${n}:J${n}`;
const RESYNC_CHUNK = 5000;

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(env.GOOGLE_FG_SHEET_ID || "dummy-id", env.GOOGLE_FG_TAB_NAME || "FG");
}

export const handle = async (payload: FGSheetRecordSyncJobDTO): Promise<void> => {
    const client = getClient();

    // Header contract untuk SEMUA aksi — deleteRow destruktif, sheet drift bisa hapus baris salah
    const headers = await client.readRange(HEADER_RANGE);
    const headerRow = headers[0] ?? [];
    if (JSON.stringify(headerRow) !== JSON.stringify(EXPECTED_HEADERS)) {
        throw new ServiceUnavailableError(`Sheet header mismatch. Expected: ${JSON.stringify(EXPECTED_HEADERS)} Got: ${JSON.stringify(headerRow)}`);
    }

    if (payload.action === "upsert") {
        const fg = await prisma.finishGood.findUnique({
            where:   { id: payload.fgId },
            include: { size: true, category: true, unit: true, forecast_param: true },
        });
        // The record can be deleted after the mutation enqueues this job but
        // before the worker starts it. The delete path is already idempotent;
        // an obsolete upsert must be treated the same way to avoid retry noise.
        if (!fg) return;

        const slugs    = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === fg.slug);
        const dataRow  = fgToDataRow(fg);

        if (rowIndex === -1) {
            await client.appendRange(APPEND_ANCHOR, [[fg.slug, ...dataRow]]);
        } else {
            const sheetRow = rowIndex + 2;
            await client.writeRange(rowDataRange(sheetRow), [dataRow]);
        }
    } else {
        const fg = await prisma.finishGood.findUnique({ where: { id: payload.fgId } });
        if (!fg) return; // hard-gone: biarkan; resync-all berikutnya membersihkan
        const slugs    = await client.readRange(SLUG_COLUMN_RANGE);
        const rowIndex = slugs.findIndex((row) => row[0] === fg.slug);
        if (rowIndex !== -1) {
            await client.deleteRow(rowIndex + 2);
        }
    }

    await prisma.fGSheetSyncFailure.updateMany({
        where: { fg_id: payload.fgId, resolved_at: null },
        data:  { resolved_at: new Date() },
    });
};


export const resyncOne = async (slug: string): Promise<ResponseEnqueueFGSheetSyncDTO> => {
    if (!env.FG_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");
    const fg = await prisma.finishGood.findUnique({ where: { slug } });
    if (!fg) throw new NotFoundError("Finish Goods tidak ditemukan");
    const action = fg.deleted_at !== null ? "delete" : "upsert";
    await enqueueFGSheetSync({ action, fgId: fg.id });
    return { fgId: fg.id, jobId: `${action}-${fg.id}`, state: "queued" };
};

export const resyncFailed = async (): Promise<ResponseResyncFailedFGSheetDTO> => {
    if (!env.FG_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");
    const failures = await prisma.fGSheetSyncFailure.findMany({
        where:  { resolved_at: null },
        take:   1000,
        select: { fg_id: true, action: true },
    });
    const total = failures.length;
    if (total === 0) return { enqueued: 0, total: 0 };

    const fgIds     = [...new Set(failures.map((f) => f.fg_id))];
    const existing  = await prisma.finishGood.findMany({ where: { id: { in: fgIds } }, select: { id: true } });
    const existSet  = new Set(existing.map((fg) => fg.id));

    const orphanIds = fgIds.filter((id) => !existSet.has(id));
    if (orphanIds.length > 0) {
        await prisma.fGSheetSyncFailure.updateMany({
            where: { fg_id: { in: orphanIds }, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    }

    const toEnqueue = [];
    for (const f of failures) {
        if (!existSet.has(f.fg_id)) continue;
        const payload = FGSheetSyncJobSchema.parse({ action: f.action, fgId: f.fg_id });
        if (payload.action === "resync_all") continue;
        toEnqueue.push(payload);
    }
    await Promise.all(toEnqueue.map(p => enqueueFGSheetSync(p)));
    return { enqueued: toEnqueue.length, total };
};

export const processResyncAll = async (job: Job): Promise<ResyncAllProgress> => {
    const client = getClient();
    const fgs = await prisma.finishGood.findMany({
        where:   { deleted_at: null },
        include: { size: true, category: true, unit: true, forecast_param: true },
        orderBy: { code: "asc" },
    });
    const total = fgs.length;

    await client.writeRange("A1:J1", [[...EXPECTED_HEADERS]]);

    const matrix = fgs.map((fg) => [fg.slug, ...fgToDataRow(fg)]);
    const chunks = chunkArray(matrix, RESYNC_CHUNK);

    let synced = 0;
    let rowCursor = 2;
    for (const chunk of chunks) {
        await client.writeRange(`A${rowCursor}:J${rowCursor + chunk.length - 1}`, chunk);
        rowCursor += chunk.length;
        synced    += chunk.length;
        const percent = total === 0 ? 100 : Math.round((synced / total) * 1000) / 10;
        await job.updateProgress({ synced, total, percent });
    }

    // Bersihkan sisa baris lama di bawah data (mis. dari sheet era UUID)
    await client.clearRange(`A${total + 2}:J`);

    await prisma.fGSheetSyncFailure.updateMany({
        where: { resolved_at: null },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllFGSheetDTO> => {
    const result = await enqueueFGSheetResyncAll();
    if (result === "disabled")        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseResyncAllStatusFGSheetDTO> => {
    const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const rawState = await job.getState();
    // reason: BullMQ JobState superset — semua varian selain "waiting" sudah tercakup FGSheetResyncState
    const state = (rawState === "waiting" ? "queued" : rawState) as FGSheetResyncState;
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

// BR9 (ADR 0011): a row resolved at least 30 days ago is past its window. An open row has no window.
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
 * BR9, AC16: deletes the FG sheet failure rows whose `resolved_at` is older than 30 days, in batches of 1000
 * (D11). The delete repeats the cutoff guard, so a row resolved during the run stays. deleteMany never raises
 * P2025/P2002 → no try/catch (R007 N/A). The processor (`src/queues/sheet-failure-cleanup.processor.ts`) owns the
 * lock and passes a `keepLock` gate that renews it before every batch.
 */
export const pruneFGSheetFailures = async (options: PruneSheetFailuresOptions = {}): Promise<PruneSheetFailuresResult> => {
    const cutoff = new Date(Date.now() - SHEET_FAILURE_RETENTION_DAYS * DAY_MS);
    const { keepLock } = options;
    let deleted = 0;
    let batches = 0;
    for (;;) {
        if (keepLock && !(await gateAllows(keepLock))) return { deleted, batches, interrupted: true };
        const rows = await prisma.fGSheetSyncFailure.findMany({
            where:  { resolved_at: { lt: cutoff } },
            select: { id: true },
            take:   SHEET_FAILURE_PRUNE_BATCH,
        });
        if (rows.length === 0) break;
        const result = await prisma.fGSheetSyncFailure.deleteMany({
            where: { id: { in: rows.map((row) => row.id) }, resolved_at: { lt: cutoff } },
        });
        deleted += result.count;
        batches += 1;
        if (rows.length < SHEET_FAILURE_PRUNE_BATCH) break;
    }
    return { deleted, batches, interrupted: false };
};
