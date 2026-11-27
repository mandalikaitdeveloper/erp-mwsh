import prisma from "../../../../config/prisma.js";
import { ParseCSV } from "../../../../lib/csv.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError } from "../../../../lib/errors.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import type { ItemTypeValue } from "../shared/item.shared.js";
import { classifyImportRow, type ExistingImportItem } from "./import-classify.shared.js";
import {
    createItemImportStatus,
    ITEM_IMPORT_PREVIEW_PREFIX,
    ITEM_IMPORT_TTL_SECONDS,
    readItemImportStatus,
    removeItemImportStatus,
} from "./import-status.shared.js";
import {
    ITEM_CSV_COLUMNS,
    ITEM_IMPORT_MAX_BYTES,
    ITEM_IMPORT_MAX_ROWS,
    ItemImportFgRowSchema,
    ItemImportPreviewResponseSchema,
    ItemImportRmRowSchema,
    type ItemImportCache,
    type ItemImportCachedRow,
    type ItemImportPreviewResponseDTO,
    type ItemImportRecord,
    type ItemImportStatusDTO,
} from "./import.schema.js";
import { enqueueItemImport } from "./queue/item-import.queue.js";

// Preview in the API process, execute and status around the BullMQ job (flow.md → Import).
// Controllers own the activity log (A04).

// SKU, NAME, CATEGORY, and UNIT, plus the columns that have no default (FG: SIZE and GENDER).
const REQUIRED_COLUMNS: Record<ItemTypeValue, readonly string[]> = {
    FG: ["SKU", "NAME", "CATEGORY", "UNIT", "SIZE", "GENDER"],
    RM: ["SKU", "NAME", "CATEGORY", "UNIT"],
};

const previewExpired = () => new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");

const parseCsv = (buffer: Buffer): { cells: string[][]; sourceRows: number[] } => {
    const sourceRows: number[] = [];
    try {
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow));
        return { cells, sourceRows };
    } catch {
        throw new BadRequestError("Format CSV tidak valid");
    }
};

const checkHeaders = (type: ItemTypeValue, headers: string[]): void => {
    const allowed: readonly string[] = ITEM_CSV_COLUMNS[type];
    const seen = new Set<string>();
    for (const header of headers) {
        if (!allowed.includes(header)) throw new BadRequestError(`Header '${header}' tidak dikenal untuk item ${type}`);
        if (seen.has(header)) throw new BadRequestError(`Header '${header}' duplikat`);
        seen.add(header);
    }
    for (const required of REQUIRED_COLUMNS[type]) {
        if (!seen.has(required)) throw new BadRequestError(`Header wajib '${required}' tidak ditemukan`);
    }
};

type ParsedRow = { record: ItemImportRecord; errors?: undefined } | { record: null; errors: string[] };

const issueMessages = (issues: Array<{ path: PropertyKey[]; message: string }>): string[] =>
    issues.map((issue) => {
        const column = typeof issue.path[0] === "string" ? issue.path[0] : "";
        return column === "" || issue.message.startsWith(column) ? issue.message : `${column}: ${issue.message}`;
    });

const parseRow = (type: ItemTypeValue, cells: Record<string, string>): ParsedRow => {
    if (type === "FG") {
        const parsed = ItemImportFgRowSchema.safeParse(cells);
        if (!parsed.success) return { record: null, errors: issueMessages(parsed.error.issues) };
        const data = parsed.data;
        return {
            record: {
                sku: data.SKU, name: data.NAME, category: data.CATEGORY, unit: data.UNIT, status: data.STATUS,
                description: data.DESCRIPTION ?? null, size: data.SIZE, gender: data.GENDER, min_stock: null, is_others: null,
            },
        };
    }
    const parsed = ItemImportRmRowSchema.safeParse(cells);
    if (!parsed.success) return { record: null, errors: issueMessages(parsed.error.issues) };
    const data = parsed.data;
    return {
        record: {
            sku: data.SKU, name: data.NAME, category: data.CATEGORY, unit: data.UNIT, status: data.STATUS,
            description: data.DESCRIPTION ?? null, size: null, gender: null, min_stock: data["MIN STOCK"], is_others: data.OTHERS,
        },
    };
};

const toResponse = (cache: ItemImportCache): ItemImportPreviewResponseDTO =>
    ItemImportPreviewResponseSchema.parse({
        import_id: cache.import_id,
        total: cache.total,
        create: cache.create,
        update: cache.update,
        restore: cache.restore,
        invalid: cache.invalid,
        rows: cache.rows.map(({ row, sku, result, errors }) => ({ row, sku, result, errors })),
    });

export const preview = async (
    type: ItemTypeValue,
    buffer: Buffer,
    ownerEmail: string,
): Promise<ItemImportPreviewResponseDTO> => {
    if (buffer.length > ITEM_IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File import melebihi 5 MiB");
    const { cells, sourceRows } = parseCsv(buffer);
    if (cells.length <= 1) throw new BadRequestError("File kosong atau hanya berisi header");

    const headers = cells[0]!.map((header) => header.trim().toUpperCase());
    checkHeaders(type, headers);

    const dataRows = cells.slice(1).map((row, index) => ({ cells: row, row: sourceRows[index + 1]! }))
        .filter((entry) => entry.cells.some((value) => value.trim() !== ""));
    if (dataRows.length > ITEM_IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`Maksimal data import adalah ${ITEM_IMPORT_MAX_ROWS} baris`);
    }

    // An absent optional column is a blank cell: the row schema gives it its default.
    const parsed = dataRows.map(({ cells: values, row }) => {
        const byHeader: Record<string, string> = Object.fromEntries(ITEM_CSV_COLUMNS[type].map((column) => [column, ""]));
        headers.forEach((header, index) => { byHeader[header] = values[index] ?? ""; });
        return { row, sku: byHeader.SKU!.trim(), parsed: parseRow(type, byHeader) };
    });

    // One query for all SKUs (D09).
    const skus = [...new Set(parsed.flatMap((entry) => (entry.parsed.record ? [entry.parsed.record.sku] : [])))];
    const found = skus.length === 0 ? [] : await prisma.item.findMany({
        where: { sku: { in: skus } },
        select: { sku: true, type: true, deleted_at: true },
    });
    const existing = new Map<string, ExistingImportItem>(found.map((item) => [item.sku, item]));

    const firstRowOfSku = new Map<string, number>();
    const rows: ItemImportCachedRow[] = parsed.map(({ row, sku, parsed: result }) => {
        if (!result.record) return { row, sku, result: "error", errors: result.errors, record: null };
        const firstRow = firstRowOfSku.get(result.record.sku);
        if (firstRow !== undefined) {
            return { row, sku, result: "error", errors: [`SKU duplikat di file (baris ${firstRow})`], record: null };
        }
        firstRowOfSku.set(result.record.sku, row);
        const classified = classifyImportRow(type, existing.get(result.record.sku));
        if (classified.result === "error") return { row, sku, result: "error", errors: [classified.message], record: null };
        return { row, sku, result: classified.result, errors: [], record: result.record };
    });

    const count = (result: ItemImportCachedRow["result"]) => rows.filter((row) => row.result === result).length;
    const cache: ItemImportCache = {
        type,
        import_id: crypto.randomUUID(),
        total: rows.length,
        create: count("create"),
        update: count("update"),
        restore: count("restore"),
        invalid: count("error"),
        rows,
    };
    await ImportCacheService.save(ITEM_IMPORT_PREVIEW_PREFIX, cache.import_id, cache, ownerEmail, ITEM_IMPORT_TTL_SECONDS);
    return toResponse(cache);
};

const readPreview = async (type: ItemTypeValue, importId: string, ownerEmail: string): Promise<ItemImportCache> => {
    const cache = await ImportCacheService.get<ItemImportCache>(ITEM_IMPORT_PREVIEW_PREFIX, importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewExpired();
    return cache;
};

export const getPreview = async (
    type: ItemTypeValue,
    importId: string,
    ownerEmail: string,
): Promise<ItemImportPreviewResponseDTO> => toResponse(await readPreview(type, importId, ownerEmail));

// AB5: the first execute creates the status with `SET NX` and queues the job. A repeat, while the job
// runs or after it ended, finds the status and answers it. `jobId` = `import_id` is the second guard (J03).
export const execute = async (
    type: ItemTypeValue,
    importId: string,
    actorEmail: string,
): Promise<ItemImportStatusDTO> => {
    const payload = { import_id: importId, type, actorEmail };
    const stored = await readItemImportStatus(importId, actorEmail);
    if (stored) {
        if (stored.type !== type) throw previewExpired();
        // A job that was never queued (the first execute stopped after the status) is queued now; BullMQ adds nothing twice.
        if (stored.status.state === "queued") await enqueueItemImport(payload);
        return stored.status;
    }

    const cache = await readPreview(type, importId, actorEmail);
    if (cache.create + cache.update + cache.restore === 0) throw new BadRequestError("Tidak ada baris valid untuk diimpor");

    const status: ItemImportStatusDTO = {
        import_id: importId,
        state: "queued",
        total: cache.total,
        processed: 0,
        created: 0,
        updated: 0,
        restored: 0,
        failed: 0,
        errors: [],
        failed_reason: null,
    };
    if (!(await createItemImportStatus(importId, actorEmail, { type, status }))) {
        const winner = await readItemImportStatus(importId, actorEmail);
        if (!winner) throw previewExpired();
        return winner.status;
    }
    try {
        await enqueueItemImport(payload);
    } catch (error) {
        await removeItemImportStatus(importId);
        throw error;
    }
    return status;
};

export const getStatus = async (
    type: ItemTypeValue,
    importId: string,
    requesterEmail: string,
): Promise<ItemImportStatusDTO> => {
    const stored = await readItemImportStatus(importId, requesterEmail);
    if (!stored || stored.type !== type) throw new NotFoundError("Status import tidak ditemukan atau sudah kedaluwarsa", "NOT_FOUND");
    return stored.status;
};
