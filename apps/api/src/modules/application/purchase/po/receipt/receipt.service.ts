import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { nextPurchaseReceiptNumber } from "../../../../../lib/purchase-coverage/coverage.js";
import {
  Prisma,
  type PrismaClient,
  type PurchaseOrderStatus,
} from "@prisma/client";
import { currentPeriodMonth as currentBusinessMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { assertWarehouseNotFrozen } from "../../../../../lib/stock-ledger.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../../../lib/errors.js";
import { auditIdentityOf, logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import type { ResponsePurchaseReceiptDTO } from "./receipt.schema.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission, derivePurchaseOrderStatusFromDb, stalePurchaseOrder } from "../../internal/purchase-order.shared.js";

// QC cutover (contract §11): a new receipt of any receivable PO goes through QC Incoming.
const qcReceiptRequired = () =>
  new BadRequestError("Penerimaan baru wajib melalui Incoming QC", "QC_RECEIPT_REQUIRED");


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

type ReversalTarget = {
  id: string;
  receipt: { po_id: string; warehouse_id: string };
  po_item: { rm_id: string };
};

type LockedPoRow = {
  id: string;
  slug: string;
  status: PurchaseOrderStatus;
  version: number;
  supplier_source: "LOCAL" | "IMPORT";
  supplier_is_fragrance: boolean;
};

type LockedStockRow = {
  id: number;
  rm_id: string;
  period_month: Date;
  qty: Prisma.Decimal;
  qty_before: Prisma.Decimal;
};

// The business month is the Asia/Jakarta month (shared helper); stored months stay the UTC first day.
const currentPeriodMonth = (): Date => new Date(`${currentBusinessMonth()}-01T00:00:00.000Z`);

// The legacy reversal changes GOOD only; HOLD and REJECT stay untouched (spec §7).
const LEGACY_RECEIPT_CONDITION = "GOOD" as const;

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
  slug: string;
  receipt_id: string;
  po_item_id: string;
  type: "RECEIPT" | "REVERSAL";
  qty: Prisma.Decimal;
  missing_qty: Prisma.Decimal;
  stock_movement_id: number;
  rm_id: string;
  warehouse_id: string;
  po_id: string;
  original_receipt_date: Date;
  original_period_month: Date | null;
};

const postReversalTransaction = async (
  tx: Prisma.TransactionClient,
  receiptSlug: string,
  reversalTarget: ReversalTarget,
  requestHash: string,
  data: ReverseReceiptInput,
  actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const poId = reversalTarget.receipt.po_id;
  const warehouseId = reversalTarget.receipt.warehouse_id;
  const sortedRmIds = [reversalTarget.po_item.rm_id].sort();
  const reversalDate = new Date();
  // Reversals are current-period corrections, never historical repostings.
  const reversalPeriod = currentPeriodMonth();

  const [lockedPo] = await tx.$queryRaw<LockedPoRow[]>`
    SELECT po.id, po.slug, po.status, po.version,
      supplier.source AS supplier_source, supplier.is_fragrance AS supplier_is_fragrance
    FROM purchase_orders po
    JOIN suppliers supplier ON supplier.id = po.supplier_id
    WHERE po.id = ${poId}
    FOR UPDATE OF po, supplier
  `;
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

  const [warehouse] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM warehouses WHERE id = ${warehouseId} FOR UPDATE
  `;
  if (!warehouse) {
    throw new NotFoundError(
      "Gudang receipt tidak ditemukan",
      "PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND",
    );
  }

  // BR9: this writer skips the stock ledger, so it asks the freeze guard itself, after the Warehouse lock.
  await assertWarehouseNotFrozen(tx, [warehouse.id]);

  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM raw_materials
    WHERE id IN (${Prisma.join(sortedRmIds)})
    ORDER BY id
    FOR UPDATE
  `;

  const lockedStocks = await tx.$queryRaw<LockedStockRow[]>`
    SELECT id, rm_id, period_month, qty, qty_before
    FROM rm_stocks
    WHERE location_id = ${warehouse.id}
      AND stock_condition = 'GOOD' -- legacy receipt posts GOOD only
      AND rm_id IN (${Prisma.join(sortedRmIds)})
      AND period_month >= ${reversalPeriod}
    ORDER BY rm_id, period_month
    FOR UPDATE
  `;

  const [priorStock] = await tx.$queryRaw<Array<{ qty: Prisma.Decimal }>>`
    SELECT qty FROM rm_stocks
    WHERE location_id = ${warehouse.id}
      AND stock_condition = 'GOOD' -- legacy receipt posts GOOD only
      AND rm_id = ${sortedRmIds[0]!}
      AND period_month < ${reversalPeriod}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  const exactStock = lockedStocks.find(
    (stock) => stock.period_month.getTime() === reversalPeriod.getTime(),
  );
  const currentBalance = exactStock?.qty ?? priorStock?.qty ?? new Prisma.Decimal(0);

  const [originalItem] = await tx.$queryRaw<LockedOriginalItem[]>`
    SELECT
      item.id,
      item.slug,
      item.receipt_id,
      item.po_item_id,
      item.type,
      item.qty,
      item.missing_qty,
      item.stock_movement_id,
      po_item.rm_id,
      receipt.warehouse_id,
      receipt.po_id,
      receipt.receipt_date AS original_receipt_date,
      movement.period_month AS original_period_month
    FROM purchase_receipt_items AS item
    JOIN purchase_receipts AS receipt ON receipt.id = item.receipt_id
    JOIN purchase_order_items AS po_item ON po_item.id = item.po_item_id
    LEFT JOIN stock_movements AS movement ON movement.id = item.stock_movement_id
    WHERE receipt.slug = ${receiptSlug}
      AND item.slug = ${data.receipt_item_slug}
      AND item.id = ${reversalTarget.id}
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

  if (
    originalItem.po_id !== poId
    || originalItem.warehouse_id !== warehouse.id
    || originalItem.rm_id !== sortedRmIds[0]
  ) {
    throw new ConflictError(
      "Target reversal berubah selama proses; coba lagi",
      "PURCHASE_RECEIPT_REVERSAL_TARGET_CHANGED",
    );
  }

  if (currentBalance.lessThan(originalItem.qty)) {
    throw new ValidationError("Pembatalan penerimaan membuat stok bahan baku negatif");
  }
  if (lockedStocks.some(
    (stock) => stock.period_month > reversalPeriod && stock.qty.lessThan(originalItem.qty),
  )) {
    throw new ValidationError("Pembatalan penerimaan membuat stok bahan baku periode berikutnya negatif");
  }

  const reversalBalance = currentBalance.minus(originalItem.qty);
  // The PO, RM, and all current/future stock rows are locked above in the
  // shared lock order. A concurrent writer therefore cannot create the same
  // period row between the lookup and this upsert; P2002/P2025 are not
  // reachable here, and the surrounding transaction rolls back any FK error.
  await tx.rMStock.upsert({
    where: { rm_stock_period_unique: {
      rm_id: originalItem.rm_id,
      location_id: warehouse.id,
      stock_condition: LEGACY_RECEIPT_CONDITION,
      period_month: reversalPeriod,
    } },
    create: {
      rm_id: originalItem.rm_id,
      location_id: warehouse.id,
      stock_condition: LEGACY_RECEIPT_CONDITION,
      period_month: reversalPeriod,
      qty: reversalBalance,
      qty_before: currentBalance,
      updated_by: actorEmail,
    },
    update: {
      qty: reversalBalance,
      qty_before: currentBalance,
      updated_by: actorEmail,
    },
  });

  await tx.$executeRaw`
    UPDATE rm_stocks AS stock
    SET qty = stock.qty - ${originalItem.qty},
        qty_before = stock.qty,
        updated_by = ${actorEmail},
        updated_at = NOW() AT TIME ZONE 'UTC'
    WHERE stock.rm_id = ${originalItem.rm_id}
      AND stock.location_id = ${warehouse.id}
      AND stock.stock_condition = 'GOOD' -- legacy receipt posts GOOD only
      AND stock.period_month > ${reversalPeriod}
  `;

  const reversalNumber = await nextPurchaseReceiptNumber(tx, reversalPeriod);
  const reversalSlug = `receipt-${crypto.randomUUID()}`;
  const reversalItemSlug = `receipt-item-${crypto.randomUUID()}`;

  // The locked original item proves the correction target and its referenced
  // RM/warehouse exist; this create cannot reach P2003 without an invariant
  // violation, so no catch would add a meaningful application mapping.
  const correctionMovement = await tx.stockMovement.create({
    data: {
      entity_type: "RM",
      entity_id: originalItem.rm_id,
      location_id: originalItem.warehouse_id,
      period_month: reversalPeriod,
      type: "CORRECTION",
      stock_condition: LEGACY_RECEIPT_CONDITION,
      qty: originalItem.qty,
      qty_before: currentBalance,
      qty_after: reversalBalance,
      reason: data.reason.trim(),
      correction_of_id: originalItem.stock_movement_id,
      created_by: actorEmail,
    },
  });

  // UUID slugs and the serialized document sequence make P2002 unreachable;
  // the locked PO/warehouse preserve the FK invariants for this create.
  const reversalReceipt = await tx.purchaseReceipt.create({
    data: {
      slug: reversalSlug,
      receipt_number: reversalNumber,
      po_id: lockedPo.id,
      warehouse_id: originalItem.warehouse_id,
      type: "REVERSAL",
      receipt_date: reversalDate,
      original_receipt_date: originalItem.original_receipt_date,
      original_period_month: originalItem.original_period_month,
      idempotency_key: data.idempotency_key,
      request_hash: requestHash,
      po_version: Number(data.expected_version) + 1,
      notes: data.reason.trim(),
      created_by: actorEmail,
    },
  });

  await logActivityForTransaction(
    tx,
    auditIdentityOf(actor),
    "UPDATE",
    `Reversed purchase receipt line as ${reversalNumber} for PO ${lockedPo.slug}`,
  );

  // The reversal receipt, original item, and PO item were all created or
  // locked in this transaction, so this FK-backed create has no reachable
  // Prisma error branch to translate.
  await tx.purchaseReceiptItem.create({
    data: {
      slug: reversalItemSlug,
      receipt_id: reversalReceipt.id,
      po_id: lockedPo.id,
      po_item_id: originalItem.po_item_id,
      type: "REVERSAL",
      qty: originalItem.qty,
      missing_qty: originalItem.missing_qty,
      over_receipt_reason: null,
      reversal_of_item_id: originalItem.id,
      reversal_reason: data.reason.trim(),
      stock_movement_id: correctionMovement.id,
      created_by: actorEmail,
    },
  });

  const derivedStatus = await derivePurchaseOrderStatusFromDb(tx, lockedPo.id);

  const reversalVersionUpdate = await tx.purchaseOrder.updateMany({
    where: { id: lockedPo.id, version: Number(data.expected_version) },
    data: {
      status: derivedStatus,
      version: { increment: 1 },
      updated_by: actorEmail,
    },
  });
  if (reversalVersionUpdate.count !== 1) {
    stalePurchaseOrder();
  }

  const persistedReversal = await tx.purchaseReceipt.findUniqueOrThrow({
    where: { id: reversalReceipt.id },
    include: receiptResponseInclude,
  });
  return {
    data: mapReceiptResponse(persistedReversal, reversalReceipt.po_version),
    created: true,
    auditLogged: true,
  };
};

export const reverseReceiptWithReplayInfo = async (
  receiptSlug: string,
  data: ReverseReceiptInput,
  actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const reversalTarget = await prisma.purchaseReceiptItem.findFirst({
    where: {
      slug: data.receipt_item_slug,
      receipt: { slug: receiptSlug },
      po_item: { rm_id: { not: null } },
    },
    select: {
      id: true,
      receipt: { select: { po_id: true, warehouse_id: true } },
      po_item: { select: { rm_id: true } },
    },
  });
  const oldRowRmId = reversalTarget?.po_item.rm_id;
  if (!reversalTarget || oldRowRmId == null) {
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
      { ...reversalTarget, po_item: { rm_id: oldRowRmId } },
      requestHash,
      data,
      actorEmail,
      actor,
    ),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 30_000,
    },
  );
};
