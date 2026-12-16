import { Prisma, type ItemStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";

// Fixtures of the forecast/discontinue tests. Every row carries the FDISC prefix, so cleanup stays scoped.
export const PREFIX = "FDISC";
export const ACTOR = "fdisc.test@test.local";
export const PERIOD = { month: 3, year: 2032 };
const SLUG = PREFIX.toLowerCase();
// Rates sort after every real snapshot, so they are "the latest valid snapshot" in a test.
const RATE_FETCHED_FROM = new Date("2095-01-01T00:00:00.000Z");
/** The one excluded forecast SKU (`EXCLUDED_FORECAST_SKUS`, BR2). */
export const EXCLUDED_SKU = "FO-ALK";
const ITEM_WAREHOUSE_SLUG = `${SLUG}-iwh`;

export async function cleanupDiscontinue(): Promise<void> {
  const rmWhere = { rm: { slug: { startsWith: `${SLUG}-` } } };
  // The excluded SKU `FO-ALK` has no prefix (BR2); a test that creates it leaves nothing behind.
  const itemWhere = { OR: [{ sku: { startsWith: `${PREFIX}-` } }, { sku: EXCLUDED_SKU }] };
  const ofItem = { item: itemWhere };
  // S9b: an anchor restricts its FG item and its anchor item, and a PO line, stock, a supplier row, a note, and a
  // Work Order restrict their item (L290). Every one of them goes before the items.
  await prisma.discontinueAnchor.deleteMany({ where: { OR: [{ fg: { code: { startsWith: `${PREFIX}-` } } }, ofItem, { anchor_item: itemWhere }] } });
  await prisma.discontinueWorkOrderBatch.deleteMany({ where: { created_by: { startsWith: "fdisc." } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { OR: [{ work_order: rmWhere }, { work_order: ofItem }] } });
  await prisma.rMWorkOrderChange.deleteMany({ where: ofItem });
  await prisma.rMWorkOrder.deleteMany({ where: ofItem });
  await prisma.rMForecast.deleteMany({ where: ofItem });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: `${SLUG}-` } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${SLUG}-` } } });
  await prisma.rmPlanningNoteRevision.deleteMany({ where: ofItem });
  await prisma.rmPlanningNote.deleteMany({ where: ofItem });
  await prisma.itemSupplier.deleteMany({ where: ofItem });
  await prisma.itemStockBalance.deleteMany({ where: ofItem });
  await prisma.productionRecipe.deleteMany({ where: ofItem });
  await prisma.item.deleteMany({ where: itemWhere });
  await prisma.warehouse.deleteMany({ where: { slug: ITEM_WAREHOUSE_SLUG } });
  await prisma.unitConversion.deleteMany({ where: { name: { startsWith: `${PREFIX}-CONV` } } });
  await prisma.unit.deleteMany({ where: { slug: { startsWith: `${SLUG}-iu-` } } });
  await prisma.itemCategory.deleteMany({ where: { name: { startsWith: `${PREFIX}-CAT` } } });
  await prisma.unit.deleteMany({ where: { name: { startsWith: `${PREFIX}-UNIT` } } });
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

/** Di QC (BR8): HOLD stock of the month in the one QC_INCOMING warehouse (BR35). */
export async function setQcStock(rmId: string, qty: number, period = PERIOD) {
  const warehouse = await ensureQcWarehouse();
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

// ---------------------------------------------------------------------------------------------------------------
// Item fixtures of S9b (docs/modules/forecast/discontinue-items): FG and component items, a recipe with line units,
// unit conversions, live item stock, item Open PO, preferred item supplier prices, and item anchors.
// Every SKU carries the FDISC prefix (the excluded SKU `FO-ALK` aside), so `cleanupDiscontinue` stays scoped.
// ---------------------------------------------------------------------------------------------------------------

export const itemSku = (key: string): string => `${PREFIX}-${key}`;

/** A unit by name; the slug carries the prefix. */
export async function itemUnit(name: string): Promise<number> {
  const slug = `${SLUG}-iu-${name.toLowerCase()}`;
  const row = await prisma.unit.upsert({ where: { slug }, create: { slug, name: `${PREFIX}-IU-${name}` }, update: {} });
  return row.id;
}

export type ConversionLevelSpec = readonly [parent: string, parentQuantity: number, child: string, childQuantity: number];

/** A unit conversion from level specs (1 parent = child quantity of the child unit). Returns the id and the unit ids by name. */
export async function createItemConversion(name: string, base: string, levels: readonly ConversionLevelSpec[]): Promise<{ conversionId: number; units: Record<string, number> }> {
  const units: Record<string, number> = {};
  for (const unitName of new Set([base, ...levels.flatMap(([parent, , child]) => [parent, child])])) units[unitName] = await itemUnit(unitName);
  const idOf = (unitName: string): number => units[unitName] ?? 0;
  const conversion = await prisma.unitConversion.create({
    data: {
      name: `${PREFIX}-CONV-${name}`,
      base_unit_id: idOf(base),
      levels: { create: levels.map(([parent, parentQuantity, child, childQuantity]) => ({ parent_unit_id: idOf(parent), child_unit_id: idOf(child), parent_quantity: parentQuantity, child_quantity: childQuantity })) },
    },
    select: { id: true },
  });
  return { conversionId: conversion.id, units };
}

async function itemCategoryId(type: "FG" | "RM"): Promise<number> {
  const slug = `${SLUG}-cat-${type.toLowerCase()}`;
  const row = await prisma.itemCategory.upsert({ where: { slug }, create: { slug, name: `${PREFIX}-CAT-${type}` }, update: {} });
  return row.id;
}

export async function createItemRm(
  key: string,
  options: { sku?: string; unit?: string; conversionId?: number; isOthers?: boolean; deleted?: boolean } = {},
) {
  return prisma.item.create({
    data: {
      sku: options.sku ?? itemSku(key),
      type: "RM",
      name: `${PREFIX} RM ${key}`,
      category_id: await itemCategoryId("RM"),
      unit_id: await itemUnit(options.unit ?? "KG"),
      unit_conversion_id: options.conversionId ?? null,
      is_others: options.isOthers ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
    select: { id: true, sku: true, name: true, type: true },
  });
}

/** An FG item; default status DISCONTINUE and size 30 (an FG item always has a size). */
export async function createItemFg(
  key: string,
  options: { status?: ItemStatus; size?: number; deleted?: boolean; name?: string } = {},
) {
  const size = await prisma.finishGoodSize.upsert({ where: { size: options.size ?? 30 }, create: { size: options.size ?? 30 }, update: {} });
  return prisma.item.create({
    data: {
      sku: itemSku(key),
      type: "FG",
      name: options.name ?? `${PREFIX} FG ${key}`,
      category_id: await itemCategoryId("FG"),
      unit_id: await itemUnit("PCS"),
      size_id: size.id,
      gender: "WOMEN",
      status: options.status ?? "DISCONTINUE",
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
    select: { id: true, sku: true, name: true, type: true },
  });
}

/** A recipe with its lines; a line without `unitId` uses the item unit of its component. */
export async function setItemRecipe(fgItemId: string, lines: Array<{ componentId: string; quantity: number | string; unitId?: number; useSizeCalc?: boolean }>) {
  await prisma.productionRecipe.create({
    data: {
      item_id: fgItemId,
      item_type: "FG",
      created_by: ACTOR,
      lines: { create: lines.map((line) => ({ component_item_id: line.componentId, quantity: line.quantity, unit_id: line.unitId ?? null, use_size_calc: line.useSizeCalc ?? false })) },
    },
  });
}

/** Live item stock in the one fixture Warehouse (STANDARD) or the QC Warehouse (QC_INCOMING) (BR6). */
export async function setItemStock(
  item: { id: string; type: "FG" | "RM" },
  qty: number,
  options: { warehouse?: "STANDARD" | "QC_INCOMING"; condition?: "GOOD" | "HOLD" | "REJECT" } = {},
) {
  const warehouseId = options.warehouse === "QC_INCOMING"
    ? (await ensureQcWarehouse()).id
    : (await prisma.warehouse.upsert({
        where: { slug: ITEM_WAREHOUSE_SLUG },
        create: { slug: ITEM_WAREHOUSE_SLUG, name: `${PREFIX} item WH`, type: ["RAW_MATERIAL"], stock_role: "STANDARD" },
        update: {},
        select: { id: true },
      })).id;
  await prisma.itemStockBalance.create({
    data: { item_id: item.id, item_type: item.type, warehouse_id: warehouseId, stock_condition: options.condition ?? "GOOD", qty },
  });
}

/** The preferred supplier price of an item, in the currency of the supplier (BR7). */
export async function setItemPreferredPrice(itemId: string, supplierId: number, unitPrice: number | string) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  await prisma.itemSupplier.create({ data: { item_id: itemId, supplier_id: supplierId, unit_price: unitPrice, currency: supplier.currency, is_preferred: true } });
}

/** An ORDERED item PO line of `qty` in the item unit with no receipt: all of it is Open PO (BR6, ID3). */
export async function createItemOpenPo(key: string, item: { id: string; sku: string; type: "FG" | "RM" }, supplierId: number, qty: number) {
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
      items: {
        create: [{
          slug: `${SLUG}-poi-${key}`.toLowerCase(), item_id: item.id, item_type: item.type, unit_id: await itemUnit("KG"),
          item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: item.sku, rm_name_snapshot: key, ordered_qty: qty, unit_price: 1,
        }],
      },
    },
    include: { items: true },
  });
}

/** An item anchor (`item_id` key) of one FG item and month. */
export async function setItemAnchor(
  fgItem: { id: string },
  anchorItem: { id: string; type: "FG" | "RM" },
  quantity: number | string,
  period: { month: number; year: number } = PERIOD,
) {
  return prisma.discontinueAnchor.create({
    data: { item_id: fgItem.id, item_type: "FG", anchor_item_id: anchorItem.id, anchor_item_type: anchorItem.type, quantity, ...period, created_by: ACTOR, updated_by: ACTOR },
  });
}

/** A Discontinue item Work Order (`item_id`, source DISCONTINUE, `rm_id` NULL) of one month (BR9). */
export async function createItemDiscontinueOrder(
  item: { id: string; type: "FG" | "RM" },
  quantity: number | string,
  options: { status?: "DRAFT" | "APPROVED"; version?: number; period?: { month: number; year: number }; createdBy?: string } = {},
) {
  return prisma.rMWorkOrder.create({
    data: {
      item_id: item.id, item_type: item.type, ...(options.period ?? PERIOD), quantity, source: "DISCONTINUE",
      status: options.status ?? "DRAFT", version: options.version ?? 1, created_by: options.createdBy ?? ACTOR, updated_by: options.createdBy ?? ACTOR,
    },
  });
}

/** An item forecast row of the PERIOD with a status; FINALIZED freezes the Work Order period (BR9). */
export async function setItemForecastStatus(item: { id: string; type: "FG" | "RM" }, status: "DRAFT" | "FINALIZED", period: { month: number; year: number } = PERIOD) {
  const forecastFor = new Date(Date.UTC(period.year, period.month - 1, 1));
  return prisma.rMForecast.create({
    data: { item_id: item.id, item_type: item.type, ...period, base_forecast: 1, final_forecast: 1, forecast_for: forecastFor, generated_in: forecastFor, status, updated_by: ACTOR },
  });
}
