import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import {
  Prisma,
  type PrismaClient,
  type PurchaseOrderStatus,
} from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../../../lib/errors.js";
import type { ResponsePurchaseReceiptDTO } from "./receipt.schema.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission, lockPurchaseOrderSupplierFirst, stalePurchaseOrder } from "../../internal/purchase-order.shared.js";

// QC cutover (contract §11): a new receipt of any receivable PO goes through QC Incoming.
const qcReceiptRequired = () =>
  new BadRequestError("Penerimaan baru wajib melalui Incoming QC", "QC_RECEIPT_REQUIRED");

// Q24 (item S12b): a receipt posted before the cutover has its stock in the frozen legacy ledger.
const legacyReversalRefused = () =>
  new ConflictError(
    "Penerimaan ini diposting sebelum cutover dan stoknya ada di ledger lama, sehingga tidak dapat direversal. Koreksi stok dengan penyesuaian stok item.",
    "PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED",
  );

type CreateReceiptItemInput = {
  po_item_slug: string;
  qty: number;
  missing_qty?: number;
  over_receipt_reason?: string | null;
};

export type CreateReceiptInput = {
  expected_version: number;
  idempotency_key: string;
  receipt_date: Date;
  items: CreateReceiptItemInput[];
  notes?: string | null;
};

export type ReverseReceiptInput = {
  expected_version: number;
  idempotency_key: string;
  receipt_item_slug: string;
  reason: string;
};

type LockedPoRow = {
  id: string;
  slug: string;
  status: PurchaseOrderStatus;
  version: number;
  supplier_source: "LOCAL" | "IMPORT";
  supplier_is_fragrance: boolean;
};

const hashReceiptRequest = (
  poSlug: string,
  data: CreateReceiptInput,
): string => {
  const canonical = {
    action: "RECEIPT" as const,
    po_slug: poSlug,
    expected_version: Number(data.expected_version),
    receipt_date: new Date(data.receipt_date).toISOString(),
    notes: data.notes?.trim() || null,
    items: [...data.items]
      .map((item) => ({
        po_item_slug: item.po_item_slug,
        qty: new Prisma.Decimal(item.qty).toFixed(2),
        missing_qty: new Prisma.Decimal(item.missing_qty ?? 0).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
      }))
      .sort((left, right) =>
        left.po_item_slug.localeCompare(right.po_item_slug),
      ),
  };

  return hashRequest(canonical);
};

const receiptResponseInclude = Prisma.validator<Prisma.PurchaseReceiptInclude>()({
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

// Receipts exist only for old rows (rm_id set) until S4-2; an item row here breaks that rule.
const oldRowRm = <T extends { slug: string }>(rm: T | null): T => {
  if (rm === null) {
    throw new Error("Purchase receipt item is not an old RM row");
  }
  return rm;
};

const mapReceiptResponse = (
  row: ReceiptResponseRow,
  poVersion: number,
): ResponsePurchaseReceiptDTO => ({
  slug: row.slug,
  receipt_number: row.receipt_number,
  po_slug: row.po.slug,
  warehouse: { slug: row.warehouse.slug, name: row.warehouse.name },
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
      slug: oldRowRm(item.po_item.rm).slug,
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

const resolveExistingReceipt = async (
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

/**
 * HTTP receipt entry after the QC cutover: the actor needs the category receive key, an exact retry
 * of a receipt posted before the cutover returns that receipt, and every new receipt is refused
 * with QC_RECEIPT_REQUIRED (the receipt is posted by QC Incoming receive).
 */
export const createReceiptWithReplayInfo = async (
  poSlug: string,
  data: CreateReceiptInput,
  _actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { slug: poSlug },
    select: { id: true, supplier: { select: { source: true, is_fragrance: true } } },
  });
  if (!po) {
    throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
  }
  assertPurchaseOrderPermission(actor, po.supplier, "receive");
  const replay = await resolveExistingReceipt(prisma, po.id, data.idempotency_key, hashReceiptRequest(poSlug, data));
  if (replay) return { data: replay, created: false, auditLogged: false };
  throw qcReceiptRequired();
};

const hashReversalRequest = (
  receiptSlug: string,
  data: ReverseReceiptInput,
): string => {
  const canonical = {
    action: "REVERSAL" as const,
    receipt_slug: receiptSlug,
    expected_version: Number(data.expected_version),
    idempotency_key: data.idempotency_key,
    receipt_item_slug: data.receipt_item_slug,
    reason: data.reason.trim(),
  };

  return hashRequest(canonical);
};

type LockedOriginalItem = {
  id: string;
  type: "RECEIPT" | "REVERSAL";
  qty: Prisma.Decimal;
  stock_movement_id: number | null;
};

/**
 * Q24: no reversal posts stock any more. After the exact-retry and version checks, every receipt
 * item that the guards let through is on the frozen legacy ledger, so the reversal is refused.
 * The earlier guards keep their own answers (reversal item, QC lot, missing-only line, double reversal).
 */
const postReversalTransaction = async (
  tx: Prisma.TransactionClient,
  receiptSlug: string,
  reversalTargetId: string,
  poId: string,
  requestHash: string,
  data: ReverseReceiptInput,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  // The supplier row first, then the PO row, in two statements: the revise holds the supplier row before it asks for the PO row
  // (flow.md → Lock order, item 4; T32, SC6). The guards below keep their place and order after the locks (SF1).
  const lockedPo = await lockPurchaseOrderSupplierFirst<LockedPoRow>(
    tx,
    Prisma.sql`po.id = ${poId}`,
    Prisma.sql`po.id, po.slug, po.status, po.version, supplier.source AS supplier_source, supplier.is_fragrance AS supplier_is_fragrance`,
  );
  if (!lockedPo) {
    throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
  }
  assertPurchaseOrderPermission(actor, {
    source: lockedPo.supplier_source,
    is_fragrance: lockedPo.supplier_is_fragrance,
  }, "reverse");

  const exactRetry = await resolveExistingReceipt(
    tx,
    lockedPo.id,
    data.idempotency_key,
    requestHash,
  );
  if (exactRetry) return { data: exactRetry, created: false, auditLogged: false };
  if (lockedPo.version !== Number(data.expected_version)) {
    stalePurchaseOrder();
  }

  const [originalItem] = await tx.$queryRaw<LockedOriginalItem[]>`
    SELECT item.id, item.type, item.qty, item.stock_movement_id
    FROM purchase_receipt_items AS item
    JOIN purchase_receipts AS receipt ON receipt.id = item.receipt_id
    WHERE receipt.slug = ${receiptSlug}
      AND item.slug = ${data.receipt_item_slug}
      AND item.id = ${reversalTargetId}
    FOR UPDATE OF item
  `;

  if (!originalItem) {
    throw new NotFoundError(
      "Receipt item tidak ditemukan pada receipt tersebut",
      "PURCHASE_RECEIPT_ITEM_NOT_FOUND",
    );
  }
  if (originalItem.type !== "RECEIPT") {
    throw new ValidationError("Pembatalan penerimaan tidak dapat dibatalkan lagi");
  }
  // A receipt item of a QC lot is corrected through the QC Incoming RECEIVE correction (lot dependencies).
  const qcLot = await tx.qCLot.findUnique({ where: { receipt_item_id: originalItem.id }, select: { id: true } });
  if (qcLot) {
    throw new BadRequestError("Penerimaan dari QC dikoreksi melalui koreksi penerimaan Incoming", "QC_RECEIPT_REQUIRED");
  }
  if (originalItem.qty.eq(0)) {
    throw new ValidationError(
      "Receipt tanpa penerimaan fisik tidak dapat direversal",
    );
  }

  const existingReversal = await tx.purchaseReceiptItem.findUnique({
    where: { reversal_of_item_id: originalItem.id },
  });
  if (existingReversal) {
    throw new ConflictError(
      "Receipt item sudah pernah direversal",
      "PURCHASE_RECEIPT_ALREADY_REVERSED",
    );
  }

  // Only a legacy movement marks a pre-cutover receipt (Q24); any other item is on the item ledger.
  if (originalItem.stock_movement_id !== null) {
    throw legacyReversalRefused();
  }
  throw qcReceiptRequired();
};

export const reverseReceiptWithReplayInfo = async (
  receiptSlug: string,
  data: ReverseReceiptInput,
  _actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const reversalTarget = await prisma.purchaseReceiptItem.findFirst({
    where: {
      slug: data.receipt_item_slug,
      receipt: { slug: receiptSlug },
      // A receipt item of an item line is on the item ledger: this endpoint does not see it (BR3, BR29).
      po_item: { rm_id: { not: null } },
    },
    select: { id: true, receipt: { select: { po_id: true } } },
  });
  if (!reversalTarget) {
    throw new NotFoundError(
      "Receipt item tidak ditemukan pada receipt tersebut",
      "PURCHASE_RECEIPT_ITEM_NOT_FOUND",
    );
  }
  const requestHash = hashReversalRequest(receiptSlug, data);
  return prisma.$transaction(
    (tx) => postReversalTransaction(
      tx,
      receiptSlug,
      reversalTarget.id,
      reversalTarget.receipt.po_id,
      requestHash,
      data,
      actor,
    ),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 30_000,
    },
  );
};
