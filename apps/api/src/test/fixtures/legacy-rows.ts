import type { Prisma, PrismaClient } from "@prisma/client";
import prisma from "../../config/prisma.js";

/**
 * The only test file (besides the migration tests) that names a frozen legacy delegate (item S12b, BR14).
 * It seeds and cleans legacy rows. It holds no assertion and no business logic.
 *
 * Remove with the old-row filters in S12d; FK guards stay until the frozen tables are dropped.
 * Every test that uses it names the rule it guards at the use site:
 *  - OLD-ROW: an old row (`rm_id` / `fg_id`, no `item_id`) stays hidden or refused until S12d.
 *  - FK-GUARD: a Restrict FK from a frozen table blocks a delete (supplier purge, channel delete).
 */
type Client = PrismaClient | Prisma.TransactionClient;

export const legacyRm = prisma.rawMaterial;
export const legacyFg = prisma.finishGood;
export const legacyFgCategory = prisma.finishGoodCategory;
export const legacyRmCategory = prisma.rawMatCategories;
export const legacySupplierMaterial = prisma.supplierMaterial;
export const legacyFgIssuance = prisma.fGIssuance;
export const legacyRmIssuance = prisma.rMIssuance;
export const legacyRmStock = prisma.rMStock;
export const legacyStockMovement = prisma.stockMovement;

const LEGACY_WO_PREFIX = "legacy-wo-";

/**
 * An old Work Order: a legacy RM and an `rm_id` row without an item key. The row stays in production until S12d.
 * `tag` must be unique in the test; `cleanupLegacyWorkOrders` removes every row of this helper.
 */
export async function seedLegacyWorkOrder(input: {
  tag: string;
  quantity: number;
  month: number;
  year: number;
  status?: "DRAFT" | "APPROVED";
  source?: "GENERAL" | "DISCONTINUE" | "PRODEV";
  projectionId?: string;
  actor?: string;
  /** Links the old RM to this supplier as the preferred one (the old category fallback read it). */
  supplierId?: number;
}) {
  const id = `${LEGACY_WO_PREFIX}${input.tag}`;
  const rm = await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id.toUpperCase(), name: `Legacy RM ${input.tag}`, is_others: false } });
  if (input.supplierId !== undefined) {
    await prisma.supplierMaterial.create({ data: { supplier_id: input.supplierId, raw_material_id: rm.id, currency: "IDR", unit_price: 1, is_preferred: true } });
  }
  const workOrder = await prisma.rMWorkOrder.create({
    data: {
      rm_id: rm.id,
      source: input.source ?? "GENERAL",
      prodev_projection_id: input.projectionId ?? null,
      month: input.month,
      year: input.year,
      quantity: input.quantity,
      status: input.status ?? "DRAFT",
      created_by: input.actor ?? "legacy-rows@test.local",
      updated_by: input.actor ?? "legacy-rows@test.local",
    },
  });
  return { rm, workOrder };
}

export async function cleanupLegacyWorkOrders(): Promise<void> {
  const rmIds = (await prisma.rawMaterial.findMany({ where: { id: { startsWith: LEGACY_WO_PREFIX } }, select: { id: true } })).map((row) => row.id);
  if (rmIds.length === 0) return;
  const owned = { work_order: { rm_id: { in: rmIds } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: owned });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: rmIds } } });
  await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
}

/** The same delegates on a transaction client: a cleanup inside `$transaction` must not use the module client. */
export const legacyOn = (client: Client) => ({
  rm: client.rawMaterial,
  rmStock: client.rMStock,
  movements: client.stockMovement,
  supplierLinks: client.supplierMaterial,
});
