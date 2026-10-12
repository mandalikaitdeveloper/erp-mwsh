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
    ResponseFGIssuanceImportPreviewSchema,
    type ResponseFGIssuanceImportRowDTO,
    type ResponseEnqueueFGIssuanceImportDTO,
    type ResponseFGIssuanceImportPreviewDTO,
    ResponseFGIssuanceImportResultSchema,
    type ResponseFGIssuanceImportStatusDTO,
} from "./import.schema.js";
import { enqueueFGIssuanceImport, fgIssuanceImportQueue } from "./queue/issuance-import.queue.js";

const PREFIX = "fg:issuance:import";
export const IMPORT_MAX_ROWS = 5000;

export const IMPORT_MAX_ENTRIES = 50_000;
const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
const normalizeHeader = (code: string): string => code.trim().toUpperCase();

const parseCache = (cache: unknown, importId: string): ResponseFGIssuanceImportPreviewDTO => {
    const parsed = ResponseFGIssuanceImportPreviewSchema.safeParse(cache);
    if (!parsed.success || parsed.data.import_id !== importId) {
        throw new BadRequestError("Data preview tidak valid", "INVALID_IMPORT_CACHE");
    }
    return { ...parsed.data, mode: parsed.data.mode ?? "single" };
};

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    if (buffer.length > IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File melebihi batas maksimum 10 MB");
    const rawRows: Array<{ cells: string[]; sourceRow: number }> = [];
    try { ParseCSV(buffer, (cells, sourceRow) => rawRows.push({ cells, sourceRow })); } catch {
        throw new BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT");
    }
    if (rawRows.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");
    const headers = rawRows[0]!.cells.map(normalizeHeader);
    if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
        throw new BadRequestError("Header CSV kosong atau duplikat", "INVALID_CSV_FORMAT");
    }
    const multi = headers.includes("SKU");
    if (multi ? headers.length < 2 || headers.includes("CODE") || headers.includes("QTY")
        : !headers.includes("CODE") || !headers.includes("QTY")) {
        throw new BadRequestError("Header CSV harus CODE,QTY atau SKU diikuti kode channel", "INVALID_CSV_FORMAT");
    }
    const dataRows = rawRows.slice(1)
        .filter(({ cells }) => cells.some((cell) => cell.trim()));
    if (dataRows.length > IMPORT_MAX_ROWS) throw new PayloadTooLargeError(`File melebihi batas maksimum ${IMPORT_MAX_ROWS} baris`);
    if (dataRows.some(({ cells }) => cells.length !== headers.length)) {
        throw new BadRequestError("Jumlah kolom data berbeda dari header", "INVALID_CSV_FORMAT");
    }
    const codeIndex = headers.indexOf(multi ? "SKU" : FG_ISSUANCE_IMPORT_HEADERS.code);
    const channelColumns: Array<{ index: number; code: string; name: string }> = [];
    if (multi) {
        const masters = await prisma.issuanceChannel.findMany({ select: { code: true, name: true, is_active: true } });
        const masterMap = new Map<string, (typeof masters)[number]>();
        const ambiguous = new Set<string>();
        for (const master of masters) {
            const key = normalizeHeader(master.code);
            if (masterMap.has(key)) ambiguous.add(key);
            masterMap.set(key, master);
        }
        for (const [index, header] of headers.entries()) {
            if (index === codeIndex) continue;
            if (header === "ALL") throw new BadRequestError("Channel ALL tidak boleh digunakan pada import multi", "INVALID_CSV_FORMAT");
            if (ambiguous.has(header)) throw new BadRequestError(`Kode channel '${header}' ambigu`, "INVALID_CSV_FORMAT");
            const master = masterMap.get(header);
            if (!master) throw new BadRequestError(`Channel '${header}' tidak ditemukan`, "CHANNEL_NOT_FOUND");
            if (!master.is_active) throw new BadRequestError(`Channel '${header}' sedang tidak aktif`, "CHANNEL_INACTIVE");
            channelColumns.push({ index, code: master.code, name: master.name });
        }
        let entries = 0;
        for (const { cells } of dataRows) {
            for (const column of channelColumns) if (cells[column.index]!.trim()) entries++;
            if (entries > IMPORT_MAX_ENTRIES) throw new PayloadTooLargeError(`File melebihi batas maksimum ${IMPORT_MAX_ENTRIES} entry`);
        }
    }
    const singleQtyIndex = headers.indexOf("QTY");
    const codeCounts = new Map<string, number>();
    for (const { cells } of dataRows) {
        if (!multi && !cells[singleQtyIndex]!.trim()) continue;
        const code = cells[codeIndex]!.replace(/^'/, "").trim();
        codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
    }
    const rows: ResponseFGIssuanceImportRowDTO[] = [];
    let emptyCells = 0;
    for (const { cells, sourceRow } of dataRows) {
        const code = cells[codeIndex]!.replace(/^'/, "").trim();
        const columns = multi ? channelColumns : [{ index: singleQtyIndex, code: "", name: "" }];
        for (const column of columns) {
            const qty = cells[column.index]!;
            if (!qty.trim()) { emptyCells++; continue; }
            const parsed = FGIssuanceImportRowSchema.safeParse({ CODE: code, QTY: qty });
            const errors = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
            if ((codeCounts.get(code) ?? 0) > 1) errors.push(`CODE '${code}' duplikat dalam file import`);
            rows.push({ code: parsed.success ? parsed.data.CODE : code, qty: parsed.success ? parsed.data.QTY : 0,
                errors, source_row: sourceRow, ...(multi && { channel_code: column.code }) });
        }
    }
    const codes = [...new Set(rows.map((row) => row.code).filter(Boolean))];
    const finishGoods = await prisma.finishGood.findMany({
        where: { code: { in: codes }, deleted_at: null, status: { not: "PENDING" } }, select: { code: true },
    });
    const availableCodes = new Set(finishGoods.map((fg) => fg.code));
    for (const row of rows) if (!availableCodes.has(row.code)) {
        row.errors.push(`FG dengan CODE '${row.code}' tidak ditemukan atau berstatus PENDING`);
    }
    const valid = rows.filter((row) => row.errors.length === 0).length;
    const importId = crypto.randomUUID();
    const payload = ResponseFGIssuanceImportPreviewSchema.parse({
        import_id: importId, total: rows.length, valid, invalid: rows.length - valid,
        created_at: Date.now(), rows, mode: multi ? "multi" : "single", source_rows: dataRows.length, empty_cells: emptyCells,
        ...(multi && { channels: channelColumns.map(({ code, name }) => ({ code, name })) }),
    });
    await ImportCacheService.save(PREFIX, importId, payload, ownerEmail);
    return payload;
};

export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    let cache: unknown;
    try { cache = await ImportCacheService.get<unknown>(PREFIX, importId, requesterEmail); } catch {
        throw new BadRequestError("Data preview tidak valid", "INVALID_IMPORT_CACHE");
    }
    if (!cache) throw new NotFoundError("Import preview tidak ditemukan atau sudah kadaluarsa");
    return parseCache(cache, importId);
};

export const execute = async (
    importId: string,
    actorEmail: string,
    year: number,
    month: number,
    channelCode?: string,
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
        let rawCache: unknown;
        try { rawCache = await ImportCacheService.get<unknown>(PREFIX, importId, actorEmail); } catch {
            throw new BadRequestError("Data preview tidak valid", "INVALID_IMPORT_CACHE");
        }
        if (!rawCache) throw new BadRequestError("Data preview tidak valid atau sudah kadaluarsa");
        const cache = parseCache(rawCache, importId);
        if (cache.valid <= 0) throw new BadRequestError("Data preview tidak memiliki entry valid");
        const multi = cache.mode === "multi";
        if (multi && channelCode !== undefined) throw new BadRequestError("Channel selector tidak boleh diberikan untuk import multi");
        const channelCodes = multi ? cache.channels!.map((channel) => channel.code) : [channelCode ?? "ALL"];
        const channels = await prisma.issuanceChannel.findMany({ where: { code: { in: channelCodes } }, select: { code: true, is_active: true } });
        for (const code of channelCodes) {
            const channel = channels.find((item) => item.code === code);
            if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
            if (!channel.is_active) throw new BadRequestError("Channel pengeluaran sedang tidak aktif", "CHANNEL_INACTIVE");
        }
        const eligibleCodes = await prisma.finishGood.findMany({
            where: { code: { in: [...new Set(cache.rows.filter((row) => row.errors.length === 0).map((row) => row.code))] },
                deleted_at: null, status: { not: "PENDING" } },
            select: { code: true },
        });
        if (eligibleCodes.length === 0) throw new BadRequestError("Tidak ada FG yang masih eligible untuk import");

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
            mode: multi ? "multi" : "single",
            ...(!multi && { channel_code: channelCodes[0]! }),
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
    const parsedResult = job.returnvalue !== null && job.returnvalue !== undefined
        ? ResponseFGIssuanceImportResultSchema.safeParse(job.returnvalue)
        : null;
    if (parsedResult && !parsedResult.success) {
        throw new BadRequestError("Hasil import tidak valid", "INVALID_IMPORT_RESULT");
    }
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
