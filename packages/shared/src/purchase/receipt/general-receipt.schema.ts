import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import { PurchaseQuantitySchema } from "../po/po.schema.js";

/*
 * General receipt (IM25, item-master flow.md "PO receipt by item kind"): a PO line of a general item is
 * received without QC Incoming, without a lot, and without a stock posting. The response is
 * ResponsePurchaseReceiptSchema (warehouse null). The item kind is never part of the request (AB16).
 */

export const RequestGeneralReceiptSchema = z.object({
  // Optional: when sent, a stale version answers 409 like the other PO writes.
  expected_version: z.number().int().positive().optional(),
  idempotency_key: z.string().uuid("Idempotency key tidak valid"),
  receipt_date: zDate.optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  items: z
    .array(
      z.object({
        po_item_slug: z.string().trim().min(1, "PO item wajib diisi").max(255),
        qty: PurchaseQuantitySchema,
      }).strict(),
    )
    .min(1, "Minimal satu baris penerimaan")
    .max(100, "Maksimal 100 baris penerimaan")
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      items.forEach((item, index) => {
        if (seen.has(item.po_item_slug)) {
          ctx.addIssue({ code: "custom", path: [index, "po_item_slug"], message: "PO item tidak boleh duplikat" });
        }
        seen.add(item.po_item_slug);
      });
    }),
}).strict();
export type RequestGeneralReceiptDTO = z.input<typeof RequestGeneralReceiptSchema>;

export const RequestReverseGeneralReceiptSchema = z.object({
  expected_version: z.number().int().positive().optional(),
  idempotency_key: z.string().uuid("Idempotency key tidak valid"),
  reason: z.string().trim().min(1, "Alasan pembatalan wajib diisi").max(500, "Alasan maksimal 500 karakter"),
}).strict();
export type RequestReverseGeneralReceiptDTO = z.input<typeof RequestReverseGeneralReceiptSchema>;
