import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
export * from "./import/import.schema.js";

// ── Bulk Item ──
export const ItemSchema = z.object({
  channel_code: z.string().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  qty: z.number().int("Qty harus bilangan bulat").nonnegative("Qty tidak boleh negatif"),
}).strict();
export type ItemDTO = z.input<typeof ItemSchema>;

// ── Request (PUT /) ──
export const RequestIssuanceBulkSchema = z.object({
  fg_slug: z.string().min(1, "Produk FG wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099"),
  month: z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12"),
  items: z.array(ItemSchema).min(1, "Minimal 1 item pengeluaran").max(100, "Maksimal 100 item"),
}).strict();
export type RequestIssuanceBulkDTO = z.input<typeof RequestIssuanceBulkSchema>;

// ── Response ──
const PeriodQty = z.object({ year: z.number(), month: z.number(), qty: z.number() });
const ChannelInfo = z.object({ code: z.string(), name: z.string() });

export const ResponseFGIssuanceSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  period_qtys: z.array(PeriodQty),
  channels: z.array(ChannelInfo),
  total_qty: z.number(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseFGIssuanceDTO = z.infer<typeof ResponseFGIssuanceSchema>;

// ── Query ──
export const QueryIssuanceSchema = withListWindow(z.object({
  start_month:  zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12")).optional(),
  start_year:  zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099")).optional(),
  end_month:   zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12")).optional(),
  end_year:    zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099")).optional(),
  fg_slug:     z.string().optional(),
  channel_code:z.string().optional(),
  search:      z.string().optional(),
  page:        zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").positive("Halaman harus > 0")).default(1).optional(),
  take:        zQueryNumber.pipe(z.number().int("Jumlah harus bilangan bulat").positive("Jumlah harus > 0").max(500, "Maksimal 500 baris")).default(10).optional(),
  sortBy:      z.enum(["fg_code","fg_name","total_qty","updated_at"]).default("total_qty").optional(),
  sortOrder:   z.enum(["asc","desc"]).default("desc").optional(),
}).strict());
export type QueryIssuanceDTO = z.infer<typeof QueryIssuanceSchema>;

// ── Rekap Query ──
export const QueryIssuanceRekapSchema = withListWindow(z.object({
  year:    zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099")),
  month:   zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12")),
  fg_slug: z.string().optional(),
  search:  z.string().optional(),
  page:    zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").positive("Halaman harus > 0")).default(1).optional(),
  take:    zQueryNumber.pipe(z.number().int("Jumlah harus bilangan bulat").positive("Jumlah harus > 0").max(500, "Maksimal 500 baris")).default(25).optional(),
  sortBy:  z.enum(["fg_code","fg_name","total_qty"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc","desc"]).default("desc").optional(),
}).strict());
export type QueryIssuanceRekapDTO = z.infer<typeof QueryIssuanceRekapSchema>;

// ── Rekap Response ──
const ChannelQty = z.object({
  channel_code: z.string(),
  channel_name: z.string(),
  qty: z.number(),
});

export const RekapItemSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  channels: z.array(ChannelQty),
  total_qty: z.number(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
});
export type RekapItemDTO = z.infer<typeof RekapItemSchema>;

// ── Lock ──
export const LockIssuanceSchema = z.object({
  fg_slug: z.string().min(1, "Produk FG wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099"),
  month: z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12"),
  channel_code: z.string().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter").optional(),
  action: z.enum(["lock","unlock"]),
}).strict();
export type LockIssuanceDTO = z.input<typeof LockIssuanceSchema>;

export const ResponseLockIssuanceSchema = z.object({
  affected: z.number().int("Jumlah harus bilangan bulat").nonnegative("Jumlah tidak boleh negatif"),
});
export type ResponseLockIssuanceDTO = z.infer<typeof ResponseLockIssuanceSchema>;
