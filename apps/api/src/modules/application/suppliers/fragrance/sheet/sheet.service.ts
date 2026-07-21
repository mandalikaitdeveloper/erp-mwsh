import type { Job } from "bullmq";
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../../lib/google-sheets.js";
import { logger } from "../../../../../lib/logger.js";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../../../../../lib/errors.js";
import {
    EXPECTED_HEADERS,
    HEADER_RANGE,
    DATA_RANGE,
    APPEND_ANCHOR,
    rowDataRange,
    supplierToRow,
    findSupplierRow,
} from "../../sheet/sheet.utils.js";
import {
    enqueueSupplierFragranceSheetSync,
    enqueueSupplierFragranceSheetResyncAll,
    RESYNC_ALL_JOB_ID,
    getQueue,
} from "./sheet.queue.js";
import { chunkArray } from "../import/bulk/bulk.upsert.js";
import type {
    SupplierFragranceSheetRecordSyncJobDTO,
    SupplierFragranceResyncAllProgress,
    ResponseEnqueueSupplierFragranceSheetSyncDTO,
    ResponseResyncFailedSupplierFragranceSheetDTO,
    ResponseResyncAllSupplierFragranceSheetDTO,
    ResponseSupplierFragranceSheetResyncAllStatusDTO,
} from "./sheet.schema.js";
import type { SupplierSheetKeys } from "../../sheet/sheet.utils.js";

function getClient(): GoogleSheetsClient {
    return new GoogleSheetsClient(
        env.GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID || "dummy-id",
        env.GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME || "FRAGRANCE",
    );
}

const verifyHeader = async (client: GoogleSheetsClient): Promise<void> => {
    const headers   = await client.readRange(HEADER_RANGE);
    const headerRow = headers[0] ?? [];
    if (JSON.stringify(headerRow) !== JSON.stringify(EXPECTED_HEADERS))
        throw new ServiceUnavailableError(
            `Sheet header mismatch. Expected: ${JSON.stringify(EXPECTED_HEADERS)} Got: ${JSON.stringify(headerRow)}`,
        );
};

export const handle = async (payload: SupplierFragranceSheetRecordSyncJobDTO): Promise<void> => {
    const client   = getClient();
    const supplier = await prisma.supplier.findUnique({ where: { id: payload.supplierId } });

    if (payload.action === "upsert") {
        if (!supplier)
            throw new NotFoundError(`Supplier ${payload.supplierId} not found in DB`);
        // Guard polarity: !is_fragrance → reject (kebalikan non-fragrance)
        if (!supplier.is_fragrance)
            throw new NotFoundError(`Supplier ${payload.supplierId} is non-fragrance — out of fragrance sheet scope`);

        await verifyHeader(client);
        const rows      = await client.readRange(DATA_RANGE);
        const rowNumber = findSupplierRow(rows, supplier);

        if (supplier.deleted_at !== null) {
            // Race: softDelete terjadi setelah job upsert enqueued
            if (rowNumber !== null) await client.deleteRow(rowNumber);
        } else if (rowNumber === null) {
            await client.appendRange(APPEND_ANCHOR, [supplierToRow(supplier)]);
        } else {
            // Self-healing: full row A-H ditulis termasuk SLUG
            await client.writeRange(rowDataRange(rowNumber), [supplierToRow(supplier)]);
        }
    } else {
        await verifyHeader(client);
        const rows = await client.readRange(DATA_RANGE);
        // Supplier bisa sudah hilang dari DB (race cleanTrash) → lookup slug payload saja
        const keys: SupplierSheetKeys = supplier ?? { slug: payload.slug, code: null, phone: null };
        const rowNumber = findSupplierRow(rows, keys);
        if (rowNumber !== null) await client.deleteRow(rowNumber);
    }

    await resolveFailures(payload.supplierId);
};

export const recordFailure = async (
    payload: SupplierFragranceSheetRecordSyncJobDTO,
    errMessage: string,
    attemptCount: number,
): Promise<void> => {
    try {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id:       payload.supplierId,
                is_fragrance:      true,
                action:            payload.action,
                error_message:     errMessage.slice(0, 4000),
                attempt_count:     attemptCount,
                last_attempted_at: new Date(),
            },
        });
    } catch (err) {
        logger.error("Supplier fragrance sheet: failed to record failure", {
            error: err instanceof Error ? err.message : String(err),
        });
    }
};

export const resolveFailures = async (supplierId: number): Promise<void> => {
    try {
        await prisma.supplierSheetSyncFailure.updateMany({
            where: { supplier_id: supplierId, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    } catch (err) {
        logger.error("Supplier fragrance sheet: failed to resolve failures", {
            error: err instanceof Error ? err.message : String(err),
        });
    }
};

export const resyncOne = async (slug: string): Promise<ResponseEnqueueSupplierFragranceSheetSyncDTO> => {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const supplier = await prisma.supplier.findUnique({ where: { slug } });
    // Guard polarity: !is_fragrance → 404 (kebalikan non-fragrance)
    if (!supplier || !supplier.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");

    const action = supplier.deleted_at !== null ? "delete" as const : "upsert" as const;
    await enqueueSupplierFragranceSheetSync({ action, supplierId: supplier.id, slug: supplier.slug });
    return { slug: supplier.slug, jobId: `${action}-${supplier.slug}`, state: "queued" };
};

export const resyncFailed = async (): Promise<ResponseResyncFailedSupplierFragranceSheetDTO> => {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) throw new ServiceUnavailableError("Sheet sync nonaktif");

    const failures = await prisma.supplierSheetSyncFailure.findMany({
        where:  { resolved_at: null, is_fragrance: true },
        take:   1000,
        select: { supplier_id: true },
    });
    const total = failures.length;
    if (total === 0) return { enqueued: 0, total: 0 };

    const ids       = [...new Set(failures.map((f) => f.supplier_id))];
    const suppliers = await prisma.supplier.findMany({
        where:  { id: { in: ids } },
        select: { id: true, slug: true, deleted_at: true, is_fragrance: true },
    });
    const byId = new Map(suppliers.map((s) => [s.id, s]));

    // Orphan: supplier hilang (cleanTrash) atau non-fragrance (anomali) → resolve tanpa enqueue
    const orphanIds = ids.filter((id) => {
        const s = byId.get(id);
        return !s || !s.is_fragrance;
    });
    if (orphanIds.length > 0) {
        await prisma.supplierSheetSyncFailure.updateMany({
            where: { supplier_id: { in: orphanIds }, resolved_at: null },
            data:  { resolved_at: new Date() },
        });
    }

    const toEnqueue: Array<{ action: "upsert" | "delete"; supplierId: number; slug: string }> = [];
    for (const id of ids) {
        const s = byId.get(id);
        if (!s || !s.is_fragrance) continue;
        const action = s.deleted_at !== null ? "delete" as const : "upsert" as const;
        toEnqueue.push({ action, supplierId: s.id, slug: s.slug });
    }
    await Promise.all(toEnqueue.map(p => enqueueSupplierFragranceSheetSync(p)));
    return { enqueued: toEnqueue.length, total };
};

export const processResyncAll = async (job: Job): Promise<SupplierFragranceResyncAllProgress> => {
    const client    = getClient();
    const suppliers = await prisma.supplier.findMany({
        where:   { deleted_at: null, is_fragrance: true },
        orderBy: { code: "asc" },
    });
    const total = suppliers.length;

    await client.writeRange("A1:H1", [EXPECTED_HEADERS]);

    const chunks = chunkArray(suppliers, 5000);
    let synced = 0;
    for (const chunk of chunks) {
        const rows = chunk.map(supplierToRow);
        await client.writeRange(`A${synced + 2}:H${synced + rows.length + 1}`, rows);
        synced += rows.length;
        await job.updateProgress({ synced, total, percent: Math.round((synced / total) * 100) });
    }

    if (total > 0) await client.clearRange(`A${total + 2}:H`);

    await prisma.supplierSheetSyncFailure.updateMany({
        where: { resolved_at: null, is_fragrance: true },
        data:  { resolved_at: new Date() },
    });

    return { synced, total, percent: 100 };
};

export const resyncAll = async (): Promise<ResponseResyncAllSupplierFragranceSheetDTO> => {
    const result = await enqueueSupplierFragranceSheetResyncAll();
    if (result === "disabled")        throw new ServiceUnavailableError("Sheet sync nonaktif");
    if (result === "already_running") throw new ConflictError("Resync sedang berjalan");
    return { jobId: RESYNC_ALL_JOB_ID, state: "queued" };
};

export const getResyncAllStatus = async (): Promise<ResponseSupplierFragranceSheetResyncAllStatusDTO> => {
    const job = await getQueue().getJob(RESYNC_ALL_JOB_ID);
    if (!job) throw new NotFoundError("Job resync tidak ditemukan");
    const state = await job.getState();
    const p     = job.progress;
    // reason: BullMQ progress typed as unknown object
    const progress = typeof p === "object" && p !== null
        ? (p as SupplierFragranceResyncAllProgress)
        : { synced: 0, total: 0, percent: 0 };
    return { jobId: RESYNC_ALL_JOB_ID, state, ...progress };
};
