import { z } from "zod";

// Item stock import "Saldo Awal" contract (docs/modules/warehouse/item-stock/api.md → Import endpoints, flow.md →
// Import (S7d); BR41, BR42, BR46). Preview, execute in the worker, status. It holds no month and no date field: the
// movement time is the posting time of the worker (BR44, A21). The QTY rule is `import-qty.ts`.
// Backend only (not here): the queue name, the job payload, the Redis key prefixes, the key namespace, the chunk size.

export const ITEM_STOCK_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const ITEM_STOCK_IMPORT_MAX_ROWS = 10_000;
export const ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS = 10_000;
// `row_number` is the physical line of the file. Blank lines are skipped, so it can pass the data row limit.
// The worst case is one byte per line, so the body size bounds the line number (I8).
export const ITEM_STOCK_IMPORT_MAX_LINE_NUMBER = ITEM_STOCK_IMPORT_MAX_BYTES;
export const ITEM_STOCK_IMPORT_HEADERS = { sku: "SKU", qty: "QTY" } as const;
export const ITEM_STOCK_IMPORT_STATE = ["QUEUED", "RUNNING", "DONE", "FAILED"] as const;
export const ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT = ["VALID", "SKIPPED", "ERROR"] as const;
// The status lists only rows that did not post and carry a reason.
export const ITEM_STOCK_IMPORT_STATUS_ROW_RESULT = ["SKIPPED", "FAILED"] as const;
export const ITEM_STOCK_IMPORT_ERROR_CODE = [
  "IMPORT_FILE_EMPTY",
  "IMPORT_FILE_INVALID",
  "IMPORT_HEADER_INVALID",
  "IMPORT_IN_PROGRESS",
  "IMPORT_NO_VALID_ROWS",
  "IMPORT_NOT_FOUND",
  "IMPORT_TEMPLATE_TOO_LARGE",
] as const;
export type ItemStockImportErrorCode = (typeof ITEM_STOCK_IMPORT_ERROR_CODE)[number];

// S22: the message names one column, cut at this length.
const HEADER_NAME_MAX_LENGTH = 100;

export type ItemStockImportHeaderCheck = { ok: true } | { ok: false; column: string | null; message: string };

/**
 * Checks the header cells after the delimiter is known (BR46, A19). Each cell is trimmed and compared in upper case.
 * The columns are exactly SKU and QTY, each once, in any order. The first offending column in file order is named
 * (an extra, empty, or repeated name); a missing name comes after, SKU first. A cell that still holds a delimiter
 * (`SKU|QTY`) is an extra name.
 */
export function checkItemStockImportHeaders(headers: readonly string[]): ItemStockImportHeaderCheck {
  const names = headers.map((header) => header.trim().toUpperCase());
  if (names.length === 0) return { ok: false, column: null, message: "Header CSV kosong" };
  const required = Object.values(ITEM_STOCK_IMPORT_HEADERS) as string[];
  const seen = new Set<string>();
  for (const name of names) {
    const shown = name.slice(0, HEADER_NAME_MAX_LENGTH);
    if (name === "") return { ok: false, column: "", message: "Header CSV tidak boleh kosong" };
    if (!required.includes(name)) return { ok: false, column: shown, message: `Kolom ${shown} tidak dipakai. Pakai SKU dan QTY saja` };
    if (seen.has(name)) return { ok: false, column: shown, message: `Kolom ${shown} muncul lebih dari sekali` };
    seen.add(name);
  }
  for (const name of required) {
    if (!seen.has(name)) return { ok: false, column: name, message: `Kolom ${name} wajib ada` };
  }
  return { ok: true };
}

const importId = z.guid("Import ID tidak valid");
const count = z.number().int().min(0);
const rowNumber = z.number().int().min(2).max(ITEM_STOCK_IMPORT_MAX_LINE_NUMBER);

// Form field next to the multipart `file`. The type comes from the route (`/fg` or `/rm`); no month or date exists.
export const RequestPreviewItemStockImportSchema = z.object({
  location_slug: z.string().trim().min(1, "Gudang wajib dipilih").max(255),
}).strict();
export type RequestPreviewItemStockImportDTO = z.input<typeof RequestPreviewItemStockImportSchema>;

export const ParamItemStockImportSchema = z.object({ import_id: importId });
export type ParamItemStockImportDTO = z.infer<typeof ParamItemStockImportSchema>;

// The execute is idempotent by `import_id` (S11): the body has no idempotency key.
export const RequestExecuteItemStockImportSchema = z.object({ import_id: importId }).strict();
export type RequestExecuteItemStockImportDTO = z.input<typeof RequestExecuteItemStockImportSchema>;

export const ResponseEnqueueItemStockImportSchema = z.object({
  import_id: importId,
  state: z.enum(ITEM_STOCK_IMPORT_STATE),
}).strict();
export type ResponseEnqueueItemStockImportDTO = z.infer<typeof ResponseEnqueueItemStockImportSchema>;

export const ResponseItemStockImportPreviewRowSchema = z.object({
  row_number: rowNumber,
  sku: z.string(),
  // A number, or null when the cell is empty or not a number.
  qty: z.number().finite().nullable(),
  result: z.enum(ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT),
  message: z.string().nullable(),
}).strict();
export type ResponseItemStockImportPreviewRowDTO = z.infer<typeof ResponseItemStockImportPreviewRowSchema>;

export const ResponseItemStockImportPreviewSchema = z.object({
  import_id: importId,
  location: z.object({ slug: z.string().min(1), name: z.string().min(1) }).strict(),
  counts: z.object({ valid: count, skipped: count, error: count }).strict(),
  rows: z.array(ResponseItemStockImportPreviewRowSchema).max(ITEM_STOCK_IMPORT_MAX_ROWS),
}).strict().superRefine((data, ctx) => {
  const per = (result: string) => data.rows.filter((row) => row.result === result).length;
  if (data.counts.valid !== per("VALID") || data.counts.skipped !== per("SKIPPED") || data.counts.error !== per("ERROR")) {
    ctx.addIssue({ code: "custom", path: ["counts"], message: "Jumlah baris preview tidak konsisten" });
  }
  data.rows.forEach((row, index) => {
    if (row.result === "ERROR" && row.message === null) {
      ctx.addIssue({ code: "custom", path: ["rows", index, "message"], message: "Baris eror harus punya pesan" });
    }
    if (row.result === "VALID" && (row.message !== null || row.qty === null || row.qty <= 0)) {
      ctx.addIssue({ code: "custom", path: ["rows", index], message: "Baris valid punya jumlah di atas 0 dan tanpa pesan" });
    }
  });
});
export type ResponseItemStockImportPreviewDTO = z.infer<typeof ResponseItemStockImportPreviewSchema>;

export const ResponseItemStockImportStatusRowSchema = z.object({
  row_number: rowNumber,
  sku: z.string(),
  result: z.enum(ITEM_STOCK_IMPORT_STATUS_ROW_RESULT),
  message: z.string().min(1),
}).strict();
export type ResponseItemStockImportStatusRowDTO = z.infer<typeof ResponseItemStockImportStatusRowSchema>;

// `posted + skipped + failed = total` when the state is DONE. `failed_reason` is a fixed Indonesian text (E04), set
// only in FAILED. `rows[]` is filled in DONE and FAILED only.
export const ResponseItemStockImportStatusSchema = z.object({
  import_id: importId,
  state: z.enum(ITEM_STOCK_IMPORT_STATE),
  total: count.max(ITEM_STOCK_IMPORT_MAX_ROWS),
  processed: count,
  posted: count,
  skipped: count,
  failed: count,
  failed_reason: z.string().min(1).nullable(),
  rows: z.array(ResponseItemStockImportStatusRowSchema).max(ITEM_STOCK_IMPORT_MAX_ROWS),
}).strict().superRefine((data, ctx) => {
  if (data.processed > data.total) {
    ctx.addIssue({ code: "custom", path: ["processed"], message: "Diproses melebihi total" });
  }
  if (data.state === "DONE" && data.posted + data.skipped + data.failed !== data.total) {
    ctx.addIssue({ code: "custom", path: ["total"], message: "Jumlah hasil import tidak sama dengan total" });
  }
  if ((data.state === "FAILED") !== (data.failed_reason !== null)) {
    ctx.addIssue({ code: "custom", path: ["failed_reason"], message: "Alasan gagal hanya ada saat state FAILED" });
  }
  if ((data.state === "QUEUED" || data.state === "RUNNING") && data.rows.length > 0) {
    ctx.addIssue({ code: "custom", path: ["rows"], message: "Baris hasil kosong sebelum import selesai" });
  }
});
export type ResponseItemStockImportStatusDTO = z.infer<typeof ResponseItemStockImportStatusSchema>;
