import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { NotFoundError, ServiceUnavailableError, ConflictError } from "../../../../../lib/errors.js";
import { FG_SHEET_INCLUDE, fgToDataRow } from "./sheet.utils.js";
import { resolveItemId } from "../../shared/item-resolve.shared.js";
import type { Prisma } from "@prisma/client";

/** The FG view: an item not in Trash with an active FG role (IM2). */
const LIVE_FG = { deleted_at: null, fg_detail: { is: { removed_at: null } } } satisfies Prisma.ItemWhereInput;
import { chunkArray } from "../import/bulk/bulk.upsert.js";
import { enqueueFGSheetResyncAll, RESYNC_ALL_JOB_ID, getQueue } from "./sheet.queue.js";
import { enqueueFGSheetSync } from "../../../../../queues/fg-sheet.queue.js";
import { FGSheetSyncJobSchema } from "./sheet.schema.js";
import { FG_SHEET_HEADERS } from "../import/import.schema.js";

import type {
    FGSheetSyncJobDTO,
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
        // The item can leave the FG view (Trash, FG role removed, clean) after the mutation enqueues this
        // job; its delete job follows. An obsolete upsert returns, like the idempotent delete path.
        const fg = await prisma.item.findFirst({
            where:   { id: payload.fgId, ...LIVE_FG },
            include: FG_SHEET_INCLUDE,
        });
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
        // IM20: Trash or FG role removal; the item row still holds the slug of the sheet row.
        const fg = await prisma.item.findUnique({ where: { id: payload.fgId }, select: { slug: true } });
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
    // The slug of the FG menu: canonical, then the FG legacy slug (IM21). An item that never had the FG role is 404.
    const id = await resolveItemId(prisma, slug, "FG");
    const fg = id
        ? await prisma.item.findFirst({ where: { id, fg_detail: { isNot: null } }, select: { id: true, deleted_at: true, fg_detail: { select: { removed_at: true } } } })
        : null;
    if (!fg) throw new NotFoundError("Finish Goods tidak ditemukan");
    const action = fg.deleted_at !== null || fg.fg_detail?.removed_at != null ? "delete" : "upsert";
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
    const existing  = await prisma.item.findMany({ where: { id: { in: fgIds } }, select: { id: true } });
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
    // Every item in the FG view, keyed by its canonical slug (also the release rekey, flow.md IM20).
    const fgs = await prisma.item.findMany({
        where:   LIVE_FG,
        include: FG_SHEET_INCLUDE,
        orderBy: { sku: "asc" },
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
