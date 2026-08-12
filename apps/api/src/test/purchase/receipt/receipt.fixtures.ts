import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";

export const RECEIPT_PREFIX = "PRCV-TST-";
const FIXTURE_ACTOR = "purchase-receipt-fixture@test.local";

export const currentTestPeriod = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

export const periodMonthsBack = (months: number): Date => {
  const current = currentTestPeriod();
  return new Date(Date.UTC(
    current.getUTCFullYear(),
    current.getUTCMonth() - months,
    1,
  ));
};

export const cleanupReceiptFixtures = async (): Promise<void> => {
  const receipts = await prisma.purchaseReceipt.findMany({
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
    select: { id: true },
  });
  const receiptIds = receipts.map(({ id }) => id);

  const receiptItems = receiptIds.length === 0
    ? []
    : await prisma.purchaseReceiptItem.findMany({
        where: { receipt_id: { in: receiptIds } },
        select: { stock_movement_id: true },
      });

  await prisma.purchaseReceiptItem.deleteMany({
    where: { receipt_id: { in: receiptIds } },
  });
  await prisma.purchaseReceipt.deleteMany({
    where: { id: { in: receiptIds } },
  });
  await prisma.stockMovement.deleteMany({
    where: {
      id: { in: receiptItems.map(({ stock_movement_id }) => stock_movement_id) },
    },
  });
  await prisma.rMStock.deleteMany({
    where: { updated_by: FIXTURE_ACTOR },
  });
  await prisma.purchaseOrderChange.deleteMany({
    where: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } },
  });
  await prisma.pOWorkOrderAllocation.deleteMany({
    where: { po_item: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } },
  });
  await prisma.purchaseOrderItem.deleteMany({
    where: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } },
  });
  await prisma.purchaseOrder.deleteMany({
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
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
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
  });
  await prisma.purchaseDocumentSequence.deleteMany({
    where: { period_key: { startsWith: currentTestPeriod().getUTCFullYear().toString() } },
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

  const rms = await Promise.all(input.ordered_quantities.map((_, index) =>
    prisma.rawMaterial.create({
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
    }),
  ));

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
      source: "MANUAL",
      status: "ORDERED",
      currency: "IDR",
      exchange_rate: new Prisma.Decimal(1),
      version: input.version,
      po_date: currentTestPeriod(),
      total_amount: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      total_amount_idr: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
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
    include: { items: { orderBy: { created_at: "asc" } } },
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
    include: { items: { orderBy: { created_at: "asc" } } },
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
      source: "MANUAL",
      status: "ORDERED",
      currency: source.currency,
      exchange_rate: source.exchange_rate,
      version: 1,
      po_date: currentTestPeriod(),
      total_amount: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      total_amount_idr: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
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