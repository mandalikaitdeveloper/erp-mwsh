import { randomUUID } from "node:crypto";
import type { ItemType } from "@prisma/client";
import { ItemSkuSchema } from "@erp/shared/item/item.schema";
import prisma from "../../../../../config/prisma.js";
import { CsvRecordLimitError, DecodeCsv, DetectCsvDelimiter, ParseCSV } from "../../../../../lib/csv.js";
import { AppError, BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { integrationManagedLocationError } from "../../../../../lib/integration-managed-location.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries, readItemStockBalances } from "../../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../../lib/logger.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { escapeCell } from "../../../../../lib/table-report.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { beginItemStockRead, ITEM_STOCK_READ_TX } from "../stock-read.shared.js";
import {
    findSalesImportCancelReplay,
    SALES_IMPORT_CANCEL_REASON,
    salesImportCancelled,
    salesImportCancelRequestHash,
    salesImportCancelScope,
    salesImportNotFound,
    salesImportStale,
    type SalesImportCancelActor,
} from "./outlet-sales-cancel.shared.js";
import {
    readSalesImportDetail,
    salesImportLineOf,
    salesImportLineOrderBy,
    salesImportLineSelect,
    salesImportLineWhere,
    salesImportListItemOf,
    salesImportListOrderBy,
    salesImportListSelect,
    salesImportListWhere,
} from "./outlet-sales-read.shared.js";
import {
    createItemStockSalesImportStatus,
    deleteItemStockSalesImportStatusIfWritten,
    hasItemStockSalesImportStatus,
    readItemStockSalesImportStatus,
} from "./outlet-sales-state.shared.js";
import {
    checkItemStockSalesImportHeaders,
    ITEM_STOCK_SALES_IMPORT_ERROR_TEXT,
    ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX,
    ITEM_STOCK_SALES_IMPORT_TTL_SECONDS,
    ITEM_STOCK_SALES_IMPORT_ROW_TEXT,
    kindOfQty,
    pairKey,
    parseItemStockSalesImportQty,
    readItemStockSalesImportPreview,
    removeItemStockSalesImportPreview,
    saveItemStockSalesImportPreview,
    shown,
    sumByOutlet,
} from "./outlet-sales-preview.shared.js";
import {
    ITEM_STOCK_SALES_IMPORT_HEADERS,
    ITEM_STOCK_SALES_IMPORT_MAX_BYTES,
    ITEM_STOCK_SALES_IMPORT_MAX_ROWS,
    ResponseItemStockSalesImportPreviewSchema,
    ResponseItemStockSalesImportStatusSchema,
    type ItemStockSalesImportCachedEntryDTO,
    type ItemStockSalesImportPreviewCacheDTO,
    type QueryItemStockSalesImportDTO,
    type QueryItemStockSalesImportLineDTO,
    type RequestCancelItemStockSalesImportDTO,
    type ResponseEnqueueItemStockSalesImportDTO,
    type ResponseItemStockSalesImportDTO,
    type ResponseItemStockSalesImportLineListDTO,
    type ResponseItemStockSalesImportListDTO,
    type ResponseItemStockSalesImportPreviewDTO,
    type ResponseItemStockSalesImportStatusDTO,
} from "./outlet-sales.schema.js";
import { enqueueItemStockSalesImport } from "./queue/outlet-sales.queue.js";

// Item stock S7g sales import (docs/modules/warehouse/item-stock/flow.md → S7g): the template, the preview, the preview reload, the execute, the status,
// and the posted import: list, detail, lines, cancel.
// The preview takes no lock. It is advice: the worker repeats every check under the locks (BR91).

const previewNotFound = () => new NotFoundError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.PREVIEW_NOT_FOUND, "IMPORT_NOT_FOUND");
const tooLarge = () => new PayloadTooLargeError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.PAYLOAD_TOO_LARGE);
const invalidHeader = (detail = "") => new BadRequestError(`${ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.HEADER_INVALID}${detail}`, "IMPORT_HEADER_INVALID");

/** The CSV template (A38): the header `OUTLET,SKU,QTY` and no row. The outlet × SKU product is too large for a filled template. A read: no activity log. */
export const buildSalesImportTemplate = (): Buffer =>
    Buffer.from(`﻿${Object.values(ITEM_STOCK_SALES_IMPORT_HEADERS).map(escapeCell).join(",")}\r\n`, "utf8");

const parseCsv = (buffer: Buffer, delimiter: string): { cells: string[][]; sourceRows: number[] } => {
    const sourceRows: number[] = [];
    try {
        // S22: the parse stops at the record above the header and the row cap. Blank lines are not records.
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow), { delimiter, maxRecords: 1 + ITEM_STOCK_SALES_IMPORT_MAX_ROWS });
        return { cells, sourceRows };
    } catch (error) {
        if (error instanceof CsvRecordLimitError) throw tooLarge();
        throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.FILE_INVALID, "IMPORT_FILE_INVALID");
    }
};

// A file of spaces, tabs, and line breaks (and a UTF-8 BOM) only. It reads the bytes and makes no copy of the file.
const WHITESPACE_BYTES: ReadonlySet<number> = new Set([0x09, 0x0a, 0x0d, 0x20, 0xef, 0xbb, 0xbf]);
const isBlankFile = (buffer: Buffer): boolean => {
    for (const byte of buffer) if (!WHITESPACE_BYTES.has(byte)) return false;
    return true;
};

type RawRow = { rowNumber: number; outletCell: string; skuCell: string; qtyCell: string };

// The file checks of the preview, with the ADR 0024 rules of S7d: `DecodeCsv` never throws and gives UTF-8 text without a BOM;
// the delimiter comes from the first CSV record; the 5 MiB check and the row cap run before any row check.
const readRows = (buffer: Buffer): RawRow[] => {
    if (isBlankFile(buffer)) throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.FILE_EMPTY, "IMPORT_FILE_EMPTY");
    const text = DecodeCsv(buffer);
    const { cells, sourceRows } = parseCsv(Buffer.from(text, "utf8"), DetectCsvDelimiter(text));
    if (cells.length <= 1) throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.FILE_EMPTY, "IMPORT_FILE_EMPTY");

    const check = checkItemStockSalesImportHeaders(cells[0]!);
    if (!check.ok) throw invalidHeader(check.detail);

    // A row of blank cells is not a data row. The cap counts data rows only, before any row check (BR46).
    const rows: RawRow[] = [];
    cells.slice(1).forEach((row, index) => {
        if (row.every((value) => value.trim() === "")) return;
        rows.push({
            rowNumber: sourceRows[index + 1]!,
            outletCell: (row[check.outletIndex] ?? "").trim(),
            skuCell: (row[check.skuIndex] ?? "").trim(),
            qtyCell: (row[check.qtyIndex] ?? "").trim(),
        });
    });
    if (rows.length > ITEM_STOCK_SALES_IMPORT_MAX_ROWS) throw tooLarge();
    return rows;
};

// `managed` (S11, BR16): the outlet has an active integration client. A preview writes nothing, so it reads the assignment without a lock.
type OutletRow = { id: string; slug: string; code: string; name: string; deleted_at: Date | null; managed: boolean };
type ItemRow = { id: string; sku: string; type: ItemType; deleted_at: Date | null };

const dateText = (date: Date): string => date.toISOString().slice(0, 10);

// The file name that the header stores (varchar 255): the base name, no control characters.
const cleanFilename = (name: string): string => {
    // eslint-disable-next-line no-control-regex
    const base = name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    return (base === "" ? "penjualan.csv" : base).slice(0, 255);
};

// The causes before the stock checks, in the order of flow.md → S7g → Preview step 3: outlet, SKU, duplicate pair, QTY.
// A row with none of them is VALID or SKIPPED here; the stock checks may still turn a VALID row into an error.
const classifyBase = (
    row: RawRow,
    outlet: OutletRow | undefined,
    item: ItemRow | undefined,
    sku: string | null,
    pairCount: number,
): ItemStockSalesImportCachedEntryDTO => {
    const base = { row_number: row.rowNumber, outlet_code: shown(row.outletCell), sku: shown(row.skuCell) };
    const qty = parseItemStockSalesImportQty(row.qtyCell);
    const qtyValue = qty.ok ? qty.qty : null;
    const refused = (message: string): ItemStockSalesImportCachedEntryDTO =>
        ({ ...base, outlet_id: null, item_id: null, qty: qtyValue, kind: kindOfQty(qtyValue), good_qty: null, result: "ERROR", message });

    if (!outlet) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_UNKNOWN(base.outlet_code));
    if (outlet.deleted_at !== null) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_IN_TRASH(base.outlet_code));
    if (outlet.managed) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_MANAGED);
    if (sku === null || !item) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SKU_UNKNOWN(base.sku));
    if (item.type !== "FG") return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SKU_NOT_FG(base.sku));
    if (item.deleted_at !== null) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.ITEM_IN_TRASH(base.sku));
    if (pairCount > 1) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.PAIR_DUPLICATE);
    if (!qty.ok) return refused(qty.message);
    if (qty.qty === 0) return { ...base, outlet_id: null, item_id: null, qty: 0, kind: null, good_qty: null, result: "SKIPPED", message: ITEM_STOCK_SALES_IMPORT_ROW_TEXT.ZERO };
    return { ...base, outlet_id: outlet.id, item_id: item.id, qty: qty.qty, kind: kindOfQty(qty.qty), good_qty: null, result: "VALID", message: null };
};

const toResponse = (cache: ItemStockSalesImportPreviewCacheDTO): ResponseItemStockSalesImportPreviewDTO => {
    const count = (result: ItemStockSalesImportCachedEntryDTO["result"]) => cache.entries.filter((entry) => entry.result === result).length;
    return ResponseItemStockSalesImportPreviewSchema.parse({
        import_id: cache.import_id,
        sales_date: cache.sales_date,
        counts: { valid: count("VALID"), skipped: count("SKIPPED"), error: count("ERROR") },
        outlets: cache.outlets.map(({ slug, code, name, sales_qty, customer_return_qty }) => ({ slug, code, name, sales_qty, customer_return_qty })),
        rows: cache.entries.map(({ row_number, outlet_code, sku, qty, kind, good_qty, result, message }) =>
            ({ row_number, outlet_code, sku, qty, kind, good_qty, result, message })),
    });
};

export type SalesImportPreviewFields = { sales_date: Date; original_filename: string };

/**
 * Classifies every row of an uploaded CSV and stores the result in Redis for one hour (BR88, BR89, BR91, BR92). Order: file size,
 * sales date, delimiter, parse, header, row cap, then the rows. The date is a document date only (BR88): it never sets a time.
 * One query each for the outlets, the items, the active imports of the date, and the GOOD balances: no query per row (D09).
 */
export const preview = async (
    buffer: Buffer,
    fields: SalesImportPreviewFields,
    ownerEmail: string,
    now: Date = new Date(),
): Promise<ResponseItemStockSalesImportPreviewDTO> => {
    if (buffer.length > ITEM_STOCK_SALES_IMPORT_MAX_BYTES) throw tooLarge();
    const salesDate = dateText(fields.sales_date);
    if (salesDate > jakartaToday(now)) {
        throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.DATE_AFTER_TODAY, "STOCK_DATE_INVALID");
    }

    const rows = readRows(buffer);
    const skuOf = rows.map((row) => {
        const parsed = ItemSkuSchema.safeParse(row.skuCell);
        return parsed.success ? parsed.data : null;
    });
    const pairCount = new Map<string, number>();
    for (const [index, row] of rows.entries()) {
        const key = pairKey(row.outletCell, skuOf[index] ?? row.skuCell);
        pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
    }

    // One query for the outlets of every code and one for the items of every SKU, Trash included, so each row gets its own reason.
    const outletCodes = [...new Set(rows.map((row) => row.outletCell).filter((code) => code !== ""))];
    const skus = [...new Set(skuOf.filter((sku): sku is string => sku !== null))];
    const [outletRows, items]: [Array<Omit<OutletRow, "managed">>, ItemRow[]] = await Promise.all([
        outletCodes.length === 0 ? [] : prisma.outlet.findMany({ where: { code: { in: outletCodes } }, select: { id: true, slug: true, code: true, name: true, deleted_at: true } }),
        skus.length === 0 ? [] : prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true, type: true, deleted_at: true } }),
    ]);
    // One more query for the outlets of the file that an integration client writes (BR16). The worker decides again under the lock.
    const managedIds = new Set(outletRows.length === 0
        ? []
        : (await prisma.integrationStockLocation.findMany({
            where: { outlet_id: { in: outletRows.map((outlet) => outlet.id) }, removed_at: null },
            select: { outlet_id: true },
        })).map((row) => row.outlet_id));
    const outlets: OutletRow[] = outletRows.map((outlet) => ({ ...outlet, managed: managedIds.has(outlet.id) }));
    const outletByCode = new Map(outlets.map((outlet) => [outlet.code, outlet]));
    const itemBySku = new Map(items.map((item) => [item.sku, item]));

    const base = rows.map((row, index) => {
        const sku = skuOf[index]!;
        return classifyBase(row, outletByCode.get(row.outletCell), sku === null ? undefined : itemBySku.get(sku), sku,
            pairCount.get(pairKey(row.outletCell, sku ?? row.skuCell))!);
    });

    // Two reads for the rows that are still VALID: the active imports of the sales date (BR92) and the GOOD balances of the sales (BR91).
    const survivors = base.filter((entry) => entry.result === "VALID");
    const outletIds = [...new Set(survivors.flatMap((entry) => (entry.outlet_id === null ? [] : [entry.outlet_id])))];
    const saleKeys = survivors.filter((entry) => entry.kind === "SALE").map((entry) => ({ item_id: entry.item_id!, outlet_id: entry.outlet_id!, stock_condition: "GOOD" as const }));
    const [activeImports, balances] = await Promise.all([
        outletIds.length === 0
            ? []
            : prisma.itemStockSalesImportOutlet.findMany({
                where: { sales_date: fields.sales_date, is_active: true, outlet_id: { in: outletIds } },
                select: { outlet_id: true, sales_import: { select: { document_number: true } } },
            }),
        readItemStockBalances(prisma, saleKeys),
    ]);
    const importedBy = new Map(activeImports.map((row) => [row.outlet_id, row.sales_import.document_number]));
    const goodOf = new Map(balances.map((row) => [`${row.outlet_id}|${row.item_id}`, Number(row.qty)]));

    const entries = base.map((entry): ItemStockSalesImportCachedEntryDTO => {
        if (entry.result !== "VALID") return entry;
        const documentNumber = importedBy.get(entry.outlet_id!);
        const refused = (message: string, goodQty: number | null): ItemStockSalesImportCachedEntryDTO =>
            ({ ...entry, outlet_id: null, item_id: null, good_qty: goodQty, result: "ERROR", message });
        if (documentNumber !== undefined) return refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.ALREADY_IMPORTED(salesDate, documentNumber), null);
        if (entry.kind !== "SALE") return entry;
        const good = goodOf.get(`${entry.outlet_id}|${entry.item_id}`) ?? 0;
        // A SALE row of 3 and GOOD 2 is refused (AC168); the row keeps the GOOD on hand for the message.
        return entry.qty! > good ? refused(ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SHORTAGE(good), good) : { ...entry, good_qty: good };
    });

    const totals = sumByOutlet(entries);
    const outletById = new Map(outlets.map((outlet) => [outlet.id, outlet]));
    const cache: ItemStockSalesImportPreviewCacheDTO = {
        import_id: crypto.randomUUID(),
        sales_date: salesDate,
        original_filename: cleanFilename(fields.original_filename),
        outlets: [...totals.entries()]
            .map(([id, total]) => ({ ...outletById.get(id)!, ...total }))
            .sort((left, right) => (left.code < right.code ? -1 : left.code > right.code ? 1 : 0))
            .map(({ id, slug, code, name, sales_qty, customer_return_qty }) => ({ id, slug, code, name, sales_qty, customer_return_qty })),
        entries,
    };
    const previous = await saveItemStockSalesImportPreview(cache, ownerEmail);
    // One live preview per owner. The older preview goes unless its import already has a status (QUEUED, RUNNING, DONE, FAILED):
    // the result of an executed import stays until its TTL. The removal is cleanup, so a Redis error never fails the new preview.
    if (previous !== null) {
        try {
            if (!(await hasItemStockSalesImportStatus(previous))) await removeItemStockSalesImportPreview(previous);
        } catch (error) {
            logger.warn("Item stock sales import: could not remove the older preview", { error: error instanceof Error ? error.message : String(error) });
        }
    }
    return toResponse(cache);
};

/** The preview again after a reload. A foreign or expired `import_id` answers 404 (S05). */
export const getPreview = async (importId: string, ownerEmail: string): Promise<ResponseItemStockSalesImportPreviewDTO> => {
    const cache = await readItemStockSalesImportPreview(importId, ownerEmail);
    if (!cache) throw previewNotFound();
    return toResponse(cache);
};

/** `created` is true only for the call that wrote the status (the `SET NX` winner). The controller logs the activity for that call only (S11). */
export type SalesImportExecuteResult = { data: ResponseEnqueueItemStockSalesImportDTO; created: boolean };

/**
 * Queues the posting job of a preview (BR90; flow.md → S7g → Execute). The first execute and every repeat of one import id answer 202 with
 * the stored state, so a double click or a retry adds no second job (S11, J03, L358). A preview with an error row (BR89) or with no valid
 * row (A43) is refused before any status is written. The execute checks no stock and no outlet: the worker decides under the locks (L142).
 * It never enqueues inside a transaction (J02, D03), and it writes no movement.
 */
export const execute = async (importId: string, ownerEmail: string): Promise<SalesImportExecuteResult> => {
    // (1) The preview of this owner, else 404 (S05).
    const cache = await readItemStockSalesImportPreview(importId, ownerEmail);
    if (!cache) throw previewNotFound();
    const payload = { import_id: importId, actor_email: ownerEmail };

    // (2) A stored status answers with its state. A QUEUED one adds the job again: BullMQ keeps one job per `jobId`, and this covers an
    // add that failed after the status was created. The replay comes before the preview checks, so a state is never hidden.
    const stored = await readItemStockSalesImportStatus(importId, ownerEmail);
    if (stored) {
        if (stored.state === "QUEUED") await enqueueItemStockSalesImport(payload);
        return { data: { import_id: importId, state: stored.state }, created: false };
    }

    // (3) The preview checks (BR89, A43). The error rows come first: a file with errors is refused whole.
    if (cache.entries.some((entry) => entry.result === "ERROR")) {
        throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.HAS_ERRORS, "SALES_IMPORT_HAS_ERRORS");
    }
    if (!cache.entries.some((entry) => entry.result === "VALID")) {
        throw new BadRequestError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.EMPTY, "SALES_IMPORT_EMPTY");
    }

    // (4) The status, with `SET NX`. A lost `NX` means a parallel identical execute won: answer its state, touch nothing else.
    const created = await createItemStockSalesImportStatus(importId, ownerEmail, { state: "QUEUED", failed_reason: null, failed_rows: [], slug: null });
    if (!created.created) {
        const winner = await readItemStockSalesImportStatus(importId, ownerEmail);
        if (winner) return { data: { import_id: importId, state: winner.state }, created: false };
        // The winner freed its status (a failed add), or the value cannot be read. Ask the user to try again.
        throw new ConflictError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.IN_PROGRESS, "IMPORT_IN_PROGRESS");
    }

    try {
        // (5) The preview must outlive the queue wait and the retries. (6) Add the job.
        await ImportCacheService.extendTTL(ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX, importId, ITEM_STOCK_SALES_IMPORT_TTL_SECONDS);
        await enqueueItemStockSalesImport(payload);
    } catch (error) {
        // Compare-and-delete, never a plain DEL (L364). The first error wins.
        await Promise.allSettled([deleteItemStockSalesImportStatusIfWritten(importId, created.written)]);
        throw error;
    }
    return { data: { import_id: importId, state: "QUEUED" }, created: true };
};

/** The status of one import for its owner (api.md → S7g). A foreign, expired, or unreadable status answers 404 (S05, E05). */
export const getStatus = async (importId: string, ownerEmail: string): Promise<ResponseItemStockSalesImportStatusDTO> => {
    const stored = await readItemStockSalesImportStatus(importId, ownerEmail);
    if (!stored) throw new NotFoundError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.STATUS_NOT_FOUND, "IMPORT_NOT_FOUND");
    return ResponseItemStockSalesImportStatusSchema.parse(stored);
};

// ─── Riwayat Impor Penjualan: list, detail, lines, cancel ────────────────

/** One page of the posted imports (BR96, AC176). The count and the page run in one read-only snapshot (L389). */
export const list = async (query: QueryItemStockSalesImportDTO): Promise<ResponseItemStockSalesImportListDTO> => {
    const where = salesImportListWhere(query);
    const { skip, take } = GetPagination(query.page, query.take);
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const total = await tx.itemStockSalesImport.count({ where });
        const rows = await tx.itemStockSalesImport.findMany({ where, select: salesImportListSelect, orderBy: salesImportListOrderBy, skip, take });
        return { items: rows.map(salesImportListItemOf), total, page: query.page, take };
    }, ITEM_STOCK_READ_TX);
};

/** One posted import with the totals of each outlet. An unknown slug answers 404. */
export const detail = async (slug: string): Promise<ResponseItemStockSalesImportDTO> => {
    const found = await prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readSalesImportDetail(tx, slug);
    }, ITEM_STOCK_READ_TX);
    if (!found) throw salesImportNotFound();
    return found;
};

/** One page of the lines of an import: the outlet, the item, and the signed qty. An unknown slug answers 404. */
export const lines = async (slug: string, query: QueryItemStockSalesImportLineDTO): Promise<ResponseItemStockSalesImportLineListDTO> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const result = await prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const header = await tx.itemStockSalesImport.findUnique({ where: { slug }, select: { id: true } });
        if (!header) return null;
        const where = salesImportLineWhere(header.id, query);
        const total = await tx.itemStockSalesImportLine.count({ where });
        const rows = await tx.itemStockSalesImportLine.findMany({ where, select: salesImportLineSelect, orderBy: salesImportLineOrderBy, skip, take });
        return { items: rows.map(salesImportLineOf), total, page: query.page, take };
    }, ITEM_STOCK_READ_TX);
    if (!result) throw salesImportNotFound();
    return result;
};

// Waits for a lock held by another posting (flow.md → S7g Lock order). The cancel posts up to 10,000 lines in one call, as the execute does.
const CANCEL_TX = { maxWait: 10_000, timeout: 120_000 } as const;

export type SalesImportCancelResult = { import: ResponseItemStockSalesImportDTO; replayed: boolean };

/**
 * Cancels a posted import once, whole (BR93; flow.md → S7g → Cancel). Order: an identical retry answers its stored result (S11); the
 * header row FOR UPDATE; the state checks on the committed row (D12: CANCELLED is 409 SALES_IMPORT_CANCELLED, an old version is 409
 * STALE_VERSION); the outlets FOR SHARE, then the items FOR UPDATE; one ledger call posts the reverse of every line at the posting time
 * (SALE → GOOD in, CUSTOMER_RETURN → RETURN out). The ledger keeps `qty_after >= reserved_after`, so a RETURN reserved by a Retur draft
 * refuses the whole cancel with 400 STOCK_INSUFFICIENT. The same transaction sets CANCELLED and frees the outlet rows (BR92).
 */
export const cancel = async (slug: string, body: RequestCancelItemStockSalesImportDTO, actor: SalesImportCancelActor): Promise<SalesImportCancelResult> => {
    const key = body.idempotency_key.toLowerCase();
    const scope = salesImportCancelScope(actor.id);
    const request = { ...body, reason: body.reason.trim() };
    const requestHash = salesImportCancelRequestHash(slug, request);
    const replay = await findSalesImportCancelReplay(prisma, scope, key, requestHash);
    if (replay) return { import: replay, replayed: true };

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<{ replay: ResponseItemStockSalesImportDTO } | { cancelled: ResponseItemStockSalesImportDTO }> => {
            const [locked] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM item_stock_sales_imports WHERE slug = ${slug} FOR UPDATE`;
            if (!locked) throw salesImportNotFound();
            // An identical cancel that committed while the lock waited answers first (S11).
            const concurrent = await findSalesImportCancelReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            const header = await tx.itemStockSalesImport.findUniqueOrThrow({ where: { id: locked.id }, select: { id: true, status: true, version: true } });
            if (header.status === "CANCELLED") throw salesImportCancelled();
            if (header.version !== request.expected_version) throw salesImportStale();

            const rows = await tx.itemStockSalesImportLine.findMany({
                where: { import_id: header.id },
                select: { outlet_id: true, item_id: true, qty: true },
                orderBy: { id: "asc" },
            });
            const lockedOutlets = await lockItemStockOutlets(tx, rows.map((row) => row.outlet_id));
            // BR16: a cancel posts at the outlets, so an outlet of an integration client refuses it. Read after the share lock (L381).
            if (lockedOutlets.some((outlet) => outlet.integration_client_id !== null)) throw integrationManagedLocationError();
            await lockItemStockItems(tx, rows.map((row) => row.item_id));

            // The reverse of a line is the line qty itself: a SALE (qty > 0) puts GOOD back, a CUSTOMER_RETURN (qty < 0) takes RETURN out.
            const cancelGroup = randomUUID();
            await postItemStockEntries(
                tx,
                rows.map((row, index) => ({
                    item_id: row.item_id,
                    item_type: "FG" as const,
                    outlet_id: row.outlet_id,
                    stock_condition: row.qty.gt(0) ? ("GOOD" as const) : ("RETURN" as const),
                    delta: Number(row.qty),
                    path: [index],
                })),
                { posting_group_id: cancelGroup, actor: actor.email, reason: SALES_IMPORT_CANCEL_REASON, sales_import_id: header.id },
            );

            // The status CHECK needs all seven cancel columns together. The write stays guarded by the version and the status (D12).
            const updated = await tx.itemStockSalesImport.updateMany({
                where: { id: header.id, version: request.expected_version, status: "POSTED" },
                data: {
                    status: "CANCELLED",
                    cancelled_by: actor.email,
                    cancelled_at: new Date(),
                    cancel_reason: request.reason,
                    cancel_posting_group_id: cancelGroup,
                    cancel_idempotency_scope: scope,
                    cancel_idempotency_key: key,
                    cancel_request_hash: requestHash,
                    version: { increment: 1 },
                },
            });
            if (updated.count !== 1) throw salesImportStale();
            await tx.itemStockSalesImportOutlet.updateMany({ where: { import_id: header.id }, data: { is_active: false } });
            // The DTO is read inside the transaction: nothing can fail after the commit, so a committed cancel always reaches logActivity (S02).
            const cancelled = await readSalesImportDetail(tx, slug);
            if (!cancelled) throw salesImportNotFound();
            return { cancelled };
        }, CANCEL_TX);

        if ("replay" in outcome) return { import: outcome.replay, replayed: true };
        return { import: outcome.cancelled, replayed: false };
    } catch (error) {
        // A parallel identical request commits first and wins the unique (scope, key): answer its result or its conflict (S11).
        if (!(error instanceof AppError) && isPrismaUniqueError(error)) {
            const concurrent = await findSalesImportCancelReplay(prisma, scope, key, requestHash);
            if (concurrent) return { import: concurrent, replayed: true };
            throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
        }
        throw error;
    }
};
