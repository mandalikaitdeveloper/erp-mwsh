import type { ItemStockImportQtyCause } from "@erp/shared/warehouse/item-stock/import/import-qty";

// The texts of the item stock import (docs/modules/warehouse/item-stock/api.md → Import messages, ui.md → Messages,
// flow.md → QTY text). A test pins each text to the docs, word for word. The user word is "Jumlah", never "Qty".

// One text per cause of `parseItemStockImportQty`. The cause list is part of the wire contract (flow.md → QTY text).
export const ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT: Record<ItemStockImportQtyCause, string> = {
    SIGN: "Jumlah tidak boleh pakai tanda plus atau minus.",
    NOT_NUMBER: "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5.",
    MULTI_SEPARATOR: "Jumlah punya lebih dari satu pemisah. Jangan pakai pemisah ribuan.",
    FG_WHOLE: "Jumlah FG harus bilangan bulat, tanpa titik atau koma.",
    RM_SCALE: "Jumlah RM paling banyak 2 angka di belakang pemisah.",
    ZERO: "Jumlah harus lebih dari 0.",
    TOO_LARGE: "Jumlah terlalu besar.",
};

// The row texts of the preview (SKU checks and BR43).
export const ITEM_STOCK_IMPORT_ROW_TEXT = {
    SKU_UNKNOWN: "SKU tidak dikenal.",
    SKU_NOT_FG: "SKU bukan item FG.",
    SKU_NOT_RM: "SKU bukan item RM.",
    ITEM_IN_TRASH: "Item ada di Sampah.",
    SKU_DUPLICATE: "SKU muncul lebih dari satu kali di berkas.",
    ITEM_HAS_STOCK: "Item sudah punya stok di gudang ini. Pakai Adjust.",
    // The worker only: the Warehouse is in Trash or is not STANDARD when the chunk runs (AC86, AC89).
    WAREHOUSE_UNUSABLE: "Gudang tidak dapat dipakai.",
} as const;

// The messages of the error answers. The web shows the server message as it is, or picks its own text by the code.
export const ITEM_STOCK_IMPORT_ERROR_TEXT = {
    PAYLOAD_TOO_LARGE: "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris.",
    HEADER_INVALID: "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada.",
    FILE_INVALID: "Format CSV tidak valid",
    FILE_EMPTY: "File kosong atau hanya berisi header",
    TEMPLATE_TOO_LARGE: "Template tidak bisa dibuat: item aktif lebih dari 10.000.",
    PREVIEW_NOT_FOUND: "Pratinjau tidak ditemukan. Unggah file lagi.",
    STATUS_NOT_FOUND: "Status impor tidak ditemukan atau sudah kedaluwarsa.",
    NO_VALID_ROWS: "Tidak ada baris yang valid untuk diimpor.",
    IN_PROGRESS: "Import untuk gudang ini sedang berjalan. Coba lagi nanti.",
} as const;

// The fixed `failed_reason` of a job that failed for good (E04). The status never holds the raw error. A test pins each
// text to ui.md → Messages.
export const ITEM_STOCK_IMPORT_FAILED_TEXT = {
    GENERIC: "Import gagal diproses. Baris yang sudah diposting tetap tersimpan. Hubungi admin jika masalah berlanjut.",
    PREVIEW_EXPIRED: "Pratinjau tidak ditemukan atau sudah kedaluwarsa.",
} as const;

// S7c2 (api.md → Failed reason of a freeze): an opname froze the Warehouse after the job started. The text is fixed.
// Kept apart from the object above, because an S7d test pins that object to its two keys.
export const ITEM_STOCK_IMPORT_FROZEN_FAILED_TEXT = "Gudang sedang stock opname. Baris yang sudah diposting tetap tersimpan.";

// The sentence that names the first offending column of the header (AC71). It is added after the header text.
export const itemStockImportUnknownColumnText = (column: string): string => ` Kolom tidak dikenal: ${column}.`;
