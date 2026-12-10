import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { createItem } from "../../../modules/application/item/item.service.js";

// Fixtures of the forecast/discontinue tests. Every row carries the FDISC prefix, so cleanup stays scoped.
export const PREFIX = "FDISC";
export const ACTOR = "fdisc.test@test.local";
export const PERIOD = { month: 3, year: 2032 };
const SLUG = PREFIX.toLowerCase();
// Rates sort after every real snapshot, so they are "the latest valid snapshot" in a test.
const RATE_FETCHED_FROM = new Date("2095-01-01T00:00:00.000Z");

export async function cleanupDiscontinue(): Promise<void> {
  const rmWhere = { rm: { slug: { startsWith: `${SLUG}-` } } };
  await prisma.discontinueAnchor.deleteMany({ where: { fg: { code: { startsWith: `${PREFIX}-` } } } });
  await prisma.discontinueWorkOrderBatch.deleteMany({ where: { created_by: { startsWith: "fdisc." } } });
  // S3b-1: item Work Orders restrict their item (L290); they go before the item.
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: `${PREFIX}-` } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: `${PREFIX}-` } } } });
  await prisma.item.deleteMany({ where: { sku: { startsWith: `${PREFIX}-` } } });
  await prisma.itemCategory.deleteMany({ where: { name: { startsWith: `${PREFIX}-CAT` } } });
  await prisma.unit.deleteMany({ where: { name: { startsWith: `${PREFIX}-UNIT` } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: rmWhere } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: `${SLUG}-` } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: rmWhere });
  await prisma.rMWorkOrder.deleteMany({ where: rmWhere });
  await prisma.rMForecast.deleteMany({ where: rmWhere });
  await prisma.rmPlanningNoteRevision.deleteMany({ where: rmWhere });
  await prisma.rmPlanningNote.deleteMany({ where: rmWhere });
  await prisma.rMStock.deleteMany({ where: rmWhere });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: `${SLUG}-` } } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: `${PREFIX}-` } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG}-unit` } });
  await prisma.exchangeRateHistory.deleteMany({ where: { fetched_at: { gte: RATE_FETCHED_FROM } } });
  await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "fdisc." } } });
  await prisma.warehouse.deleteMany({ where: { slug: `${SLUG}-qc-wh` } });
}

export async function createRm(key: string, options: { barcode?: string | null; is_others?: boolean; deleted?: boolean } = {}) {
  const unit = await prisma.unit.upsert({ where: { slug: `${SLUG}-unit` }, create: { slug: `${SLUG}-unit`, name: "KG" }, update: {} });
  return prisma.rawMaterial.create({
    data: {
      slug: `${SLUG}-rm-${key}`.toLowerCase(),
      barcode: options.barcode === undefined ? `${PREFIX}-${key}` : options.barcode,
      name: `${PREFIX} RM ${key}`,
      unit_id: unit.id,
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
}

export async function createFg(
  key: string,
  options: { status?: "ACTIVE" | "DISCONTINUE" | "FAVOURITE"; size?: number; deleted?: boolean; name?: string } = {},
) {
  const size = options.size === undefined
    ? null
    : await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
  return prisma.finishGood.create({
    data: {
      code: `${PREFIX}-${key}`,
      slug: `${SLUG}-fg-${key}`.toLowerCase(),
      name: options.name ?? `${PREFIX} FG ${key}`,
      status: options.status ?? "DISCONTINUE",
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
      ...(size ? { size_id: size.id } : {}),
    },
  });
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
  await prisma.rMStock.create({
    data: { rm_id: rmId, location_id: `${SLUG}-loc`, period_month: new Date(Date.UTC(period.year, period.month - 1, 1)), qty, updated_by: ACTOR },
  });
}

/** Di QC (BR8): HOLD stock of the month in a QC_INCOMING warehouse with the FDISC prefix. */
export async function setQcStock(rmId: string, qty: number, period = PERIOD) {
  const warehouse = await prisma.warehouse.upsert({
    where: { slug: `${SLUG}-qc-wh` },
    create: { slug: `${SLUG}-qc-wh`, name: `${PREFIX} QC`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR },
    update: {},
    select: { id: true },
  });
  await prisma.rMStock.create({
    data: { rm_id: rmId, location_id: warehouse.id, stock_condition: "HOLD", period_month: new Date(Date.UTC(period.year, period.month - 1, 1)), qty, updated_by: ACTOR },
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

/**
 * An RM item with a General Work Order in the same table and month (S3b-1, BR21): `rm_id` is NULL, `item_id` is set.
 * A Discontinue, Prodev, or Purchase reader of the old key must not read it. `cleanupDiscontinue` removes it by SKU.
 */
export async function createItemWorkOrder(suffix: string, quantity: number, period: { month: number; year: number } = PERIOD) {
  const item = await createItem(
    { type: "RM", data: { sku: `${PREFIX}-ITEM-${suffix}`, name: `${PREFIX} item ${suffix}`, category: `${PREFIX}-CAT`, unit: `${PREFIX}-UNIT` } },
    ACTOR,
  );
  const order = await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...period, quantity, created_by: ACTOR } });
  return { item, order };
}
