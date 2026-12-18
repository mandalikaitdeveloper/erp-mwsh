import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { fetchProdevSupplyMap, prodevSupplySql } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { ACTOR, cleanupProdev, createGroup, createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createLegacyFg, createLegacyRm, createLegacyWorkOrder } from "../../production/legacy-rows.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S9a BR13 (replaces rm-items BR9, 0 until S9): the General supply of an item = stock + Open PO − the Prodev reservation of
// OPEN Projections + the finished supply of FINISHED Projections, read from item Work Orders (`item_id`). Allocations are in
// the item unit; a PO line quantity is in the line unit, so the line factor converts it (po-qc-items BR8). Old `rm_id`
// Prodev rows never count (BR1, AC1).
const PREFIX = "PRDI-";
const SUPPLIER = "PRDIS1";
const fixture = itemPlanningFixture(PREFIX);
const ANCHOR = { month: LAUNCH.month, year: LAUNCH.year };
const QUERY = QueryForecastRmSchema.parse({ start_month: String(ANCHOR.month), start_year: String(ANCHOR.year), horizon: "1", take: "500" });

async function cleanupAll(): Promise<void> {
  // Allocations restrict their Work Order and PO line; the Work Orders restrict their Projection (L290): this order.
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: SUPPLIER } } } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
  await cleanupProdev();
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { code: SUPPLIER } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { code: SUPPLIER } } });
  await prisma.supplier.deleteMany({ where: { code: SUPPLIER } });
  await fixture.cleanup();
}

beforeEach(async () => {
  await cleanupAll();
  await fixture.pinSetting();
});
afterEach(async () => {
  await cleanupAll();
  await fixture.restoreSetting();
});

let sequence = 0;

/** An item RM `R1` (unit PCS, 1 ROLL = 100 PCS) planned by FG `A`: need 500, stock 300, so the plain recommendation is 200. */
async function seedPlannedItem() {
  const conversion = await fixture.createConversion("SHR", "PCS", [["PCS", 100, "ROLL", 1]]);
  const r1 = await fixture.createRm({ sku: `${PREFIX}R1`, unit: "PCS", conversionId: conversion.conversionId });
  const a = await fixture.createFg({ sku: `${PREFIX}A` });
  await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
  await fixture.setForecast(a.id, ANCHOR.month, ANCHOR.year, { base: 500 });
  await fixture.setStock(r1.id, "RM", 300);
  return { r1, rollUnitId: conversion.units.ROLL! };
}

/** One PO line of `itemId`: `ordered` line units, 1 line unit = `ratio` item units. */
async function createPoLine(itemId: string, line: { unitId: number; ratio: number; ordered: number; status: "DRAFT" | "ORDERED" }) {
  sequence += 1;
  const supplier = await prisma.supplier.upsert({
    where: { code: SUPPLIER }, create: { code: SUPPLIER, name: "PRDI S1", slug: "prdis1", source: "LOCAL" }, update: {},
  });
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `prdi-po-${sequence}`, po_number: line.status === "DRAFT" ? null : `PO-PRDI-${sequence}`, supplier_id: supplier.id, source: "MANUAL",
      status: line.status, currency: "IDR", exchange_rate: 1, po_date: new Date("2031-06-02T00:00:00.000Z"),
      total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
      created_by: ACTOR, updated_by: ACTOR,
    },
  });
  return prisma.purchaseOrderItem.create({
    data: {
      slug: `prdi-po-${sequence}-item`, po_id: po.id, item_id: itemId, item_type: "RM", unit_id: line.unitId,
      item_unit_ratio_n: line.ratio, item_unit_ratio_d: 1, rm_code_snapshot: "PRDI-R1", rm_name_snapshot: "PRDI R1",
      ordered_qty: line.ordered, manual_qty: line.ordered, unit_price: 10,
    },
  });
}

const allocate = (workOrderId: number, poItemId: string, quantity: number) =>
  prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrderId, po_item_id: poItemId, allocated_qty: quantity, created_by: ACTOR } });

const readRow = async () => (await getForecastRm(prisma, QUERY)).items.find((item) => item.sku === `${PREFIX}R1`);

/** An item Prodev Work Order of `itemId` in the anchor month, parented by a new Projection with the given status. */
async function seedProdevWorkOrder(itemId: string, projectionStatus: "OPEN" | "FINISHED", quantity = 100) {
  const component = await createRmItem("supply");
  const { projection } = await seedProjection("PrdI", [{ key: "PRDI1", bom: [{ component, quantity: 1 }] }]);
  if (projectionStatus === "FINISHED") await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
  const order = await createProdevWorkOrder({ itemId, itemType: "RM", projectionId: projection.id, quantity, status: "APPROVED", ...ANCHOR });
  return { projection, order };
}

describe("BR13: the reservation of an OPEN Projection", () => {
  test("AC18: 100 reserved on an ORDERED PO line of 1 ROLL (1 ROLL = 100 PCS) leaves the recommendation as without that PO", async () => {
    const { r1, rollUnitId } = await seedPlannedItem();
    const { order } = await seedProdevWorkOrder(r1.id, "OPEN");
    const without = await readRow();
    const line = await createPoLine(r1.id, { unitId: rollUnitId, ratio: 100, ordered: 1, status: "ORDERED" });
    await allocate(order.id, line.id, 100);

    const row = await readRow();
    const detail = await getForecastRmDetail(prisma, r1.id, ANCHOR.month, ANCHOR.year, 1);

    expect(without?.recommendation_quantity).toBe(200);
    expect(row?.open_po_quantity).toBe(100);
    expect(row?.prodev_reservation).toBe(100);
    expect(row?.recommendation_quantity).toBe(without?.recommendation_quantity);
    expect(row?.available_stock).toBe(without?.available_stock);
    expect(detail).toEqual(row as typeof detail);
  });

  test("a reservation is capped by the PO line quantity in the item unit (no allocation beyond the line counts)", async () => {
    const { r1, rollUnitId } = await seedPlannedItem();
    const { order } = await seedProdevWorkOrder(r1.id, "OPEN");
    const line = await createPoLine(r1.id, { unitId: rollUnitId, ratio: 100, ordered: 1, status: "ORDERED" });
    await allocate(order.id, line.id, 150);

    const row = await readRow();

    expect(row?.prodev_reservation).toBe(100);
  });
});

describe("BR13: the finished supply of a FINISHED Projection", () => {
  test("AC19: 100 while the allocation sits on a DRAFT PO, and 0 once the PO is ORDERED with Open PO 100", async () => {
    const { r1, rollUnitId } = await seedPlannedItem();
    const { order } = await seedProdevWorkOrder(r1.id, "FINISHED");
    const finishedOf = async () => (await fetchProdevSupplyMap(prisma, [r1.id])).get(r1.id)?.finished.reduce((sum, entry) => sum + entry.quantity, 0);

    const unallocated = await finishedOf();
    const line = await createPoLine(r1.id, { unitId: rollUnitId, ratio: 100, ordered: 1, status: "DRAFT" });
    await allocate(order.id, line.id, 100);
    const onDraft = await finishedOf();
    const draftRow = await readRow();
    await prisma.purchaseOrder.update({ where: { id: line.po_id }, data: { status: "ORDERED" } });
    const onOrdered = await finishedOf();
    const orderedRow = await readRow();

    expect(unallocated).toBe(100);
    expect(onDraft).toBe(100);
    expect(draftRow?.open_po_quantity).toBe(0);
    expect(draftRow?.recommendation_quantity).toBe(100);
    expect(onOrdered).toBe(0);
    expect(orderedRow?.open_po_quantity).toBe(100);
    expect(orderedRow?.recommendation_quantity).toBe(100);
    expect(orderedRow?.prodev_reservation).toBeUndefined();
  });
});

describe("BR1: an old Prodev row never counts", () => {
  // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old Projection member (fg_id) and an old rm_id Work Order.
  test("AC1: an old Projection (member with fg_id) and its old RM Work Order give no reservation and no finished supply", async () => {
    const { r1, rollUnitId } = await seedPlannedItem();
    const referenceGroup = await createGroup("PRDV Old Supply Ref");
    const group = await createGroup("PRDV Old Supply");
    const oldReference = await createLegacyFg("OLDSUPREF");
    const old = await createLegacyFg("OLDSUP");
    const projection = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: referenceGroup.id, launch_month: ANCHOR.month, launch_year: ANCHOR.year, horizon: 3,
        status: "FINISHED", created_by: ACTOR, members: { create: [{ fg_id: old.id, reference_fg_id: oldReference.id, fg_created: true }] },
      },
    });
    const oldRm = await createLegacyRm("oldsup");
    const oldOrder = await createLegacyWorkOrder(oldRm.id, 100, { ...ANCHOR, source: "PRODEV", projectionId: projection.id, status: "APPROVED" });
    const line = await createPoLine(r1.id, { unitId: rollUnitId, ratio: 100, ordered: 1, status: "ORDERED" });
    await allocate(oldOrder.id, line.id, 100);

    const row = await readRow();
    const map = await fetchProdevSupplyMap(prisma, [r1.id]);

    expect(map.size).toBe(0);
    expect(row?.prodev_reservation).toBeUndefined();
    expect(row?.recommendation_quantity).toBe(100);
    expect(row?.open_po_quantity).toBe(100);
  });
});

describe("D09: one batched read per page", () => {
  const counting = () => {
    const state = { calls: 0 };
    const proxy = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop === "$queryRaw") return (...args: Parameters<typeof prisma.$queryRaw>) => { state.calls += 1; return Reflect.get(target, prop, receiver).apply(target, args); };
        return Reflect.get(target, prop, receiver);
      },
    }) as typeof prisma;
    return { state, proxy };
  };

  test("fetchProdevSupplyMap runs one statement for any number of items and none for no item", async () => {
    const items = [await createRmItem("b1"), await createRmItem("b2"), await createRmItem("b3")];
    const { state, proxy } = counting();

    const map = await fetchProdevSupplyMap(proxy, items.map((item) => item.id));

    expect(state.calls).toBe(1);
    expect(map.size).toBe(0);
    expect((await fetchProdevSupplyMap(proxy, [])).size).toBe(0);
    expect(state.calls).toBe(1);
  });

  test("an item list page with 1 item and with 3 items runs the same number of raw statements", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
    const r3 = await fixture.createRm({ sku: `${PREFIX}R3` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }, { componentId: r3.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 10 });
    const count = async (search: string) => {
      const { state, proxy } = counting();
      const page = await getForecastRm(proxy, QueryForecastRmSchema.parse({ search, start_month: "1", start_year: "2027", horizon: "1", take: "500" }));
      return { calls: state.calls, rows: page.items.length };
    };

    const one = await count(`${PREFIX}R1`);
    const three = await count(`${PREFIX}R`);

    expect(one.rows).toBe(1);
    expect(three.rows).toBe(3);
    expect(three.calls).toBe(one.calls);
  });

  test("EXPLAIN of the Prodev supply SQL runs on the test database", async () => {
    const item = await createRmItem("e1");
    const rows = await prisma.$queryRaw<Array<{ "QUERY PLAN": string }>>(Prisma.sql`EXPLAIN ${prodevSupplySql([item.id])}`);

    expect(rows.length).toBeGreaterThan(0);
  });
});
