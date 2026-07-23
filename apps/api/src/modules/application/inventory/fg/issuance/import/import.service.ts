import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ParseCSV } from "../../../../../../lib/csv.js";
import { BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError } from "../../../../../../lib/errors.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
    FG_ISSUANCE_IMPORT_HEADERS,
    FGIssuanceImportJobPayloadSchema,
    FGIssuanceImportRowSchema,
    type ResponseEnqueueFGIssuanceImportDTO,
    type ResponseFGIssuanceImportPreviewDTO,
    ResponseFGIssuanceImportResultSchema,
    type ResponseFGIssuanceImportStatusDTO,
} from "./import.schema.js";
import { enqueueFGIssuanceImport, fgIssuanceImportQueue } from "./queue/issuance-import.queue.js";

const PREFIX = "fg:issuance:import";
export const IMPORT_MAX_ROWS = 5000;

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    let rawRows: string[][];
    try {
        rawRows = ParseCSV(buffer);
    } catch {
        throw new BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT");
    }
    if (rawRows.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    const headers = rawRows[0]!.map((header) => header.toUpperCase().trim());
    for (const required of Object.values(FG_ISSUANCE_IMPORT_HEADERS)) {
        if (!headers.includes(required)) throw new BadRequestError(`Header wajib '${required}' tidak ditemukan`);
    }
    const dataRows = rawRows.slice(1).filter((row) => row.some((cell) => cell.trim()));
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${IMPORT_MAX_ROWS} baris`);
    }

    const codeIndex = headers.indexOf(FG_ISSUANCE_IMPORT_HEADERS.code);
    const qtyIndex = headers.indexOf(FG_ISSUANCE_IMPORT_HEADERS.qty);
    const parsedRows = dataRows.map((row) => {
        const candidate = {
            [FG_ISSUANCE_IMPORT_HEADERS.code]: (row[codeIndex] ?? "").replace(/^'/, ""),
            [FG_ISSUANCE_IMPORT_HEADERS.qty]: row[qtyIndex] ?? "",
        };
        const parsed = FGIssuanceImportRowSchema.safeParse(candidate);
        if (!parsed.success) {
            return {
                code: candidate[FG_ISSUANCE_IMPORT_HEADERS.code],
                qty: 0,
                errors: parsed.error.issues.map((issue) => issue.message),
            };
        }
        return {
            code: parsed.data[FG_ISSUANCE_IMPORT_HEADERS.code],
            qty: parsed.data[FG_ISSUANCE_IMPORT_HEADERS.qty],
            errors: [] as string[],
        };
    });

    const codes = [...new Set(parsedRows.map((row) => row.code).filter(Boolean))];
    const finishGoods = await prisma.finishGood.findMany({
        where: { code: { in: codes }, deleted_at: null },
        select: { code: true, status: true },
    });
    const availableCodes = new Set(
        finishGoods.filter((fg) => fg.status !== "PENDING").map((fg) => fg.code),
    );
    const codeCounts = new Map<string, number>();
    for (const row of parsedRows) codeCounts.set(row.code, (codeCounts.get(row.code) ?? 0) + 1);
    const rows = parsedRows.map((row) => ({
        ...row,
        errors: row.errors.length > 0 || !availableCodes.has(row.code)
            ? row.errors.length > 0
                ? row.errors
                : [`FG dengan CODE '${row.code}' tidak ditemukan atau berstatus PENDING`]
            : (codeCounts.get(row.code) ?? 0) > 1
                ? [`CODE '${row.code}' duplikat dalam file import`]
                : row.errors,
    }));
    const valid = rows.filter((row) => row.errors.length === 0).length;
    const importId = crypto.randomUUID();
    const payload: ResponseFGIssuanceImportPreviewDTO = {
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
): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseFGIssuanceImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) throw new NotFoundError("Import preview tidak ditemukan atau sudah kadaluarsa");
    return cache;
};

export const execute = async (
    importId: string,
    actorEmail: string,
    year: number,
    month: number,
    channelCode = "ALL",
): Promise<ResponseEnqueueFGIssuanceImportDTO> => {
    const now = new Date();
    const maximumPeriod = now.getFullYear() * 12 + now.getMonth() + 2;
    if (year * 12 + month > maximumPeriod) {
        throw new BadRequestError("Tidak dapat mengimpor pengeluaran untuk periode yang terlalu jauh ke depan", "PERIOD_TOO_FAR_FUTURE");
    }
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) throw new ConflictError("Proses import sedang berjalan");

    try {
        const cache = await ImportCacheService.get<ResponseFGIssuanceImportPreviewDTO>(PREFIX, importId, actorEmail);
        if (!cache || cache.valid <= 0) throw new BadRequestError("Data preview tidak valid atau sudah kadaluarsa");
        const channel = await prisma.fGIssuanceChannel.findUnique({ where: { code: channelCode } });
        if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
        if (!channel.is_active) throw new BadRequestError("Channel pengeluaran sedang tidak aktif", "CHANNEL_INACTIVE");

        const staleJob = await fgIssuanceImportQueue.getJob(importId);
        if (staleJob) {
            const staleState = await staleJob.getState();
            if (staleState === "failed" || staleState === "completed") await staleJob.remove();
        }

        await enqueueFGIssuanceImport({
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
): Promise<ResponseFGIssuanceImportStatusDTO> => {
    const job = await fgIssuanceImportQueue.getJob(importId);
    if (!job) throw new NotFoundError("Job import tidak ditemukan");
    const parsedPayload = FGIssuanceImportJobPayloadSchema.safeParse(job.data);
    if (!parsedPayload.success || parsedPayload.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }
    const rawState = await job.getState();
    const state = rawState === "waiting" || rawState === "active" || rawState === "completed"
        || rawState === "failed" || rawState === "delayed" ? rawState : "unknown";
    const rawProgress = typeof job.progress === "number" ? job.progress : 0;
    const progress = Math.min(100, Math.max(0, Math.trunc(rawProgress)));
    const parsedResult = job.returnvalue
        ? ResponseFGIssuanceImportResultSchema.safeParse(job.returnvalue)
        : null;
    if (state === "failed" && job.failedReason) {
        logger.error("FG issuance import job failed", {
            importId,
            failedReason: job.failedReason,
            attemptsMade: job.attemptsMade,
        });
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
