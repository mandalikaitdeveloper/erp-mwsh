import { z } from "zod";
import {
  ItemStockSalesImportLineKindEnumSchema,
  ItemStockSalesImportStateEnumSchema,
  ItemStockSalesImportStatusEnumSchema,
} from "../../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockBalanceQuantitySchema,
  StockBusinessDateSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import {
  ITEM_STOCK_IMPORT_MAX_BYTES,
  ITEM_STOCK_IMPORT_MAX_LINE_NUMBER,
  ITEM_STOCK_IMPORT_MAX_ROWS,
  ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
} from "../import/import.schema.js";

// Item stock S7g contract: the daily sales import per outlet "Impor Penjualan Outlet" (docs/modules/warehouse/item-stock/api.md →
// S7g delta; README BR88–BR96). Template, preview, execute in the worker, status, then the posted import as a document:
// list, detail, lines, cancel. The file is multipart and the route validates it; the form field is `sales_date` only.
// The sales date is a document date (BR88): no body or query sets a movement time. The server computes every quantity,
// total, status, and actor. Backend only (not here): the queue name, the job payload, the Redis key prefixes.

// The CSV rules are the S7d rules (ADR 0024): the same size, row, and line number limits.
export const ITEM_STOCK_SALES_IMPORT_MAX_BYTES = ITEM_STOCK_IMPORT_MAX_BYTES;
export const ITEM_STOCK_SALES_IMPORT_MAX_ROWS = ITEM_STOCK_IMPORT_MAX_ROWS;
export const ITEM_STOCK_SALES_IMPORT_HEADERS = { outlet: "OUTLET", sku: "SKU", qty: "QTY" } as const;
export const ITEM_STOCK_SALES_IMPORT_ERROR_CODE = [
  "SALES_IMPORT_HAS_ERRORS",
  "SALES_IMPORT_EMPTY",
  "SALES_IMPORT_CANCELLED",
  "SALES_IMPORT_DUPLICATE",
] as const;
export type ItemStockSalesImportErrorCode = (typeof ITEM_STOCK_SALES_IMPORT_ERROR_CODE)[number];

const importId = z.guid("Import ID tidak valid");
const idempotencyKey = z.uuid("Idempotency key harus UUID");
const count = z.number().int().min(0);
const rowNumber = z.number().int().min(2).max(ITEM_STOCK_IMPORT_MAX_LINE_NUMBER);
const search = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter")
  .transform((value) => value || undefined)
  .optional();
const OutletReferenceSchema = z.strictObject({ slug: z.string(), code: z.string(), name: z.string() });
const ItemReferenceSchema = z.strictObject({ id: z.string(), sku: z.string(), name: z.string() });
// A whole number of pieces. The header totals and the per-outlet totals are never negative.
const quantity = FGStockBalanceQuantitySchema;
const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);

// ─── Preview ─────────────────────────────────────────────────────────────
// Form field next to the multipart `file`. The service refuses a date after today in Asia/Jakarta (400 STOCK_DATE_INVALID).
export const RequestPreviewItemStockSalesImportSchema = z.strictObject({ sales_date: zDate });
export type RequestPreviewItemStockSalesImportDTO = z.input<typeof RequestPreviewItemStockSalesImportSchema>;

export const ParamItemStockSalesImportRunSchema = z.strictObject({ import_id: importId });
export type ParamItemStockSalesImportRunDTO = z.infer<typeof ParamItemStockSalesImportRunSchema>;

// `qty` and `kind` are null when the cell is empty or not a number. `kind` is SALE for QTY > 0 and CUSTOMER_RETURN for QTY < 0.
// `good_qty` is GOOD on hand at the outlet for a SALE row, else null (BR91).
export const ResponseItemStockSalesImportPreviewRowSchema = z.strictObject({
  row_number: rowNumber,
  outlet_code: z.string(),
  sku: z.string(),
  qty: z.number().finite().nullable(),
  kind: ItemStockSalesImportLineKindEnumSchema.nullable(),
  good_qty: quantity.nullable(),
  result: z.enum(ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT),
  message: z.string().nullable(),
});
export type ResponseItemStockSalesImportPreviewRowDTO = z.infer<typeof ResponseItemStockSalesImportPreviewRowSchema>;

// Totals of the VALID rows of one outlet.
export const ResponseItemStockSalesImportPreviewOutletSchema = z.strictObject({
  ...OutletReferenceSchema.shape,
  sales_qty: quantity,
  customer_return_qty: quantity,
});
export type ResponseItemStockSalesImportPreviewOutletDTO = z.infer<typeof ResponseItemStockSalesImportPreviewOutletSchema>;

// A row error never stops the preview; `rows[]` holds every data row in file order. Execute refuses `counts.error > 0` (BR89).
export const ResponseItemStockSalesImportPreviewSchema = z
  .strictObject({
    import_id: importId,
    sales_date: StockBusinessDateSchema,
    counts: z.strictObject({ valid: count, skipped: count, error: count }),
    outlets: z.array(ResponseItemStockSalesImportPreviewOutletSchema),
    rows: z.array(ResponseItemStockSalesImportPreviewRowSchema).max(ITEM_STOCK_SALES_IMPORT_MAX_ROWS),
  })
  .superRefine((data, ctx) => {
    const per = (result: string) => data.rows.filter((row) => row.result === result).length;
    if (data.counts.valid !== per("VALID") || data.counts.skipped !== per("SKIPPED") || data.counts.error !== per("ERROR")) {
      ctx.addIssue({ code: "custom", path: ["counts"], message: "Jumlah baris preview tidak konsisten" });
    }
    data.rows.forEach((row, index) => {
      if (row.result === "ERROR" && row.message === null) {
        ctx.addIssue({ code: "custom", path: ["rows", index, "message"], message: "Baris eror harus punya pesan" });
      }
      if (row.result === "SKIPPED" && (row.qty !== 0 || row.kind !== null || row.good_qty !== null)) {
        ctx.addIssue({ code: "custom", path: ["rows", index], message: "Baris dilewati punya jumlah 0, tanpa jenis, dan tanpa stok GOOD" });
      }
      if (row.result === "VALID") {
        const signMatchesKind = row.qty !== null && ((row.kind === "SALE" && row.qty > 0) || (row.kind === "CUSTOMER_RETURN" && row.qty < 0));
        if (!signMatchesKind || row.message !== null) {
          ctx.addIssue({ code: "custom", path: ["rows", index], message: "Baris valid punya jumlah bertanda sesuai jenisnya dan tanpa pesan" });
        }
      }
    });
  });
export type ResponseItemStockSalesImportPreviewDTO = z.infer<typeof ResponseItemStockSalesImportPreviewSchema>;

// ─── Execute and status ──────────────────────────────────────────────────
// The execute is idempotent by `import_id` (L358): the body has no idempotency key.
export const RequestExecuteItemStockSalesImportSchema = z.strictObject({ import_id: importId });
export type RequestExecuteItemStockSalesImportDTO = z.input<typeof RequestExecuteItemStockSalesImportSchema>;

export const ResponseEnqueueItemStockSalesImportSchema = z.strictObject({
  import_id: importId,
  state: ItemStockSalesImportStateEnumSchema,
});
export type ResponseEnqueueItemStockSalesImportDTO = z.infer<typeof ResponseEnqueueItemStockSalesImportSchema>;

export const ResponseItemStockSalesImportFailedRowSchema = z.strictObject({
  row_number: rowNumber,
  outlet_code: z.string(),
  sku: z.string(),
  message: z.string().min(1),
});
export type ResponseItemStockSalesImportFailedRowDTO = z.infer<typeof ResponseItemStockSalesImportFailedRowSchema>;

// `failed_reason` is set in FAILED only (STOCK_INSUFFICIENT, SALES_IMPORT_DUPLICATE, STOCK_LOCATION_INVALID, or ITEM_INVALID).
// `slug` is set in DONE only: it opens the posted import. `failed_rows[]` is empty before the worker ends.
export const ResponseItemStockSalesImportStatusSchema = z
  .strictObject({
    state: ItemStockSalesImportStateEnumSchema,
    failed_reason: z.string().min(1).nullable(),
    failed_rows: z.array(ResponseItemStockSalesImportFailedRowSchema).max(ITEM_STOCK_SALES_IMPORT_MAX_ROWS),
    slug: z.string().min(1).nullable(),
  })
  .superRefine((data, ctx) => {
    if ((data.state === "FAILED") !== (data.failed_reason !== null)) {
      ctx.addIssue({ code: "custom", path: ["failed_reason"], message: "Alasan gagal hanya ada saat state FAILED" });
    }
    if ((data.state === "DONE") !== (data.slug !== null)) {
      ctx.addIssue({ code: "custom", path: ["slug"], message: "Slug hanya ada saat state DONE" });
    }
    if ((data.state === "QUEUED" || data.state === "RUNNING") && data.failed_rows.length > 0) {
      ctx.addIssue({ code: "custom", path: ["failed_rows"], message: "Baris gagal kosong sebelum impor selesai" });
    }
  });
export type ResponseItemStockSalesImportStatusDTO = z.infer<typeof ResponseItemStockSalesImportStatusSchema>;

// ─── Riwayat Impor Penjualan: list, detail, lines ────────────────────────
const QueryItemStockSalesImportFields = z.object({
  sales_date_from: zDate.optional(),
  sales_date_to: zDate.optional(),
  outlet: StockSlugSchema.optional(),
  status: ItemStockSalesImportStatusEnumSchema.optional(),
  page,
  take: zListTake,
});
export const QueryItemStockSalesImportSchema = withListWindow(
  QueryItemStockSalesImportFields.superRefine((value, ctx) => {
    if (value.sales_date_from && value.sales_date_to && value.sales_date_from.getTime() > value.sales_date_to.getTime()) {
      ctx.addIssue({ code: "custom", path: ["sales_date_to"], message: "Tanggal akhir tidak boleh sebelum tanggal awal" });
    }
  }),
);
export type QueryItemStockSalesImportDTO = z.infer<typeof QueryItemStockSalesImportSchema>;

export const ParamItemStockSalesImportSchema = z.strictObject({ slug: StockSlugSchema });
export type ParamItemStockSalesImportDTO = z.infer<typeof ParamItemStockSalesImportSchema>;

export const ResponseItemStockSalesImportListItemSchema = z.strictObject({
  slug: z.string(),
  document_number: z.string(),
  sales_date: StockBusinessDateSchema,
  status: ItemStockSalesImportStatusEnumSchema,
  outlet_count: z.number().int().positive(),
  line_count: z.number().int().positive(),
  sales_qty: quantity,
  customer_return_qty: quantity,
  created_by: z.string(),
  posted_at: zDate,
});
export type ResponseItemStockSalesImportListItemDTO = z.infer<typeof ResponseItemStockSalesImportListItemSchema>;

export const ResponseItemStockSalesImportListSchema = zPaginated(ResponseItemStockSalesImportListItemSchema).strict();
export type ResponseItemStockSalesImportListDTO = z.infer<typeof ResponseItemStockSalesImportListSchema>;

// Totals of one outlet of the import, from its lines.
export const ResponseItemStockSalesImportOutletSchema = z.strictObject({
  ...OutletReferenceSchema.shape,
  sales_qty: quantity,
  customer_return_qty: quantity,
});
export type ResponseItemStockSalesImportOutletDTO = z.infer<typeof ResponseItemStockSalesImportOutletSchema>;

// The detail is also the cancel response (200, also on replay). The cancel fields are all null when POSTED and all set when CANCELLED (BR93).
export const ResponseItemStockSalesImportSchema = z
  .strictObject({
    ...ResponseItemStockSalesImportListItemSchema.shape,
    version: z.number().int().positive(),
    original_filename: z.string(),
    cancelled_by: z.string().nullable(),
    cancelled_at: zDate.nullable(),
    cancel_reason: z.string().nullable(),
    outlets: z.array(ResponseItemStockSalesImportOutletSchema),
  })
  .superRefine((data, ctx) => {
    const cancelled = [data.cancelled_by, data.cancelled_at, data.cancel_reason].filter((value) => value !== null).length;
    if (cancelled !== (data.status === "CANCELLED" ? 3 : 0)) {
      ctx.addIssue({ code: "custom", path: ["status"], message: "Data pembatalan hanya ada saat status CANCELLED" });
    }
  });
export type ResponseItemStockSalesImportDTO = z.infer<typeof ResponseItemStockSalesImportSchema>;

export const QueryItemStockSalesImportLineSchema = withListWindow(
  z.object({
    search,
    outlet: StockSlugSchema.optional(),
    page,
    take: zListTake,
  }),
);
export type QueryItemStockSalesImportLineDTO = z.infer<typeof QueryItemStockSalesImportLineSchema>;

// `qty` is the file QTY: above 0 for a SALE, below 0 for a CUSTOMER_RETURN (BR90).
export const ResponseItemStockSalesImportLineSchema = z
  .strictObject({
    outlet: OutletReferenceSchema,
    item: ItemReferenceSchema,
    qty: z.number().int("Qty FG harus bilangan bulat").refine((value) => value !== 0, "Qty tidak boleh 0"),
    kind: ItemStockSalesImportLineKindEnumSchema,
  })
  .refine((line) => (line.kind === "SALE") === line.qty > 0, { path: ["kind"], message: "Jenis baris tidak sesuai tanda Qty" });
export type ResponseItemStockSalesImportLineDTO = z.infer<typeof ResponseItemStockSalesImportLineSchema>;

export const ResponseItemStockSalesImportLineListSchema = zPaginated(ResponseItemStockSalesImportLineSchema).strict();
export type ResponseItemStockSalesImportLineListDTO = z.infer<typeof ResponseItemStockSalesImportLineListSchema>;

// ─── Cancel (BR93) ───────────────────────────────────────────────────────
export const RequestCancelItemStockSalesImportSchema = z.strictObject({
  reason: StockReasonSchema,
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0"),
  idempotency_key: idempotencyKey,
});
export type RequestCancelItemStockSalesImportDTO = z.input<typeof RequestCancelItemStockSalesImportSchema>;
