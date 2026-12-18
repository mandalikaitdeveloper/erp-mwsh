import { Prisma } from "@prisma/client";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { legacyOn, legacyRm, legacyRmStock, legacyStockMovement, legacySupplierMaterial } from "../../fixtures/legacy-rows.js";
import { nextPurchaseReceiptNumber } from "../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { hashRequest } from "../../../lib/idempotency.js";

export const RECEIPT_PREFIX = "PRCV-TST-";
const FIXTURE_ACTOR = "purchase-receipt-fixture@test.local";

export const currentTestPeriod = (): Date => new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);

export const periodMonthsBack = (months: number): Date => {
  const current = currentTestPeriod();
  return new Date(Date.UTC(
    current.getUTCFullYear(),
    current.getUTCMonth() - months,
    1,
  ));
};

export const cleanupReceiptFixtures = async (): Promise<void> => {
  const poPrefix = RECEIPT_PREFIX.toLowerCase();
  const receipts = await prisma.purchaseReceipt.findMany({
    where: { po: { slug: { startsWith: poPrefix } } },
    select: { id: true },
  });
  const receiptIds = receipts.map(({ id }) => id);

  const receiptItems = receiptIds.length === 0
    ? []
    : await prisma.purchaseReceiptItem.findMany({
        where: { receipt_id: { in: receiptIds } },
        select: { stock_movement_id: true },
      });
  const movementIds = receiptItems.flatMap(({ stock_movement_id }) =>
    stock_movement_id === null ? [] : [stock_movement_id]
  );

  const warehouses = await prisma.warehouse.findMany({
    where: { slug: { startsWith: poPrefix } },
    select: { id: true },
  });
  const warehouseIds = warehouses.map(({ id }) => id);

  await prisma.purchaseReceiptItem.deleteMany({
    where: { receipt_id: { in: receiptIds } },
  });
  await prisma.purchaseReceipt.deleteMany({
    where: { id: { in: receiptIds } },
  });
  await legacyStockMovement.deleteMany({
    where: { id: { in: movementIds } },
  });
  await legacyRmStock.deleteMany({
    where: { location_id: { in: warehouseIds } },
  });
  await prisma.purchaseOrderChange.deleteMany({
    where: { po: { slug: { startsWith: poPrefix } } },
  });
  await prisma.pOWorkOrderAllocation.deleteMany({
    where: { po_item: { po: { slug: { startsWith: poPrefix } } } },
  });
  await prisma.purchaseOrderItem.deleteMany({
    where: { po: { slug: { startsWith: poPrefix } } },
  });
  await prisma.purchaseOrder.deleteMany({
    where: { slug: { startsWith: poPrefix } },
  });
  await legacySupplierMaterial.deleteMany({
    where: { raw_material: { barcode: { startsWith: RECEIPT_PREFIX } } },
  });
  await legacyRm.deleteMany({
    where: { barcode: { startsWith: RECEIPT_PREFIX } },
  });
  await prisma.supplier.deleteMany({
    where: { code: { startsWith: "PRCV" } },
  });
  await prisma.warehouse.deleteMany({
    where: { slug: { startsWith: poPrefix } },
  });
  await prisma.purchaseDocumentSequence.deleteMany({
    where: { period_key: { startsWith: currentTestPeriod().getUTCFullYear().toString() } },
  });
  await prisma.loggingActivity.deleteMany({
    where: { email: { in: [FIXTURE_ACTOR, "receipt-route@test.local"] } },
  });
};

export type OrderedPoFixture = {
  po_id: string;
  po_slug: string;
  po_number: string;
  po_item_ids: string[];
  po_item_slugs: string[];
  rm_ids: string[];
  rm_slugs: string[];
  warehouse_id: string;
  warehouse_slug: string;
  version: number;
};

export const seedOrderedPo = async (input: {
  version: number;
  ordered_quantities: number[];
}): Promise<OrderedPoFixture> => {
  const tag = crypto.randomUUID().slice(0, 8);
  const supplier = await prisma.supplier.create({
    data: {
      code: `PRCV-${tag.toUpperCase()}`.slice(0, 15),
      slug: `${RECEIPT_PREFIX}${tag}`.toLowerCase(),
      name: `Purchase Receipt Supplier ${tag}`,
      currency: "IDR",
      updated_by: FIXTURE_ACTOR,
    },
  });
  const warehouse = await prisma.warehouse.create({
    data: {
      slug: `${RECEIPT_PREFIX}WH-${tag}`.toLowerCase(),
      name: `Purchase Receipt Warehouse ${tag}`,
      type: ["RAW_MATERIAL"],
      updated_by: FIXTURE_ACTOR,
    },
  });

  // Create RMs sequentially (not Promise.all): every create nests a connectOrCreate
  // for the shared `kg` unit and test category, so two parallel creates would race
  // those upserts and intermittently throw "Unique constraint failed on `slug`"
  // (deterministic once resetDatabase clears `unit`/categories each run).
  const rms: Array<{ id: string; barcode: string | null; slug: string; name: string }> = [];
  for (const [index] of input.ordered_quantities.entries()) {
    const rm = await legacyRm.create({
      data: {
        barcode: `${RECEIPT_PREFIX}${tag}-${index + 1}`,
        slug: `${RECEIPT_PREFIX}${tag}-${index + 1}`.toLowerCase(),
        name: `Purchase Receipt RM ${tag}-${index + 1}`,
        raw_mat_category: {
          connectOrCreate: {
            where: { slug: "purchase-receipt-test-category" },
            create: {
              slug: "purchase-receipt-test-category",
              name: "Purchase Receipt Test Category",
            },
          },
        },
        unit: {
          connectOrCreate: {
            where: { slug: "kg" },
            create: { slug: "kg", name: "KG" },
          },
        },
      },
    });
    rms.push(rm);
  }

  await legacySupplierMaterial.createMany({
    data: rms.map((rm) => ({
      supplier_id: supplier.id,
      currency: supplier.currency,
      raw_material_id: rm.id,
      unit_price: new Prisma.Decimal(1000),
      is_preferred: true,
    })),
  });

  const periodKey = `${currentTestPeriod().getUTCFullYear()}${String(
    currentTestPeriod().getUTCMonth() + 1,
  ).padStart(2, "0")}`;
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${RECEIPT_PREFIX}PO-${tag}`.toLowerCase(),
      po_number: `PO-${periodKey}-${tag.toUpperCase()}`,
      supplier_id: supplier.id,
      destination_warehouse_id: warehouse.id,
      source: "MANUAL",
      status: "ORDERED",
      currency: "IDR",
      exchange_rate: new Prisma.Decimal(1),
      version: input.version,
      po_date: currentTestPeriod(),
      total_amount: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      total_amount_idr: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      supplier_payable_amount: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      supplier_payable_amount_idr: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      created_by: FIXTURE_ACTOR,
      updated_by: FIXTURE_ACTOR,
      ordered_by: FIXTURE_ACTOR,
      ordered_at: new Date(),
      items: {
        create: input.ordered_quantities.map((qty, index) => ({
          slug: `${RECEIPT_PREFIX}ITEM-${tag}-${index + 1}`.toLowerCase(),
          rm_id: rms[index]!.id,
          rm_code_snapshot: rms[index]!.barcode,
          rm_name_snapshot: rms[index]!.name,
          rm_uom_snapshot: "KG",
          ordered_qty: new Prisma.Decimal(qty),
          cancelled_qty: new Prisma.Decimal(0),
          manual_qty: new Prisma.Decimal(qty),
          unit_price: new Prisma.Decimal(1000),
        })),
      },
    },
    include: {
      items: { orderBy: [{ created_at: "asc" }, { slug: "asc" }] },
    },
  });

  return {
    po_id: po.id,
    po_slug: po.slug,
    po_number: po.po_number!,
    po_item_ids: po.items.map(({ id }) => id),
    po_item_slugs: po.items.map(({ slug }) => slug),
    rm_ids: rms.map(({ id }) => id),
    rm_slugs: rms.map(({ slug }) => slug),
    warehouse_id: warehouse.id,
    warehouse_slug: warehouse.slug,
    version: po.version,
  };
};

export const seedSecondPoForSameStock = async (
  base: OrderedPoFixture,
  qty: number,
): Promise<OrderedPoFixture> => {
  const source = await prisma.purchaseOrder.findUniqueOrThrow({
    where: { id: base.po_id },
    include: {
      items: { orderBy: [{ created_at: "asc" }, { slug: "asc" }] },
    },
  });
  const tag = crypto.randomUUID().slice(0, 8);
  const periodKey = `${currentTestPeriod().getUTCFullYear()}${String(
    currentTestPeriod().getUTCMonth() + 1,
  ).padStart(2, "0")}`;
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${RECEIPT_PREFIX}PO-${tag}`.toLowerCase(),
      po_number: `PO-${periodKey}-${tag.toUpperCase()}`,
      supplier_id: source.supplier_id,
      destination_warehouse_id: base.warehouse_id,
      source: "MANUAL",
      status: "ORDERED",
      currency: source.currency,
      exchange_rate: source.exchange_rate,
      version: 1,
      po_date: currentTestPeriod(),
      total_amount: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      total_amount_idr: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      supplier_payable_amount: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      supplier_payable_amount_idr: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      created_by: FIXTURE_ACTOR,
      updated_by: FIXTURE_ACTOR,
      ordered_by: FIXTURE_ACTOR,
      ordered_at: new Date(),
      items: {
        create: [{
          slug: `${RECEIPT_PREFIX}ITEM-${tag}`.toLowerCase(),
          rm_id: source.items[0]!.rm_id,
          rm_code_snapshot: source.items[0]!.rm_code_snapshot,
          rm_name_snapshot: source.items[0]!.rm_name_snapshot,
          rm_uom_snapshot: source.items[0]!.rm_uom_snapshot,
          ordered_qty: new Prisma.Decimal(qty),
          cancelled_qty: new Prisma.Decimal(0),
          manual_qty: new Prisma.Decimal(qty),
          unit_price: source.items[0]!.unit_price,
        }],
      },
    },
    include: { items: true },
  });
  return {
    po_id: po.id,
    po_slug: po.slug,
    po_number: po.po_number!,
    po_item_ids: [po.items[0]!.id],
    po_item_slugs: [po.items[0]!.slug],
    rm_ids: [base.rm_ids[0]!],
    rm_slugs: [base.rm_slugs[0]!],
    warehouse_id: base.warehouse_id,
    warehouse_slug: base.warehouse_slug,
    version: po.version,
  };
};
export type ReceivedPoFixture = {
  po_id: string;
  po_version: number;
  receipt_slug: string;
  receipt_item_id: string;
  receipt_item_slug: string;
  received_qty: number;
  original_movement_id: number;
  rm_id: string;
  warehouse_id: string;
};

export type LegacyReceiptLine = { item_index: number; qty: number; missing_qty?: number };

/**
 * The request hash that the deleted writer stored. An exact retry of a receipt from before the cutover
 * still replays against it (`createReceiptWithReplayInfo`), so this copy pins the canonical form:
 * a change there breaks the replay of every stored receipt.
 */
export const legacyReceiptRequestHash = (poSlug: string, body: {
  expected_version: number;
  receipt_date: Date | string;
  notes?: string | null;
  items: Array<{ po_item_slug: string; qty: number; missing_qty?: number; over_receipt_reason?: string | null }>;
}): string => hashRequest({
  action: "RECEIPT",
  po_slug: poSlug,
  expected_version: Number(body.expected_version),
  receipt_date: new Date(body.receipt_date).toISOString(),
  notes: body.notes?.trim() || null,
  items: [...body.items]
    .map((item) => ({
      po_item_slug: item.po_item_slug,
      qty: new Prisma.Decimal(item.qty).toFixed(2),
      missing_qty: new Prisma.Decimal(item.missing_qty ?? 0).toFixed(2),
      over_receipt_reason: item.over_receipt_reason?.trim() || null,
    }))
    .sort((left, right) => left.po_item_slug.localeCompare(right.po_item_slug)),
});

export type LegacyReceiptFixture = {
  receipt_id: string;
  receipt_slug: string;
  po_version: number;
  items: Array<{ id: string; slug: string; qty: number; missing_qty: number; stock_movement_id: number | null }>;
};

/**
 * Seeds a direct receipt from before the QC cutover (#179: the legacy writer is deleted, so the rows are
 * written here). It posts what that writer posted: a RECEIPT row, one GOOD IN movement per received line,
 * the GOOD balance of the receipt month carried into every later month, the derived PO status, and the
 * PO version +1. Missing-only lines get no movement.
 */
export const seedLegacyReceipt = async (
  po: Pick<OrderedPoFixture, "po_id" | "po_item_ids" | "rm_ids" | "warehouse_id">,
  lines: LegacyReceiptLine[],
  options: { receipt_date?: Date; actor?: string; idempotency_key?: string; request_hash?: string } = {},
): Promise<LegacyReceiptFixture> => {
  const receiptDate = options.receipt_date ?? new Date();
  const period = new Date(Date.UTC(receiptDate.getUTCFullYear(), receiptDate.getUTCMonth(), 1));
  const actor = options.actor ?? FIXTURE_ACTOR;
  return prisma.$transaction(async (tx) => {
    const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
    const poVersion = current.version + 1;
    const receipt = await tx.purchaseReceipt.create({
      data: {
        slug: `receipt-${crypto.randomUUID()}`,
        receipt_number: await nextPurchaseReceiptNumber(tx, period),
        po_id: po.po_id,
        warehouse_id: po.warehouse_id,
        type: "RECEIPT",
        receipt_date: receiptDate,
        idempotency_key: options.idempotency_key ?? crypto.randomUUID(),
        request_hash: options.request_hash ?? "0".repeat(64),
        po_version: poVersion,
        created_by: actor,
      },
    });
    const items: LegacyReceiptFixture["items"] = [];
    for (const line of lines) {
      const rmId = po.rm_ids[line.item_index]!;
      let movementId: number | null = null;
      if (line.qty > 0) {
        const where = { rm_id: rmId, location_id: po.warehouse_id, stock_condition: "GOOD" as const };
        const ledger = legacyOn(tx);
        const exact = await ledger.rmStock.findUnique({ where: { rm_stock_period_unique: { ...where, period_month: period } } });
        const prior = exact ?? await ledger.rmStock.findFirst({ where: { ...where, period_month: { lt: period } }, orderBy: { period_month: "desc" } });
        const before = prior?.qty ?? new Prisma.Decimal(0);
        const after = before.plus(line.qty);
        await ledger.rmStock.upsert({
          where: { rm_stock_period_unique: { ...where, period_month: period } },
          create: { ...where, period_month: period, qty: after, qty_before: before, updated_by: actor },
          update: { qty: after, qty_before: before, updated_by: actor },
        });
        await ledger.rmStock.updateMany({ where: { ...where, period_month: { gt: period } }, data: { qty: { increment: line.qty }, updated_by: actor } });
        const movement = await ledger.movements.create({
          data: {
            entity_type: "RM", entity_id: rmId, location_id: po.warehouse_id, period_month: period, type: "IN",
            stock_condition: "GOOD", qty: line.qty, qty_before: before, qty_after: after,
            reason: `Purchase receipt ${receipt.receipt_number}`, created_by: actor,
          },
        });
        movementId = movement.id;
      }
      const item = await tx.purchaseReceiptItem.create({
        data: {
          slug: `receipt-item-${crypto.randomUUID()}`,
          receipt_id: receipt.id,
          po_id: po.po_id,
          po_item_id: po.po_item_ids[line.item_index]!,
          type: "RECEIPT",
          qty: line.qty,
          missing_qty: line.missing_qty ?? 0,
          stock_movement_id: movementId,
          created_by: actor,
        },
      });
      items.push({ id: item.id, slug: item.slug, qty: line.qty, missing_qty: line.missing_qty ?? 0, stock_movement_id: movementId });
    }
    await tx.purchaseOrder.update({
      where: { id: po.po_id },
      data: { status: await derivePurchaseOrderStatusFromDb(tx, po.po_id), version: poVersion, updated_by: actor },
    });
    return { receipt_id: receipt.id, receipt_slug: receipt.slug, po_version: poVersion, items };
  });
};

const receivedFixture = (po: OrderedPoFixture, receipt: LegacyReceiptFixture): ReceivedPoFixture => ({
  po_id: po.po_id,
  po_version: receipt.po_version,
  receipt_slug: receipt.receipt_slug,
  receipt_item_id: receipt.items[0]!.id,
  receipt_item_slug: receipt.items[0]!.slug,
  received_qty: receipt.items[0]!.qty,
  original_movement_id: receipt.items[0]!.stock_movement_id!,
  rm_id: po.rm_ids[0]!,
  warehouse_id: po.warehouse_id,
});

export const seedReceivedPo = async (): Promise<ReceivedPoFixture> => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [4] });
  return receivedFixture(po, await seedLegacyReceipt(po, [{ item_index: 0, qty: 4 }]));
};

export const seedBackdatedReceivedPoWithLaterSnapshots = async (): Promise<ReceivedPoFixture> => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const target = periodMonthsBack(2);
  await legacyRmStock.createMany({ data: [
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: target, qty: 10, qty_before: 0, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: periodMonthsBack(1), qty: 15, qty_before: 10, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: currentTestPeriod(), qty: 12, qty_before: 15, updated_by: FIXTURE_ACTOR },
  ] });
  return receivedFixture(po, await seedLegacyReceipt(po, [{ item_index: 0, qty: 4 }], { receipt_date: target }));
};
