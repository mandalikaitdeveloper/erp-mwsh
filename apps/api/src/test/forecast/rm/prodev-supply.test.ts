import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { fetchProdevSupplyMap, prodevSupplySql } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { ACTOR, cleanupProdev, createFg, createRm, fgCode, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// Anchor period = the Prodev launch month, so the Prodev Work Order seeds line up with the General read.
const ANCHOR = { month: LAUNCH.month, year: LAUNCH.year };
const NEXT = { month: LAUNCH.month + 1, year: LAUNCH.year };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));
const NEED = 500;

let restoreSetting: () => Promise<void>;
let previousSetting: { fg_forecast_active: boolean } | null = null;
let supplierId = 0;
let warehouseId = "";
let counter = 0;
const next = () => (counter += 1);

async function cleanup() {
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm: { item: { OR: [{ slug: { startsWith: "prdv-" } }, { sku: { contains: "PRDV" } }] } } } } });
  await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { supplier: { code: "PRDV-SUP" } } } } });
  await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier: { code: "PRDV-SUP" } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { code: "PRDV-SUP" } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { code: "PRDV-SUP" } } });
  await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "PRDV Anchor" } } });
  await prisma.itemStock.deleteMany({ where: { item: { slug: { startsWith: "prdv-" } } } });
  await prisma.rMForecast.deleteMany({ where: { rm: { item: { slug: { startsWith: "prdv-" } } } } });
  await prisma.forecast.deleteMany({ where: { fg: { item: { sku: { contains: "PRDV" } } } } });
  await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { item: { sku: { contains: "PRDV" } } } } } });
  await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { contains: "PRDV" } } } } });
  await prisma.supplier.deleteMany({ where: { code: "PRDV-SUP" } });
  await prisma.warehouse.deleteMany({ where: { slug: "prdv-sup-wh" } });
  await cleanupProdev();
}

beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
  previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { fg_forecast_active: true } });
});
afterAll(async () => {
  await cleanup();
  // Restore the flag before the pin: the pin restore deletes the row when the pin created it.
  if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
  await restoreSetting();
});
beforeEach(async () => {
  await cleanup();
  await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
  supplierId = (await prisma.supplier.create({
    data: { code: "PRDV-SUP", slug: "prdv-sup", name: "PRDV supplier", currency: "IDR", updated_by: ACTOR },
  })).id;
  warehouseId = (await prisma.warehouse.create({
    data: { slug: "prdv-sup-wh", name: "PRDV warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
  })).id;
});
afterEach(cleanup);

// A dual-role item (an anchor member, IM2) is passed as the RM too, so only the id is the contract.
type Rm = Pick<Awaited<ReturnType<typeof createRm>>, "id" | "slug" | "barcode">;

/** One RM in RM_ENGINE mode: anchor forecast of NEED, a stock row, and a Projection that has the RM in its BOM. */
async function seedRm(stock: number, label = "sup") {
  const rm = await createRm(label, { barcode: `PRDV-${label.toUpperCase()}` });
  const forecastFor = monthDate(ANCHOR.month, ANCHOR.year);
  await prisma.rMForecast.create({
    data: { rm_id: rm.id, ...ANCHOR, base_forecast: NEED, final_forecast: NEED, forecast_for: forecastFor, generated_in: forecastFor, updated_by: ACTOR },
  });
  await setStock(rm.id, stock);
  return rm;
}

const setStock = (rmId: string, qty: number) =>
  prisma.itemStock.upsert({
    where: { item_stock_period_unique: { item_id: rmId, location_id: warehouseId, stock_condition: "GOOD", period_month: monthDate(ANCHOR.month, ANCHOR.year) } },
    create: { item_id: rmId, location_id: warehouseId, period_month: monthDate(ANCHOR.month, ANCHOR.year), qty },
    update: { qty },
  });

async function projectionFor(rms: Array<{ slug: string }>, status: "OPEN" | "FINISHED") {
  const n = next();
  const { projection } = await seedProjection(`Sup${n}`, [{ key: `SUP${n}`, bom: rms.map((rm) => ({ rm, quantity: 1 })) }]);
  if (status === "FINISHED") await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
  return projection;
}

const approvedProdev = (rm: Rm, projectionId: string, quantity: number, period: { month: number; year: number } = ANCHOR) =>
  createProdevWorkOrder({ rmId: rm.id, projectionId, quantity, status: "APPROVED", ...period });

const approvedGeneral = (rm: Rm, quantity: number) =>
  prisma.rMWorkOrder.create({
    data: { rm_id: rm.id, ...ANCHOR, quantity, status: "APPROVED", approved_by: "approver", approved_at: new Date(), created_by: ACTOR, updated_by: ACTOR },
  });

/** A PO line of `rm`. `received` lines get one receipt row without a stock movement (the stock row is set by the test). */
async function addLine(rm: Rm, input: { ordered: number; status?: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED"; cancelled?: number; received?: number }) {
  const n = next();
  const status = input.status ?? "ORDERED";
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `prdv-po-${n}`, po_number: status === "DRAFT" ? null : `PRDV${n}`, supplier_id: supplierId, source: "MANUAL", status,
      currency: "IDR", exchange_rate: new Prisma.Decimal(1), po_date: monthDate(ANCHOR.month, ANCHOR.year),
      total_amount: new Prisma.Decimal(1000), total_amount_idr: new Prisma.Decimal(1000),
      supplier_payable_amount: new Prisma.Decimal(1000), supplier_payable_amount_idr: new Prisma.Decimal(1000),
      created_by: ACTOR, updated_by: ACTOR,
      items: {
        create: [{
          slug: `prdv-po-${n}-item`, rm_id: rm.id, rm_name_snapshot: "PRDV RM", ordered_qty: new Prisma.Decimal(input.ordered),
          cancelled_qty: new Prisma.Decimal(input.cancelled ?? 0), manual_qty: new Prisma.Decimal(input.ordered), unit_price: new Prisma.Decimal(1000),
        }],
      },
    },
    include: { items: true },
  });
  const item = po.items[0]!;
  if (input.received) {
    const receipt = await prisma.purchaseReceipt.create({
      data: {
        slug: `prdv-rcv-${n}`, receipt_number: `PRDVR${n}`, po_id: po.id, warehouse_id: warehouseId, type: "RECEIPT",
        receipt_date: monthDate(ANCHOR.month, ANCHOR.year), idempotency_key: crypto.randomUUID(), request_hash: "c".repeat(64), po_version: 1, created_by: ACTOR,
      },
    });
    await prisma.purchaseReceiptItem.create({
      data: { slug: `prdv-rcv-${n}-item`, receipt_id: receipt.id, po_id: po.id, po_item_id: item.id, type: "RECEIPT", qty: new Prisma.Decimal(input.received), created_by: ACTOR },
    });
  }
  return item;
}

let allocationClock = Date.parse("2031-01-01T00:00:00Z");
/** Allocations are ordered by `created_at`: each call is one second later than the previous. */
const allocate = (workOrderId: number, poItemId: string, quantity: number, cancelled = 0) => {
  allocationClock += 1_000;
  return prisma.pOWorkOrderAllocation.create({
    data: { work_order_id: workOrderId, po_item_id: poItemId, allocated_qty: quantity, cancelled_qty: cancelled, created_by: ACTOR, created_at: new Date(allocationClock) },
  });
};

type Expectation = { recommendation: number; reservation?: number; openPo?: number };

/** Reads the RM through detail, list, the planning report, and the table report; all must show the same values. */
async function expectEverywhere(rm: Rm, expected: Expectation) {
  const period = { start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 1 };
  const detail = await getForecastRmDetail(prisma, rm.slug, ANCHOR.month, ANCHOR.year, 1);
  const list = (await getForecastRm(prisma, { ...period, search: rm.barcode! })).items.find((row) => row.rm_slug === rm.slug)!;
  const planning = (await rmForecastService.planningReport({ ...period, search: rm.barcode! } as QueryForecastRmDTO)).find((row) => row.rm_slug === rm.slug)!;
  const report = await rmForecastService.reportRows({
    scope: "SELECTED", selected_ids: [rm.slug], columns: ["recommendation"], query: { start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 1 },
  });
  for (const row of [detail, list, planning]) {
    expect(row.recommendation_quantity).toBe(expected.recommendation);
    expect(row.planning?.recommendation_quantity).toBe(expected.recommendation);
    expect(row.prodev_reservation).toBe(expected.reservation && expected.reservation > 0 ? expected.reservation : undefined);
    if (expected.openPo !== undefined) expect(row.open_po_quantity).toBe(expected.openPo);
  }
  expect(report.rows[0]?.recommendation).toBe(expected.recommendation);
}

describe("AC5: reservation of an OPEN Projection", () => {
  test("a Prodev Work Order on an ORDERED line leaves the General recommendation as without the PO, also after the receipt", async () => {
    const rm = await seedRm(300);
    await expectEverywhere(rm, { recommendation: 200, openPo: 0 });
    const projection = await projectionFor([rm], "OPEN");
    const work = await approvedProdev(rm, projection.id, 100);
    const line = await addLine(rm, { ordered: 100, status: "ORDERED" });
    await allocate(work.id, line.id, 100);

    await expectEverywhere(rm, { recommendation: 200, reservation: 100, openPo: 100 });

    // Receipt: the stock grows by 100 and the line closes, the reservation stays (received quantity counts).
    await prisma.purchaseOrder.update({ where: { id: line.po_id }, data: { status: "RECEIVED" } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item_id: line.id } });
    const receipt = await prisma.purchaseReceipt.create({
      data: {
        slug: `prdv-rcv-${next()}`, receipt_number: `PRDVR${next()}`, po_id: line.po_id, warehouse_id: warehouseId, type: "RECEIPT",
        receipt_date: monthDate(ANCHOR.month, ANCHOR.year), idempotency_key: crypto.randomUUID(), request_hash: "d".repeat(64), po_version: 1, created_by: ACTOR,
      },
    });
    await prisma.purchaseReceiptItem.create({
      data: { slug: `prdv-rcv-${next()}-i`, receipt_id: receipt.id, po_id: line.po_id, po_item_id: line.id, type: "RECEIPT", qty: new Prisma.Decimal(100), created_by: ACTOR },
    });
    await setStock(rm.id, 400);
    await expectEverywhere(rm, { recommendation: 200, reservation: 100, openPo: 0 });
  });

  test("an allocation on a DRAFT PO line is not reserved", async () => {
    const rm = await seedRm(300);
    const projection = await projectionFor([rm], "OPEN");
    const work = await approvedProdev(rm, projection.id, 100);
    await allocate(work.id, (await addLine(rm, { ordered: 100, status: "DRAFT" })).id, 100);

    await expectEverywhere(rm, { recommendation: 200, openPo: 0 });
  });

  test("a DRAFT Prodev Work Order and a General allocation change nothing", async () => {
    const rm = await seedRm(300);
    const projection = await projectionFor([rm], "OPEN");
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100 });
    const general = await approvedGeneral(rm, 100);
    await allocate(general.id, (await addLine(rm, { ordered: 100 })).id, 100);

    await expectEverywhere(rm, { recommendation: 100, openPo: 100 });
  });
});

describe("AC12, AC13: finished supply", () => {
  test("a FINISHED Work Order is supply while unallocated and while on a DRAFT PO, and 0 once ORDERED and once received", async () => {
    const rm = await seedRm(300);
    const projection = await projectionFor([rm], "FINISHED");
    const work = await approvedProdev(rm, projection.id, 100);

    await expectEverywhere(rm, { recommendation: 100, openPo: 0 });

    const line = await addLine(rm, { ordered: 100, status: "DRAFT" });
    await allocate(work.id, line.id, 100);
    await expectEverywhere(rm, { recommendation: 100, openPo: 0 });

    await prisma.purchaseOrder.update({ where: { id: line.po_id }, data: { status: "ORDERED", po_number: `PRDV${next()}` } });
    await expectEverywhere(rm, { recommendation: 100, openPo: 100 });

    await prisma.purchaseOrder.update({ where: { id: line.po_id }, data: { status: "RECEIVED" } });
    const receipt = await prisma.purchaseReceipt.create({
      data: {
        slug: `prdv-rcv-${next()}`, receipt_number: `PRDVR${next()}`, po_id: line.po_id, warehouse_id: warehouseId, type: "RECEIPT",
        receipt_date: monthDate(ANCHOR.month, ANCHOR.year), idempotency_key: crypto.randomUUID(), request_hash: "e".repeat(64), po_version: 1, created_by: ACTOR,
      },
    });
    await prisma.purchaseReceiptItem.create({
      data: { slug: `prdv-rcv-${next()}-i`, receipt_id: receipt.id, po_id: line.po_id, po_item_id: line.id, type: "RECEIPT", qty: new Prisma.Decimal(100), created_by: ACTOR },
    });
    await setStock(rm.id, 400);
    await expectEverywhere(rm, { recommendation: 100, openPo: 0 });
  });

  test("AC13: a FINISHED approved unallocated Work Order after the General horizon is not supply", async () => {
    const rm = await seedRm(300);
    const projection = await projectionFor([rm], "FINISHED");
    await approvedProdev(rm, projection.id, 100, NEXT);

    await expectEverywhere(rm, { recommendation: 200 });
  });

  test("a FINISHED DRAFT Work Order is not supply", async () => {
    const rm = await seedRm(300);
    const projection = await projectionFor([rm], "FINISHED");
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100 });

    await expectEverywhere(rm, { recommendation: 200 });
  });
});

describe("N3: attribution per allocation on one ORDERED line of 200", () => {
  async function twoProdevOnOneLine(line: { ordered: number; cancelled?: number; received?: number; status?: "ORDERED" | "PARTIALLY_RECEIVED" }, stock: number) {
    const rm = await seedRm(stock);
    const open = await projectionFor([rm], "OPEN");
    const finished = await projectionFor([rm], "FINISHED");
    const first = await approvedProdev(rm, open.id, 100);
    const second = await approvedProdev(rm, finished.id, 100);
    const item = await addLine(rm, line);
    return { rm, item, first, second };
  }

  test("two Prodev Work Orders of 100: the OPEN one reserves 100, the FINISHED one is fully ordered (0)", async () => {
    const { rm, item, first, second } = await twoProdevOnOneLine({ ordered: 200 }, 300);
    await allocate(first.id, item.id, 100);
    await allocate(second.id, item.id, 100);

    // supply = 300 + open 200 − reservation 100 + finished 0 = 400
    await expectEverywhere(rm, { recommendation: 100, reservation: 100, openPo: 200 });
  });

  test("a partial receipt keeps the shares: counted = open + received", async () => {
    const { rm, item, first, second } = await twoProdevOnOneLine({ ordered: 200, received: 120, status: "PARTIALLY_RECEIVED" }, 420);
    await allocate(first.id, item.id, 100);
    await allocate(second.id, item.id, 100);

    // stock 300 + 120 received, open 80: supply = 420 + 80 − 100 + 0 = 400
    await expectEverywhere(rm, { recommendation: 100, reservation: 100, openPo: 80 });
  });

  test("a cancelled remainder shrinks the pool: the first allocation takes it, the FINISHED one becomes supply again", async () => {
    // Ordered 200, received 60, 140 cancelled: counted = 60. The OPEN allocation (first) takes 60.
    const { rm, item, first, second } = await twoProdevOnOneLine({ ordered: 200, cancelled: 140, received: 60, status: "PARTIALLY_RECEIVED" }, 360);
    await allocate(first.id, item.id, 100);
    await allocate(second.id, item.id, 100);

    // supply = 360 + open 0 − reservation 60 + finished (100 − 0) = 400
    await expectEverywhere(rm, { recommendation: 100, reservation: 60, openPo: 0 });
  });

  test("a General allocation created first takes its part of the pool before the Prodev allocations", async () => {
    const { rm, item, first, second } = await twoProdevOnOneLine({ ordered: 200 }, 300);
    const general = await approvedGeneral(rm, 50);
    await allocate(general.id, item.id, 50);
    await allocate(first.id, item.id, 100);
    await allocate(second.id, item.id, 100);

    // pool 200: General 50, OPEN 100, FINISHED gets 50 → finished supply 100 − 50 = 50
    // supply = 300 + open 200 − 100 + 50 = 450
    await expectEverywhere(rm, { recommendation: 50, reservation: 100, openPo: 200 });
  });

  test("allocation order is created_at, then id: the later FINISHED allocation is the one cut short", async () => {
    const { rm, item, first, second } = await twoProdevOnOneLine({ ordered: 150 }, 300);
    await allocate(second.id, item.id, 100);
    await allocate(first.id, item.id, 100);

    // pool 150: FINISHED (first in order) 100, OPEN gets 50 → reservation 50, finished supply 0
    // supply = 300 + open 150 − 50 + 0 = 400
    await expectEverywhere(rm, { recommendation: 100, reservation: 50, openPo: 150 });
  });

  test("the supply never goes negative: a received reservation above the stock and the Open PO is clamped", async () => {
    // Prodev received 100 and the stock was used since: stock 0, open 0, reservation 100.
    const rm = await seedRm(0);
    const projection = await projectionFor([rm], "OPEN");
    const work = await approvedProdev(rm, projection.id, 100);
    const item = await addLine(rm, { ordered: 100, status: "RECEIVED", received: 100 });
    await allocate(work.id, item.id, 100);

    await expectEverywhere(rm, { recommendation: NEED, reservation: 100, openPo: 0 });
  });
});

describe("AC12 for an anchor-group member", () => {
  async function seedGroup() {
    const n = next();
    const anchor = await createRm(`an${n}`, { barcode: `PRDV-AN${n}` });
    // The old FG/RM pair is one item with both roles (IM2): its own FG forecast is its own demand (own line, multiplier 1).
    const fg = await createFg({ code: fgCode(`AN${n}`), name: `PRDV Anchor FG ${n}`, status: "ACTIVE", rm_role: true });
    await givePairUnit(fg.id);
    const member: Rm = { id: fg.id, slug: fg.slug, barcode: fg.sku };
    await prisma.rmAnchorGroup.create({
      data: {
        name: `PRDV Anchor ${n}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(2), safety_percentage: new Prisma.Decimal(0),
        items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(250) }] },
      },
    });
    for (const period of [ANCHOR, NEXT]) {
      await prisma.forecast.create({
        data: {
          fg_id: fg.id, ...period, base_forecast: NEED, final_forecast: NEED, model_used: "LINEAR_REGRESSION", status: "DRAFT",
          forecast_for: monthDate(period.month, period.year), generated_in: monthDate(period.month, period.year),
        },
      });
    }
    return { anchor, member };
  }

  // A Prodev BOM line on a member RM would make the group invalid ("RM dipakai di resep FG lain"), so the
  // Projection holds a dummy RM and the member Work Order is written directly: this test covers the supply read.
  const projectionOf = async (status: "OPEN" | "FINISHED") => projectionFor([await createRm("dummy")], status);

  const read = async () => {
    const result = await rmForecastService.get({
      group: "TESTER", visibility: "ALL", start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 2,
    } as QueryForecastRmDTO);
    const anchorRow = result.items.find((row) => row.planning?.anchor?.role === "ANCHOR")!;
    const memberRow = result.items.find((row) => row.planning?.anchor?.role === "MEMBER")!;
    return { anchorRow, memberRow };
  };

  test("finished supply covers the member need (anchor need falls) and the reservation of an OPEN Projection does not", async () => {
    const { member } = await seedGroup();
    const baseline = await read();
    expect(baseline.anchorRow.planning!.monthly[0]!.source_need).toBe(4);
    expect(baseline.memberRow.recommendation_quantity).toBe(2 * NEED);

    // FINISHED, approved, unallocated: supply 100 → the member need left in month 1 is 400 → 1.6 sheets → 3.2 stock units.
    const finished = await projectionOf("FINISHED");
    const finishedWork = await approvedProdev(member, finished.id, 100);
    let now = await read();
    expect(now.anchorRow.planning!.monthly[0]!.source_need).toBe(3.2);
    // anchor-group BR19: the Base 900 rounds up to 4 whole sheets of yield 250.
    expect(now.memberRow.planning!.anchor!.base_recommendation_quantity).toBe(2 * NEED - 100);
    expect(now.memberRow.recommendation_quantity).toBe(1000);

    // On an ORDERED line: Open PO 100 counts, finished supply 0 → the same supply.
    const line = await addLine(member, { ordered: 100 });
    await allocate(finishedWork.id, line.id, 100);
    now = await read();
    expect(now.anchorRow.planning!.monthly[0]!.source_need).toBe(3.2);
    // anchor-group BR19: the Base 900 rounds up to 4 whole sheets of yield 250.
    expect(now.memberRow.planning!.anchor!.base_recommendation_quantity).toBe(2 * NEED - 100);
    expect(now.memberRow.recommendation_quantity).toBe(1000);
  });

  test("an OPEN Projection on an ORDERED line leaves the member and the anchor as without the PO", async () => {
    const { member } = await seedGroup();
    const open = await projectionOf("OPEN");
    const work = await approvedProdev(member, open.id, 100);
    await allocate(work.id, (await addLine(member, { ordered: 100 })).id, 100);

    const { anchorRow, memberRow } = await read();

    expect(anchorRow.planning!.monthly[0]!.source_need).toBe(4);
    expect(memberRow.recommendation_quantity).toBe(2 * NEED);
    expect(memberRow.prodev_reservation).toBe(100);
  });
});

describe("N10: one batched query per page", () => {
  test("fetchProdevSupplyMap runs one statement for any number of RMs", async () => {
    const rms = [await seedRm(10, "b1"), await seedRm(10, "b2"), await seedRm(10, "b3")];
    let calls = 0;
    const counting = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop === "$queryRaw") return (...args: Parameters<typeof prisma.$queryRaw>) => { calls += 1; return Reflect.get(target, prop, receiver).apply(target, args); };
        return Reflect.get(target, prop, receiver);
      },
    }) as typeof prisma;

    const map = await fetchProdevSupplyMap(counting, rms.map((rm) => rm.id));

    expect(calls).toBe(1);
    expect(map.size).toBe(0);
    expect((await fetchProdevSupplyMap(counting, [])).size).toBe(0);
    expect(calls).toBe(1);
  });

  test("a list page makes the same number of statements for 1 RM and for 3 RMs", async () => {
    const rms = [await seedRm(10, "c1"), await seedRm(10, "c2"), await seedRm(10, "c3")];
    const projection = await projectionFor(rms, "OPEN");
    const work = await approvedProdev(rms[0]!, projection.id, 10);
    await allocate(work.id, (await addLine(rms[0]!, { ordered: 10 })).id, 10);
    const count = async (search: string) => {
      let calls = 0;
      const counting = new Proxy(prisma, {
        get(target, prop, receiver) {
          if (prop === "$queryRaw") return (...args: Parameters<typeof prisma.$queryRaw>) => { calls += 1; return Reflect.get(target, prop, receiver).apply(target, args); };
          return Reflect.get(target, prop, receiver);
        },
      }) as typeof prisma;
      const page = await getForecastRm(counting, { search, start_month: ANCHOR.month, start_year: ANCHOR.year, horizon: 1 });
      return { calls, rows: page.items.length };
    };

    const one = await count("PRDV-C1");
    const three = await count("PRDV-C");

    console.info(`PRODEV_PAGE_STATEMENTS one_rm=${one.calls} three_rms=${three.calls}`);
    expect(one.rows).toBe(1);
    expect(three.rows).toBe(3);
    expect(three.calls).toBe(one.calls);
  });

  test("EXPLAIN of the Prodev supply SQL runs on the test database", async () => {
    const rm = await seedRm(10, "e1");
    const rows = await prisma.$queryRaw<Array<{ "QUERY PLAN": string }>>(
      Prisma.sql`EXPLAIN ${prodevSupplySql([rm.id])}`,
    );

    expect(rows.length).toBeGreaterThan(0);
    // Evidence for the N10 report (quoted there).
    console.info(`PRODEV_SUPPLY_EXPLAIN\n${rows.map((row) => row["QUERY PLAN"]).join("\n")}`);
  });
});
