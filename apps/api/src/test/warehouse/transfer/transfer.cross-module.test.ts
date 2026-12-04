import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as rmStock from "../../../modules/application/inventory/rm/stock/stock.service.js";
import * as fgStock from "../../../modules/application/inventory/fg/stock/stock.service.js";
import * as fgReject from "../../../modules/application/inventory/fg/stock/reject/reject.service.js";
import * as opnamePlan from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import * as opnameTolerance from "../../../modules/application/warehouse/stock-opname/tolerance/tolerance.service.js";
import { systemActor } from "../stock-opname/fixtures.js";
import { loadOpeningFgStock, loadOperationalRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { bufferedNeedProduceSql } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { Prisma } from "@prisma/client";
import { transfers } from "../../fixtures/transfer-api.js";
import { serverPeriod } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import prisma from "../../../config/prisma.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, newLegacyTransfer, seedFgStock, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// T14 (N6): a read-only use of the existing inventory and forecast modules. No inventory or forecast file changes.
// ADR 0009: the stock in transit sits in the system Warehouse, so the readers count it with no change (BR24, BR25, BR19).
// The transfers are LEGACY documents written by the fixture: the old inventory readers see the old ledger only (A30, BR49).
const maker = actorOf("dddddddd-0000-0000-0000-000000000001", "x1-maker@test.local");
const preparer = actorOf("dddddddd-0000-0000-0000-000000000002", "x2-prep@test.local");
const approver = actorOf("dddddddd-0000-0000-0000-000000000003", "x3-approver@test.local");

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); transit = await ensureSystemWarehouse(); fx = await seedTransferFixture(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (expected_version: number) => ({ expected_version, idempotency_key: key() });
const { period } = serverPeriod();
const month = period.getUTCMonth() + 1;
const year = period.getUTCFullYear();

async function sendTransfer(entity: "RM" | "FG", qty: number, sent: number) {
    const rm = entity === "RM";
    const route = rm ? { source: fx.source, destination: fx.destination } : fx.fgWarehouses;
    const draft = await newLegacyTransfer({ entity_type: entity, source: route.source, destination: route.destination, actor: maker, lines: [{ item_id: rm ? fx.rm.id : fx.fg.id, qty }] });
    const packing = await transfers.submit(draft.slug, act(1), maker);
    const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: packing.items![0]!.id, prepared_qty: sent }], idempotency_key: key() }, preparer);
    const pending = await transfers.requestSend(packing.slug, act(prepared.version), preparer);
    const ready = await transfers.approveSend(packing.slug, act(pending.version), approver);
    return transfers.send(packing.slug, act(ready.version), approver);
}

describe("readers that count the stock in transit (AC32, AC33, AC40, BR19, BR24, BR25)", () => {
  test("AC32: the RM Recommendation stock reader still reads 100 after a send of 35 (65 at A + 35 in transit)", async () => {
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    const before = await loadOperationalRmStock(prisma, [fx.rm.id], month, year);
    expect(before.get(fx.rm.id)).toBe(100);

    await sendTransfer("RM", 40, 35);

    const after = await loadOperationalRmStock(prisma, [fx.rm.id], month, year);
    expect(after.get(fx.rm.id)).toBe(100);
  });

  test("F6, AC32: the stock SQL of the RM Recommendation scope (buffered need) counts the stock in transit", async () => {
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    // Same query the scope runs for its need_produce sort: GREATEST(0, ROUND(final + base × pct ÷ 100) − operational stock).
    const need = async () => {
      const { join, expr } = bufferedNeedProduceSql({
        forecast: Prisma.sql`f`, rmId: Prisma.sql`rm.id`, anchor: { month, year },
        buffer: { enabled: true, active: { name: "Uji", percentage: 10 } }, stored: Prisma.sql`0`,
      });
      const [row] = await prisma.$queryRaw<Array<{ need: number }>>`
        SELECT ${expr}::float8 AS need
        FROM (SELECT ${fx.rm.id}::text AS id) rm
        CROSS JOIN (SELECT true AS is_actionable, 1000::numeric AS base_forecast, 1000::numeric AS final_forecast,
                           'DRAFT' AS status, NULL::numeric AS buffer_percentage_snapshot) f
        ${join}`;
      return row?.need;
    };
    expect(await need()).toBe(1000); // 1100 − 100

    await sendTransfer("RM", 40, 35);

    expect(await need()).toBe(1000); // 1100 − (65 + 35 in transit), unchanged by the send
  });

  test("the FG opening stock reader counts the FG in transit too", async () => {
    await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
    await sendTransfer("FG", 20, 12);
    const opening = await loadOpeningFgStock(prisma, [fx.fg.id], month, year);
    expect(opening.get(fx.fg.id)).toBe(50);
  });

  test("AC33 and AC40: Stok RM shows A 65 and Dalam Perjalanan 35, and the item total is 100 available and 100 physical", async () => {
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    await sendTransfer("RM", 40, 35);

    const result = await rmStock.list({ search: "TRF-T RM a", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    const item = result.items.find((row) => row.slug === fx.rm.slug);
    expect(item).toBeDefined();
    const byName = new Map(item!.locations.map((location) => [location.location_name, location]));
    expect(byName.get("Dalam Perjalanan")).toMatchObject({ qty: 35, good_qty: 35 });
    expect(byName.get(`TRF-T src ${fx.source.slug.split("-").pop()}`)).toMatchObject({ qty: 65, good_qty: 65 });
    expect(byName.get(`TRF-T dst ${fx.destination.slug.split("-").pop()}`)).toBeUndefined();
    expect(item).toMatchObject({ total: 100, good_qty: 100, available_qty: 100, physical_qty: 100 });
  });

  test("Stok FG shows the location Dalam Perjalanan with the FG in transit", async () => {
    await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
    await sendTransfer("FG", 20, 12);
    const result = await fgStock.list({ search: "TRF-T FG", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    const item = result.items.find((row) => row.slug === fx.fg.slug);
    expect(item).toBeDefined();
    expect(item!.locations.find((location) => location.location_name === "Dalam Perjalanan")).toMatchObject({ qty: 12 });
    expect(item).toMatchObject({ total: 50 });
  });
});

describe("writers that cannot name the system Warehouse (flow.md → Affected readers and writers)", () => {
  test("a manual RM adjust at Dalam Perjalanan is refused and the balance is unchanged", async () => {
    await expect(rmStock.adjust({ rm_slug: fx.rm.slug, location_slug: "dalam-perjalanan", mode: "IN", qty: 5, reason: "Uji", idempotency_key: key() }, maker))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.rMStock.count({ where: { rm_id: fx.rm.id, location_id: transit.id } })).toBe(0);
  });

  test("a manual FG adjust at Dalam Perjalanan is refused", async () => {
    await expect(fgStock.adjust({ fg_slug: fx.fg.slug, location_slug: "dalam-perjalanan", mode: "IN", qty: 5, reason: "Uji", idempotency_key: key() }, maker))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.fGStock.count({ where: { fg_id: fx.fg.id, location_id: transit.id } })).toBe(0);
  });

  test("an FG reject at Dalam Perjalanan is refused", async () => {
    await expect(fgReject.create({ fg_slug: fx.fg.slug, location_type: "WAREHOUSE", location_slug: "dalam-perjalanan", occurred_on: serverPeriod().today, qty: 1, reason: "Uji", idempotency_key: key() }, maker))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.fGStock.count({ where: { fg_id: fx.fg.id, location_id: transit.id } })).toBe(0);
  });

  // The stock import is removed (stock opname BR25). BR1: an opname runs only for a STANDARD Warehouse.
  test("a stock opname plan, its PJ options, and a tolerance update at Dalam Perjalanan are refused and write nothing", async () => {
    const all = { all: true } as const;
    const before = await prisma.warehouse.findUniqueOrThrow({ where: { id: transit.id }, select: { opname_tolerance_pct: true } });

    await expect(opnamePlan.create({
      warehouse_slug: "dalam-perjalanan", scheduled_on: serverPeriod().today, stock_period: serverPeriod().key.replace(/^(\d{4})(\d{2})$/, "$1-$2"),
      pj_account_id: systemActor.id, idempotency_key: key(),
    }, systemActor, all)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
    await expect(opnameTolerance.update("dalam-perjalanan", { opname_tolerance_pct: 3 }, "x@test.local", all))
      .rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
    expect(await opnamePlan.pjOptions({ warehouse: "dalam-perjalanan" }, all)).toEqual([]);

    expect(await prisma.stockOpname.count({ where: { warehouse_id: transit.id } })).toBe(0);
    const after = await prisma.warehouse.findUniqueOrThrow({ where: { id: transit.id }, select: { opname_tolerance_pct: true } });
    expect(after.opname_tolerance_pct.toString()).toBe(before.opname_tolerance_pct.toString());
  });
});
