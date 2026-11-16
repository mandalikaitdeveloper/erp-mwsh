import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ParseCSV } from "../../../../../../lib/csv.js";
import { BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError } from "../../../../../../lib/errors.js";
import { assertIssuancePeriodClosed } from "../../internal/issuance-period.shared.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { normalizeSkuHeader } from "../../../shared/item-import.shared.js";
import {
    RM_ISSUANCE_IMPORT_HEADERS,
    RMIssuanceImportRowSchema,
    RMIssuanceImportJobPayloadSchema,
    type ResponseEnqueueRMIssuanceImportDTO,
    type ResponseRMIssuanceImportPreviewDTO,
    ResponseRMIssuanceImportResultSchema,
    type ResponseRMIssuanceImportStatusDTO,
} from "./import.schema.js";
import { enqueueRMIssuanceImport, rmIssuanceImportQueue } from "./queue/issuance-import.queue.js";

const PREFIX = "rm:issuance:import";
export const IMPORT_MAX_ROWS = 5000;

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseRMIssuanceImportPreviewDTO> => {
    let rawRows: string[][];
    try {
        rawRows = ParseCSV(buffer);
    } catch {
        throw new BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT");
    }
    if (rawRows.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    // IM1b: the old BARCODE header reads as SKU.
    const headers = normalizeSkuHeader(rawRows[0]!.map((header) => header.toUpperCase().trim()));
    for (const required of Object.values(RM_ISSUANCE_IMPORT_HEADERS)) {
        if (!headers.includes(required)) throw new BadRequestError(`Header wajib '${required}' tidak ditemukan`);
    }
    const dataRows = rawRows.slice(1).filter((row) => row.some((cell) => cell.trim()));
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${IMPORT_MAX_ROWS} baris`);
    }

    const skuIndex = headers.indexOf(RM_ISSUANCE_IMPORT_HEADERS.sku);
    const qtyIndex = headers.indexOf(RM_ISSUANCE_IMPORT_HEADERS.qty);
    // Empty QTY = not counted.
    const parsedRows = dataRows.filter((row) => (row[qtyIndex] ?? "").trim()).map((row) => {
        const candidate = {
            [RM_ISSUANCE_IMPORT_HEADERS.sku]: (row[skuIndex] ?? "").replace(/^'/, ""),
            [RM_ISSUANCE_IMPORT_HEADERS.qty]: row[qtyIndex] ?? "",
        };
        const parsed = RMIssuanceImportRowSchema.safeParse(candidate);
        if (!parsed.success) {
            return { sku: candidate[RM_ISSUANCE_IMPORT_HEADERS.sku], qty: 0, errors: parsed.error.issues.map((i) => i.message) };
        }
        return {
            sku: parsed.data[RM_ISSUANCE_IMPORT_HEADERS.sku],
            qty: parsed.data[RM_ISSUANCE_IMPORT_HEADERS.qty],
            errors: [] as string[],
        };
    });

    // One read for every SKU of the file (D09). The worker decides again under the item lock (IM4).
    const skus = [...new Set(parsedRows.map((row) => row.sku).filter(Boolean))];
    const items = await prisma.item.findMany({
        where: { sku: { in: skus }, deleted_at: null, is_others: true, rm_detail: { is: { removed_at: null } } },
        select: { sku: true, slug: true, fg_detail: { select: { removed_at: true } } },
    });
    const eligible = new Map(items.map((item) => [item.sku, { slug: item.slug, fgRole: item.fg_detail !== null && item.fg_detail.removed_at === null }]));

    const skuCounts = new Map<string, number>();
    for (const row of parsedRows) skuCounts.set(row.sku, (skuCounts.get(row.sku) ?? 0) + 1);

    const rows = parsedRows.map((row) => {
        const item = eligible.get(row.sku);
        return {
            rm_slug: item?.slug ?? null,
            sku: row.sku,
            qty: row.qty,
            errors: row.errors.length > 0
                ? row.errors
                : !item
                    ? [`SKU '${row.sku}' tidak ditemukan atau tidak eligible`]
                    : (skuCounts.get(row.sku) ?? 0) > 1
                        ? [`SKU '${row.sku}' duplikat dalam file import`]
                        : item.fgRole && !Number.isInteger(row.qty)
                            ? [`QTY harus bilangan bulat: SKU '${row.sku}' berperan FG`]
                            : [],
        };
    });
    const valid = rows.filter((row) => row.errors.length === 0).length;
    const importId = crypto.randomUUID();
    const payload: ResponseRMIssuanceImportPreviewDTO = {
        import_id: importId,
        total: rows.length,
        valid,
        invalid: rows.length - valid,
        created_at: Date.now(),
        rows,
    };
    await ImportCacheService.save(PREFIX, importId, payload, ownerEmail);
    return payload;
};

export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseRMIssuanceImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseRMIssuanceImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) throw new NotFoundError("Import preview tidak ditemukan atau sudah kadaluarsa");
    return cache;
};

export const execute = async (
    importId: string,
    actorEmail: string,
    year: number,
    month: number,
    channelCode: string,
): Promise<ResponseEnqueueRMIssuanceImportDTO> => {
    assertIssuancePeriodClosed(year, month);
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) throw new ConflictError("Proses import sedang berjalan");

    try {
        const cache = await ImportCacheService.get<ResponseRMIssuanceImportPreviewDTO>(PREFIX, importId, actorEmail);
        if (!cache || cache.valid <= 0) throw new BadRequestError("Data preview tidak valid atau sudah kadaluarsa");
        const channel = await prisma.issuanceChannel.findUnique({ where: { code: channelCode } });
        if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
        if (!channel.is_active) throw new BadRequestError("Channel pengeluaran sedang tidak aktif", "CHANNEL_INACTIVE");

        const staleJob = await rmIssuanceImportQueue.getJob(importId);
        if (staleJob) {
            const staleState = await staleJob.getState();
            if (staleState === "failed" || staleState === "completed") await staleJob.remove();
        }

        await enqueueRMIssuanceImport({
            import_id: importId,
            actorEmail,
            year,
            month,
            channel_code: channel.code,
        });
        return { import_id: importId, jobId: importId, state: "queued" };
    } catch (error) {
        await redisClient.del(lockKey);
        throw error;
    }
};

export const getStatus = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseRMIssuanceImportStatusDTO> => {
    const job = await rmIssuanceImportQueue.getJob(importId);
    if (!job) throw new NotFoundError("Job import tidak ditemukan");
    const parsedPayload = RMIssuanceImportJobPayloadSchema.safeParse(job.data);
    if (!parsedPayload.success || parsedPayload.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }
    const rawState = await job.getState();
    const state = rawState === "waiting" || rawState === "active" || rawState === "completed"
        || rawState === "failed" || rawState === "delayed" ? rawState : "unknown";
    const rawProgress = typeof job.progress === "number" ? job.progress : 0;
    const progress = Math.min(100, Math.max(0, Math.trunc(rawProgress)));
    const parsedResult = job.returnvalue
        ? ResponseRMIssuanceImportResultSchema.safeParse(job.returnvalue)
        : null;
    if (state === "failed" && job.failedReason) {
        logger.error("RM issuance import job failed", { importId, failedReason: job.failedReason, attemptsMade: job.attemptsMade });
    }
    return {
        import_id: importId,
        state,
        progress,
        ...(parsedResult?.success && { result: parsedResult.data }),
        ...(state === "failed" && { failedReason: "IMPORT_FAILED" }),
        ...(job.attemptsMade !== undefined && { attemptsMade: job.attemptsMade }),
    };
};
