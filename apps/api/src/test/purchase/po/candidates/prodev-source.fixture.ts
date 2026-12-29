import prisma from "../../../../config/prisma.js";
import { cleanupLegacyWorkOrders } from "../../../fixtures/legacy-rows.js";
import { ACTOR, cleanupProdev, createRmItem } from "../../../prodev/prodev.fixtures.js";
import { cleanupUnitFixtures, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../../prodev/prodev.seed.js";

// Fixtures of the T14 tests (S9a): a Prodev Projection of FG item members, General, Prodev, and Discontinue item Work
// Orders of one RM item, and PO lines with allocations. Every row carries "PRDV" or the supplier prefix, so cleanup is scoped.
export const SUPPLIER_PREFIX = "prdv-t15-";
export { ACTOR, LAUNCH };

export async function cleanupPurchaseProdev(): Promise<void> {
  await cleanupLegacyWorkOrders();
  await cleanupUnitFixtures();
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } } });
  // T20: every draft write stores a history row; it restricts its PO (BR13).
  await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } });
  await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { item: { sku: { contains: "PRDV" } } } });
  await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } });
  await cleanupProdev();
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SUPPLIER_PREFIX } } });
}

export type PurchaseCategory = "LOCAL" | "IMPORT" | "FRAGRANCE";

export async function createSupplier(key: string, category: PurchaseCategory) {
  return prisma.supplier.create({
    data: {
      code: `T15${key}`.slice(0, 15),
      slug: `${SUPPLIER_PREFIX}${key}`,
      name: `T15 ${key}`,
      source: category === "IMPORT" ? "IMPORT" : "LOCAL",
      currency: category === "IMPORT" ? "USD" : "IDR",
      is_fragrance: category === "FRAGRANCE",
    },
  });
}

/** An RM item whose preferred supplier is `supplierId`, so the item shows in the candidates of that category. */
export async function createCandidateItem(suffix: string, supplierId: number) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  const item = await createRmItem(suffix);
  await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplierId, currency: supplier.currency, unit_price: 10, lead_time: 7, is_preferred: true } });
  return item;
}

export async function createGeneralWorkOrder(options: { itemId: string; quantity: number; status?: "DRAFT" | "APPROVED"; createdBy?: string; month?: number; year?: number }) {
  const created = await prisma.rMWorkOrder.create({
    data: {
      item_id: options.itemId,
      item_type: "RM",
      month: options.month ?? LAUNCH.month,
      year: options.year ?? LAUNCH.year,
      quantity: options.quantity,
      status: options.status ?? "APPROVED",
      created_by: options.createdBy ?? ACTOR,
      updated_by: options.createdBy ?? ACTOR,
    },
  });
  // Workflow change: the unit is DIAJUKAN, so the WO is approvable and listed. Each new WO re-signs the unit.
  await submitUnitsOf([created.id]);
  return created;
}

/** A Discontinue item Work Order (S9b BR11); one per item and month. */
export async function createDiscontinueWorkOrder(options: { itemId: string; quantity: number; status?: "DRAFT" | "APPROVED"; createdBy?: string; month?: number; year?: number }) {
  const created = await prisma.rMWorkOrder.create({
    data: {
      item_id: options.itemId,
      item_type: "RM",
      source: "DISCONTINUE",
      month: options.month ?? LAUNCH.month,
      year: options.year ?? LAUNCH.year,
      quantity: options.quantity,
      status: options.status ?? "APPROVED",
      created_by: options.createdBy ?? ACTOR,
      updated_by: options.createdBy ?? ACTOR,
    },
  });
  await submitUnitsOf([created.id]);
  return created;
}

/** An OPEN Projection of item members (one per key) whose BOM holds the RM item. */
export async function createOpenProjection(key: string, item: { id: string }, memberKeys: string[] = [key]) {
  const seeded = await seedProjection(`T15 ${key}`, memberKeys.map((memberKey) => ({ key: `T15${memberKey}`, bom: [{ component: item, quantity: 1 }] })));
  const skus = seeded.members.map((member) => member.sku).sort((left, right) => left.localeCompare(right));
  return { projectionId: seeded.projection.id, name: seeded.projection.group_name, fgName: skus[0]!, skus };
}

export async function createProdevWo(options: { itemId: string; projectionId: string; quantity: number; status?: "DRAFT" | "APPROVED"; createdBy?: string; updatedBy?: string; month?: number; year?: number }) {
  const wo = await createProdevWorkOrder({
    itemId: options.itemId, itemType: "RM", projectionId: options.projectionId, quantity: options.quantity, status: options.status ?? "APPROVED",
    ...(options.month !== undefined ? { month: options.month } : {}),
    ...(options.year !== undefined ? { year: options.year } : {}),
  });
  const updated = await prisma.rMWorkOrder.update({
    where: { id: wo.id },
    data: { created_by: options.createdBy ?? "prodev.creator@test.local", updated_by: options.updatedBy ?? options.createdBy ?? "prodev.creator@test.local" },
  });
  await submitUnitsOf([updated.id]);
  return updated;
}

/** A DRAFT PO of `supplierId` with one item line; each allocation names a Work Order. */
export async function createPoLine(options: {
  key: string;
  supplierId: number;
  currency: "IDR" | "USD";
  itemId: string;
  allocations: Array<{ workOrderId: number; qty: number; cancelledQty?: number }>;
  /** The line quantity. Default: the sum of the allocations. A caller that adds the allocations later sets it (a line with no manual part). */
  orderedQty?: number;
}) {
  const total = options.orderedQty ?? options.allocations.reduce((sum, allocation) => sum + allocation.qty, 0);
  const item = await prisma.item.findUniqueOrThrow({ where: { id: options.itemId }, select: { unit_id: true, type: true } });
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${SUPPLIER_PREFIX}po-${options.key}`,
      supplier_id: options.supplierId,
      source: "FORECAST_WORK_ORDER",
      currency: options.currency,
      exchange_rate: 1,
      po_date: new Date(),
      total_amount: 0,
      total_amount_idr: 0,
      supplier_payable_amount: 0,
      supplier_payable_amount_idr: 0,
      created_by: ACTOR,
      updated_by: ACTOR,
    },
  });
  const line = await prisma.purchaseOrderItem.create({
    data: {
      slug: `${SUPPLIER_PREFIX}line-${options.key}`,
      po_id: po.id,
      item_id: options.itemId,
      item_type: item.type,
      unit_id: item.unit_id,
      item_unit_ratio_n: 1,
      item_unit_ratio_d: 1,
      rm_name_snapshot: `T15 ${options.key}`,
      ordered_qty: total,
      unit_price: 10,
    },
  });
  await prisma.pOWorkOrderAllocation.createMany({
    data: options.allocations.map((allocation) => ({
      work_order_id: allocation.workOrderId,
      po_item_id: line.id,
      allocated_qty: allocation.qty,
      cancelled_qty: allocation.cancelledQty ?? 0,
      created_by: ACTOR,
    })),
  });
  return { po, item: line };
}
