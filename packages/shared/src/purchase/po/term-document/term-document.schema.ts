// packages/shared/src/purchase/po/term-document/term-document.schema.ts
import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseOrderTermDocumentTypeEnumSchema } from "../../../enums.js";

export const PURCHASE_TERM_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const PURCHASE_TERM_DOCUMENT_MAX_ACTIVE = 30;
export const PURCHASE_TERM_DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

/** BR11: the earliest invoice date; the database CHECK uses the same day. "Not after today" is a service check (jakartaDay). */
export const PURCHASE_TERM_INVOICE_MIN_DATE = "2000-01-01";

/** A multipart form sends "" for an empty field: it counts as absent. */
const emptyAsAbsent = (value: string): string | undefined => (value === "" ? undefined : value);

const isCalendarDay = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/** The unrefined fields: a form schema extends this; the refined request schema below adds BR11. */
export const RequestPurchaseOrderTermDocumentBaseSchema = z.object({
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string().trim().min(1, "Judul dokumen wajib diisi").max(120, "Judul maksimal 120 karakter"),
  // S11, D1: one key per upload attempt; a retry sends the same key.
  idempotency_key: z.uuid("Kunci idempotensi harus UUID"),
  // BR11: required for SUPPLIER_INVOICE, refused for the other types (checked below).
  invoice_number: z.string().trim().max(100, "Nomor invoice maksimal 100 karakter").transform(emptyAsAbsent).optional(),
  invoice_date: z.string().trim().transform(emptyAsAbsent).optional(),
}).strict();
export type RequestPurchaseOrderTermDocumentBaseDTO = z.input<typeof RequestPurchaseOrderTermDocumentBaseSchema>;

export const RequestPurchaseOrderTermDocumentSchema = RequestPurchaseOrderTermDocumentBaseSchema.superRefine((value, ctx) => {
  if (value.document_type !== "SUPPLIER_INVOICE") {
    if (value.invoice_number !== undefined) ctx.addIssue({ code: "custom", path: ["invoice_number"], message: "Nomor invoice hanya untuk Invoice Supplier" });
    if (value.invoice_date !== undefined) ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice hanya untuk Invoice Supplier" });
    return;
  }
  if (value.invoice_number === undefined) ctx.addIssue({ code: "custom", path: ["invoice_number"], message: "Nomor invoice wajib diisi" });
  if (value.invoice_date === undefined) {
    ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice wajib diisi" });
  } else if (!isCalendarDay(value.invoice_date)) {
    ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice harus berformat YYYY-MM-DD" });
  } else if (value.invoice_date < PURCHASE_TERM_INVOICE_MIN_DATE) {
    ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice tidak boleh sebelum 2000-01-01" });
  }
});
export type RequestPurchaseOrderTermDocumentDTO = z.input<typeof RequestPurchaseOrderTermDocumentSchema>;

export const RequestPurchaseOrderTermDocumentDeleteSchema = z.object({
  reason: z.string().trim().min(1, "Catatan hapus wajib diisi").max(500),
}).strict();
export type RequestPurchaseOrderTermDocumentDeleteDTO = z.input<typeof RequestPurchaseOrderTermDocumentDeleteSchema>;

export const ParamPurchaseOrderTermDocumentSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  term_slug: z.string().trim().min(1).max(255),
  document_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderTermDocumentDTO = z.infer<typeof ParamPurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentSchema = z.object({
  slug: z.string(),
  term_slug: z.string(),
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(PURCHASE_TERM_DOCUMENT_MIME_TYPES),
  size_bytes: z.number().int().positive(),
  uploaded_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentDownloadSchema = z.object({
  url: z.string().url(),
  expires_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDownloadDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentDownloadSchema>;
