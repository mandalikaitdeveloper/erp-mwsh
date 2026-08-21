import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
export * from "./import/import.schema.js";

const FGIssuanceChannelSchema = z.object({
  channel_code: z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  qty: z.number().int("Qty harus bilangan bulat").nonnegative("Qty tidak boleh negatif"),
}).strict();

export const RequestFGIssuanceSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099"),
  month: z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12"),
  channels: z.array(FGIssuanceChannelSchema).min(1, "Minimal 1 channel pengeluaran").max(100, "Maksimal 100 channel"),
}).strict();
export type RequestFGIssuanceDTO = z.input<typeof RequestFGIssuanceSchema>;

const FGPeriodQtySchema = z.object({ year: z.number(), month: z.number(), qty: z.number().int().nonnegative() });
const FGIssuanceChannelInfoSchema = z.object({ code: z.string(), name: z.string() });

export const ResponseFGIssuanceSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  period_qtys: z.array(FGPeriodQtySchema),
  channels: z.array(FGIssuanceChannelInfoSchema),
  total_qty: z.number().int().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseFGIssuanceDTO = z.infer<typeof ResponseFGIssuanceSchema>;

export const QueryFGIssuanceSchema = z.object({
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  end_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  end_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  fg_slug: z.string().optional(),
  channel_code: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(10).optional(),
  sortBy: z.enum(["fg_code", "fg_name", "total_qty", "updated_at"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryFGIssuanceDTO = z.infer<typeof QueryFGIssuanceSchema>;

export const ParamFGIssuanceSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
}).strict();
export type ParamFGIssuanceDTO = z.infer<typeof ParamFGIssuanceSchema>;

export const QueryFGIssuanceRekapSchema = z.object({
  year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  fg_slug: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sortBy: z.enum(["fg_code", "fg_name", "total_qty"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryFGIssuanceRekapDTO = z.infer<typeof QueryFGIssuanceRekapSchema>;

export const ResponseFGIssuanceRekapSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  channels: z.array(z.object({ channel_code: z.string(), channel_name: z.string(), qty: z.number().int().nonnegative() })),
  total_qty: z.number().int().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
});
export type ResponseFGIssuanceRekapDTO = z.infer<typeof ResponseFGIssuanceRekapSchema>;

export const RequestFGIssuanceLockSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40).optional(),
  action: z.enum(["lock", "unlock"]),
}).strict();
export type RequestFGIssuanceLockDTO = z.input<typeof RequestFGIssuanceLockSchema>;

export const ResponseFGIssuanceLockSchema = z.object({ affected: z.number().int().nonnegative() });
export type ResponseFGIssuanceLockDTO = z.infer<typeof ResponseFGIssuanceLockSchema>;
