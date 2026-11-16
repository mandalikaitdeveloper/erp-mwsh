import { Prisma, type PurchaseOrderStatus } from "@prisma/client";
import { currentPeriodMonth as currentBusinessMonth } from "@erp/shared/lib/period-month";
import type {
  RequestGeneralReceiptDTO,
  RequestReverseGeneralReceiptDTO,
} from "@erp/shared/purchase/receipt/general-receipt.schema";
import prisma from "../../../../../config/prisma.js";
import { logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import type { RequestUser } from "../../../../../types/index.js";
import { loadSupplierCoverageForItems, nextPurchaseReceiptNumber } from "../../internal/purchase.coverage.shared.js";
import {
  assertPurchaseOrderPermission,
  derivePurchaseOrderStatusFromDb,
  MUTABLE_ORDERED_PO_STATUSES,
  stalePurchaseOrder,
} from "../../internal/purchase-order.shared.js";
import { mapReceiptResponse, receiptResponseInclude, resolveExistingReceipt, type ReceiptPostResult } from "./receipt.shared.js";

/*
 * General receipt and its reversal (item-master IM25, D12, flow.md "PO receipt by item kind").
 * A PO line of a general item (no role row ever) is received without QC Incoming, without a lot, and without
 * stock: the receipt rows carry no warehouse and no stock movement. Lock order (D14): the PO row, then the item
 * rows (ids ascending), then the receipt row on reversal. The kind is read from the database after the item
 * lock, never from the request (AB16).
 */

const RECEIVABLE_STATUSES: readonly PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];

type LockedPoRow = {
  id: string;
  slug: string;
  status: PurchaseOrderStatus;
  version: number;
  supplier_source: "LOCAL" | "IMPORT";
  supplier_is_fragrance: boolean;
};

const qcReceiptRequired = () =>
  new BadRequestError("Item peran dikirim melalui Incoming QC, bukan penerimaan umum", "QC_RECEIPT_REQUIRED");

const poNotReceivable = () =>
  new ConflictError("Status PO tidak dapat menerima atau membatalkan penerimaan", "PURCHASE_PO_NOT_RECEIVABLE");

// The business month is the Asia/Jakarta month; stored months stay the UTC first day.
const receiptNumberPeriod = (): Date => new Date(`${currentBusinessMonth()}-01T00:00:00.000Z`);

const hashGeneralReceipt = (poSlug: string, data: RequestGeneralReceiptDTO): string =>
  hashRequest({
    action: "GENERAL_RECEIPT",
    po_slug: poSlug,
    expected_version: data.expected_version ?? null,
    receipt_date: data.receipt_date ? new Date(data.receipt_date).toISOString() : null,
    notes: data.notes?.trim() || null,
    items: [...data.items]
      .map((item) => ({ po_item_slug: item.po_item_slug, qty: new Prisma.Decimal(item.qty).toFixed(2) }))
      .sort((left, right) => left.po_item_slug.localeCompare(right.po_item_slug)),
  });

const hashGeneralReversal = (poSlug: string, receiptSlug: string, data: RequestReverseGeneralReceiptDTO): string =>
  hashRequest({
    action: "GENERAL_REVERSAL",
    po_slug: poSlug,
    receipt_slug: receiptSlug,
    expected_version: data.expected_version ?? null,
    reason: data.reason.trim(),
  });

/** Locks the PO row (level 1) and checks the category key of the action against its supplier. */
const lockPo = async (
  tx: Prisma.TransactionClient,
  poSlug: string,
  actor: RequestUser,
  action: "receive" | "reverse",
): Promise<LockedPoRow> => {
  const [po] = await tx.$queryRaw<LockedPoRow[]>`
    SELECT po.id, po.slug, po.status, po.version,
      supplier.source AS supplier_source, supplier.is_fragrance AS supplier_is_fragrance
    FROM purchase_orders po
    JOIN suppliers supplier ON supplier.id = po.supplier_id
    WHERE po.slug = ${poSlug}
    FOR UPDATE OF po
  `;
  if (!po) throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
  assertPurchaseOrderPermission(actor, { source: po.supplier_source, is_fragrance: po.supplier_is_fragrance }, action);
  return po;
};

/** Writes the derived status and the next version; the PO row is locked, so the version guard cannot miss. */
const bumpPo = async (tx: Prisma.TransactionClient, po: LockedPoRow, actorEmail: string): Promise<void> => {
  const status = await derivePurchaseOrderStatusFromDb(tx, po.id);
  const updated = await tx.purchaseOrder.updateMany({
    where: { id: po.id, version: po.version },
    data: { status, version: { increment: 1 }, updated_by: actorEmail },
  });
  if (updated.count !== 1) stalePurchaseOrder();
};

const readReceipt = async (tx: Prisma.TransactionClient, id: string, poVersion: number): Promise<ReceiptPostResult> => {
  const row = await tx.purchaseReceipt.findUniqueOrThrow({ where: { id }, include: receiptResponseInclude });
  return { data: mapReceiptResponse(row, poVersion), created: true, auditLogged: true };
};

export const createGeneralReceipt = async (
  poSlug: string,
  data: RequestGeneralReceiptDTO,
  actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const requestHash = hashGeneralReceipt(poSlug, data);
  return prisma.$transaction(
    async (tx): Promise<ReceiptPostResult> => {
      const po = await lockPo(tx, poSlug, actor, "receive");

      const replay = await resolveExistingReceipt(tx, po.id, data.idempotency_key, requestHash);
      if (replay) return { data: replay, created: false, auditLogged: false };
      if (!RECEIVABLE_STATUSES.includes(po.status)) throw poNotReceivable();
      if (data.expected_version !== undefined && data.expected_version !== po.version) stalePurchaseOrder();

      const slugs = data.items.map((item) => item.po_item_slug);
      const lines = await tx.purchaseOrderItem.findMany({
        where: { po_id: po.id, slug: { in: slugs } },
        select: { id: true, slug: true, rm_id: true },
      });
      if (lines.length !== new Set(slugs).size) {
        throw new NotFoundError("Item PO tidak ditemukan pada PO ini", "PURCHASE_PO_ITEM_NOT_FOUND");
      }

      // IM4, D14: the item rows (ids ascending) before any read of their roles. AB16: the kind comes from here.
      const locked = await lockItems(tx, lines.map((line) => line.rm_id));
      const generalIds = new Set(
        (await tx.item.findMany({
          where: { id: { in: lines.map((line) => line.rm_id) }, fg_detail: null, rm_detail: null },
          select: { id: true },
        })).map((row) => row.id),
      );
      for (const line of lines) {
        const state = locked.get(line.rm_id);
        if (!state || state.fg_role || state.rm_role || !generalIds.has(line.rm_id)) throw qcReceiptRequired();
      }

      const coverage = new Map((await loadSupplierCoverageForItems(tx, lines.map((line) => line.id))).map((row) => [row.po_item_id, row]));
      const bySlug = new Map(lines.map((line) => [line.slug, line]));
      for (const item of data.items) {
        const open = coverage.get(bySlug.get(item.po_item_slug)!.id)?.open_qty ?? new Prisma.Decimal(0);
        if (new Prisma.Decimal(item.qty).gt(open)) {
          throw new ConflictError(
            `Jumlah penerimaan melebihi sisa PO untuk ${item.po_item_slug}`,
            "PURCHASE_RECEIPT_QTY_EXCEEDS_OPEN",
          );
        }
      }

      const receiptNumber = await nextPurchaseReceiptNumber(tx, receiptNumberPeriod());
      const receipt = await tx.purchaseReceipt.create({
        data: {
          slug: `receipt-${crypto.randomUUID()}`,
          receipt_number: receiptNumber,
          po_id: po.id,
          warehouse_id: null,
          type: "RECEIPT",
          receipt_date: data.receipt_date ? new Date(data.receipt_date) : new Date(),
          idempotency_key: data.idempotency_key,
          request_hash: requestHash,
          po_version: po.version + 1,
          notes: data.notes?.trim() || null,
          created_by: actorEmail,
        },
      });
      await tx.purchaseReceiptItem.createMany({
        data: data.items.map((item) => ({
          slug: `receipt-item-${crypto.randomUUID()}`,
          receipt_id: receipt.id,
          po_id: po.id,
          po_item_id: bySlug.get(item.po_item_slug)!.id,
          type: "RECEIPT" as const,
          qty: new Prisma.Decimal(item.qty),
          created_by: actorEmail,
        })),
      });
      await logActivityForTransaction(tx, actorEmail, "CREATE", `Posted general receipt ${receiptNumber} for PO ${po.slug}`);
      await bumpPo(tx, po, actorEmail);
      return readReceipt(tx, receipt.id, receipt.po_version);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 },
  );
};

export const reverseGeneralReceipt = async (
  poSlug: string,
  receiptSlug: string,
  data: RequestReverseGeneralReceiptDTO,
  actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const requestHash = hashGeneralReversal(poSlug, receiptSlug, data);
  const reason = data.reason.trim();
  return prisma.$transaction(
    async (tx): Promise<ReceiptPostResult> => {
      const po = await lockPo(tx, poSlug, actor, "reverse");

      const replay = await resolveExistingReceipt(tx, po.id, data.idempotency_key, requestHash);
      if (replay) return { data: replay, created: false, auditLogged: false };

      const receipt = await tx.purchaseReceipt.findFirst({
        where: { slug: receiptSlug, po_id: po.id },
        include: { items: { orderBy: { created_at: "asc" } } },
      });
      if (!receipt) throw new NotFoundError("Penerimaan tidak ditemukan pada PO ini", "PURCHASE_RECEIPT_NOT_FOUND");
      if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) throw poNotReceivable();
      if (data.expected_version !== undefined && data.expected_version !== po.version) stalePurchaseOrder();
      if (receipt.type !== "RECEIPT") {
        throw new ConflictError("Pembatalan penerimaan tidak dapat dibatalkan lagi", "PURCHASE_RECEIPT_NOT_REVERSIBLE");
      }

      // D14: item rows (ids ascending) after the PO, then the receipt row. The reversal posts no stock.
      const poItems = await tx.purchaseOrderItem.findMany({
        where: { id: { in: receipt.items.map((item) => item.po_item_id) } },
        select: { id: true, rm_id: true },
      });
      await lockItems(tx, poItems.map((row) => row.rm_id));
      await tx.$queryRaw`SELECT id FROM purchase_receipts WHERE id = ${receipt.id} FOR UPDATE`;

      // Only a stock-free receipt belongs here: a warehouse, a movement, or a QC lot means the QC path (IM25).
      const qcLots = await tx.qCLot.count({ where: { receipt_item_id: { in: receipt.items.map((item) => item.id) } } });
      if (receipt.warehouse_id !== null || qcLots > 0 || receipt.items.some((item) => item.stock_movement_id !== null)) {
        throw qcReceiptRequired();
      }
      const reversed = await tx.purchaseReceiptItem.count({
        where: { reversal_of_item_id: { in: receipt.items.map((item) => item.id) } },
      });
      if (reversed > 0) {
        throw new ConflictError("Penerimaan sudah pernah dibatalkan", "PURCHASE_RECEIPT_ALREADY_REVERSED");
      }

      const reversalNumber = await nextPurchaseReceiptNumber(tx, receiptNumberPeriod());
      const reversal = await tx.purchaseReceipt.create({
        data: {
          slug: `receipt-${crypto.randomUUID()}`,
          receipt_number: reversalNumber,
          po_id: po.id,
          warehouse_id: null,
          type: "REVERSAL",
          receipt_date: new Date(),
          original_receipt_date: receipt.receipt_date,
          idempotency_key: data.idempotency_key,
          request_hash: requestHash,
          po_version: po.version + 1,
          notes: reason,
          created_by: actorEmail,
        },
      });
      await tx.purchaseReceiptItem.createMany({
        data: receipt.items.map((item) => ({
          slug: `receipt-item-${crypto.randomUUID()}`,
          receipt_id: reversal.id,
          po_id: po.id,
          po_item_id: item.po_item_id,
          type: "REVERSAL" as const,
          qty: item.qty,
          missing_qty: item.missing_qty,
          reversal_of_item_id: item.id,
          reversal_reason: reason,
          created_by: actorEmail,
        })),
      });
      await logActivityForTransaction(
        tx, actorEmail, "UPDATE", `Reversed general receipt ${receipt.receipt_number} as ${reversalNumber} for PO ${po.slug}`,
      );
      await bumpPo(tx, po, actorEmail);
      return readReceipt(tx, reversal.id, reversal.po_version);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 },
  );
};
