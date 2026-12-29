import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
  QueryRecommendationPurchaseEstimateSchema, ResponseRecommendationPurchaseEstimateSchema,
  type QueryRecommendationPurchaseEstimateDTO, type ResponseRecommendationPurchaseEstimateDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RATE_STALE_MS } from "../../../lib/exchange-rate.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { getUnitPurchaseEstimate } from "../../../modules/application/forecast/recommendation/recommendation.service.js";
import {
  PURCHASE_ESTIMATE_MAX_ROWS, buildPurchaseEstimate, loadUnitPurchaseEstimate, type EstimateSourceRow, type RateSource,
} from "../../../modules/application/forecast/recommendation/recommendation.purchase-estimate.shared.js";
import { ValidationError } from "../../../lib/errors.js";
import { statementsOf } from "../../fixtures/statements.js";
import { cleanupRecommendationStages, markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow } from "../sign-off/recommendation-flow.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createRmItem, seedProjection } from "../../prodev/prodev.seed.js";
import { setQuantity } from "../sign-off/sign-off.fixtures.js";
import {
  APPROVER_SIGNER, MAKER_SIGNER, type PriceSpec, allocate, approvedWorkOrder, cleanupRates, createRate, emptyLine, itemWithDeletedSupplier, pricedItem, setSnapshot,
} from "./recommendation.purchase-estimate.fixtures.js";

// T8 (be-estimate): the read behind GET unit/purchase-estimate (purchase-estimate README BR2–BR9, AC4–AC10, D3, D5–D7). The periods of
// this file are in 2067–2072, far from the periods of the other files.
const YEAR = 2067;
const LEGACY_YEAR = 2068;
const STAGE_YEAR = 2072;
const COUNT_YEAR = 2070;

const groupUnit = (group: "FFO" | "FP_IMPORT" | "FP_LOCAL", month: number, year: number): SignOffUnit => ({ scope: "RM_GROUP", group, month, year });

async function cleanup() {
  await cleanupRecommendationStages();
  await cleanupRecommendationFlow();
  await cleanupRates();
}
beforeEach(cleanup);
afterAll(cleanup);

const queryOf = (unit: SignOffUnit): QueryRecommendationPurchaseEstimateDTO => QueryRecommendationPurchaseEstimateSchema.parse({
  kind: unit.scope,
  key: unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE",
  month: String(unit.month), year: String(unit.year),
});
const read = async (unit: SignOffUnit): Promise<ResponseRecommendationPurchaseEstimateDTO> =>
  ResponseRecommendationPurchaseEstimateSchema.parse(await getUnitPurchaseEstimate(queryOf(unit)));

/** WO A (10,000 at Rp1,500), WO B (200 at USD 12.50, snapshot 16,250), WO C (quantity 0), WO D (no price) in one unit, APPROVED. */
async function moneyScenario(unit: SignOffUnit) {
  const period = { month: unit.month, year: unit.year };
  // B has the lower id and the higher SKU: the order of the rows is by SKU, not by id (L481).
  const itemB = await pricedItem("PEB", "FP_IMPORT", { unitPrice: "12.5", currency: "USD" });
  const itemA = await pricedItem("PEA", "FP_IMPORT", { unitPrice: 1500, currency: "IDR", minBuy: 5000 });
  const itemC = await pricedItem("PEC", "FP_IMPORT", { unitPrice: 99, currency: "IDR" });
  const itemD = await pricedItem("PED", "FP_IMPORT", null);
  const b = await approvedWorkOrder(itemB.id, 200, period);
  const a = await approvedWorkOrder(itemA.id, 10000, period);
  const c = await approvedWorkOrder(itemC.id, 0, period);
  const d = await approvedWorkOrder(itemD.id, 5, period);
  const snapshot = await createRate({ usd: 16250, fetchedAt: new Date("2026-12-01T00:00:00Z") });
  await setSnapshot(b.id, snapshot.id);
  await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });
  return { a, b, c, d, snapshot };
}

describe("getUnitPurchaseEstimate: the rows (BR3, AC4)", () => {
  test("AC4 Given unit FFO January APPROVED with WOs A, B, and C (quantity 0), then 2 rows show, ordered by sku", async () => {
    const unit = groupUnit("FFO", 1, YEAR);
    const itemB = await pricedItem("PE4B", "FFO", { unitPrice: 12.5, currency: "USD" });
    const itemA = await pricedItem("PE4A", "FFO", { unitPrice: 1500, currency: "IDR" });
    const itemC = await pricedItem("PE4C", "FFO", { unitPrice: 7, currency: "IDR" });
    const b = await approvedWorkOrder(itemB.id, 200, unit);
    const a = await approvedWorkOrder(itemA.id, 10000, unit);
    await approvedWorkOrder(itemC.id, 0, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    expect(data).toMatchObject({ flow: "RECOMMENDATION", stage: "APPROVED", legacy_finished: null, rows_state: "AVAILABLE", label: "FFO Januari 2067" });
    expect(data.rows.map((row) => row.work_order_id)).toEqual([a.id, b.id]);
    expect(data.rows.map((row) => row.sku)).toEqual(["WOSG-PE4A", "WOSG-PE4B"]);
    expect(data.rows[0]).toMatchObject({ item_id: itemA.id, name: expect.any(String), quantity: 10000, allocated_qty: 0, remaining_qty: 10000, unit_name: expect.any(String) });
    expect(data.totals).toMatchObject({ row_count: 2, priced_count: 2, unpriced_count: 0 });
  });

  test("a DRAFT WO of the unit is no row; only APPROVED WOs are", async () => {
    const unit = groupUnit("FFO", 2, YEAR);
    const itemA = await pricedItem("PE4D", "FFO", { unitPrice: 1, currency: "IDR" });
    const itemB = await pricedItem("PE4E", "FFO", { unitPrice: 1, currency: "IDR" });
    const approved = await approvedWorkOrder(itemA.id, 10, unit);
    const draft = await approvedWorkOrder(itemB.id, 10, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });
    // The stage fixture approves every positive WO; this one goes back to DRAFT after it.
    await prisma.rMWorkOrder.update({
      where: { id: draft.id },
      data: { status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null },
    });

    const data = await read(unit);

    expect(data.rows.map((row) => row.work_order_id)).toEqual([approved.id]);
  });
});

describe("getUnitPurchaseEstimate: price, rate, and totals (BR4, BR5, AC5–AC8)", () => {
  test("AC5 Given A at Rp1,500 and B at USD 12.50 with the snapshot rate 16,250, then the estimates, the IDR value, and the sums show", async () => {
    const unit = groupUnit("FP_IMPORT", 1, YEAR);
    const { a, b } = await moneyScenario(unit);

    const data = await read(unit);

    const byId = new Map(data.rows.map((row) => [row.work_order_id, row]));
    expect(byId.get(a.id)).toMatchObject({ unit_price: 1500, currency: "IDR", min_buy: 5000, estimate: 15000000, rate: null, idr_value: 15000000 });
    const rowB = byId.get(b.id);
    expect(rowB).toMatchObject({ unit_price: 12.5, currency: "USD", min_buy: null, estimate: 2500, idr_value: 40625000 });
    expect(rowB?.rate).toMatchObject({ value: 16250, source: "SNAPSHOT", stale: false });
    expect(rowB?.rate?.fetched_at.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(data.totals.by_currency).toEqual([{ currency: "IDR", amount: 15000000 }, { currency: "USD", amount: 2500 }]);
    expect(data.totals.idr_total).toBe(55625000);
    expect(data.totals.missing_rate_currencies).toEqual([]);
    expect(data.totals.rate_sources).toMatchObject([{ currency: "USD", value: 16250, source: "SNAPSHOT" }]);
  });

  test("AC4 and AC6 the rows are in sku order and C (quantity 0) is no row; D has no price and the sums stay", async () => {
    const unit = groupUnit("FP_IMPORT", 2, YEAR);
    const { a, b, c, d } = await moneyScenario(unit);

    const data = await read(unit);

    expect(data.rows.map((row) => row.work_order_id)).toEqual([a.id, b.id, d.id]);
    expect(data.rows.map((row) => row.work_order_id)).not.toContain(c.id);
    const rowD = data.rows.find((row) => row.work_order_id === d.id);
    expect(rowD).toMatchObject({ quantity: 5, supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, rate: null, idr_value: null });
    expect(data.totals).toMatchObject({ row_count: 3, priced_count: 2, unpriced_count: 1, idr_total: 55625000 });
    expect(data.totals.by_currency).toEqual([{ currency: "IDR", amount: 15000000 }, { currency: "USD", amount: 2500 }]);
  });

  test("a priced row shows the name of its supplier", async () => {
    const unit = groupUnit("FP_IMPORT", 3, YEAR);
    const item = await pricedItem("PE5S", "FP_IMPORT", { unitPrice: 3, currency: "IDR" });
    await approvedWorkOrder(item.id, 4, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true }, select: { supplier: { select: { name: true } } } });

    const data = await read(unit);

    expect(data.rows[0]?.supplier_name).toBe(link.supplier.name);
  });

  test("AC7 Given E with CNY 100 × 10, no snapshot, and no CNY master rate, then rate and IDR value are null and the total is null", async () => {
    const unit = groupUnit("FP_IMPORT", 4, YEAR);
    const item = await pricedItem("PE7E", "FP_IMPORT", { unitPrice: 100, currency: "CNY" });
    const e = await approvedWorkOrder(item.id, 10, unit);
    const itemA = await pricedItem("PE7A", "FP_IMPORT", { unitPrice: 2, currency: "IDR" });
    await approvedWorkOrder(itemA.id, 10, unit);
    await createRate({ usd: 16400, cny: 0 });
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    const rowE = data.rows.find((row) => row.work_order_id === e.id);
    expect(rowE).toMatchObject({ estimate: 1000, currency: "CNY", rate: null, idr_value: null });
    expect(data.totals.idr_total).toBeNull();
    expect(data.totals.missing_rate_currencies).toEqual(["CNY"]);
    expect(data.totals.by_currency).toEqual([{ currency: "IDR", amount: 20 }, { currency: "CNY", amount: 1000 }]);
  });

  test("AC8 Given B with the snapshot rate 16,250 and a live USD rate 16,400, then B keeps 16,250", async () => {
    const unit = groupUnit("FP_IMPORT", 5, YEAR);
    const { b } = await moneyScenario(unit);
    await createRate({ usd: 16400 });

    const data = await read(unit);

    const rowB = data.rows.find((row) => row.work_order_id === b.id);
    expect(rowB?.rate).toMatchObject({ value: 16250, source: "SNAPSHOT" });
    expect(rowB?.idr_value).toBe(40625000);
  });

  test("Given no snapshot, then the row uses the latest master row: source LIVE", async () => {
    const unit = groupUnit("FP_IMPORT", 6, YEAR);
    const item = await pricedItem("PE8L", "FP_IMPORT", { unitPrice: 2, currency: "USD" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    const live = await createRate({ usd: 16400 });
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    const row = data.rows.find((entry) => entry.work_order_id === wo.id);
    expect(row).toMatchObject({ estimate: 20, idr_value: 328000 });
    expect(row?.rate).toMatchObject({ value: 16400, source: "LIVE", stale: false });
    expect(row?.rate?.fetched_at.getTime()).toBe(live.fetched_at.getTime());
    expect(data.totals).toMatchObject({ idr_total: 328000 });
    expect(data.totals.rate_sources).toMatchObject([{ currency: "USD", value: 16400, source: "LIVE" }]);
  });

  test("Given a snapshot rate of 0, then the row falls back to the live rate", async () => {
    const unit = groupUnit("FP_IMPORT", 7, YEAR);
    const item = await pricedItem("PE8Z", "FP_IMPORT", { unitPrice: 2, currency: "USD" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    const zero = await createRate({ usd: 0, fetchedAt: new Date("2026-12-02T00:00:00Z") });
    await setSnapshot(wo.id, zero.id);
    await createRate({ usd: 16400 });
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    expect(data.rows[0]?.rate).toMatchObject({ value: 16400, source: "LIVE" });
    expect(data.rows[0]?.idr_value).toBe(328000);
  });

  test("a deleted supplier gives no price", async () => {
    const unit = groupUnit("FP_IMPORT", 8, YEAR);
    const item = await itemWithDeletedSupplier("PE9D", { unitPrice: 5, currency: "IDR" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    expect(data.rows.find((row) => row.work_order_id === wo.id)).toMatchObject({ supplier_name: null, unit_price: null, currency: null, estimate: null, idr_value: null });
    expect(data.totals).toMatchObject({ unpriced_count: 1, idr_total: 0, by_currency: [] });
  });
});

describe("getUnitPurchaseEstimate: the allocated and remaining quantities (BR3)", () => {
  test("allocated_qty is the sum of (allocated − cancelled) over every allocation of any PO status; remaining_qty is never below 0", async () => {
    const unit = groupUnit("FP_LOCAL", 1, YEAR);
    const itemA = await pricedItem("PEL1", "FP_LOCAL", { unitPrice: 1, currency: "IDR" });
    const itemB = await pricedItem("PEL2", "FP_LOCAL", { unitPrice: 1, currency: "IDR" });
    const itemC = await pricedItem("PEL3", "FP_LOCAL", { unitPrice: 1, currency: "IDR" });
    const partial = await approvedWorkOrder(itemA.id, 100, unit);
    const over = await approvedWorkOrder(itemB.id, 50, unit);
    const open = await approvedWorkOrder(itemC.id, 70, unit);
    await allocate(itemA.id, partial.id, 40, 10);
    const lineOfSecond = await allocate(itemA.id, partial.id, 20);
    await prisma.purchaseOrder.updateMany({ where: { items: { some: { id: lineOfSecond } } }, data: { status: "CANCELLED", cancelled_at: new Date(), cancelled_by: "estimate.test" } });
    await allocate(itemB.id, over.id, 80);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    const byId = new Map(data.rows.map((row) => [row.work_order_id, row]));
    expect(byId.get(partial.id)).toMatchObject({ quantity: 100, allocated_qty: 50, remaining_qty: 50 });
    expect(byId.get(over.id)).toMatchObject({ quantity: 50, allocated_qty: 80, remaining_qty: 0 });
    expect(byId.get(open.id)).toMatchObject({ quantity: 70, allocated_qty: 0, remaining_qty: 70 });
  });
});

describe("getUnitPurchaseEstimate: the stages (BR9)", () => {
  async function unitInStage(month: number, stage: "DRAFT" | "WAITING_APPROVAL" | "REVISION_REQUIRED" | "CONFIRMED_EMPTY"): Promise<SignOffUnit> {
    const unit = groupUnit("FP_LOCAL", month, STAGE_YEAR);
    if (stage === "CONFIRMED_EMPTY") {
      await setRecommendationStage(unit, "CONFIRMED_EMPTY", { approver: APPROVER_SIGNER });
      return unit;
    }
    const item = await pricedItem(`PES${month}`, "FP_LOCAL", { unitPrice: 2, currency: "IDR" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    if (stage === "DRAFT") await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { status: "DRAFT" } });
    else if (stage === "WAITING_APPROVAL") await setRecommendationStage(unit, "WAITING_APPROVAL", { maker: MAKER_SIGNER });
    else await setRecommendationStage(unit, "REVISION_REQUIRED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER, allocations: [{ workOrderId: wo.id, poItemId: await emptyLine(item.id, 6), allocatedQty: 6 }] });
    return unit;
  }

  test.each([["DRAFT", 1], ["WAITING_APPROVAL", 2], ["REVISION_REQUIRED", 3], ["CONFIRMED_EMPTY", 4]] as const)(
    "Given stage %s, then the read gives rows_state NOT_APPROVED, no rows, and the stage",
    async (stage, month) => {
      const unit = await unitInStage(month, stage);

      const data = await read(unit);

      expect(data).toMatchObject({ flow: "RECOMMENDATION", stage, rows_state: "NOT_APPROVED", rows: [], legacy_finished: null });
      expect(data.totals).toMatchObject({ row_count: 0, priced_count: 0, unpriced_count: 0, by_currency: [], idr_total: 0, missing_rate_currencies: [] });
    },
  );
});

describe("getUnitPurchaseEstimate: legacy units (BR7, AC10)", () => {
  test("AC10 Given a finished legacy unit, then the read gives flow LEGACY, its APPROVED WOs, and no signers", async () => {
    const unit = groupUnit("FP_LOCAL", 11, LEGACY_YEAR);
    const item = await pricedItem("PEG1", "FP_LOCAL", { unitPrice: 3, currency: "IDR" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    await allocate(item.id, wo.id, 10);
    await markLegacyUnits([unit]);

    const data = await read(unit);

    expect(data).toMatchObject({ flow: "LEGACY", stage: null, legacy_finished: true, rows_state: "AVAILABLE", maker: null, approver: null, maker_stale: false });
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toMatchObject({ work_order_id: wo.id, quantity: 10, allocated_qty: 10, remaining_qty: 0, estimate: 30 });
  });

  test("Given an unfinished legacy unit, then the read gives LEGACY_OPEN and no rows", async () => {
    const unit = groupUnit("FP_LOCAL", 10, LEGACY_YEAR);
    const item = await pricedItem("PEG2", "FP_LOCAL", { unitPrice: 3, currency: "IDR" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    await allocate(item.id, wo.id, 4);
    await markLegacyUnits([unit]);

    const data = await read(unit);

    expect(data).toMatchObject({ flow: "LEGACY", stage: null, legacy_finished: false, rows_state: "LEGACY_OPEN", rows: [], maker: null, approver: null });
  });
});

describe("getUnitPurchaseEstimate: the signers (BR6, AC9)", () => {
  test("AC9 Given level 1 by Rina (PPIC) and level 2 by Budi (Manager SC), then both names come back and maker_stale is false", async () => {
    const unit = groupUnit("FFO", 3, YEAR);
    const item = await pricedItem("PE9A", "FFO", { unitPrice: 1, currency: "IDR" });
    await approvedWorkOrder(item.id, 10, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });

    const data = await read(unit);

    expect(data.maker).toMatchObject({ signer_name: "Rina (PPIC)", signer_email: MAKER_SIGNER.email });
    expect(data.approver).toMatchObject({ signer_name: "Budi (Manager SC)", signer_email: APPROVER_SIGNER.email });
    expect(data.maker_stale).toBe(false);
  });

  test("Given a content change after the level-1 signature, then maker_stale is true", async () => {
    const unit = groupUnit("FFO", 4, YEAR);
    const item = await pricedItem("PE9B", "FFO", { unitPrice: 1, currency: "IDR" });
    const wo = await approvedWorkOrder(item.id, 10, unit);
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });
    await setQuantity(wo.id, 11);

    const data = await read(unit);

    expect(data.maker_stale).toBe(true);
    expect(data.maker?.signer_name).toBe("Rina (PPIC)");
  });
});

describe("getUnitPurchaseEstimate: the unit options (D3)", () => {
  test("holds the four planning groups, Discontinue, and the Prodev units of the month, each with kind_group", async () => {
    const seeded = await seedProjection("PE-OPT", [{ key: "PEO", bom: [{ component: await createRmItem("PEO-RM"), quantity: 1 }] }]);
    const unit = groupUnit("FFO", LAUNCH.month, LAUNCH.year);

    const data = await read(unit);

    const options = data.unit_options;
    for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const) {
      expect(options).toContainEqual(expect.objectContaining({ unit: { kind: "RM_GROUP", key: group, month: LAUNCH.month, year: LAUNCH.year }, kind_group: "RM_GROUP" }));
    }
    expect(options).toContainEqual(expect.objectContaining({ unit: { kind: "DISCONTINUE", key: "DISCONTINUE", month: LAUNCH.month, year: LAUNCH.year }, kind_group: "DISCONTINUE", label: "Discontinue Juni 2031" }));
    expect(options).toContainEqual(expect.objectContaining({ unit: { kind: "PRODEV", key: seeded.projection.id, month: LAUNCH.month, year: LAUNCH.year }, kind_group: "PRODEV" }));
    expect(options.length).toBeGreaterThanOrEqual(6);
    expect(data.unit).toEqual({ kind: "RM_GROUP", key: "FFO", month: LAUNCH.month, year: LAUNCH.year });
  });

  test("Given a Prodev unit of a Projection that does not exist, then the read answers 404 inside the snapshot", async () => {
    const query = QueryRecommendationPurchaseEstimateSchema.parse({ kind: "PRODEV", key: UNKNOWN_ID, month: "6", year: "2031" });

    await expect(getUnitPurchaseEstimate(query)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
  });
});

describe("getUnitPurchaseEstimate: the statements (D09)", () => {
  /** WOs of an IDR price, a USD price with a snapshot, and no price, plus `extra` more of the IDR and USD kinds. */
  async function sizedUnit(month: number, extra: number): Promise<SignOffUnit> {
    const unit = groupUnit("FP_IMPORT", month, COUNT_YEAR);
    const snapshot = await createRate({ usd: 16250, fetchedAt: new Date("2026-12-01T00:00:00Z") });
    const idr: PriceSpec = { unitPrice: 10, currency: "IDR" };
    const usd: PriceSpec = { unitPrice: 1.5, currency: "USD" };
    const prices: Array<PriceSpec | null> = [idr, usd, null, ...Array.from({ length: extra }, (_, index) => (index % 2 === 0 ? idr : usd))];
    for (const [index, price] of prices.entries()) {
      const item = await pricedItem(`PEC${month}-${index}`, "FP_IMPORT", price);
      const wo = await approvedWorkOrder(item.id, 3, unit);
      if (price?.currency === "USD") await setSnapshot(wo.id, snapshot.id);
    }
    await setRecommendationStage(unit, "APPROVED", { maker: MAKER_SIGNER, approver: APPROVER_SIGNER });
    return unit;
  }

  test("the statement count is equal for 3 rows and for 60 rows", async () => {
    const small = await sizedUnit(1, 0);
    const large = await sizedUnit(2, 57);

    const smallCount = await statementsOf(() => getUnitPurchaseEstimate(queryOf(small)));
    const largeCount = await statementsOf(() => getUnitPurchaseEstimate(queryOf(large)));

    expect((await read(small)).rows).toHaveLength(3);
    expect((await read(large)).rows).toHaveLength(60);
    expect(largeCount).toBe(smallCount);
  });
});

// --- The pure build (D5, D6, D7, L373) ---

const NOW = Date.UTC(2027, 0, 15);
const rate = (spec: { usd?: number; cny?: number; eur?: number; jpy?: number | null; at?: number }): RateSource => ({
  usd_sell: new Prisma.Decimal(spec.usd ?? 16000), cny_sell: new Prisma.Decimal(spec.cny ?? 2200), eur_sell: new Prisma.Decimal(spec.eur ?? 17500),
  jpy_sell: spec.jpy === null ? null : new Prisma.Decimal(spec.jpy ?? 110), fetched_at: new Date(spec.at ?? NOW),
});
let rowSequence = 0;
type SourceInput = Partial<Omit<EstimateSourceRow, "quantity" | "unit_price" | "currency">> & { quantity: string; unit_price?: string | null; currency?: string | null };
const source = (over: SourceInput): EstimateSourceRow => {
  rowSequence += 1;
  const { quantity, unit_price, currency, allocated_qty, ...rest } = over;
  return {
    work_order_id: rowSequence, item_id: `00000000-0000-4000-8000-${String(rowSequence).padStart(12, "0")}`, sku: `S${rowSequence}`, name: `Item ${rowSequence}`, unit_name: "KG",
    quantity: new Prisma.Decimal(quantity), allocated_qty: allocated_qty ?? new Prisma.Decimal(0), exchange_rate_history_id: null,
    supplier_name: unit_price === null || unit_price === undefined ? null : "Supplier", unit_price: unit_price === null || unit_price === undefined ? null : new Prisma.Decimal(unit_price),
    currency: unit_price === null || unit_price === undefined ? null : currency ?? "IDR", min_buy: null, ...rest,
  };
};

describe("buildPurchaseEstimate: money (D5, S10, D07)", () => {
  test("rounds each row half up to 2 decimals and each total is the sum of the rounded rows", () => {
    const rows = [source({ quantity: "1", unit_price: "0.0050" }), source({ quantity: "1", unit_price: "0.0050" }), source({ quantity: "3", unit_price: "0.0016" })];

    const { rows: built, totals } = buildPurchaseEstimate(rows, new Map(), null, NOW);

    expect(built.map((row) => row.estimate)).toEqual([0.01, 0.01, 0]);
    expect(totals.by_currency).toEqual([{ currency: "IDR", amount: 0.02 }]);
    expect(totals.idr_total).toBe(0.02);
  });

  test("the IDR value of a foreign row is the rounded estimate times the rate, rounded half up again", () => {
    const snapshot = new Map([["snap", rate({ usd: 16250.5 })]]);
    const rows = [source({ quantity: "1", unit_price: "0.0100", currency: "USD", exchange_rate_history_id: "snap" })];

    const { rows: built, totals } = buildPurchaseEstimate(rows, snapshot, null, NOW);

    expect(built[0]).toMatchObject({ estimate: 0.01, idr_value: 162.51 });
    expect(totals.idr_total).toBe(162.51);
  });

  test("by_currency lists IDR first, then the other currency codes in order", () => {
    const live = rate({ usd: 16000, cny: 2200, eur: 17500 });
    const rows = [
      source({ quantity: "1", unit_price: "5", currency: "USD" }), source({ quantity: "1", unit_price: "5", currency: "EUR" }),
      source({ quantity: "1", unit_price: "5", currency: "CNY" }), source({ quantity: "1", unit_price: "5", currency: "IDR" }),
    ];

    const { totals } = buildPurchaseEstimate(rows, new Map(), live, NOW);

    expect(totals.by_currency.map((entry) => entry.currency)).toEqual(["IDR", "CNY", "EUR", "USD"]);
    expect(totals.idr_total).toBe(5 + 5 * 2200 + 5 * 17500 + 5 * 16000);
  });

  test("a Decimal above Number.MAX_SAFE_INTEGER throws before toNumber (L373)", () => {
    const rows = [source({ quantity: "9007199254740991", unit_price: "2" })];

    expect(() => buildPurchaseEstimate(rows, new Map(), null, NOW)).toThrow();
  });

  test("a Decimal at the bound is accepted", () => {
    const rows = [source({ quantity: "9007199254740991", unit_price: "1" })];

    const { rows: built } = buildPurchaseEstimate(rows, new Map(), null, NOW);

    expect(built[0]?.estimate).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("remaining_qty is the quantity minus the allocated quantity and never below 0", () => {
    const rows = [
      source({ quantity: "100", allocated_qty: new Prisma.Decimal(50), unit_price: "1" }),
      source({ quantity: "50", allocated_qty: new Prisma.Decimal(80), unit_price: "1" }),
    ];

    const { rows: built } = buildPurchaseEstimate(rows, new Map(), null, NOW);

    expect(built.map((row) => [row.allocated_qty, row.remaining_qty])).toEqual([[50, 50], [80, 0]]);
  });
});

describe("buildPurchaseEstimate: the rate (D6)", () => {
  test("the live rate is stale when it is older than RATE_STALE_MS; the snapshot rate is never stale", () => {
    const fresh = rate({ usd: 16400, at: NOW - RATE_STALE_MS });
    const old = rate({ usd: 16400, at: NOW - RATE_STALE_MS - 1 });
    const rows = [source({ quantity: "1", unit_price: "1", currency: "USD" })];
    const snapshot = new Map([["snap", rate({ usd: 16250, at: NOW - 30 * RATE_STALE_MS })]]);

    expect(buildPurchaseEstimate(rows, new Map(), fresh, NOW).rows[0]?.rate).toMatchObject({ source: "LIVE", stale: false });
    expect(buildPurchaseEstimate(rows, new Map(), old, NOW).rows[0]?.rate).toMatchObject({ source: "LIVE", stale: true });
    const withSnapshot = [source({ quantity: "1", unit_price: "1", currency: "USD", exchange_rate_history_id: "snap" })];
    expect(buildPurchaseEstimate(withSnapshot, snapshot, old, NOW).rows[0]?.rate).toMatchObject({ source: "SNAPSHOT", stale: false, value: 16250 });
  });

  test("a snapshot rate of 0 falls back to the live rate; a snapshot id without a row does too", () => {
    const rows = [
      source({ quantity: "1", unit_price: "1", currency: "USD", exchange_rate_history_id: "zero" }),
      source({ quantity: "1", unit_price: "1", currency: "USD", exchange_rate_history_id: "gone" }),
    ];

    const { rows: built } = buildPurchaseEstimate(rows, new Map([["zero", rate({ usd: 0 })]]), rate({ usd: 16400 }), NOW);

    expect(built.map((row) => row.rate?.source)).toEqual(["LIVE", "LIVE"]);
  });

  test("no master row is no error: the foreign row has no rate and the currency is missing", () => {
    const rows = [source({ quantity: "2", unit_price: "5", currency: "USD" }), source({ quantity: "1", unit_price: "5", currency: "IDR" })];

    const { rows: built, totals } = buildPurchaseEstimate(rows, new Map(), null, NOW);

    expect(built[0]).toMatchObject({ estimate: 10, rate: null, idr_value: null });
    expect(totals).toMatchObject({ idr_total: null, missing_rate_currencies: ["USD"], rate_sources: [] });
  });

  test("a JPY master row without jpy_sell gives no JPY rate", () => {
    const rows = [source({ quantity: "1", unit_price: "5", currency: "JPY" })];

    const { totals } = buildPurchaseEstimate(rows, new Map(), rate({ jpy: null }), NOW);

    expect(totals.missing_rate_currencies).toEqual(["JPY"]);
  });

  test("a row without a price counts as unpriced and adds nothing to the sums", () => {
    const rows = [source({ quantity: "9", unit_price: null }), source({ quantity: "2", unit_price: "5" })];

    const { totals } = buildPurchaseEstimate(rows, new Map(), null, NOW);

    expect(totals).toMatchObject({ row_count: 2, priced_count: 1, unpriced_count: 1, idr_total: 10 });
  });
});



describe("the row bound (S22, D10)", () => {
  const period = { month: 3, year: COUNT_YEAR };

  async function approvedIds(count: number): Promise<number[]> {
    const ids: number[] = [];
    // One WO per item and period (the general WO is unique per item).
    for (let index = 0; index < count; index += 1) {
      const item = await pricedItem(`PEL${index}`, "FP_IMPORT", { unitPrice: 10, currency: "IDR" });
      ids.push((await approvedWorkOrder(item.id, 1, period)).id);
    }
    return ids;
  }

  test("the bound is 2,000 rows", () => {
    expect(PURCHASE_ESTIMATE_MAX_ROWS).toBe(2_000);
  });

  test("Given one WO above the bound, then the read throws PURCHASE_ESTIMATE_TOO_LARGE (422) and loads nothing", async () => {
    const ids = await approvedIds(3);

    const error = await prisma
      .$transaction((tx) => loadUnitPurchaseEstimate(tx, ids, 2))
      .then(() => null, (thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({
      statusCode: 422, code: "PURCHASE_ESTIMATE_TOO_LARGE",
      message: "Unit ini punya lebih dari 2.000 WO yang disetujui; estimasi tidak dapat dimuat.",
    });
  });

  test("Given exactly the bound, then the read passes", async () => {
    const ids = await approvedIds(2);

    const { rows, totals } = await prisma.$transaction((tx) => loadUnitPurchaseEstimate(tx, ids, 2));

    expect(rows).toHaveLength(2);
    expect(totals.row_count).toBe(2);
  });
});
