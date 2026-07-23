import { z } from "zod";
export * from "./import/import.schema.js";

export const RMIssuanceQtySchema = z.coerce.number().finite().min(0, "Qty tidak boleh negatif").refine(
  (value) => Number.isInteger(value * 100),
  "QTY maksimal dua angka desimal",
);
export type RMIssuanceQtyDTO = z.input<typeof RMIssuanceQtySchema>;

const RMIssuanceChannelSchema = z.object({
  channel_code: z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  qty: RMIssuanceQtySchema,
}).strict();

export const RequestRMIssuanceSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020).max(2099),
  month: z.number().int("Bulan harus bilangan bulat").min(1).max(12),
  channels: z.array(RMIssuanceChannelSchema).min(1, "Minimal 1 channel pengeluaran").max(100, "Maksimal 100 channel"),
}).strict();
export type RequestRMIssuanceDTO = z.input<typeof RequestRMIssuanceSchema>;

const RMPeriodQtySchema = z.object({ year: z.number(), month: z.number(), qty: z.number().finite().nonnegative() });
const RMIssuanceChannelInfoSchema = z.object({ code: z.string(), name: z.string() });

export const ResponseRMIssuanceSchema = z.object({
  rm_slug: z.string(),
  rm_barcode: z.string(),
  rm_name: z.string(),
  rm_unit: z.string().nullable(),
  period_qtys: z.array(RMPeriodQtySchema),
  channels: z.array(RMIssuanceChannelInfoSchema),
  total_qty: z.number().finite().nonnegative(),
  locked_at: z.coerce.date().nullable(),
  locked_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseRMIssuanceDTO = z.infer<typeof ResponseRMIssuanceSchema>;

export const QueryRMIssuanceSchema = z.object({
  start_month: z.coerce.number<number>().int().min(1).max(12).optional(),
  start_year: z.coerce.number<number>().int().min(2020).max(2099).optional(),
  end_month: z.coerce.number<number>().int().min(1).max(12).optional(),
  end_year: z.coerce.number<number>().int().min(2020).max(2099).optional(),
  rm_slug: z.string().optional(),
  channel_code: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number<number>().int().positive().default(1).optional(),
  take: z.coerce.number<number>().int().positive().max(100).default(10).optional(),
  sortBy: z.enum(["rm_barcode", "rm_name", "total_qty", "updated_at"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryRMIssuanceDTO = z.input<typeof QueryRMIssuanceSchema>;

export const ParamRMIssuanceSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
}).strict();
export type ParamRMIssuanceDTO = z.input<typeof ParamRMIssuanceSchema>;

export const QueryRMIssuanceRekapSchema = z.object({
  year: z.coerce.number<number>().int().min(2020).max(2099),
  month: z.coerce.number<number>().int().min(1).max(12),
  rm_slug: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number<number>().int().positive().default(1).optional(),
  take: z.coerce.number<number>().int().positive().max(100).default(25).optional(),
  sortBy: z.enum(["rm_barcode", "rm_name", "total_qty"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryRMIssuanceRekapDTO = z.input<typeof QueryRMIssuanceRekapSchema>;

export const ResponseRMIssuanceRekapSchema = z.object({
  rm_slug: z.string(),
  rm_barcode: z.string(),
  rm_name: z.string(),
  rm_unit: z.string().nullable(),
  channels: z.array(z.object({ channel_code: z.string(), channel_name: z.string(), qty: z.number().finite().nonnegative() })),
  total_qty: z.number().finite().nonnegative(),
  locked_at: z.coerce.date().nullable(),
  locked_by: z.string().nullable(),
});
export type ResponseRMIssuanceRekapDTO = z.infer<typeof ResponseRMIssuanceRekapSchema>;

export const RequestRMIssuanceLockSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40).optional(),
  action: z.enum(["lock", "unlock"]),
}).strict();
export type RequestRMIssuanceLockDTO = z.input<typeof RequestRMIssuanceLockSchema>;

export const ResponseRMIssuanceLockSchema = z.object({ affected: z.number().int().nonnegative() });
export type ResponseRMIssuanceLockDTO = z.infer<typeof ResponseRMIssuanceLockSchema>;
