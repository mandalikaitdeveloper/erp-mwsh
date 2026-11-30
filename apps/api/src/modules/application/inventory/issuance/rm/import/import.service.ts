import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ParseCSV } from "../../../../../../lib/csv.js";
import { BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError } from "../../../../../../lib/errors.js";
import { assertIssuancePeriodClosed } from "../../internal/issuance-period.shared.js";
import { assertRmIssuanceEnabledPlain, RM_ISSUANCE_DISABLED } from "../../internal/rm-issuance-mode.shared.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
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
    await assertRmIssuanceEnabledPlain(prisma);
    let rawRows: string[][];
    try {
        rawRows = ParseCSV(buffer);
    } catch {
        throw new BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT");
    }
    if (rawRows.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    const headers = rawRows[0]!.map((header) => header.toUpperCase().trim());
    for (const required of Object.values(RM_ISSUANCE_IMPORT_HEADERS)) {
        if (!headers.includes(required)) throw new BadRequestError(`Header wajib '${required}' tidak ditemukan`);
    }
    const dataRows = rawRows.slice(1).filter((row) => row.some((cell) => cell.trim()));
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${IMPORT_MAX_ROWS} baris`);
    }

    const barcodeIndex = headers.indexOf(RM_ISSUANCE_IMPORT_HEADERS.barcode);
    const qtyIndex = headers.indexOf(RM_ISSUANCE_IMPORT_HEADERS.qty);
    // Empty QTY = not counted.
    const parsedRows = dataRows.filter((row) => (row[qtyIndex] ?? "").trim()).map((row) => {
        const candidate = {
            [RM_ISSUANCE_IMPORT_HEADERS.barcode]: (row[barcodeIndex] ?? "").replace(/^'/, ""),
            [RM_ISSUANCE_IMPORT_HEADERS.qty]: row[qtyIndex] ?? "",
        };
        const parsed = RMIssuanceImportRowSchema.safeParse(candidate);
        if (!parsed.success) {
            return { barcode: candidate[RM_ISSUANCE_IMPORT_HEADERS.barcode], qty: 0, errors: parsed.error.issues.map((i) => i.message) };
        }
        return {
            barcode: parsed.data[RM_ISSUANCE_IMPORT_HEADERS.barcode],
            qty: parsed.data[RM_ISSUANCE_IMPORT_HEADERS.qty],
            errors: [] as string[],
        };
    });

    const barcodes = [...new Set(parsedRows.map((row) => row.barcode).filter(Boolean))];
    const rawMaterials = await prisma.rawMaterial.findMany({
        where: { barcode: { in: barcodes }, deleted_at: null },
        select: { barcode: true },
    });
    const eligibleBarcodes = new Set(rawMaterials.map((rm) => rm.barcode));

    const barcodeCounts = new Map<string, number>();
    for (const row of parsedRows) barcodeCounts.set(row.barcode, (barcodeCounts.get(row.barcode) ?? 0) + 1);

    const rows = parsedRows.map((row) => ({
        rm_slug: null as string | null,
        barcode: row.barcode,
        qty: row.qty,
        errors: row.errors.length > 0
            ? row.errors
            : !eligibleBarcodes.has(row.barcode)
                ? [`BARCODE '${row.barcode}' tidak ditemukan atau tidak eligible`]
                : (barcodeCounts.get(row.barcode) ?? 0) > 1
                    ? [`BARCODE '${row.barcode}' duplikat dalam file import`]
                    : [],
    }));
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
    await assertRmIssuanceEnabledPlain(prisma);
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
        ...(state === "failed" && {
            failedReason: job.failedReason === RM_ISSUANCE_DISABLED ? RM_ISSUANCE_DISABLED : "IMPORT_FAILED",
        }),
        ...(job.attemptsMade !== undefined && { attemptsMade: job.attemptsMade }),
    };
};
