import { z } from "zod";
import { sanitizeNumber } from "../../../lib/sanitize-number.js";

export const FG_ISSUANCE_IMPORT_HEADERS = {
  code: "CODE",
  qty: "QTY",
} as const;

export const FGIssuanceImportRowSchema = z.object({
  [FG_ISSUANCE_IMPORT_HEADERS.code]: z.string().min(1, "CODE wajib diisi").max(100),
  [FG_ISSUANCE_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.coerce.number().int("QTY harus integer").min(0, "QTY harus >= 0"),
  ),
}).strict();
export type FGIssuanceImportRowDTO = z.input<typeof FGIssuanceImportRowSchema>;

// ── Bulk Item ──
export const ItemSchema = z.object({
  channel_code: z.string().min(1).max(40),
  qty: z.number().int().nonnegative(),
}).strict();
export type ItemDTO = z.input<typeof ItemSchema>;

// ── Request (PUT /) ──
export const RequestIssuanceBulkSchema = z.object({
  fg_slug: z.string().min(1),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  items: z.array(ItemSchema).min(1),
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
  locked_at: z.coerce.date().nullable(),
  locked_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseFGIssuanceDTO = z.infer<typeof ResponseFGIssuanceSchema>;

// ── Query ──
export const QueryIssuanceSchema = z.object({
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year:  z.coerce.number().int().min(2020).max(2099).optional(),
  end_month:   z.coerce.number().int().min(1).max(12).optional(),
  end_year:    z.coerce.number().int().min(2020).max(2099).optional(),
  fg_slug:     z.string().optional(),
  channel_code:z.string().optional(),
  search:      z.string().optional(),
  page:        z.coerce.number().int().positive().default(1),
  take:        z.coerce.number().int().positive().max(100).default(10),
  sortBy:      z.enum(["fg_code","fg_name","total_qty","updated_at"]).default("total_qty"),
  sortOrder:   z.enum(["asc","desc"]).default("desc"),
}).strict();
export type QueryIssuanceDTO = z.infer<typeof QueryIssuanceSchema>;

// ── Rekap Query ──
export const QueryIssuanceRekapSchema = z.object({
  year:    z.coerce.number().int().min(2020).max(2099),
  month:   z.coerce.number().int().min(1).max(12),
  fg_slug: z.string().optional(),
  search:  z.string().optional(),
  page:    z.coerce.number().int().positive().default(1),
  take:    z.coerce.number().int().positive().max(100).default(25),
  sortBy:  z.enum(["fg_code","fg_name","total_qty"]).default("total_qty"),
  sortOrder: z.enum(["asc","desc"]).default("desc"),
}).strict();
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
  locked_at: z.coerce.date().nullable(),
  locked_by: z.string().nullable(),
});
export type RekapItemDTO = z.infer<typeof RekapItemSchema>;

// ── Lock ──
export const LockIssuanceSchema = z.object({
  fg_slug: z.string().min(1),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().min(1).max(40).optional(),
  action: z.enum(["lock","unlock"]),
}).strict();
export type LockIssuanceDTO = z.input<typeof LockIssuanceSchema>;

export const ResponseLockIssuanceSchema = z.object({
  affected: z.number().int().nonnegative(),
});
export type ResponseLockIssuanceDTO = z.infer<typeof ResponseLockIssuanceSchema>;

// ── Delete ──
export const DeleteIssuanceQuerySchema = z.object({
  fg_slug: z.string().min(1),
  year: z.coerce.number().int().min(2020).max(2099),
  month: z.coerce.number().int().min(1).max(12),
  channel_code: z.string().min(1),
}).strict();
export type DeleteIssuanceQueryDTO = z.infer<typeof DeleteIssuanceQuerySchema>;
