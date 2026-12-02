import type { ItemType } from "@prisma/client";
import { ItemSkuSchema } from "@erp/shared/item/item.schema";
import prisma from "../../../../../config/prisma.js";
import { DetectCsvDelimiter, ParseCSV } from "../../../../../lib/csv.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { escapeCell } from "../../../../../lib/table-report.js";
import {
    ITEM_STOCK_IMPORT_ERROR_TEXT,
    ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT,
    ITEM_STOCK_IMPORT_ROW_TEXT,
    itemStockImportUnknownColumnText,
} from "./import-messages.shared.js";
import { buildItemStockImportFingerprint, readItemStockImportPreview, saveItemStockImportPreview } from "./import-preview.shared.js";
import {
    checkItemStockImportHeaders,
    ITEM_STOCK_IMPORT_HEADERS,
    ITEM_STOCK_IMPORT_MAX_BYTES,
    ITEM_STOCK_IMPORT_MAX_ROWS,
    ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS,
    parseItemStockImportQty,
    RequestPreviewItemStockImportSchema,
    ResponseItemStockImportPreviewSchema,
    type ItemStockImportCachedEntryDTO,
    type ItemStockImportPreviewCacheDTO,
    type RequestPreviewItemStockImportDTO,
    type ResponseItemStockImportPreviewDTO,
} from "./import.schema.js";

// Item stock import "Saldo Awal", the preview side (docs/modules/warehouse/item-stock/flow.md → Import (S7d)):
// the template, the preview, and the preview reload. One service for FG and RM: the route passes the type (BR41).
// The preview takes no lock. It is advice: the worker repeats every check under the locks (AB17).

const DELIMITERS = [",", ";"] as const;
// S22: a SKU cell or a header cell can be as long as the file. A message and a response show its first 100 characters.
const SHOWN_MAX = 100;
const shown = (value: string): string => (value.length > SHOWN_MAX ? value.slice(0, SHOWN_MAX) : value);
const BOM_PATTERN = /^﻿/;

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
        const cells = ParseCSV(buffer, (_cells, sourceRow) => sourceRows.push(sourceRow), { delimiter });
        return { cells, sourceRows };
    } catch {
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.FILE_INVALID, "IMPORT_FILE_INVALID");
    }
};

type RawRow = { rowNumber: number; skuCell: string; qtyCell: string };

// The file checks of the preview (api.md → Request rules → Import preview, steps 4 to 7). The delimiter comes from the header line.
const readRows = (buffer: Buffer): RawRow[] => {
    if (buffer.toString("utf8").replace(BOM_PATTERN, "").trim() === "") {
        throw new BadRequestError(ITEM_STOCK_IMPORT_ERROR_TEXT.FILE_EMPTY, "IMPORT_FILE_EMPTY");
    }
    const delimiter = DetectCsvDelimiter(buffer, DELIMITERS);
    if (delimiter === null) throw invalidHeader();
    const { cells, sourceRows } = parseCsv(buffer, delimiter);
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
    return rows;
};

// BR43: an item with a balance row, or any movement, at this Warehouse in any condition has stock. One query (D09).
const itemIdsWithStock = async (warehouseId: string, itemIds: string[]): Promise<Set<string>> => {
    if (itemIds.length === 0) return new Set();
    const rows = await prisma.$queryRaw<Array<{ item_id: string }>>`
        SELECT item_id FROM item_stock_balances WHERE warehouse_id = ${warehouseId} AND item_id = ANY(${itemIds}::text[])
        UNION
        SELECT item_id FROM item_stock_movements WHERE warehouse_id = ${warehouseId} AND item_id = ANY(${itemIds}::text[])`;
    return new Set(rows.map((row) => row.item_id));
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
    const withStock = await itemIdsWithStock(warehouse.id, entries.flatMap((entry) => (entry.item_id === null ? [] : [entry.item_id])));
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
    await saveItemStockImportPreview(cache, ownerEmail);
    return toResponse(cache);
};

/** The preview again after a reload. A foreign, expired, or other-type `import_id` answers 404 (S05, S09, AC72). */
export const getPreview = async (type: ItemType, importId: string, ownerEmail: string): Promise<ResponseItemStockImportPreviewDTO> => {
    const cache = await readItemStockImportPreview(importId, ownerEmail);
    if (!cache || cache.type !== type) throw previewNotFound();
    return toResponse(cache);
};
