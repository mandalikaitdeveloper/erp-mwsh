import prisma from "../../config/prisma.js";

// S12b (BR14, ARC decision 2026-12-18): the ONE place of the forecast, prodev, production, and integration test folders that
// seeds a legacy row (`finish_goods`, `raw_materials`). A test may use it only when it guards a rule that still applies after
// S12b: an old-row filter (`item_id IS NOT NULL`, kept until S12d) or a Restrict FK from a frozen table. Each caller comments
// the rule it guards. This file seeds and cleans; it asserts nothing.
export const LEGACY_PREFIX = "LGCY";
const SLUG_PREFIX = LEGACY_PREFIX.toLowerCase();
const ACTOR = "legacy-rows.test@test.local";

// A row with a caller code (so a search by the caller prefix still meets it) is found by its id.
const trackedFgIds = new Set<string>();

/** An old FG row. The code and the slug carry the prefix (or the caller `code`), so `cleanupLegacyRows` finds it. */
export async function createLegacyFg(key: string, options: { status?: "ACTIVE" | "DISCONTINUE" | "FAVOURITE" | "NEW_LAUNCHING"; code?: string } = {}) {
  const fg = await prisma.finishGood.create({
    data: {
      code: options.code ?? `${LEGACY_PREFIX}-${key}`, slug: `${SLUG_PREFIX}-fg-${key}`.toLowerCase(), name: `${LEGACY_PREFIX} FG ${key}`,
      status: options.status ?? "ACTIVE", updated_by: ACTOR,
    },
  });
  trackedFgIds.add(fg.id);
  return fg;
}

/** The status of an old FG row, for a test that shows a reader left the row alone. */
export async function legacyFgStatus(fgId: string) {
  return (await prisma.finishGood.findUniqueOrThrow({ where: { id: fgId }, select: { status: true } })).status;
}

/** An old RM row. */
export async function createLegacyRm(key: string) {
  return prisma.rawMaterial.create({
    data: { slug: `${SLUG_PREFIX}-rm-${key}`.toLowerCase(), barcode: `${LEGACY_PREFIX}-${key}`, name: `${LEGACY_PREFIX} RM ${key}`, is_others: false, updated_by: ACTOR },
  });
}

/** An old recipe: one FG with one line per RM (quantity 1). */
export async function createLegacyRecipe(fgId: string, rmIds: string[]) {
  await prisma.fGRecipe.create({
    data: { fg_id: fgId, updated_by: ACTOR, items: { create: rmIds.map((rmId) => ({ rm_id: rmId, quantity: 1 })) } },
  });
}

/**
 * An old ledger movement (`stock_movements`) that used an idempotency key. It guards the id check of the integration stock
 * document (no reuse of a pre-cutover movement id). `entityId` is a plain id; the row needs no FG. Remove it with `removeLegacyStockMovements`.
 */
export async function createLegacyStockMovement(options: { entityId: string; locationId: string; createdBy: string; idempotencyScope: string; idempotencyKey: string }) {
  return prisma.stockMovement.create({
    data: {
      entity_type: "FG", entity_id: options.entityId, location_id: options.locationId, stock_condition: "GOOD", period_month: new Date("2026-11-01T00:00:00.000Z"),
      type: "OUT", qty: 1, qty_before: 1, qty_after: 0, reason: "sale", created_by: options.createdBy, posting_group_id: crypto.randomUUID(),
      idempotency_scope: options.idempotencyScope, idempotency_key: options.idempotencyKey,
    },
  });
}

export async function removeLegacyStockMovements(entityId: string): Promise<void> {
  await prisma.stockMovement.deleteMany({ where: { entity_id: entityId } });
}

/** An old Work Order (`rm_id` set, `item_id` NULL). A Prodev row needs its Projection id. */
export async function createLegacyWorkOrder(
  rmId: string,
  quantity: number,
  options: { month: number; year: number; source?: "GENERAL" | "DISCONTINUE" | "PRODEV"; projectionId?: string; status?: "DRAFT" | "APPROVED" },
) {
  return prisma.rMWorkOrder.create({
    data: {
      rm_id: rmId, month: options.month, year: options.year, quantity, source: options.source ?? "GENERAL",
      status: options.status ?? "DRAFT", prodev_projection_id: options.projectionId ?? null, created_by: ACTOR, updated_by: ACTOR,
    },
  });
}

/** Removes every legacy row of the prefix and the rows of live tables that restrict them. Call it before the cleanup of the items. */
export async function cleanupLegacyRows(): Promise<void> {
  const fgIds = (await prisma.finishGood.findMany({
    where: { OR: [{ code: { startsWith: `${LEGACY_PREFIX}-` } }, { id: { in: [...trackedFgIds] } }] }, select: { id: true },
  })).map((row) => row.id);
  trackedFgIds.clear();
  const rmIds = (await prisma.rawMaterial.findMany({ where: { slug: { startsWith: `${SLUG_PREFIX}-` } }, select: { id: true } })).map((row) => row.id);
  if (fgIds.length === 0 && rmIds.length === 0) return;
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm_id: { in: rmIds } } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rMForecast.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rmPlanningNote.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.fGSafetyStock.deleteMany({ where: { fg_id: { in: fgIds } } });
  await prisma.forecast.deleteMany({ where: { fg_id: { in: fgIds } } });
  await prisma.finishGoodForecastParam.deleteMany({ where: { fg_id: { in: fgIds } } });
  await prisma.prodevProjectionMember.deleteMany({ where: { OR: [{ fg_id: { in: fgIds } }, { reference_fg_id: { in: fgIds } }] } });
  await prisma.discontinueAnchor.deleteMany({ where: { OR: [{ fg_id: { in: fgIds } }, { anchor_rm_id: { in: rmIds } }] } });
  await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ fg_id: { in: fgIds } }, { rm_id: { in: rmIds } }] } });
  await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: fgIds } } });
  await prisma.finishGood.deleteMany({ where: { id: { in: fgIds } } });
  await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
}
