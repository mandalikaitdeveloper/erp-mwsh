import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { MovementEntityType, PrismaClient } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { nextStockDocumentNumber } from "../../lib/stock-document-number.js";
import type { TransferActor } from "../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { resolveActor, serverPeriod, transferIdempotency, writeEvent } from "../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { TRF_PREFIX } from "./transfer.js";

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
export const legacySupplierMaterial = prisma.supplierMaterial;
export const legacyFgIssuance = prisma.fGIssuance;
export const legacyRmStock = prisma.rMStock;
export const legacyStockMovement = prisma.stockMovement;
/** The table name of `legacyStockMovement`, for a statement trace that proves no legacy stock write. */
export const LEGACY_STOCK_MOVEMENTS_TABLE = "stock_movements";
export const legacyRmAnchorGroupItem = prisma.rmAnchorGroupItem;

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

// ---------------------------------------------------------------------------------------------------------------------
// Transaction-client seed and cleanup (N8: seed and cleanup only). A fixture inside `$transaction` must not use the module client.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Seeds what the old direct-receipt writer posted for one RM line (an OLD-ROW fixture for the legacy reversal test):
 * the GOOD balance of `period` carried into every later month, and one IN movement. Returns the movement id.
 */
export async function seedLegacyReceiptLedger(
  client: Client,
  input: { rmId: string; locationId: string; period: Date; qty: number; actor: string; reason: string },
): Promise<number> {
  const where = { rm_id: input.rmId, location_id: input.locationId, stock_condition: "GOOD" as const };
  const exact = await client.rMStock.findUnique({ where: { rm_stock_period_unique: { ...where, period_month: input.period } } });
  const prior = exact ?? await client.rMStock.findFirst({ where: { ...where, period_month: { lt: input.period } }, orderBy: { period_month: "desc" } });
  const before = prior?.qty ?? new Prisma.Decimal(0);
  const after = before.plus(input.qty);
  await client.rMStock.upsert({
    where: { rm_stock_period_unique: { ...where, period_month: input.period } },
    create: { ...where, period_month: input.period, qty: after, qty_before: before, updated_by: input.actor },
    update: { qty: after, qty_before: before, updated_by: input.actor },
  });
  await client.rMStock.updateMany({ where: { ...where, period_month: { gt: input.period } }, data: { qty: { increment: input.qty }, updated_by: input.actor } });
  const movement = await client.stockMovement.create({
    data: {
      entity_type: "RM", entity_id: input.rmId, location_id: input.locationId, period_month: input.period, type: "IN",
      stock_condition: "GOOD", qty: input.qty, qty_before: before, qty_after: after, reason: input.reason, created_by: input.actor,
    },
  });
  return movement.id;
}

/** Cleanup on a transaction client: old RM balances at these Warehouses. */
export async function removeLegacyRmStockAt(client: Client, locationIds: string[]): Promise<void> {
  await client.rMStock.deleteMany({ where: { location_id: { in: locationIds } } });
}

/** Cleanup on a transaction client: old ledger movements by id. */
export async function removeLegacyMovementsById(client: Client, ids: number[]): Promise<void> {
  await client.stockMovement.deleteMany({ where: { id: { in: ids } } });
}

/** Cleanup on a transaction client: old supplier links of these suppliers, then the old RMs. */
export async function removeLegacySupplierRows(client: Client, input: { supplierIds: number[]; rmIds: string[] }): Promise<void> {
  await client.supplierMaterial.deleteMany({ where: { supplier_id: { in: input.supplierIds } } });
  await client.rawMaterial.deleteMany({ where: { id: { in: input.rmIds } } });
}

// ---------------------------------------------------------------------------------------------------------------------
// Seed test (BR16, AC27: the development seed writes nothing into the legacy tables, a rule still in force).
// One total over the tables the old seed wrote; the test asserts it is 0.
// ---------------------------------------------------------------------------------------------------------------------
export async function legacyRowTotal(): Promise<number> {
  const counts = await Promise.all([
    prisma.finishGood.count(), prisma.rawMaterial.count(), prisma.fGRecipe.count(), prisma.supplierMaterial.count(),
    prisma.fGStock.count(), prisma.rMStock.count(), prisma.fGIssuance.count(),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// Forecast, prodev, production, and integration tests: old FG and RM rows (S12b, BR14). A test may use them only when it
// guards an old-row filter (`item_id IS NOT NULL`, kept until S12d) or a Restrict FK from a frozen table.
// ---------------------------------------------------------------------------------------------------------------------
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

/** An old RM row. `barcode` sets the barcode (a test that needs the same SKU as an item); the slug stays prefixed. */
export async function createLegacyRm(key: string, options: { barcode?: string } = {}) {
  return prisma.rawMaterial.create({
    data: { slug: `${SLUG_PREFIX}-rm-${key}`.toLowerCase(), barcode: options.barcode ?? `${LEGACY_PREFIX}-${key}`, name: `${LEGACY_PREFIX} RM ${key}`, is_others: false, updated_by: ACTOR },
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

// ---------------------------------------------------------------------------------------------------------------------
// Warehouse tests (S12b, BR14, Q23): the frozen RM and FG rows, and LEGACY transfer and opname documents (history stays
// readable). Only the tests that guard a rule of the LEGACY history path or a frozen-row guard use them.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One old RM with one old rm_stocks row at a Warehouse, for the Warehouse role guard (S12b: it reads item stock only, so a frozen
 * row must not lock the role). Pair it with `cleanupLegacyRmStock`.
 */
export async function seedLegacyRmStock(locationId: string, barcode: string, slug: string): Promise<void> {
  const rm = await prisma.rawMaterial.create({ data: { barcode, slug, name: `Lama ${barcode}` } });
  await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: locationId, period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 0 } });
}

export async function cleanupLegacyRmStock(barcodePrefix: string): Promise<void> {
  await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: barcodePrefix } } } });
  await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: barcodePrefix } } });
}

/**
 * One old FG with one old fg_stocks row at a Warehouse, for the Warehouse clean guard (a frozen row must not stop the clean).
 * Pair it with `cleanupLegacyFgStock`.
 */
export async function seedLegacyFgStock(locationId: string, code: string, slug: string): Promise<void> {
  const fg = await prisma.finishGood.create({ data: { code, slug, name: `Lama ${code}` } });
  await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: locationId, period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 3 } });
}

export async function cleanupLegacyFgStock(slugPrefix: string): Promise<void> {
  await prisma.fGStock.deleteMany({ where: { fg: { slug: { startsWith: slugPrefix } } } });
  await prisma.finishGood.deleteMany({ where: { slug: { startsWith: slugPrefix } } });
}

/**
 * Old FG rows with the given code and name, for the LEGACY opname list reader (Q23): it joins the frozen FG row to show the
 * code and the name of each LEGACY line. Returns the ids in the order of `rows`. Pair it with `cleanupLegacyFgRows`.
 */
export async function seedLegacyFgRows(rows: ReadonlyArray<{ code: string; name: string }>): Promise<string[]> {
  const ids: string[] = [];
  for (const row of rows) {
    const created = await prisma.finishGood.create({ data: { code: row.code, slug: row.code.toLowerCase(), name: row.name } });
    ids.push(created.id);
  }
  return ids;
}

/** Removes the old FG rows whose code starts with `prefix`. */
export async function cleanupLegacyFgRows(prefix: string): Promise<void> {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
}

/**
 * One old FG and one old RM with fixed code, barcode, and names, for a LEGACY opname history test (Q23). The opname lines
 * hold the ids in `entity_id` without a foreign key. Pair it with `cleanupLegacyOpnameCatalog`.
 */
export async function seedLegacyOpnameCatalog(): Promise<{ fgId: string; rmId: string }> {
  await cleanupLegacyOpnameCatalog();
  const fg = await prisma.finishGood.create({ data: { code: "SOHL-F1", slug: "sohl-f1", name: "Parfum Lama Satu" } });
  const rm = await prisma.rawMaterial.create({ data: { barcode: "SOHL-R1", slug: "sohl-r1", name: "Bahan Lama Satu" } });
  return { fgId: fg.id, rmId: rm.id };
}

export async function cleanupLegacyOpnameCatalog(): Promise<void> {
  await prisma.finishGood.deleteMany({ where: { code: "SOHL-F1" } });
  await prisma.rawMaterial.deleteMany({ where: { barcode: "SOHL-R1" } });
}

export type LegacyCatalog = { rm: { id: string; slug: string }; fg: { id: string; slug: string } };

/** One old RM and one old FG, named by the transfer prefix. Pair it with `cleanupLegacyTransferCatalog`. */
export async function seedLegacyCatalog(tag: string): Promise<LegacyCatalog> {
  const rm = await prisma.rawMaterial.create({ data: { barcode: `TRFT-LRM-${tag}`, slug: `${TRF_PREFIX}lrm-${tag}`, name: `TRF-T RM lama ${tag}`, is_others: false }, select: { id: true, slug: true } });
  const fg = await prisma.finishGood.create({ data: { code: `TRFT-LFG-${tag}`, slug: `${TRF_PREFIX}lfg-${tag}`, name: `TRF-T FG lama ${tag}` }, select: { id: true, slug: true } });
  return { rm, fg };
}

export type LegacyTransferInput = {
  entity_type: MovementEntityType;
  source: { id: string };
  destination: { id: string };
  // `item_id` is the id of the old raw material (RM) or finish good (FG), as the old create stored it.
  lines: Array<{ item_id: string; stock_condition?: "GOOD" | "REJECT"; qty: number }>;
  actor: TransferActor;
  notes?: string;
};

/**
 * Writes a LEGACY draft the way the old create did: header (stock_domain LEGACY, DRAFT, version 1, a TRF document number),
 * lines (rm_id or fg_id, reserved_qty 0), and the CREATE event. The API no longer creates LEGACY documents (BR49).
 * Test code only.
 */
export async function newLegacyTransfer(input: LegacyTransferInput): Promise<{ id: string; slug: string }> {
  return prisma.$transaction(async (tx) => {
    const documentNumber = await nextStockDocumentNumber("TRF", tx, serverPeriod().key);
    const created = await tx.stockTransfer.create({
      data: {
        slug: documentNumber.toLowerCase(), document_number: documentNumber, entity_type: input.entity_type, stock_domain: "LEGACY", status: "DRAFT",
        source_warehouse_id: input.source.id, destination_warehouse_id: input.destination.id,
        notes: input.notes?.trim() || null, created_by_id: input.actor.id, created_by: input.actor.email,
      },
      select: { id: true, slug: true },
    });
    // The line key is (transfer_id, stock_domain), so the lines go in as their own statement.
    await tx.stockTransferItem.createMany({
      data: input.lines.map((line) => ({
        transfer_id: created.id, stock_domain: "LEGACY" as const,
        ...(input.entity_type === "RM" ? { rm_id: line.item_id } : { fg_id: line.item_id }),
        stock_condition: line.stock_condition ?? "GOOD", requested_qty: line.qty,
      })),
    });
    const idempotency = transferIdempotency("CREATE", input.actor, randomUUID(), { legacy_fixture: created.slug });
    await writeEvent(tx, { transfer_id: created.id, action: "CREATE", status_before: null, status_after: "DRAFT", actor: await resolveActor(tx, input.actor), idempotency });
    return created;
  });
}

/** Removes the old RM and FG rows of this prefix and the LEGACY lines that point at them. Run it before `cleanupTransferFixtures`. */
export async function cleanupLegacyTransferCatalog(): Promise<void> {
  const rms = (await prisma.rawMaterial.findMany({ where: { slug: { startsWith: TRF_PREFIX } }, select: { id: true } })).map((row) => row.id);
  const fgs = (await prisma.finishGood.findMany({ where: { slug: { startsWith: TRF_PREFIX } }, select: { id: true } })).map((row) => row.id);
  await prisma.stockTransferItem.deleteMany({ where: { OR: [{ rm_id: { in: rms } }, { fg_id: { in: fgs } }] } });
  await prisma.rawMaterial.deleteMany({ where: { id: { in: rms } } });
  await prisma.finishGood.deleteMany({ where: { id: { in: fgs } } });
}
