import { csvNumberMessage, parseCsvNumber } from "@erp/shared/lib/csv-number";
import { ITEM_STOCK_QTY_MAX } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { ITEM_STOCK_SALES_IMPORT_HEADERS } from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import {
    ItemStockSalesImportPreviewCacheSchema,
    type ItemStockSalesImportCachedEntryDTO,
    type ItemStockSalesImportPreviewCacheDTO,
} from "./outlet-sales.schema.js";

// The stored preview of the S7g sales import and the pure row rules (docs/modules/warehouse/item-stock/flow.md → S7g → Preview). The preview
// stays in Redis for one hour with its owner, under its own prefix. Nothing here reads the database.
export const ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX = "item-stock-sales-import:preview";
export const ITEM_STOCK_SALES_IMPORT_LATEST_PREFIX = "item-stock-sales-import:latest";
export const ITEM_STOCK_SALES_IMPORT_TTL_SECONDS = 3_600;

// S22: a cell can be as long as the file. A message and a response show its first 100 characters.
const SHOWN_MAX = 100;
export const shown = (value: string): string => (value.length > SHOWN_MAX ? value.slice(0, SHOWN_MAX) : value);

// The texts of the S7g import (ui.md → Messages (S7g)). A test pins each text to the docs, word for word.
export const ITEM_STOCK_SALES_IMPORT_ROW_TEXT = {
    OUTLET_UNKNOWN: (code: string) => `Outlet '${code}' tidak ditemukan`,
    OUTLET_IN_TRASH: (code: string) => `Outlet '${code}' ada di Trash`,
    // S11 (BR16, ui.md → Messages): an outlet set on an integration client takes no ERP sales import.
    OUTLET_MANAGED: "Outlet dikelola client integrasi",
    SKU_UNKNOWN: (sku: string) => `SKU '${sku}' tidak ditemukan`,
    SKU_NOT_FG: (sku: string) => `SKU '${sku}' bukan item FG`,
    ITEM_IN_TRASH: (sku: string) => `Item '${sku}' ada di Trash`,
    PAIR_DUPLICATE: "Outlet dan SKU ini muncul lebih dari sekali",
    QTY_WHOLE: "Jumlah harus bilangan bulat",
    QTY_TOO_LARGE: "Jumlah terlalu besar",
    SHORTAGE: (good: number) => `Melebihi stok Good outlet (Stok: ${good})`,
    ALREADY_IMPORTED: (date: string, documentNumber: string) => `Outlet ini sudah diimpor untuk tanggal ${date} (${documentNumber})`,
    ZERO: "Dilewati: jumlah 0",
} as const;

export const ITEM_STOCK_SALES_IMPORT_ERROR_TEXT = {
    PAYLOAD_TOO_LARGE: "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris.",
    HEADER_INVALID: "Header harus OUTLET, SKU, dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada.",
    FILE_INVALID: "Format CSV tidak valid",
    FILE_EMPTY: "File kosong atau hanya berisi header",
    DATE_AFTER_TODAY: "Tanggal penjualan tidak boleh setelah hari ini",
    PREVIEW_NOT_FOUND: "Pratinjau tidak ditemukan. Unggah file lagi.",
    STATUS_NOT_FOUND: "Status impor tidak ditemukan atau sudah kedaluwarsa.",
    HAS_ERRORS: "File tidak bisa diimpor: perbaiki baris error lalu unggah lagi.",
    EMPTY: "Tidak ada baris untuk diposting: semua jumlah 0.",
    IN_PROGRESS: "Import sedang berjalan. Coba lagi nanti.",
} as const;

export const itemStockSalesImportUnknownColumnText = (column: string): string => ` Kolom tidak dikenal: ${column}.`;
export const itemStockSalesImportMissingColumnText = (column: string): string => ` Kolom wajib tidak ada: ${column}.`;
export const itemStockSalesImportRepeatedColumnText = (column: string): string => ` Kolom muncul lebih dari satu kali: ${column}.`;

export type ItemStockSalesImportHeaderCheck =
    | { ok: true; outletIndex: number; skuIndex: number; qtyIndex: number }
    | { ok: false; detail: string };

/**
 * Checks the header cells after the delimiter is known (BR88, A38). Each cell is trimmed and compared in upper case. The columns
 * are exactly OUTLET, SKU, and QTY, each once, in any order. The first offending column in file order is named (an extra or
 * repeated name); a missing name comes after, in the order OUTLET, SKU, QTY (AC165).
 */
export const checkItemStockSalesImportHeaders = (header: readonly string[]): ItemStockSalesImportHeaderCheck => {
    const names = header.map((name) => name.trim().toUpperCase());
    const required: string[] = Object.values(ITEM_STOCK_SALES_IMPORT_HEADERS);
    const seen = new Set<string>();
    for (const name of names) {
        if (name === "") return { ok: false, detail: "" };
        if (!required.includes(name)) return { ok: false, detail: itemStockSalesImportUnknownColumnText(shown(name)) };
        if (seen.has(name)) return { ok: false, detail: itemStockSalesImportRepeatedColumnText(name) };
        seen.add(name);
    }
    for (const name of required) {
        if (!seen.has(name)) return { ok: false, detail: itemStockSalesImportMissingColumnText(name) };
    }
    return {
        ok: true,
        outletIndex: names.indexOf(ITEM_STOCK_SALES_IMPORT_HEADERS.outlet),
        skuIndex: names.indexOf(ITEM_STOCK_SALES_IMPORT_HEADERS.sku),
        qtyIndex: names.indexOf(ITEM_STOCK_SALES_IMPORT_HEADERS.qty),
    };
};

export type ItemStockSalesImportQtyResult = { ok: true; qty: number } | { ok: false; message: string };

/**
 * Reads the QTY cell of a non-empty row (BR89, ADR 0024 §6). The sign is allowed: above 0 is a sale, below 0 a customer return
 * (BR90). A whole number only (BR3); the S7d number messages answer the other causes. An empty cell is an error.
 */
export const parseItemStockSalesImportQty = (cell: string): ItemStockSalesImportQtyResult => {
    const parsed = parseCsvNumber(cell);
    if (!parsed.ok) return { ok: false, message: csvNumberMessage(shown(cell), parsed.reason) };
    // An empty cell is no number: BR89 makes it an error, never a skip (only QTY 0 skips).
    if (parsed.value === undefined) return { ok: false, message: ITEM_STOCK_SALES_IMPORT_ROW_TEXT.QTY_WHOLE };
    if (!Number.isInteger(parsed.value)) return { ok: false, message: ITEM_STOCK_SALES_IMPORT_ROW_TEXT.QTY_WHOLE };
    if (Math.abs(parsed.value) > ITEM_STOCK_QTY_MAX) return { ok: false, message: ITEM_STOCK_SALES_IMPORT_ROW_TEXT.QTY_TOO_LARGE };
    return { ok: true, qty: parsed.value };
};

export const kindOfQty = (qty: number | null): "SALE" | "CUSTOMER_RETURN" | null =>
    qty === null || qty === 0 ? null : qty > 0 ? "SALE" : "CUSTOMER_RETURN";

export const pairKey = (outletCode: string, sku: string): string => JSON.stringify([outletCode, sku]);

// ─── Redis ───────────────────────────────────────────────────────────────

// The pointer to the latest preview of one owner, next to the preview with the same TTL (S22).
export const itemStockSalesImportLatestKey = (ownerEmail: string): string => `${ITEM_STOCK_SALES_IMPORT_LATEST_PREFIX}:${ownerEmail}`;

/**
 * Stores the preview and moves the pointer of its owner to it. It returns the import id of the preview that the pointer held
 * before, or null. The caller decides whether that older preview may go (one live preview per owner, as S7d).
 */
export const saveItemStockSalesImportPreview = async (cache: ItemStockSalesImportPreviewCacheDTO, ownerEmail: string): Promise<string | null> => {
    await ImportCacheService.save(ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX, cache.import_id, cache, ownerEmail, ITEM_STOCK_SALES_IMPORT_TTL_SECONDS);
    // One atomic command: `SET ... GET` swaps the pointer and returns the old value.
    const previous = await redisClient.set(itemStockSalesImportLatestKey(ownerEmail), cache.import_id, "EX", ITEM_STOCK_SALES_IMPORT_TTL_SECONDS, "GET");
    return previous !== null && previous !== cache.import_id ? previous : null;
};

export const removeItemStockSalesImportPreview = (importId: string): Promise<void> =>
    ImportCacheService.remove(ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX, importId);

// A value that is not JSON, or fails its schema, reads as a missing preview, never as an unchecked cast (E05). Another owner reads null (S05).
export const readItemStockSalesImportPreview = async (importId: string, ownerEmail: string): Promise<ItemStockSalesImportPreviewCacheDTO | null> => {
    let raw: unknown;
    try {
        raw = await ImportCacheService.get<unknown>(ITEM_STOCK_SALES_IMPORT_PREVIEW_PREFIX, importId, ownerEmail);
    } catch {
        return null;
    }
    if (raw === null) return null;
    const parsed = ItemStockSalesImportPreviewCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

// The totals of the VALID rows of one outlet, from the entries (the preview response and the stored outlets).
export const sumByOutlet = (entries: readonly ItemStockSalesImportCachedEntryDTO[]): Map<string, { sales_qty: number; customer_return_qty: number }> => {
    const totals = new Map<string, { sales_qty: number; customer_return_qty: number }>();
    for (const entry of entries) {
        if (entry.result !== "VALID" || entry.outlet_id === null || entry.qty === null) continue;
        const total = totals.get(entry.outlet_id) ?? { sales_qty: 0, customer_return_qty: 0 };
        if (entry.qty > 0) total.sales_qty += entry.qty;
        else total.customer_return_qty += -entry.qty;
        totals.set(entry.outlet_id, total);
    }
    return totals;
};
