import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { NotFoundError, ServiceUnavailableError, ConflictError } from "../../../../../lib/errors.js";
import type { Prisma } from "@prisma/client";
import { RM_SHEET_INCLUDE, rmToDataRow } from "./sheet.utils.js";
import { enqueueRMSheetSync, enqueueRMSheetResyncAll, RESYNC_ALL_JOB_ID, getQueue } from "./sheet.queue.js";
import { RMSheetSyncJobSchema } from "./sheet.schema.js";
import { resolveItemId } from "../../shared/item-resolve.shared.js";

/** The RM view: an item not in Trash with an active RM role (IM2). */
const LIVE_RM = { deleted_at: null, rm_detail: { is: { removed_at: null } } } satisfies Prisma.ItemWhereInput;

import type {
    RMSheetRecordSyncJobDTO,
    ResponseEnqueueRMSheetSyncDTO,
    ResponseResyncFailedRMSheetDTO,
    ResponseResyncAllRMSheetDTO,
    ResponseResyncAllStatusRMSheetDTO,
    ResyncAllProgress,
    RMSheetResyncState,
} from "./sheet.schema.js";

// IM1b: column B is "SKU" (was "BARCODE"); the release rekey job writes the new header row.
const EXPECTED_HEADERS  = ["SKU","CATEGORY", "MATERIAL NAME", "UOM", "SUPPLIER", "CURRENCY", "PRICE", "MOQ", "LEAD TIME", "MIN STOCK", "LOCAL/IMPORT", "OTHERS"];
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
        // The item can leave the RM view (Trash, RM role removed, clean) after the mutation enqueues this
        // job; its delete job follows. An obsolete upsert returns, as the FG sheet does.
        const rm = await prisma.item.findFirst({
            where:   { id: payload.rawMaterialId, ...LIVE_RM },
            include: RM_SHEET_INCLUDE,
        });
        if (!rm) return;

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
    // Every item in the RM view, keyed by its canonical slug: this also replaces the rows of an old RM
    // slug of a merged pair (the release rekey, flow.md IM20).
    const rms = await prisma.item.findMany({
        where:   LIVE_RM,
        include: RM_SHEET_INCLUDE,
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
    // The slug of the RM menu: canonical, then the RM legacy slug (IM21). An item that never had the RM role is 404.
    const id = await resolveItemId(prisma, slug, "RM");
    const rm = id
        ? await prisma.item.findFirst({ where: { id, rm_detail: { isNot: null } }, select: { id: true, slug: true, deleted_at: true, rm_detail: { select: { removed_at: true } } } })
        : null;
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    const action  = rm.deleted_at !== null || rm.rm_detail?.removed_at != null ? "delete" : "upsert";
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
    const existing  = await prisma.item.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, deleted_at: true } });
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
