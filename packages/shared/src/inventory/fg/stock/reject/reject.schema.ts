import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../../../lib/boundary.js";
import {
  ConditionDocumentOperationEnumSchema,
  ConditionDocumentStatusEnumSchema,
  MOVEMENT_LOCATION_TYPE,
} from "../../../../enums.js";
import {
  FGStockBalanceQuantitySchema,
  FGStockQuantitySchema,
  StockBusinessDateSchema,
  StockConditionDocumentReferenceSchema,
  StockConditionLocationSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../stock-condition/stock-condition.schema.js";
import { ResponseDocumentAttachmentSchema } from "../../../document-attachment/document-attachment.schema.js";

// ─── Request: base for create (POST /rejects) and reverse (POST /rejects/:slug/reverse) ──
// Server sets GOOD -> REJECT, the actor, and the status; the strict object rejects those fields.
export const RequestRejectFGSchema = z.strictObject({
  fg_slug: StockSlugSchema,
  location_type: z.enum(MOVEMENT_LOCATION_TYPE, { error: "Tipe lokasi harus WAREHOUSE atau OUTLET" }),
  location_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0").optional(),
});
export type RequestRejectFGDTO = z.input<typeof RequestRejectFGSchema>;

// ─── Response: reject or reversal document ─────────────────────────────
const fgBalance = z.object({ before: FGStockBalanceQuantitySchema, after: FGStockBalanceQuantitySchema });

export const ResponseRejectFGSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
  version: z.number().int().positive(),
  status: ConditionDocumentStatusEnumSchema,
  operation: ConditionDocumentOperationEnumSchema,
  fg: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  location: StockConditionLocationSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: z.string(),
  notes: z.string().nullable(),
  balances: z.object({ good: fgBalance, reject: fgBalance }),
  posting_group_id: z.uuid(),
  created_by: z.string(),
  created_at: zDate,
  reversal_of: StockConditionDocumentReferenceSchema.nullable(),
  reversed_by: StockConditionDocumentReferenceSchema.nullable(),
  attachments: z.array(ResponseDocumentAttachmentSchema),
});
export type ResponseRejectFGDTO = z.infer<typeof ResponseRejectFGSchema>;

// ─── Query / Param ──────────────────────────────────────────────────────
export const REJECT_FG_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

export const QueryRejectFGSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: ConditionDocumentStatusEnumSchema.optional(),
  fg_slug: StockSlugSchema.optional(),
  location_type: z.enum(MOVEMENT_LOCATION_TYPE).optional(),
  location_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(REJECT_FG_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryRejectFGDTO = z.infer<typeof QueryRejectFGSchema>;

export const ParamRejectFGSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamRejectFGDTO = z.infer<typeof ParamRejectFGSchema>;
