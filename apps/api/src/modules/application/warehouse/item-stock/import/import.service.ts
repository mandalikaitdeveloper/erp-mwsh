import type { ItemType } from "@prisma/client";
import { ItemSkuSchema } from "@erp/shared/item/item.schema";
import prisma from "../../../../../config/prisma.js";
import { CsvRecordLimitError, DecodeCsv, DetectCsvDelimiter, ParseCSV } from "../../../../../lib/csv.js";
import { BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { logger } from "../../../../../lib/logger.js";
import { assertWarehouseNotFrozen } from "../../../../../lib/stock-ledger.js";
import { escapeCell } from "../../../../../lib/table-report.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import {
    ITEM_STOCK_IMPORT_ERROR_TEXT,
    ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT,
    ITEM_STOCK_IMPORT_ROW_TEXT,
    itemStockImportUnknownColumnText,
} from "./import-messages.shared.js";
import {
    buildItemStockImportFingerprint,
    findItemIdsWithStock,
    ITEM_STOCK_IMPORT_PREVIEW_PREFIX,
    ITEM_STOCK_IMPORT_TTL_SECONDS,
    readItemStockImportPreview,
    removeItemStockImportPreview,
    saveItemStockImportPreview,
} from "./import-preview.shared.js";
import {
    createItemStockImportStatus,
    deleteItemStockImportKeyIfValue,
    deleteItemStockImportStatusIfWritten,
    hasItemStockImportStatus,
    itemStockImportLockKey,
    readItemStockImportStatus,
    takeItemStockImportLock,
} from "./import-state.shared.js";
import {
    checkItemStockImportHeaders,
    ITEM_STOCK_IMPORT_HEADERS,
    ITEM_STOCK_IMPORT_MAX_BYTES,
    ITEM_STOCK_IMPORT_MAX_ROWS,
    ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS,
    parseItemStockImportQty,
    RequestPreviewItemStockImportSchema,
    ResponseItemStockImportPreviewSchema,
    ResponseItemStockImportStatusSchema,
    type ItemStockImportCachedEntryDTO,
    type ItemStockImportPreviewCacheDTO,
    type RequestPreviewItemStockImportDTO,
    type ResponseEnqueueItemStockImportDTO,
    type ResponseItemStockImportPreviewDTO,
    type ResponseItemStockImportStatusDTO,
} from "./import.schema.js";
import { enqueueItemStockImport } from "./queue/item-stock-import.queue.js";

// Item stock import "Saldo Awal" (docs/modules/warehouse/item-stock/flow.md → Import (S7d)): the template, the
// preview, the preview reload, the execute, and the status. One service for FG and RM: the route passes the type (BR41).
// The preview takes no lock. It is advice: the worker repeats every check under the locks (AB17).

// S22: a SKU cell or a header cell can be as long as the file. A message and a response show its first 100 characters.
const SHOWN_MAX = 100;
const shown = (value: string): string => (value.length > SHOWN_MAX ? value.slice(0, SHOWN_MAX) : value);

const previewNotFound = () => new NotFoundError(ITEM_STOCK_IMPORT_ERROR_TEXT.PREVIEW_NOT_FOUND, "IMPORT_NOT_FOUND");
const tooLarge = () => new PayloadTooLargeError(ITEM_STOCK_IMPORT_ERROR_TEXT.PAYLOAD_TOO_LARGE);
const invalidHeader = (detail = "") => new BadRequestError(`${ITEM_STOCK_IMPORT_ERROR_TEXT.HEADER_INVALID}${detail}`, "IMPORT_HEADER_INVALID");

/**
 * The CSV template of one item type (AC64, AC87; BR41, A20): the header `SKU,QTY` and one line per live item, sorted
 * by SKU, with an empty QTY. The count runs first: more than 10,000 live items answer 400 before any row is read
 * (S18). It is a read: no activity log (A04). Cells pass the formula-safe escape; the BOM is the `﻿` escape (L187).
 */
export const buildImportTemplate = async (type: ItemType): Promise<Buffer> => {
    const where = { type, deleted_at: null };
    if ((await prisma.item.count({ where })) > ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS) {
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.TEMPLATE_TOO_LARGE, "IMPORT_TEMPLATE_TOO_LARGE");
    }
    const items = await prisma.item.findMany({ where, select: { sku: true }, orderBy: { sku: "asc" }, take: ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS });
    const lines = [
        Object.values(ITEM_STOCK_IMPORT_HEADERS).join(","),
        ...items.map((item) => `${escapeCell(item.sku)},`),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

const parseCsv = (buffer: Buffer, delimiter: string): { cells: string[][]; sourceRows: number[] } => {
    const sourceRows: number[] = [];
    try {
        // S22: the parse stops at the record above the header and the row cap, so a file inside the byte limit never builds
        // millions of row arrays. Blank lines are not records.
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow), { delimiter, maxRecords: 1 + ITEM_STOCK_IMPORT_MAX_ROWS });
        return { cells, sourceRows };
    } catch (error) {
        if (error instanceof CsvRecordLimitError) throw tooLarge();
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.FILE_INVALID, "IMPORT_FILE_INVALID");
    }
};

// A file of spaces, tabs, and line breaks (and a UTF-8 BOM) only. It reads the bytes and makes no copy of the file.
const WHITESPACE_BYTES: ReadonlySet<number> = new Set([0x09, 0x0a, 0x0d, 0x20, 0xef, 0xbb, 0xbf]);
const isBlankFile = (buffer: Buffer): boolean => {
    for (const byte of buffer) if (!WHITESPACE_BYTES.has(byte)) return false;
    return true;
};

type RawRow = { rowNumber: number; skuCell: string; qtyCell: string };

// The file checks of the preview (api.md → Request rules → Import preview, steps 4 to 7). ADR 0024 rules (S7d only):
// `DecodeCsv` never throws and gives UTF-8 text without a BOM; the delimiter comes from the first CSV record of that
// text; `ParseCSV` reads the UTF-8 re-encoding, so its 100 KiB record limit counts the decoded bytes. The re-encoding
// of a file of at most 5 MiB is at most 15 MiB (S22; one Windows-1252 byte becomes at most three UTF-8 bytes).
const readRows = (buffer: Buffer): RawRow[] => {
    if (isBlankFile(buffer)) {
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.FILE_EMPTY, "IMPORT_FILE_EMPTY");
    }
    const text = DecodeCsv(buffer);
    const { cells, sourceRows } = parseCsv(Buffer.from(text, "utf8"), DetectCsvDelimiter(text));
    if (cells.length <= 1) throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.FILE_EMPTY, "IMPORT_FILE_EMPTY");

    const header = cells[0]!;
    const check = checkItemStockImportHeaders(header);
    if (!check.ok) {
        // Name the column only when it is an extra one. A missing, empty, or repeated name has its own meaning.
        const required: string[] = Object.values(ITEM_STOCK_IMPORT_HEADERS);
        const extra = check.column !== null && check.column !== "" && !required.includes(check.column);
        throw invalidHeader(extra ? itemStockImportUnknownColumnText(shown(check.column!)) : "");
    }
    const names = header.map((name) => name.trim().toUpperCase());
    const skuIndex = names.indexOf(ITEM_STOCK_IMPORT_HEADERS.sku);
    const qtyIndex = names.indexOf(ITEM_STOCK_IMPORT_HEADERS.qty);

    // A row of blank cells is not a data row. The cap counts data rows only, before any row check (BR46, AC71).
    const rows: RawRow[] = [];
    cells.slice(1).forEach((row, index) => {
        if (row.every((value) => value.trim() === "")) return;
        rows.push({ rowNumber: sourceRows[index + 1]!, skuCell: (row[skuIndex] ?? "").trim(), qtyCell: (row[qtyIndex] ?? "").trim() });
    });
    if (rows.length > ITEM_STOCK_IMPORT_MAX_ROWS) throw tooLarge();
    // The row number is the physical line of the file, so blank lines count. The contract bounds it by the byte limit
    // (ITEM_STOCK_IMPORT_MAX_LINE_NUMBER), which the file size already holds.
    return rows;
};

type ItemRow = { id: string; sku: string; type: ItemType; deleted_at: Date | null };

// The row messages in the order of flow.md → Import → Steps. The SKU checks run for every row, so a row with an
// empty QTY and a bad SKU is an error, not a skip (SOP 33). A cause of the QTY text makes an error (BR42).
const classifyRow = (
    type: ItemType,
    row: RawRow,
    sku: string | null,
    item: ItemRow | undefined,
    timesInFile: number,
): ItemStockImportCachedEntryDTO => {
    const base = { row_number: row.rowNumber, sku: shown(row.skuCell) };
    const qty = row.qtyCell === "" ? null : parseItemStockImportQty(type, row.qtyCell);
    const qtyValue = qty?.ok ? qty.qty : null;
    const skuError =
        sku === null || !item ? ITEM_STOCK_IMPORT_ROW_TEXT.SKU_UNKNOWN
        : item.type !== type ? (type === "FG" ? ITEM_STOCK_IMPORT_ROW_TEXT.SKU_NOT_FG : ITEM_STOCK_IMPORT_ROW_TEXT.SKU_NOT_RM)
        : item.deleted_at !== null ? ITEM_STOCK_IMPORT_ROW_TEXT.ITEM_IN_TRASH
        : timesInFile > 1 ? ITEM_STOCK_IMPORT_ROW_TEXT.SKU_DUPLICATE
        : null;
    if (skuError !== null) return { ...base, qty: qtyValue, item_id: null, result: "ERROR", message: skuError };
    if (qty === null) return { ...base, qty: null, item_id: null, result: "SKIPPED", message: null };
    if (!qty.ok) return { ...base, qty: null, item_id: null, result: "ERROR", message: ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT[qty.cause] };
    return { ...base, qty: qty.qty, item_id: item!.id, result: "VALID", message: null };
};

const toResponse = (cache: ItemStockImportPreviewCacheDTO): ResponseItemStockImportPreviewDTO => {
    const count = (result: ItemStockImportCachedEntryDTO["result"]) => cache.entries.filter((entry) => entry.result === result).length;
    return ResponseItemStockImportPreviewSchema.parse({
        import_id: cache.import_id,
        location: { slug: cache.warehouse.slug, name: cache.warehouse.name },
        counts: { valid: count("VALID"), skipped: count("SKIPPED"), error: count("ERROR") },
        rows: cache.entries.map(({ row_number, sku, qty, result, message }) => ({ row_number, sku, qty, result, message })),
    });
};

/**
 * Classifies every row of an uploaded CSV and stores the result in Redis for one hour (BR41, BR42, BR43, BR46).
 * Order (api.md → Request rules): file size, Warehouse, delimiter, parse, header, row cap, then the rows. The
 * preview has no month and no date, and it takes no lock.
 */
export const preview = async (
    type: ItemType,
    buffer: Buffer,
    fields: RequestPreviewItemStockImportDTO,
    ownerEmail: string,
): Promise<ResponseItemStockImportPreviewDTO> => {
    if (buffer.length > ITEM_STOCK_IMPORT_MAX_BYTES) throw tooLarge();
    const { location_slug } = RequestPreviewItemStockImportSchema.parse(fields);
    // The check of adjust (BR45, AC73): a live STANDARD Warehouse only.
    const warehouse = await prisma.warehouse.findUnique({
        where: { slug: location_slug },
        select: { id: true, slug: true, name: true, deleted_at: true, stock_role: true },
    });
    if (!warehouse) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
    if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") {
        throw new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
    }
    // S7c2 (BR8, AB5): an active opname of any domain holds the Warehouse. A plain read: advice only, the chunk repeats it
    // under the lock. No preview is stored.
    await assertWarehouseNotFrozen(prisma, [warehouse.id]);

    const rows = readRows(buffer);
    const skuOf = rows.map((row) => {
        const parsed = ItemSkuSchema.safeParse(row.skuCell);
        return parsed.success ? parsed.data : null;
    });
    const timesInFile = new Map<string, number>();
    for (const sku of skuOf) if (sku !== null) timesInFile.set(sku, (timesInFile.get(sku) ?? 0) + 1);

    // One query for the items of every SKU, any type, Trash included, so each row gets its own reason (D09).
    const items: ItemRow[] = timesInFile.size === 0 ? [] : await prisma.item.findMany({
        where: { sku: { in: [...timesInFile.keys()] } },
        select: { id: true, sku: true, type: true, deleted_at: true },
    });
    const itemBySku = new Map(items.map((item) => [item.sku, item]));

    const entries = rows.map((row, index) => {
        const sku = skuOf[index]!;
        return classifyRow(type, row, sku, sku === null ? undefined : itemBySku.get(sku), sku === null ? 0 : timesInFile.get(sku)!);
    });

    // One query for the rows that are still valid. A hit is an error, never a skip (BR43).
    const withStock = await findItemIdsWithStock(prisma, warehouse.id, entries.flatMap((entry) => (entry.item_id === null ? [] : [entry.item_id])));
    const checked = entries.map((entry): ItemStockImportCachedEntryDTO =>
        entry.item_id !== null && withStock.has(entry.item_id)
            ? { ...entry, item_id: null, result: "ERROR", message: ITEM_STOCK_IMPORT_ROW_TEXT.ITEM_HAS_STOCK }
            : entry);

    // The fingerprint is part of the request hash that the worker checks at each attempt (flow.md → Request hash).
    const cache: ItemStockImportPreviewCacheDTO = {
        type,
        import_id: crypto.randomUUID(),
        warehouse: { id: warehouse.id, slug: warehouse.slug, name: warehouse.name },
        entries: checked,
        fingerprint: buildItemStockImportFingerprint(checked),
    };
    const previous = await saveItemStockImportPreview(cache, ownerEmail);
    // S22: one live preview per owner and item type. The older preview goes unless its import already has a status
    // (QUEUED, RUNNING, DONE, FAILED): the result of an executed import stays until its TTL. The removal is cleanup, so a
    // Redis error here never fails the new preview.
    if (previous !== null) {
        try {
            if (!(await hasItemStockImportStatus(previous))) await removeItemStockImportPreview(previous);
        } catch (error) {
            logger.warn("Item stock import: could not remove the older preview", { error: error instanceof Error ? error.message : String(error) });
        }
    }
    return toResponse(cache);
};

/** The preview again after a reload. A foreign, expired, or other-type `import_id` answers 404 (S05, S09, AC72). */
export const getPreview = async (type: ItemType, importId: string, ownerEmail: string): Promise<ResponseItemStockImportPreviewDTO> => {
    const cache = await readItemStockImportPreview(importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewNotFound();
    return toResponse(cache);
};

const inProgress = () => new ConflictError(ITEM_STOCK_IMPORT_ERROR_TEXT.IN_PROGRESS, "IMPORT_IN_PROGRESS");

/**
 * Queues the posting job of a preview (BR44, BR45, BR47; flow.md → Import → Steps → Execute). The first execute and every
 * repeat of one import id answer the stored state, so a double click or a retry adds no second job (S11, J03). The
 * execute does not check the Warehouse or the items: the worker decides under the locks (L142). It never enqueues inside
 * a transaction (J02, D03), and it writes no movement.
 */
export const execute = async (type: ItemType, importId: string, ownerEmail: string): Promise<ResponseEnqueueItemStockImportDTO> => {
    // (1) The preview of this owner and type, else 404 (S05, S09, AC72).
    const cache = await readItemStockImportPreview(importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewNotFound();
    // (2) A preview with no valid row has nothing to post.
    if (!cache.entries.some((entry) => entry.result === "VALID")) {
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.NO_VALID_ROWS, "IMPORT_NO_VALID_ROWS");
    }
    const payload = { import_id: importId, type, actor_email: ownerEmail };

    // (3) A stored status answers with its state. A QUEUED one adds the job again: BullMQ keeps one job per `jobId`,
    // and this covers an add that failed after the status was created.
    const stored = await readItemStockImportStatus(importId, ownerEmail);
    if (stored) {
        if (stored.state === "QUEUED") await enqueueItemStockImport(payload);
        return { import_id: importId, state: stored.state };
    }

    // (3b) S7c2 (BR8, AB5): an active opname holds the Warehouse, so no status, no lock, and no job are written. The stored-status
    // replay above comes first, as the ledger answers a stored replay before its freeze check. The worker repeats the check.
    await assertWarehouseNotFrozen(prisma, [cache.warehouse.id]);

    // (4) One import at a time per Warehouse and type (BR45, AC73). The lock is not the guard of correctness: the worker is.
    const lockKey = itemStockImportLockKey(type, cache.warehouse.id);
    const lock = await takeItemStockImportLock(lockKey, importId);
    if (lock === "HELD") throw inProgress();
    const freeLock = async (): Promise<void> => {
        // Only a lock that this call set is ours to free. A lock of an earlier execute of this import stays.
        if (lock === "TAKEN") await deleteItemStockImportKeyIfValue(lockKey, importId);
    };

    // (5) The status, with `SET NX`. A lost `NX` means a parallel identical execute won: answer its state, touch nothing else.
    // The status is the QUEUED baseline: the total and no progress. The worker writes its own baseline at each attempt.
    const created = await createItemStockImportStatus(importId, ownerEmail, {
        type, state: "QUEUED", total: cache.entries.length, processed: 0, posted: 0, skipped: 0, failed: 0, failed_reason: null, rows: [],
    });
    if (!created.created) {
        const winner = await readItemStockImportStatus(importId, ownerEmail);
        if (winner) return { import_id: importId, state: winner.state };
        // The winner freed its status (a failed add), or the value cannot be read. Ask the user to try again.
        await freeLock();
        throw inProgress();
    }

    try {
        // (6) The preview must outlive the queue wait and the retries. (7) Add the job.
        await ImportCacheService.extendTTL(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, importId, ITEM_STOCK_IMPORT_TTL_SECONDS);
        await enqueueItemStockImport(payload);
    } catch (error) {
        // Compare-and-delete, never a plain DEL: another import may own the lock now (L364). The first error wins.
        await Promise.allSettled([deleteItemStockImportStatusIfWritten(importId, created.written), freeLock()]);
        throw error;
    }
    return { import_id: importId, state: "QUEUED" };
};

/** The status of one import for its owner (BR46, BR47). A foreign, expired, unreadable, or other-type status answers 404 (S05, S09, AC72). */
export const getStatus = async (type: ItemType, importId: string, ownerEmail: string): Promise<ResponseItemStockImportStatusDTO> => {
    const stored = await readItemStockImportStatus(importId, ownerEmail);
    if (!stored || stored.type !== type) throw new NotFoundError(ITEM_STOCK_IMPORT_ERROR_TEXT.STATUS_NOT_FOUND, "IMPORT_NOT_FOUND");
    return ResponseItemStockImportStatusSchema.parse({
        import_id: importId,
        state: stored.state,
        total: stored.total,
        processed: stored.processed,
        posted: stored.posted,
        skipped: stored.skipped,
        failed: stored.failed,
        failed_reason: stored.failed_reason,
        rows: stored.rows,
    });
};
