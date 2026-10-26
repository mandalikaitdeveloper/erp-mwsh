import { Prisma } from "@prisma/client";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import type { RequestUser } from "../../../types/index.js";

export const RECEIPT_PREFIX = "PRCV-TST-";
const FIXTURE_ACTOR = "purchase-receipt-fixture@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: FIXTURE_ACTOR, is_system: true };
const receiptService = {
  createReceipt: (slug: string, data: Parameters<typeof receiptServiceModule.createReceipt>[1], email: string) => receiptServiceModule.createReceipt(slug, data, email, SYSTEM_ACTOR),
};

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
  await prisma.stockMovement.deleteMany({
    where: { id: { in: movementIds } },
  });
  await prisma.rMStock.deleteMany({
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
  await prisma.supplierMaterial.deleteMany({
    where: { raw_material: { barcode: { startsWith: RECEIPT_PREFIX } } },
  });
  await prisma.rawMaterial.deleteMany({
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
    const rm = await prisma.rawMaterial.create({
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

  await prisma.supplierMaterial.createMany({
    data: rms.map((rm) => ({
      supplier_id: supplier.id,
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
      po_number: `PO-${periodKey}-${tag.slice(0, 4).toUpperCase()}`,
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
      po_number: `PO-${periodKey}-${tag.slice(0, 4).toUpperCase()}`,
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
    rm_ids: [po.items[0]!.rm_id],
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

export const seedReceivedPo = async (): Promise<ReceivedPoFixture> => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [4] });
  const response = await receiptService.createReceipt(po.po_slug, {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: po.warehouse_slug,
    receipt_date: new Date(),
    items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  }, FIXTURE_ACTOR);
  const item = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: response.slug } },
  });
  return {
    po_id: po.po_id,
    po_version: response.po_version,
    receipt_slug: response.slug,
    receipt_item_id: item.id,
    receipt_item_slug: item.slug,
    received_qty: Number(item.qty),
    original_movement_id: item.stock_movement_id!,
    rm_id: po.rm_ids[0]!,
    warehouse_id: po.warehouse_id,
  };
};

export const seedBackdatedReceivedPoWithLaterSnapshots = async (): Promise<ReceivedPoFixture> => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const target = periodMonthsBack(2);
  await prisma.rMStock.createMany({ data: [
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: target, qty: 10, qty_before: 0, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: periodMonthsBack(1), qty: 15, qty_before: 10, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: currentTestPeriod(), qty: 12, qty_before: 15, updated_by: FIXTURE_ACTOR },
  ] });
  const response = await receiptService.createReceipt(po.po_slug, {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: po.warehouse_slug,
    receipt_date: target,
    items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  }, FIXTURE_ACTOR);
  const item = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: response.slug } },
  });
  return {
    po_id: po.po_id,
    po_version: response.po_version,
    receipt_slug: response.slug,
    receipt_item_id: item.id,
    receipt_item_slug: item.slug,
    original_movement_id: item.stock_movement_id!,
    received_qty: Number(item.qty),
    rm_id: po.rm_ids[0]!,
    warehouse_id: po.warehouse_id,
  };
};
