import { createHash } from "node:crypto";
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
import { logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import type {
  RequestPurchaseReceiptDTO,
  ResponsePurchaseReceiptDTO,
} from "./receipt.schema.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission } from "../po.service.js";


type CreateReceiptItemInput = {
  po_item_slug: string;
  qty: number;
  missing_qty?: number;
  over_receipt_reason?: string | null;
};

export type CreateReceiptInput = {
  expected_version: number;
  idempotency_key: string;
  warehouse_slug: string;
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

const periodStartUtc = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));

const currentPeriodMonth = (): Date => periodStartUtc(new Date());

const MAX_OVER_RECEIPT_TOLERANCE = new Prisma.Decimal("0.10");

const assertWithinCorrectionWindow = (target: Date): void => {
  const current = currentPeriodMonth();
  const monthsBack =
    (current.getUTCFullYear() - target.getUTCFullYear()) * 12
    + current.getUTCMonth()
    - target.getUTCMonth();

  if (monthsBack < 0 || monthsBack > 6) {
    throw new BadRequestError(
      "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
      "PURCHASE_RECEIPT_DATE_OUTSIDE_CORRECTION_WINDOW",
    );
  }
};

type PostReceiptTransaction = (
  tx: Prisma.TransactionClient,
  poId: string,
  poSlug: string,
  requestHash: string,
  receiptDate: Date,
  receiptPeriod: Date,
  data: CreateReceiptInput,
  actorEmail: string,
  actor: RequestUser,
) => Promise<ReceiptPostResult>;

const hashReceiptRequest = (
  poSlug: string,
  data: CreateReceiptInput,
): string => {
  const canonical = {
    action: "RECEIPT" as const,
    po_slug: poSlug,
    expected_version: Number(data.expected_version),
    warehouse_slug: data.warehouse_slug,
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

  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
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
  if (existing.request_hash !== requestHash) {
    throw new ConflictError(
      "Idempotency key sudah digunakan dengan payload berbeda",
      "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
    );
  }

  return mapReceiptResponse(existing, existing.po_version);
};

type SelectedPoItemRow = {
  id: string;
  slug: string;
  rm_id: string;
  rm_slug: string;
  rm_code_snapshot: string | null;
  rm_name_snapshot: string;
  rm_uom_snapshot: string | null;
  ordered_qty: Prisma.Decimal;
  cancelled_qty: Prisma.Decimal;
  net_received_qty: Prisma.Decimal;
  net_missing_qty: Prisma.Decimal;
  supplier_deleted_at: Date | null;
  rm_deleted_at: Date | null;
};

type StockBalance = {
  rmId: string;
  before: Prisma.Decimal;
  after: Prisma.Decimal;
};

type PreparedReceiptItem = {
  receiptItemSlug: string;
  poItemId: string;
  rmId: string;
  qty: Prisma.Decimal;
  missingQty: Prisma.Decimal;
  qtyBefore: Prisma.Decimal;
  qtyAfter: Prisma.Decimal;
  overReceiptReason: string | null;
};

const postReceiptTransaction: PostReceiptTransaction = async (
  tx,
  poId,
  poSlug,
  requestHash,
  receiptDate,
  receiptPeriod,
  data,
  actorEmail,
  actor,
): Promise<ReceiptPostResult> => {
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
  }, "receive");

  const exactRetry = await resolveExistingReceipt(
    tx,
    lockedPo.id,
    data.idempotency_key,
    requestHash,
  );
  if (exactRetry) return { data: exactRetry, created: false, auditLogged: false };

  if (lockedPo.version !== Number(data.expected_version)) {
    throw new ConflictError(
      "Versi PO sudah berubah; muat ulang data",
      "PURCHASE_PO_STALE_VERSION",
    );
  }

  if (!new Set(["ORDERED", "PARTIALLY_RECEIVED"]).has(lockedPo.status)) {
    throw new ValidationError("Status PO tidak dapat menerima barang");
  }

  const lockedWarehouse = await tx.$queryRaw<Array<{
    id: string;
    slug: string;
    name: string;
    type: string[];
  }>>`
    SELECT id, slug, name, type
    FROM warehouses
    WHERE slug = ${data.warehouse_slug}
      AND deleted_at IS NULL
    FOR UPDATE
  `;

  if (!lockedWarehouse[0]) {
    throw new NotFoundError(
      "Gudang tidak ditemukan atau sudah dihapus",
      "PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND",
    );
  }
  if (!lockedWarehouse[0].type.includes("RAW_MATERIAL")) {
    throw new ValidationError("Gudang tidak mendukung RAW_MATERIAL");
  }

  const warehouse = lockedWarehouse[0];

  const requestedSlugs = data.items.map((item) => item.po_item_slug);
  const selectedItems = await tx.$queryRaw<SelectedPoItemRow[]>`
    SELECT
      item.id,
      item.slug,
      item.rm_id,
      rm.slug AS rm_slug,
      item.rm_code_snapshot,
      item.rm_name_snapshot,
      item.rm_uom_snapshot,
      item.ordered_qty,
      item.cancelled_qty,
      COALESCE(SUM(
        CASE
          WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
          WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
          ELSE 0
        END
      ), 0)::numeric AS net_received_qty,
      COALESCE(SUM(CASE WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.missing_qty WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.missing_qty ELSE 0 END), 0)::numeric AS net_missing_qty,
      supplier.deleted_at AS supplier_deleted_at,
      rm.deleted_at AS rm_deleted_at
    FROM purchase_order_items AS item
    JOIN purchase_orders AS po ON po.id = item.po_id
    JOIN suppliers AS supplier ON supplier.id = po.supplier_id
    JOIN raw_materials AS rm ON rm.id = item.rm_id
    LEFT JOIN purchase_receipt_items AS receipt_item
      ON receipt_item.po_item_id = item.id
    WHERE item.po_id = ${lockedPo.id}
      AND item.slug IN (${Prisma.join(requestedSlugs)})
    GROUP BY item.id, rm.id, supplier.id
    ORDER BY item.id
  `;

  if (selectedItems.length !== requestedSlugs.length) {
    throw new NotFoundError(
      "Satu atau lebih item PO tidak ditemukan",
      "PURCHASE_PO_ITEM_NOT_FOUND",
    );
  }
  if (selectedItems.some((item) => item.supplier_deleted_at !== null)) {
    throw new ValidationError("Supplier PO sudah tidak aktif");
  }
  if (selectedItems.some((item) => item.rm_deleted_at !== null)) {
    throw new ValidationError("Raw Material PO sudah tidak aktif");
  }

  const requestBySlug = new Map(
    data.items.map((item) => [item.po_item_slug, item]),
  );

  for (const item of selectedItems) {
    const requestItem = requestBySlug.get(item.slug)!;
    const effectiveOrdered = item.ordered_qty.minus(item.cancelled_qty);
    const remainder = effectiveOrdered
      .minus(item.net_received_qty)
      .minus(item.net_missing_qty);
    const receivedQty = new Prisma.Decimal(requestItem.qty);
    if (effectiveOrdered.lte(0) || remainder.lte(0)) {
      throw new ValidationError("Item PO sudah tidak memiliki sisa yang dapat diterima");
    }
    if (receivedQty.gt(remainder)) {
      if (!requestItem.over_receipt_reason?.trim()) {
        throw new ValidationError("Alasan over-receipt wajib diisi");
      }
      if (receivedQty.gt(remainder.mul(MAX_OVER_RECEIPT_TOLERANCE.plus(1)))) {
        throw new ValidationError("Qty over-receipt melebihi toleransi 10%");
      }
    }
    const missingQty = new Prisma.Decimal(requestItem.missing_qty ?? 0);
    if (receivedQty.plus(missingQty).eq(0)) {
      throw new ValidationError("Qty Terima atau Missing QTY wajib lebih dari 0");
    }
    if (missingQty.gt(0) && receivedQty.plus(missingQty).gt(remainder)) {
      throw new ValidationError("Qty Terima dan Missing QTY tidak boleh melebihi sisa item PO");
    }
  }

  const stockItems = selectedItems.filter((item) =>
    new Prisma.Decimal(requestBySlug.get(item.slug)!.qty).gt(0),
  );
  const sortedRmIds = [...new Set(stockItems.map((item) => item.rm_id))]
    .sort((left, right) => left.localeCompare(right));

  if (sortedRmIds.length > 0) {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM raw_materials
      WHERE id IN (${Prisma.join(sortedRmIds)})
      ORDER BY id
      FOR UPDATE
    `;
  }

  const lockedStocks = sortedRmIds.length === 0 ? [] : await tx.$queryRaw<LockedStockRow[]>`
    SELECT id, rm_id, period_month, qty, qty_before
    FROM rm_stocks
    WHERE location_id = ${warehouse.id}
      AND rm_id IN (${Prisma.join(sortedRmIds)})
      AND period_month >= ${receiptPeriod}
    ORDER BY rm_id, period_month
    FOR UPDATE
  `;

  const priorStocks = sortedRmIds.length === 0 ? [] : await tx.$queryRaw<Array<{
    rm_id: string;
    qty: Prisma.Decimal;
  }>>`
    SELECT DISTINCT ON (rm_id) rm_id, qty
    FROM rm_stocks
    WHERE location_id = ${warehouse.id}
      AND rm_id IN (${Prisma.join(sortedRmIds)})
      AND period_month < ${receiptPeriod}
    ORDER BY rm_id, period_month DESC
  `;

  const deltaByRm = new Map<string, Prisma.Decimal>();
  for (const item of stockItems) {
    const qty = new Prisma.Decimal(requestBySlug.get(item.slug)!.qty);
    deltaByRm.set(item.rm_id, (deltaByRm.get(item.rm_id) ?? new Prisma.Decimal(0)).plus(qty));
  }

  const exactByRm = new Map(
    lockedStocks
      .filter((stock) => stock.period_month.getTime() === receiptPeriod.getTime())
      .map((stock) => [stock.rm_id, stock]),
  );
  const priorByRm = new Map(priorStocks.map((stock) => [stock.rm_id, stock.qty]));
  const balances: StockBalance[] = sortedRmIds.map((rmId) => {
    const exact = exactByRm.get(rmId);
    const before = exact?.qty ?? priorByRm.get(rmId) ?? new Prisma.Decimal(0);
    return {
      rmId,
      before,
      after: before.plus(deltaByRm.get(rmId)!),
    };
  });

  const deltaRows = [...deltaByRm.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([rmId, delta]) =>
      Prisma.sql`(${rmId}, ${delta.toFixed(2)}::numeric)`,
    );

  if (deltaRows.length > 0) {
    await tx.$executeRaw`
      UPDATE rm_stocks AS stock
      SET qty = stock.qty + delta.qty,
          qty_before = stock.qty,
          updated_by = ${actorEmail},
          updated_at = NOW()
      FROM (VALUES ${Prisma.join(deltaRows)}) AS delta(rm_id, qty)
      WHERE stock.rm_id = delta.rm_id
        AND stock.location_id = ${warehouse.id}
        AND stock.period_month > ${receiptPeriod}
    `;
  }

  const targetRows = balances
    .map((balance) => Prisma.sql`(
      ${balance.rmId},
      ${warehouse.id},
      ${receiptPeriod}::date,
      ${balance.after.toFixed(2)}::numeric,
      ${balance.before.toFixed(2)}::numeric,
      ${actorEmail},
      NOW()
    )`);

  if (targetRows.length > 0) {
    await tx.$executeRaw`
      INSERT INTO rm_stocks
        (rm_id, location_id, period_month, qty, qty_before, updated_by, updated_at)
      VALUES ${Prisma.join(targetRows)}
      ON CONFLICT (rm_id, location_id, period_month)
      DO UPDATE SET
        qty = rm_stocks.qty + (EXCLUDED.qty - EXCLUDED.qty_before),
        qty_before = rm_stocks.qty,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()
    `;
  }

  const runningByRm = new Map(balances.map((balance) => [balance.rmId, balance.before]));
  const preparedItems: PreparedReceiptItem[] = selectedItems.map((item) => {
    const requestItem = requestBySlug.get(item.slug)!;
    const qty = new Prisma.Decimal(requestItem.qty);
    const missingQty = new Prisma.Decimal(requestItem.missing_qty ?? 0);
    const qtyBefore = runningByRm.get(item.rm_id) ?? new Prisma.Decimal(0);
    const qtyAfter = qtyBefore.plus(qty);
    runningByRm.set(item.rm_id, qtyAfter);
    return {
      receiptItemSlug: `receipt-item-${crypto.randomUUID()}`,
      poItemId: item.id,
      rmId: item.rm_id,
      qty,
      missingQty,
      qtyBefore,
      qtyAfter,
      overReceiptReason: requestItem.over_receipt_reason?.trim() || null,
    };
  });

  const periodKey = `${receiptPeriod.getUTCFullYear()}${String(
    receiptPeriod.getUTCMonth() + 1,
  ).padStart(2, "0")}`;

  const sequenceRows = await tx.$queryRaw<Array<{ sequence_value: number }>>`
    INSERT INTO purchase_document_sequences (
      document_type, period_key, next_value, updated_at
    )
    VALUES ('RECEIPT', ${periodKey}, 2, NOW())
    ON CONFLICT (document_type, period_key)
    DO UPDATE SET
      next_value = purchase_document_sequences.next_value + 1,
      updated_at = NOW()
    WHERE purchase_document_sequences.next_value <= 9999
    RETURNING next_value - 1 AS sequence_value
  `;

  if (!sequenceRows[0]) {
    throw new ConflictError(
      "Nomor receipt bulanan sudah habis",
      "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED",
    );
  }

  const receiptNumber = `RCV-${periodKey}-${String(
    sequenceRows[0].sequence_value,
  ).padStart(4, "0")}`;
  const resultingVersion = Number(data.expected_version) + 1;
  const receipt = await tx.purchaseReceipt.create({
    data: {
      slug: `receipt-${crypto.randomUUID()}`,
      receipt_number: receiptNumber,
      po_id: lockedPo.id,
      warehouse_id: warehouse.id,
      type: "RECEIPT",
      receipt_date: receiptDate,
      original_receipt_date: null,
      original_period_month: null,
      idempotency_key: data.idempotency_key,
      request_hash: requestHash,
      po_version: resultingVersion,
      notes: data.notes?.trim() || null,
      created_by: actorEmail,
    },
    select: { id: true, slug: true },
  });

  const movementItems = preparedItems.filter((item) => item.qty.gt(0));
  const movements = movementItems.length === 0 ? [] : await tx.$queryRaw<Array<{
    ordinal: number;
    id: number;
  }>>`
    WITH input(
      ordinal, entity_id, qty, qty_before, qty_after
    ) AS (
      SELECT * FROM unnest(
        ${movementItems.map((item) => preparedItems.indexOf(item))}::int[],
        ${movementItems.map((item) => item.rmId)}::text[],
        ${movementItems.map((item) => item.qty.toFixed(2))}::numeric[],
        ${movementItems.map((item) => item.qtyBefore.toFixed(2))}::numeric[],
        ${movementItems.map((item) => item.qtyAfter.toFixed(2))}::numeric[]
      )
    ),
    numbered AS (
      SELECT
        input.*,
        nextval(pg_get_serial_sequence('stock_movements', 'id'))::integer AS id
      FROM input
      ORDER BY ordinal
    ),
    inserted AS (
      INSERT INTO stock_movements (
        id, entity_type, entity_id, location_id, period_month, type,
        qty, qty_before, qty_after, reason, created_by, created_at
      )
      SELECT
        id, 'RM'::"MovementEntityType", entity_id,
        ${warehouse.id}, ${receiptPeriod}::date, 'IN'::"MovementType",
        qty, qty_before, qty_after,
        ${`Purchase receipt ${receiptNumber}`}, ${actorEmail}, NOW()
      FROM numbered
      ORDER BY ordinal
      RETURNING id
    )
    SELECT numbered.ordinal, inserted.id
    FROM numbered
    JOIN inserted USING (id)
    ORDER BY numbered.ordinal
  `;

  const movementIdByOrdinal = new Map(
    movements.map(({ ordinal, id }) => [ordinal, id]),
  );

  if (
    movementIdByOrdinal.size !== movementItems.length
    || movementItems.some((item) => !movementIdByOrdinal.has(preparedItems.indexOf(item)))
  ) {
    throw new ConflictError(
      "Gagal menghubungkan stock movement ke receipt item",
      "PURCHASE_RECEIPT_MOVEMENT_LINK_CONFLICT",
    );
  }

  await tx.purchaseReceiptItem.createMany({
    data: preparedItems.map((item, index) => ({
      slug: item.receiptItemSlug,
      receipt_id: receipt.id,
      po_id: lockedPo.id,
      po_item_id: item.poItemId,
      type: "RECEIPT",
      qty: item.qty,
      missing_qty: item.missingQty,
      over_receipt_reason: item.overReceiptReason,
      reversal_of_item_id: null,
      reversal_reason: null,
      stock_movement_id: movementIdByOrdinal.get(index) ?? null,
      created_by: actorEmail,
    })),
  });

  // NOTE: this CASE/GREATEST formula duplicates the spec §8.3 status-derivation
  // logic also implemented (against already-loaded Decimal values, not live SQL)
  // in po.service.ts#derivePurchaseOrderStatus, used from po.service.ts's
  // order/amend/cancel. Left un-deduplicated deliberately: unifying a raw-SQL
  // aggregate that runs mid-transaction here with an in-memory TS formula there
  // would require either exporting this fragment as a reusable Prisma.Sql (adding
  // a runtime coupling between receipt and po.service) or moving po.service.ts's
  // amend/cancel onto raw SQL too — deferred to avoid destabilizing the amend
  // status-recalc fix landed alongside this comment. Same duplication repeats
  // below in postReversalTransaction.
  const statusRows = await tx.$queryRaw<Array<{
    effective_ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
  }>>`
    SELECT
      item.ordered_qty - item.cancelled_qty AS effective_ordered_qty,
      COALESCE(SUM(
        CASE
          WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
          WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
          ELSE 0
        END
      ), 0)::numeric AS net_received_qty,
       COALESCE(SUM(CASE WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.missing_qty WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.missing_qty ELSE 0 END), 0)::numeric AS missing_qty,
      GREATEST(
        item.ordered_qty - item.cancelled_qty - COALESCE(SUM(
          CASE
            WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
            WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
            ELSE 0
          END
         ), 0) - COALESCE(SUM(CASE WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.missing_qty WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.missing_qty ELSE 0 END), 0),
        0
      )::numeric AS open_qty
    FROM purchase_order_items AS item
    LEFT JOIN purchase_receipt_items AS receipt_item
      ON receipt_item.po_item_id = item.id
    WHERE item.po_id = ${lockedPo.id}
    GROUP BY item.id
    ORDER BY item.id
  `;

  const totalNetReceived = statusRows.reduce(
    (sum, row) => sum.plus(row.net_received_qty),
    new Prisma.Decimal(0),
  );
  const everyEffectiveZero = statusRows.every((row) => row.effective_ordered_qty.eq(0));
  const everyOpenZero = statusRows.every((row) => row.open_qty.eq(0));
  const derivedStatus: PurchaseOrderStatus =
    totalNetReceived.eq(0) && everyEffectiveZero
      ? "CANCELLED"
      : everyOpenZero
        ? "RECEIVED"
        : totalNetReceived.gt(0)
          ? "PARTIALLY_RECEIVED"
          : "ORDERED";

  const versionUpdate = await tx.purchaseOrder.updateMany({
    where: {
      id: lockedPo.id,
      version: Number(data.expected_version),
    },
    data: {
      status: derivedStatus,
      version: { increment: 1 },
      updated_by: actorEmail,
    },
  });

  if (versionUpdate.count !== 1) {
    throw new ConflictError(
      "Versi PO sudah berubah; muat ulang data",
      "PURCHASE_PO_STALE_VERSION",
    );
  }

  const persisted = await tx.purchaseReceipt.findUniqueOrThrow({
    where: { id: receipt.id },
    include: receiptResponseInclude,
  });
  await logActivityForTransaction(
    tx,
    actorEmail,
    "CREATE",
    `Posted purchase receipt ${persisted.receipt_number} for PO ${persisted.po.slug}`,
  );
  return {
    data: mapReceiptResponse(persisted, resultingVersion),
    created: true,
    auditLogged: true,
  };
};

export type ReceiptPostResult =
  | { data: ResponsePurchaseReceiptDTO; created: false; auditLogged: false }
  | { data: ResponsePurchaseReceiptDTO; created: true; auditLogged: true };

export const createReceipt = async (
  poSlug: string,
  data: CreateReceiptInput,
  actorEmail: string,
  actor: RequestUser,
): Promise<ResponsePurchaseReceiptDTO> => {
  const result = await createReceiptWithReplayInfo(poSlug, data, actorEmail, actor);
  return result.data;
};

export const createReceiptWithReplayInfo = async (
  poSlug: string,
  data: CreateReceiptInput,
  actorEmail: string,
  actor: RequestUser,
): Promise<ReceiptPostResult> => {
  const poIdentity = await prisma.purchaseOrder.findUnique({
    where: { slug: poSlug },
    select: { id: true },
  });
  if (!poIdentity) {
    throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
  }

  const poId = poIdentity.id;
  const requestHash = hashReceiptRequest(poSlug, data);
  const receiptDate = new Date(data.receipt_date);
  const receiptPeriod = periodStartUtc(receiptDate);
  assertWithinCorrectionWindow(receiptPeriod);

  return prisma.$transaction(
    (tx) => postReceiptTransaction(
      tx,
      poId,
      poSlug,
      requestHash,
      receiptDate,
      receiptPeriod,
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

  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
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
    throw new ConflictError(
      "Versi PO sudah berubah; muat ulang data",
      "PURCHASE_PO_STALE_VERSION",
    );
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
      AND rm_id IN (${Prisma.join(sortedRmIds)})
      AND period_month >= ${reversalPeriod}
    ORDER BY rm_id, period_month
    FOR UPDATE
  `;

  const [priorStock] = await tx.$queryRaw<Array<{ qty: Prisma.Decimal }>>`
    SELECT qty FROM rm_stocks
    WHERE location_id = ${warehouse.id}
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
    throw new ValidationError("Reversal tidak dapat dibalik kembali");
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
    throw new ValidationError("Reversal membuat stok RM menjadi negatif");
  }
  if (lockedStocks.some(
    (stock) => stock.period_month > reversalPeriod && stock.qty.lessThan(originalItem.qty),
  )) {
    throw new ValidationError("Reversal membuat stok RM periode berikutnya menjadi negatif");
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
      period_month: reversalPeriod,
    } },
    create: {
      rm_id: originalItem.rm_id,
      location_id: warehouse.id,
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
        updated_at = NOW()
    WHERE stock.rm_id = ${originalItem.rm_id}
      AND stock.location_id = ${warehouse.id}
      AND stock.period_month > ${reversalPeriod}
  `;

  const reversalPeriodKey = `${reversalPeriod.getUTCFullYear()}${String(
    reversalPeriod.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
  const reversalSequence = await tx.$queryRaw<Array<{ sequence_value: number }>>`
    INSERT INTO purchase_document_sequences (
      document_type, period_key, next_value, updated_at
    ) VALUES ('RECEIPT', ${reversalPeriodKey}, 2, NOW())
    ON CONFLICT (document_type, period_key)
    DO UPDATE SET next_value = purchase_document_sequences.next_value + 1,
                  updated_at = NOW()
    WHERE purchase_document_sequences.next_value <= 9999
    RETURNING next_value - 1 AS sequence_value
  `;
  if (!reversalSequence[0]) {
    throw new ConflictError(
      "Nomor receipt bulanan sudah habis",
      "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED",
    );
  }
  const reversalNumber = `RCV-${reversalPeriodKey}-${String(
    reversalSequence[0].sequence_value,
  ).padStart(4, "0")}`;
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
    actorEmail,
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

  // NOTE: duplicates postReceiptTransaction's status-derivation fragment above,
  // which itself duplicates po.service.ts#derivePurchaseOrderStatus —
  // see the comment there for why this wasn't deduplicated.
  const statusRows = await tx.$queryRaw<Array<{
    effective_ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
  }>>`
    SELECT
      item.ordered_qty - item.cancelled_qty AS effective_ordered_qty,
      COALESCE(SUM(
        CASE
          WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
          WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
          ELSE 0
        END
      ), 0)::numeric AS net_received_qty,
       COALESCE(SUM(CASE WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.missing_qty WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.missing_qty ELSE 0 END), 0)::numeric AS missing_qty,
      GREATEST(
        item.ordered_qty - item.cancelled_qty - COALESCE(SUM(
          CASE
            WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
            WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
            ELSE 0
          END
         ), 0) - COALESCE(SUM(CASE WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.missing_qty WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.missing_qty ELSE 0 END), 0),
        0
      )::numeric AS open_qty
    FROM purchase_order_items AS item
    LEFT JOIN purchase_receipt_items AS receipt_item
      ON receipt_item.po_item_id = item.id
    WHERE item.po_id = ${lockedPo.id}
    GROUP BY item.id
    ORDER BY item.id
  `;

  const totalNetReceived = statusRows.reduce(
    (sum, row) => sum.plus(row.net_received_qty),
    new Prisma.Decimal(0),
  );
  const everyEffectiveZero = statusRows.every((row) => row.effective_ordered_qty.eq(0));
  const everyOpenZero = statusRows.every((row) => row.open_qty.eq(0));
  const derivedStatus: PurchaseOrderStatus =
    totalNetReceived.eq(0) && everyEffectiveZero
      ? "CANCELLED"
      : everyOpenZero
        ? "RECEIVED"
        : totalNetReceived.gt(0)
          ? "PARTIALLY_RECEIVED"
          : "ORDERED";

  const reversalVersionUpdate = await tx.purchaseOrder.updateMany({
    where: { id: lockedPo.id, version: Number(data.expected_version) },
    data: {
      status: derivedStatus,
      version: { increment: 1 },
      updated_by: actorEmail,
    },
  });
  if (reversalVersionUpdate.count !== 1) {
    throw new ConflictError(
      "Versi PO sudah berubah; muat ulang data",
      "PURCHASE_PO_STALE_VERSION",
    );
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

export const reverseReceipt = async (
  receiptSlug: string,
  data: ReverseReceiptInput,
  actorEmail: string,
  actor: RequestUser,
): Promise<ResponsePurchaseReceiptDTO> => {
  const result = await reverseReceiptWithReplayInfo(receiptSlug, data, actorEmail, actor);
  return result.data;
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
    },
    select: {
      id: true,
      receipt: { select: { po_id: true, warehouse_id: true } },
      po_item: { select: { rm_id: true } },
    },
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
      reversalTarget,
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
