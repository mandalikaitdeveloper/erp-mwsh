import { Prisma, type PrismaClient } from "@prisma/client";
import { assertSameRequest } from "../../../../../lib/idempotency.js";
import type { ResponsePurchaseReceiptDTO } from "./receipt.schema.js";

// Shared by the QC-cutover receipt service and the general receipt service (IM25).

export const receiptResponseInclude = Prisma.validator<Prisma.PurchaseReceiptInclude>()({
  po: { select: { slug: true } },
  warehouse: { select: { slug: true, name: true } },
  items: {
    orderBy: { created_at: "asc" },
    include: {
      po_item: {
        include: {
          rm: { select: { slug: true } },
        },
      },
      reversal_of: { select: { slug: true } },
      reversed_by: { select: { slug: true } },
    },
  },
});

type ReceiptResponseRow = Prisma.PurchaseReceiptGetPayload<{
  include: typeof receiptResponseInclude;
}>;

// A general receipt and its reversal have no warehouse (IM25), so the warehouse is nullable.
export const mapReceiptResponse = (
  row: ReceiptResponseRow,
  poVersion: number,
): ResponsePurchaseReceiptDTO => ({
  slug: row.slug,
  receipt_number: row.receipt_number,
  po_slug: row.po.slug,
  warehouse: row.warehouse ? { slug: row.warehouse.slug, name: row.warehouse.name } : null,
  type: row.type,
  receipt_date: row.receipt_date,
  original_receipt_date: row.original_receipt_date,
  original_period_month: row.original_period_month,
  notes: row.notes,
  created_by: row.created_by,
  created_at: row.created_at,
  items: row.items.map((item) => ({
    slug: item.slug,
    po_item_slug: item.po_item.slug,
    rm: {
      slug: item.po_item.rm.slug,
      code: item.po_item.rm_code_snapshot,
      name: item.po_item.rm_name_snapshot,
      uom: item.po_item.rm_uom_snapshot,
    },
    type: item.type,
    qty: Number(item.qty),
    missing_qty: Number(item.missing_qty),
    over_receipt_reason: item.over_receipt_reason,
    reversal_reason: item.reversal_reason,
    reversal_of_item_slug: item.reversal_of?.slug ?? null,
    reversed_by_item_slug: item.reversed_by?.slug ?? null,
    is_reversible: item.type === "RECEIPT" && item.qty.gt(0) && item.reversed_by === null,
    created_by: item.created_by,
    created_at: item.created_at,
  })),
  po_version: poVersion,
});

export const resolveExistingReceipt = async (
  db: PrismaClient | Prisma.TransactionClient,
  poId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<ResponsePurchaseReceiptDTO | null> => {
  const existing = await db.purchaseReceipt.findUnique({
    where: {
      purchase_receipt_po_idempotency_unique: {
        po_id: poId,
        idempotency_key: idempotencyKey,
      },
    },
    include: receiptResponseInclude,
  });

  if (!existing) return null;
  assertSameRequest(existing.request_hash, requestHash, "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT");

  return mapReceiptResponse(existing, existing.po_version);
};

export type ReceiptPostResult =
  | { data: ResponsePurchaseReceiptDTO; created: false; auditLogged: false }
  | { data: ResponsePurchaseReceiptDTO; created: true; auditLogged: true };
