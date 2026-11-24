import prisma from "../../../../config/prisma.js";
import { ACTOR, cleanupProdev, createRm } from "../../../prodev/prodev.fixtures.js";
import { cleanupUnitFixtures, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../../prodev/prodev.seed.js";

// Fixtures of the T15 tests: a Prodev Projection, General and Prodev Work Orders of one RM, and PO lines with allocations.
export const SUPPLIER_PREFIX = "prdv-t15-";
export { ACTOR, LAUNCH };

export async function cleanupPurchaseProdev(): Promise<void> {
  await cleanupUnitFixtures();
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: "prdv-" } } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SUPPLIER_PREFIX } } });
  await cleanupProdev();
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

/** An RM whose preferred supplier is `supplierId`, so the RM shows in the candidates of that category. */
export async function createCandidateRm(suffix: string, supplierId: number) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  const rm = await createRm(suffix, { barcode: `PRDV-${suffix}` });
  await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: supplier.currency, raw_material_id: rm.id, unit_price: 10, is_preferred: true } });
  return rm;
}

export async function createGeneralWorkOrder(options: { rmId: string; quantity: number; status?: "DRAFT" | "APPROVED"; createdBy?: string; month?: number; year?: number }) {
  const created = await prisma.rMWorkOrder.create({
    data: {
      rm_id: options.rmId,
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

/** An OPEN Projection with one member FG and the given BOM RM. */
export async function createOpenProjection(key: string, rm: { slug: string }) {
  const seeded = await seedProjection(`T15 ${key}`, [{ key: `T15${key}`, bom: [{ rm, quantity: 1 }] }]);
  return { projectionId: seeded.projection.id, name: seeded.projection.group_name, fgName: seeded.members[0]!.name };
}

export async function createProdevWo(options: { rmId: string; projectionId: string; quantity: number; status?: "DRAFT" | "APPROVED"; createdBy?: string; updatedBy?: string; month?: number }) {
  const wo = await createProdevWorkOrder({
    rmId: options.rmId, projectionId: options.projectionId, quantity: options.quantity, status: options.status ?? "APPROVED",
    ...(options.month !== undefined ? { month: options.month } : {}),
  });
  const updated = await prisma.rMWorkOrder.update({
    where: { id: wo.id },
    data: { created_by: options.createdBy ?? "prodev.creator@test.local", updated_by: options.updatedBy ?? options.createdBy ?? "prodev.creator@test.local" },
  });
  await submitUnitsOf([updated.id]);
  return updated;
}

/** A DRAFT PO of `supplierId` with one line of `rmId`; each allocation names a Work Order. */
export async function createPoLine(options: {
  key: string;
  supplierId: number;
  currency: "IDR" | "USD";
  rmId: string;
  allocations: Array<{ workOrderId: number; qty: number; cancelledQty?: number }>;
}) {
  const total = options.allocations.reduce((sum, allocation) => sum + allocation.qty, 0);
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
  const item = await prisma.purchaseOrderItem.create({
    data: {
      slug: `${SUPPLIER_PREFIX}line-${options.key}`,
      po_id: po.id,
      rm_id: options.rmId,
      rm_name_snapshot: `T15 ${options.key}`,
      ordered_qty: total,
      unit_price: 10,
    },
  });
  await prisma.pOWorkOrderAllocation.createMany({
    data: options.allocations.map((allocation) => ({
      work_order_id: allocation.workOrderId,
      po_item_id: item.id,
      allocated_qty: allocation.qty,
      cancelled_qty: allocation.cancelledQty ?? 0,
      created_by: ACTOR,
    })),
  });
  return { po, item };
}
