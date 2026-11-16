import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";

// Fixtures of the forecast/discontinue tests. Every row carries the FDISC prefix, so cleanup stays scoped.
export const PREFIX = "FDISC";
export const ACTOR = "fdisc.test@test.local";
export const PERIOD = { month: 3, year: 2032 };
const SLUG = PREFIX.toLowerCase();
const DELETE_CHUNK = 5_000;
// Rates sort after every real snapshot, so they are "the latest valid snapshot" in a test.
const RATE_FETCHED_FROM = new Date("2095-01-01T00:00:00.000Z");

// Item master (plan T14): an FG and an RM are items with a role row (IM2). Both kinds share one SKU space
// (IM1), so the SKU of an RM carries `-RM-` and cannot collide with the SKU of an FG of the same key.
export async function cleanupDiscontinue(): Promise<void> {
  // Some tests give an RM a plain SKU (`FO-ALK`), so the slug prefix finds the items as well.
  const itemWhere = { OR: [{ sku: { startsWith: `${PREFIX}-` } }, { slug: { startsWith: `${SLUG}-` } }] };
  const rmWhere = { rm: { item: { slug: { startsWith: `${SLUG}-` } } } };
  await prisma.discontinueAnchor.deleteMany({ where: { fg: { item: itemWhere } } });
  await prisma.discontinueWorkOrderBatch.deleteMany({ where: { created_by: { startsWith: "fdisc." } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: rmWhere } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: `${SLUG}-` } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: rmWhere });
  await prisma.rMWorkOrder.deleteMany({ where: rmWhere });
  await prisma.rMForecast.deleteMany({ where: rmWhere });
  await prisma.rmPlanningNoteRevision.deleteMany({ where: rmWhere });
  await prisma.rmPlanningNote.deleteMany({ where: rmWhere });
  await prisma.fGRecipe.deleteMany({ where: { fg: { item: itemWhere } } });
  await prisma.supplierMaterial.deleteMany({ where: { supplier: { slug: { startsWith: `${SLUG}-` } } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
  // deleteItems also removes the item_stocks and supplier_materials rows of these items and the registry rows.
  // The over-cap report test seeds 50k RM: chunk the ids so one statement stays under the bind-parameter limit.
  const ids = (await prisma.item.findMany({ where: itemWhere, select: { id: true } })).map((item) => item.id);
  for (let start = 0; start < ids.length; start += DELETE_CHUNK) await deleteItems({ id: { in: ids.slice(start, start + DELETE_CHUNK) } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG}-unit` } });
  await prisma.exchangeRateHistory.deleteMany({ where: { fetched_at: { gte: RATE_FETCHED_FROM } } });
  await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "fdisc." } } });
}

/** An RM item. `barcode` is the SKU under its old test name (the wire name stays `rm_code`, IM1). */
export async function createRm(
  key: string,
  options: { barcode?: string; is_others?: boolean; deleted?: boolean; roleRemoved?: boolean; status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE" } = {},
) {
  const unit = await prisma.unit.upsert({ where: { slug: `${SLUG}-unit` }, create: { slug: `${SLUG}-unit`, name: "KG" }, update: {} });
  const item = await seedItem({
    sku: options.barcode ?? `${PREFIX}-RM-${key}`,
    slug: `${SLUG}-rm-${key}`.toLowerCase(),
    name: `${PREFIX} RM ${key}`,
    roles: ["RM"],
    status: options.status,
    unit_id: unit.id,
    is_others: options.is_others,
    deleted_at: options.deleted ? new Date() : null,
  });
  if (options.roleRemoved) await prisma.rawMaterialDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });
  return { ...item, barcode: item.sku };
}

/** An FG item (default status DISCONTINUE). `code` is the SKU under its old test name. */
export async function createFg(
  key: string,
  options: { status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE"; size?: number; deleted?: boolean; name?: string; roleRemoved?: boolean } = {},
) {
  const size = options.size === undefined
    ? null
    : await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
  const item = await seedItem({
    sku: `${PREFIX}-${key}`,
    slug: `${SLUG}-fg-${key}`.toLowerCase(),
    name: options.name ?? `${PREFIX} FG ${key}`,
    roles: ["FG"],
    status: options.status ?? "DISCONTINUE",
    forecastParam: false,
    deleted_at: options.deleted ? new Date() : null,
  });
  await prisma.finishGoodDetail.update({
    where: { item_id: item.id },
    data: { ...(size ? { size_id: size.id } : {}), ...(options.roleRemoved ? { removed_at: new Date() } : {}) },
  });
  return { ...item, code: item.sku };
}

export async function setRecipe(fgId: string, items: Array<{ rm_id: string; quantity: number | string; use_size_calc?: boolean }>) {
  await prisma.fGRecipe.create({
    data: {
      fg_id: fgId,
      updated_by: ACTOR,
      items: { create: items.map((item) => ({ rm_id: item.rm_id, quantity: item.quantity, use_size_calc: item.use_size_calc ?? false })) },
    },
  });
}

/** An anchor group whose ANCHOR item is `anchorRmId`; members are not needed for BR2. */
export async function createAnchorGroup(key: string, anchorRmId: string, stockPerAnchorUnit: number | string) {
  return prisma.rmAnchorGroup.create({
    data: {
      name: `${PREFIX} ${key}`,
      anchor_unit_label: "lembar",
      units_per_pack: 100,
      stock_per_anchor_unit: stockPerAnchorUnit,
      items: { create: [{ rm_id: anchorRmId, role: "ANCHOR" }] },
    },
  });
}

/** Operational GOOD stock of the month on a non-QC location (`loadOperationalRmStock`). */
export async function setStock(rmId: string, qty: number, period = PERIOD) {
  await prisma.itemStock.create({
    data: { item_id: rmId, location_id: `${SLUG}-loc`, period_month: new Date(Date.UTC(period.year, period.month - 1, 1)), qty, updated_by: ACTOR },
  });
}

export async function createSupplier(key: string, currency: "IDR" | "USD" = "IDR") {
  return prisma.supplier.create({
    data: { code: `FD${key}`.slice(0, 15), slug: `${SLUG}-sup-${key}`.toLowerCase(), name: `${PREFIX} ${key}`, currency, source: currency === "IDR" ? "LOCAL" : "IMPORT" },
  });
}

export async function setPreferredPrice(rmId: string, supplierId: number, unitPrice: number | string) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: supplier.currency, raw_material_id: rmId, unit_price: unitPrice, is_preferred: true } });
}

export async function createRate(usd: number, offsetDays = 0) {
  return prisma.exchangeRateHistory.create({
    data: {
      usd_sell: usd, cny_sell: 2000, eur_sell: 17000, jpy_sell: 100,
      fetched_at: new Date(RATE_FETCHED_FROM.getTime() + offsetDays * 86_400_000),
    },
  });
}

/** An ORDERED PO line of `qty` with no receipt: all of it is Open PO. */
export async function createOpenPo(key: string, rmId: string, supplierId: number, qty: number) {
  return prisma.purchaseOrder.create({
    data: {
      slug: `${SLUG}-po-${key}`.toLowerCase(),
      po_number: `${PREFIX}-PO-${key}`,
      supplier_id: supplierId,
      source: "MANUAL",
      status: "ORDERED",
      currency: "IDR",
      exchange_rate: new Prisma.Decimal(1),
      po_date: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 2)),
      total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: ACTOR, updated_by: ACTOR,
      items: { create: [{ slug: `${SLUG}-poi-${key}`.toLowerCase(), rm_id: rmId, rm_name_snapshot: key, ordered_qty: qty, unit_price: 1 }] },
    },
    include: { items: true },
  });
}

export async function setAnchor(fgId: string, anchorRmId: string, quantity: number | string, period = PERIOD) {
  return prisma.discontinueAnchor.create({
    data: { fg_id: fgId, anchor_rm_id: anchorRmId, quantity, ...period, created_by: ACTOR, updated_by: ACTOR },
  });
}

/**
 * Wraps a database client and counts every method call: the Prisma call count, not the SQL statement count.
 * An equal Prisma call count for small and large inputs shows batched reads (T09). The D09 check of the list
 * and detail reads (no query inside a loop) was done by reading the code of `listFg`, `getLoss`, and `loadMaterialRows`.
 */
export const createPrismaCallCounter = <T extends object>(database: T): { db: T; prismaCallCount: () => number } => {
  let calls = 0;
  const wrap = <U extends object>(target: U): U =>
    new Proxy(target, {
      get(current, property, receiver): unknown {
        const value: unknown = Reflect.get(current, property, receiver);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            calls += 1;
            return Reflect.apply(value, current, args);
          };
        }
        return typeof value === "object" && value !== null ? wrap(value) : value;
      },
    });
  return { db: wrap(database), prismaCallCount: () => calls };
};

/** Number of sessions of this database that wait on a lock (held-lock race tests). */
export async function lockWaiters(): Promise<number> {
  const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
    SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return row?.waiting ?? 0;
}

export async function waitUntil(done: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    if (await done()) return;
    await Bun.sleep(20);
  }
  throw new Error("race setup timed out");
}
