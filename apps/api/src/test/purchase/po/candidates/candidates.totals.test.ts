import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { ResponsePurchaseRmCandidateBucketSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { listApprovers } from "../../../../modules/application/purchase/po/candidates/candidates.approvers.service.js";
import * as totalsShared from "../../../../modules/application/purchase/po/candidates/candidates.totals.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupRecommendationStages, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { createPoLine } from "./prodev-source.fixture.js";

// T48 (recommendation approval be-legacy): `GET candidates/<category>` is the read of the purchase totals (README BR21, BR27, R25,
// R36; flow.md → Kandidat WO totals A19; api.md → Legacy endpoints). A holder of `forecast:rm:submit` or `forecast:rm:approve`
// reads every WO that is APPROVED or holds an allocation in a unit of the new flow, with the approved, allocated, and remaining
// sums and the flow of its unit; a legacy unit keeps its old rows and its old drop. A token with only old candidate keys sees
// unfinished legacy units only. The periods of this file are in 2039, far from the periods of the other files.
const EMAIL = "wosg.totals@wosg.test";
const BASE = "/api/app/purchase/po/candidates/general/local";
const MIXED = { month: 4, year: 2039 };
const WAITING = { month: 5, year: 2039 };
const CANCELLED = { month: 6, year: 2039 };
const FINISHED = { month: 7, year: 2039 };
const ONE = { month: 8, year: 2039 };
const MANY = { month: 9, year: 2039 };
const NOT_RELEASED = { month: 10, year: 2039 };
const PRICED = { month: 11, year: 2039 };
const SNAPSHOT = { month: 12, year: 2039 };
const PAST_SCAN = { month: 1, year: 2040 };
const PAST_SCAN_FEW = { month: 2, year: 2040 };

const FORECAST_SUBMIT = "forecast:rm:submit";
const FORECAST_APPROVE = "forecast:rm:approve";
const LOCAL_APPROVE = "purchase:po:local:candidate-approve";
const tokens = new Map<string, string>();
async function tokenOf(...perms: string[]): Promise<string> {
  const key = perms.join(",");
  const cached = tokens.get(key);
  if (cached) return cached;
  const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
  tokens.set(key, token);
  return token;
}
const forecastActor = (perms: string[]): RequestUser => ({ id: TEST_STAFF_ID, role: "staff", perms, email: EMAIL, is_system: false });

async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupRecommendationStages();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

let sequence = 0;
const nextKey = () => `tt${(sequence += 1)}`;
type Period = { month: number; year: number };
const unitOf = (period: Period): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", ...period });

/** A PO line (any PO status) that allocates `qty` of a WO of an item; returns the PO line id. */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
  return item.id;
}
/** An empty PO line that a stage fixture allocates into. */
async function emptyLine(itemId: string, orderedQty: number) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [], orderedQty });
  return item.id;
}

const list = (token: string | null, period: Period) =>
  app.request(`${BASE}?month=${period.month}&year=${period.year}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const rowsOf = async (res: Response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(((await res.json()) as { data: unknown }).data);
const rowOf = <Row extends { work_order_id: number }>(rows: Row[], id: number): Row | undefined => rows.find((row) => row.work_order_id === id);
const codeOf = async (res: Response) => ((await res.json()) as { code?: string }).code;

describe("access: the key set of the read (BR21, AC28b)", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    expect((await list(null, MIXED)).status).toBe(401);
  });

  test("AC28b: Given a token with only purchase:po:local:read, then 403", async () => {
    expect((await list(await tokenOf("purchase:po:local:read"), MIXED)).status).toBe(403);
  });

  test("403 for the candidate key of another category", async () => {
    expect((await list(await tokenOf("purchase:po:import:candidate-approve"), MIXED)).status).toBe(403);
  });

  test("403 for a token with a forecast read key that is neither of the two (forecast:rm:read)", async () => {
    expect((await list(await tokenOf("forecast:rm:read"), MIXED)).status).toBe(403);
  });

  test("a holder of forecast:rm:submit and a holder of forecast:rm:approve both get 200 (R36)", async () => {
    expect((await list(await tokenOf(FORECAST_SUBMIT), MIXED)).status).toBe(200);
    expect((await list(await tokenOf(FORECAST_APPROVE), MIXED)).status).toBe(200);
  });
});

describe("N9: 503 before the backfill", () => {
  test("Given approval_released_at is null, then the read answers 503 RECOMMENDATION_NOT_RELEASED, also for a holder of a key", async () => {
    expect((await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).approval_released_at).toBeNull();

    const res = await list(await tokenOf(FORECAST_SUBMIT), NOT_RELEASED);

    expect(res.status).toBe(503);
    expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
  });
});

describe("totals of the new flow (BR21, A19, AC49)", () => {
  useApprovalRelease();

  /**
   * One category and period with: a new-flow unit (FP_LOCAL) that holds an APPROVED WO of 100 kg with 40 kg allocated, an APPROVED WO
   * of 50 kg that is fully allocated, and a DRAFT WO of 80 kg that a revision left with 60 kg allocated; and a legacy unit
   * (DISCONTINUE) that holds an open DRAFT WO of 30 kg and an APPROVED WO of 20 kg with 5 kg allocated.
   * The read decides by the status and the allocation rows of each WO, not by the stage of the unit.
   */
  async function mixed() {
    // One at a time: the item fixture upserts the shared unit row.
    const itemA = await createItemRm("TMA", "FP_LOCAL");
    const itemB = await createItemRm("TMB", "FP_LOCAL");
    const itemC = await createItemRm("TMC", "FP_LOCAL");
    const itemD = await createItemRm("TMD", "FP_LOCAL");
    const itemF = await createItemRm("TMF", "FP_LOCAL");
    const a = await createWorkOrder(itemA.id, 100, { period: MIXED, status: "APPROVED" });
    const b = await createWorkOrder(itemB.id, 50, { period: MIXED, status: "APPROVED" });
    const c = await createWorkOrder(itemC.id, 80, { period: MIXED });
    await allocate(itemA.id, a.id, 40);
    await allocate(itemB.id, b.id, 50);
    await setRecommendationStage(unitOf(MIXED), "REVISION_REQUIRED", { allocations: [{ workOrderId: c.id, poItemId: await emptyLine(itemC.id, 60), allocatedQty: 60 }] });
    const d = await createWorkOrder(itemD.id, 30, { period: MIXED, source: "DISCONTINUE" });
    const f = await createWorkOrder(itemF.id, 20, { period: MIXED, source: "DISCONTINUE", status: "APPROVED" });
    await allocate(itemF.id, f.id, 5);
    await submitUnitsOf([d.id, f.id]);
    return { a, b, c, d, f };
  }

  test("BR21, A19, PF7: Given the mixed fixture, then each row holds its approved, allocated, and remaining sums and the flow of its unit", async () => {
    const { a, b, c, d, f } = await mixed();

    const res = await list(await tokenOf(FORECAST_SUBMIT), MIXED);

    expect(res.status).toBe(200);
    const rows = await rowsOf(res);
    expect(rows.map((row) => row.work_order_id).sort()).toEqual([a.id, b.id, c.id, d.id, f.id].sort());
    expect(rowOf(rows, a.id)).toMatchObject({ approved_qty: 100, allocated_qty: 40, remaining_qty: 60, work_order_flow: "RECOMMENDATION", work_order_status: "APPROVED", work_order_released: false });
    expect(rowOf(rows, b.id)).toMatchObject({ approved_qty: 50, allocated_qty: 50, remaining_qty: 0, work_order_flow: "RECOMMENDATION" });
    expect(rowOf(rows, c.id)).toMatchObject({ approved_qty: 60, allocated_qty: 60, remaining_qty: 0, work_order_quantity: 80, work_order_status: "DRAFT", work_order_flow: "RECOMMENDATION" });
    expect(rowOf(rows, d.id)).toMatchObject({ approved_qty: 30, allocated_qty: 0, remaining_qty: 30, work_order_flow: "LEGACY" });
    expect(rowOf(rows, f.id)).toMatchObject({ approved_qty: 20, allocated_qty: 5, remaining_qty: 15, work_order_flow: "LEGACY" });
  });

  test("the permission filter: a holder of forecast:rm:approve reads the same rows as a holder of forecast:rm:submit", async () => {
    const { a, b, c } = await mixed();

    const bySubmit = await rowsOf(await list(await tokenOf(FORECAST_SUBMIT), MIXED));
    const byApprove = await rowsOf(await list(await tokenOf(FORECAST_APPROVE), MIXED));

    expect(byApprove.map((row) => row.work_order_id).sort()).toEqual(bySubmit.map((row) => row.work_order_id).sort());
    for (const id of [a.id, b.id, c.id]) expect(rowOf(byApprove, id)?.work_order_flow).toBe("RECOMMENDATION");
  });

  test("R25: a token with only an old candidate key sees the unfinished legacy unit and no row of the new flow", async () => {
    const { a, b, c, d, f } = await mixed();

    const res = await list(await tokenOf(LOCAL_APPROVE), MIXED);

    expect(res.status).toBe(200);
    const ids = (await rowsOf(res)).map((row) => row.work_order_id).sort();
    expect(ids).toEqual([d.id, f.id].sort());
    expect(ids).not.toContain(a.id);
    expect(ids).not.toContain(b.id);
    expect(ids).not.toContain(c.id);
  });

  test("Given a DRAFT WO without an allocation in a WAITING_APPROVAL unit, then it is not in the totals", async () => {
    const item = await createItemRm("TW1", "FP_LOCAL");
    const wo = await createWorkOrder(item.id, 40, { period: WAITING });
    await setRecommendationStage(unitOf(WAITING), "WAITING_APPROVAL");

    const rows = await rowsOf(await list(await tokenOf(FORECAST_SUBMIT), WAITING));

    expect(rowOf(rows, wo.id)).toBeUndefined();
  });

  test("Given a DRAFT WO of a REVISION_REQUIRED unit whose only allocation is fully cancelled, then it is in the scope with approved and allocated sums of 0", async () => {
    const item = await createItemRm("TC1", "FP_LOCAL");
    const wo = await createWorkOrder(item.id, 80, { period: CANCELLED });
    await setRecommendationStage(unitOf(CANCELLED), "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: await emptyLine(item.id, 60), allocatedQty: 60, cancelledQty: 60 }] });

    const rows = await rowsOf(await list(await tokenOf(FORECAST_SUBMIT), CANCELLED));

    expect(rowOf(rows, wo.id)).toMatchObject({ approved_qty: 0, allocated_qty: 0, remaining_qty: 0, work_order_quantity: 80, work_order_flow: "RECOMMENDATION" });
  });

  test("AC49: Given a REVISION_REQUIRED unit with 60 kg allocated, then the holder of a forecast key sees 60 approved and 60 allocated, and a Purchase token with only candidate keys gets 403 (AC28d)", async () => {
    const item = await createItemRm("T49", "FP_LOCAL");
    const wo = await createWorkOrder(item.id, 80, { period: CANCELLED });
    await setRecommendationStage(unitOf(CANCELLED), "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: await emptyLine(item.id, 60), allocatedQty: 60 }] });

    const forecast = await rowsOf(await list(await tokenOf(FORECAST_APPROVE), CANCELLED));
    const purchase = await list(await tokenOf(LOCAL_APPROVE, "purchase:po:local:read"), CANCELLED);

    expect(rowOf(forecast, wo.id)).toMatchObject({ approved_qty: 60, allocated_qty: 60, remaining_qty: 0 });
    expect(purchase.status).toBe(403);
  });

  test("AC28d: Given every legacy unit of the category is finished, then an old-key token gets 403 and a forecast key gets 200 with the totals of the new flow", async () => {
    const finishedItem = await createItemRm("TF1", "FP_LOCAL");
    const finished = await createWorkOrder(finishedItem.id, 10, { period: FINISHED, source: "DISCONTINUE", status: "APPROVED" });
    await allocate(finishedItem.id, finished.id, 10);
    await submitUnitsOf([finished.id]);
    const newItem = await createItemRm("TF2", "FP_LOCAL");
    const fresh = await createWorkOrder(newItem.id, 100, { period: FINISHED, status: "APPROVED" });
    await allocate(newItem.id, fresh.id, 40);

    const old = await list(await tokenOf(LOCAL_APPROVE, "purchase:po:local:read"), FINISHED);
    const forecast = await list(await tokenOf(FORECAST_SUBMIT), FINISHED);

    expect(old.status).toBe(403);
    expect(await codeOf(old)).toBe("FORBIDDEN");
    expect(forecast.status).toBe(200);
    const rows = await rowsOf(forecast);
    expect(rows.map((row) => row.work_order_id)).toEqual([fresh.id]);
    expect(rows[0]).toMatchObject({ approved_qty: 100, allocated_qty: 40, remaining_qty: 60, work_order_flow: "RECOMMENDATION" });
  });
});

describe("S05: supplier price data of the rows (L1-R1-F3)", () => {
  useApprovalRelease();
  const PURCHASE_READ = "purchase:po:local:read";

  /** A new-flow APPROVED WO with a locked rate and a priced supplier link, and an open legacy WO of an item with its own price. */
  async function priced() {
    const itemA = await createItemRm("TPA", "FP_LOCAL");
    const itemB = await createItemRm("TPB", "FP_LOCAL");
    await prisma.itemSupplier.updateMany({ where: { item_id: { in: [itemA.id, itemB.id] } }, data: { unit_price: 1234.5, currency: "USD", min_buy: 7 } });
    const rate = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 110, fetched_at: new Date() } });
    const flow = await createWorkOrder(itemA.id, 100, { period: PRICED, status: "APPROVED" });
    await prisma.rMWorkOrder.update({ where: { id: flow.id }, data: { exchange_rate_history_id: rate.id } });
    await allocate(itemA.id, flow.id, 40);
    const legacy = await createWorkOrder(itemB.id, 30, { period: PRICED, source: "DISCONTINUE" });
    await submitUnitsOf([legacy.id]);
    return { flow, legacy, rate };
  }
  const rawRows = async (res: Response) => ((await res.json()) as { data: Array<Record<string, unknown>> }).data;
  const rawRowOf = (rows: Array<Record<string, unknown>>, id: number) => rows.find((row) => row.work_order_id === id);
  // L1-R2-F2: null means hidden. A price of 0 in IDR would read as a real price.
  const STRIPPED = { unit_price: null, currency: null, min_buy: null, locked_rate: null };

  test("a token with only forecast keys gets the totals and no supplier price, currency, minimum, or locked rate, in the raw response", async () => {
    const { flow, legacy, rate } = await priced();
    try {
      const res = await list(await tokenOf(FORECAST_SUBMIT), PRICED);

      expect(res.status).toBe(200);
      const text = JSON.stringify(await res.clone().json());
      const rows = await rawRows(res);
      expect(rawRowOf(rows, flow.id)).toMatchObject({ approved_qty: 100, allocated_qty: 40, remaining_qty: 60, work_order_flow: "RECOMMENDATION", ...STRIPPED });
      expect(rawRowOf(rows, legacy.id)).toMatchObject({ approved_qty: 30, work_order_flow: "LEGACY", ...STRIPPED });
      expect(text).not.toContain("1234.5");
      expect(text).not.toContain("16000");
    } finally {
      await cleanup();
      await prisma.exchangeRateHistory.delete({ where: { id: rate.id } });
    }
  });

  test("a token that also holds the read key of the category gets the price data; the read key of another category does not", async () => {
    const { flow, legacy, rate } = await priced();
    try {
      const own = await rawRows(await list(await tokenOf(FORECAST_SUBMIT, PURCHASE_READ), PRICED));
      const other = await rawRows(await list(await tokenOf(FORECAST_SUBMIT, "purchase:po:import:read"), PRICED));

      expect(rawRowOf(own, flow.id)).toMatchObject({ unit_price: 1234.5, currency: "USD", min_buy: 7 });
      expect(rawRowOf(own, flow.id)?.locked_rate).not.toBeNull();
      expect(rawRowOf(own, legacy.id)).toMatchObject({ unit_price: 1234.5, currency: "USD", min_buy: 7 });
      expect(rawRowOf(other, flow.id)).toMatchObject(STRIPPED);
    } finally {
      await cleanup();
      await prisma.exchangeRateHistory.delete({ where: { id: rate.id } });
    }
  });

  test("a legacy candidate key keeps the price of the legacy rows, as before T48", async () => {
    const { flow, legacy, rate } = await priced();
    try {
      const rows = await rawRows(await list(await tokenOf(LOCAL_APPROVE), PRICED));

      expect(rawRowOf(rows, legacy.id)).toMatchObject({ unit_price: 1234.5, currency: "USD", min_buy: 7 });
      expect(rawRowOf(rows, flow.id)).toBeUndefined();
    } finally {
      await cleanup();
      await prisma.exchangeRateHistory.delete({ where: { id: rate.id } });
    }
  });
});

describe("S05: the price access of a row follows the flow of the row (L1-R2-F3)", () => {
  useApprovalRelease();
  const LOCAL_CORRECTION = "purchase:po:local:candidate-correction";
  const rawRows = async (res: Response) => ((await res.json()) as { data: Array<Record<string, unknown>> }).data;
  const rawRowOf = (rows: Array<Record<string, unknown>>, id: number) => rows.find((row) => row.work_order_id === id);
  const STRIPPED = { unit_price: null, currency: null, min_buy: null, locked_rate: null };

  async function priced() {
    const itemA = await createItemRm("TRA", "FP_LOCAL");
    const itemB = await createItemRm("TRB", "FP_LOCAL");
    await prisma.itemSupplier.updateMany({ where: { item_id: { in: [itemA.id, itemB.id] } }, data: { unit_price: 1234.5, currency: "USD", min_buy: 7 } });
    const flow = await createWorkOrder(itemA.id, 100, { period: PRICED, status: "APPROVED" });
    await allocate(itemA.id, flow.id, 40);
    const legacy = await createWorkOrder(itemB.id, 30, { period: PRICED, source: "DISCONTINUE" });
    await submitUnitsOf([legacy.id]);
    return { flow, legacy };
  }

  for (const candidateKey of [LOCAL_APPROVE, LOCAL_CORRECTION]) {
    test(`a token with forecast:rm:submit and ${candidateKey} gets the price of the legacy row only; the row of the new flow stays hidden`, async () => {
      const { flow, legacy } = await priced();

      const rows = await rawRows(await list(await tokenOf(FORECAST_SUBMIT, candidateKey), PRICED));

      expect(rawRowOf(rows, legacy.id)).toMatchObject({ work_order_flow: "LEGACY", unit_price: 1234.5, currency: "USD", min_buy: 7 });
      expect(rawRowOf(rows, flow.id)).toMatchObject({ work_order_flow: "RECOMMENDATION", ...STRIPPED });
    });
  }

  test("a token with the read key of the category gets the price of both rows, with or without a candidate key", async () => {
    const { flow, legacy } = await priced();

    for (const keys of [[FORECAST_SUBMIT, "purchase:po:local:read"], [FORECAST_SUBMIT, "purchase:po:local:read", LOCAL_APPROVE]]) {
      const rows = await rawRows(await list(await tokenOf(...keys), PRICED));
      expect(rawRowOf(rows, flow.id)).toMatchObject({ unit_price: 1234.5, currency: "USD", min_buy: 7 });
      expect(rawRowOf(rows, legacy.id)).toMatchObject({ unit_price: 1234.5, currency: "USD", min_buy: 7 });
    }
  });
});

describe("one snapshot per read (L1-R1-F5)", () => {
  useApprovalRelease();

  test("A19, AC49: Given a writer approves a DRAFT WO and adds 20 kg of allocation between the status read and the allocation read, then the row shows one state: DRAFT with 60 kg", async () => {
    const item = await createItemRm("TS1", "FP_LOCAL");
    const wo = await createWorkOrder(item.id, 80, { period: SNAPSHOT });
    const { allocations } = await setRecommendationStage(unitOf(SNAPSHOT), "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: await emptyLine(item.id, 80), allocatedQty: 60 }] });
    const original = totalsShared.loadAllocatedTotals;
    let fired = 0;
    const spy = spyOn(totalsShared, "loadAllocatedTotals").mockImplementation(async (...args) => {
      fired += 1;
      if (fired === 1) {
        // The writer commits on its own connection: the WO becomes APPROVED and the allocation grows to 80 kg.
        // One transaction: the state "DRAFT with 80 kg" is never committed (L1-R2-F5).
        await prisma.$transaction([
          prisma.pOWorkOrderAllocation.update({ where: { id: allocations[0]!.id }, data: { allocated_qty: 80 } }),
          prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), version: { increment: 1 } } }),
        ]);
      }
      return original(...args);
    });
    try {
      const rows = await listCandidates("LOCAL", SNAPSHOT, forecastActor([FORECAST_SUBMIT]));

      expect(fired).toBeGreaterThan(0);
      // The state before the writer: DRAFT, 60 kg placed. The state after: APPROVED, 80 kg. A row with DRAFT and 80 kg never existed.
      expect(rows.find((row) => row.work_order_id === wo.id)).toMatchObject({ work_order_status: "DRAFT", approved_qty: 60, allocated_qty: 60, remaining_qty: 0 });
    } finally {
      spy.mockRestore();
    }
    // Control: the writer did commit, so the next read shows the state after it.
    const after = await listCandidates("LOCAL", SNAPSHOT, forecastActor([FORECAST_SUBMIT]));
    expect(after.find((row) => row.work_order_id === wo.id)).toMatchObject({ work_order_status: "APPROVED", approved_qty: 80, allocated_qty: 80, remaining_qty: 0 });
  });
});

/** `count` DRAFT WOs of `count` items (one new-flow unit) in a period, in chunks. The items sort before "ZZZ" by name. */
async function bulkDraftWorkOrders(count: number, period: Period): Promise<void> {
  const template = await createItemRm("TPAST", "FP_LOCAL");
  const source = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: template.id, is_preferred: true } });
  const CHUNK = 2000;
  for (let from = 0; from < count; from += CHUNK) {
    const skus = Array.from({ length: Math.min(CHUNK, count - from) }, (_, index) => `WOSG-TPAST-${String(from + index).padStart(5, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, name: `WOSG ${sku}`, type: "RM" as const, category_id: source.category_id, unit_id: source.unit_id, updated_by: source.updated_by })) });
    const created = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true } });
    await prisma.itemSupplier.createMany({ data: created.map((item) => ({ item_id: item.id, supplier_id: link.supplier_id, currency: link.currency, unit_price: link.unit_price, lead_time: link.lead_time, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: created.map((item) => ({ item_id: item.id, item_type: "RM" as const, ...period, quantity: 10, status: "DRAFT" as const, created_by: EMAIL, updated_by: EMAIL })) });
  }
  // The planner has no statistics of the new rows yet (autovacuum has not run). Without them a read of 10000 rows may pick a slow plan.
  await prisma.$executeRaw`ANALYZE "items"`;
  await prisma.$executeRaw`ANALYZE "item_suppliers"`;
  await prisma.$executeRaw`ANALYZE "rm_work_orders"`;
}

describe("D09, BR27: a legacy unit after many Work Orders of the new flow (L1-R1-F6)", () => {
  useApprovalRelease();
  // The bulk rows leave thousands of dead tuples when the cleanup deletes them. Later files of the serial run read the same tables, so
  // remove the dead tuples here, as autovacuum does a little later.
  afterAll(async () => {
    await cleanup();
    await prisma.$executeRaw`VACUUM (ANALYZE) "item_suppliers"`;
    await prisma.$executeRaw`VACUUM (ANALYZE) "rm_work_orders"`;
    await prisma.$executeRaw`VACUUM (ANALYZE) "items"`;
  }, 120_000);

  /** The open legacy WO (Discontinue unit, APPROVED by a signer, DIAJUKAN) of an item whose name sorts after every other item. */
  async function legacyWorkOrder(period: Period) {
    const signer = await createSigner("T51Signer");
    const item = await createItemRm("TPASTZ", "FP_LOCAL");
    await prisma.item.update({ where: { id: item.id }, data: { name: "ZZZ legacy item" } });
    const wo = await approve((await createWorkOrder(item.id, 30, { period, source: "DISCONTINUE" })).id, signer);
    await submitUnitsOf([wo.id]);
    return { wo, signer };
  }
  const legacyActor = (): RequestUser => ({ id: TEST_STAFF_ID, role: "staff", perms: [LOCAL_APPROVE, "purchase:po:local:read"], email: EMAIL, is_system: false });

  test("Given 10001 DRAFT WOs of a new-flow unit that sort before one open legacy WO, then the legacy list, the 403 decision, and the approvers read all find the legacy unit, with the statements of a small month", async () => {
    await bulkDraftWorkOrders(10_001, PAST_SCAN);
    const big = await legacyWorkOrder(PAST_SCAN);

    const res = await list(await tokenOf(LOCAL_APPROVE), PAST_SCAN);
    const approvers = await listApprovers("LOCAL", PAST_SCAN, legacyActor());

    // Before the fix the scan stops after 20 pages of 500 Work Orders: 403 for the legacy key, and no unit and no approver.
    expect(res.status).toBe(200);
    expect((await rowsOf(res)).map((row) => row.work_order_id)).toEqual([big.wo.id]);
    expect(approvers.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    expect(approvers.approvers.map((row) => row.email)).toEqual([big.signer.email]);
  }, 180_000);

  test("the statement count of the legacy list and of the approvers read does not depend on the number of Work Orders", async () => {
    await bulkDraftWorkOrders(1, PAST_SCAN_FEW);
    const few = await legacyWorkOrder(PAST_SCAN_FEW);
    const fewList = await statementsOf(async () => { await listCandidates("LOCAL", PAST_SCAN_FEW, legacyActor()); });
    const fewApprovers = await statementsOf(async () => { await listApprovers("LOCAL", PAST_SCAN_FEW, legacyActor()); });
    await cleanup();

    await bulkDraftWorkOrders(1_200, PAST_SCAN);
    const many = await legacyWorkOrder(PAST_SCAN);
    const manyList = await statementsOf(async () => { await listCandidates("LOCAL", PAST_SCAN, legacyActor()); });
    const manyApprovers = await statementsOf(async () => { await listApprovers("LOCAL", PAST_SCAN, legacyActor()); });

    expect(few.wo.id).not.toBe(many.wo.id);
    expect(manyList).toBe(fewList);
    expect(manyApprovers).toBe(fewApprovers);
  }, 180_000);
});

/** `count` APPROVED WOs of `count` items (one new-flow unit) in a period, by bulk inserts; the items are the WOSG fixture items. */
async function bulkApprovedWorkOrders(count: number, period: Period): Promise<number[]> {
  const found = await prisma.item.findFirst({ where: { sku: "WOSG-TBULK" }, select: { id: true } });
  const template = found ?? await createItemRm("TBULK", "FP_LOCAL");
  const source = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: template.id, is_preferred: true } });
  const existing = await prisma.item.count({ where: { sku: { startsWith: "WOSG-TBULK-" } } });
  if (existing < count) {
    const skus = Array.from({ length: count - existing }, (_, index) => `WOSG-TBULK-${String(existing + index).padStart(4, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, name: `WOSG ${sku}`, type: "RM" as const, category_id: source.category_id, unit_id: source.unit_id, updated_by: source.updated_by })) });
    const created = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true } });
    await prisma.itemSupplier.createMany({ data: created.map((item) => ({ item_id: item.id, supplier_id: link.supplier_id, currency: link.currency, unit_price: link.unit_price, lead_time: link.lead_time, is_preferred: true })) });
  }
  const items = await prisma.item.findMany({ where: { sku: { startsWith: "WOSG-TBULK-" } }, select: { id: true }, orderBy: { sku: "asc" }, take: count });
  await prisma.rMWorkOrder.createMany({
    data: items.map((item) => ({ item_id: item.id, item_type: "RM" as const, ...period, quantity: 10, status: "APPROVED" as const, created_by: EMAIL, updated_by: EMAIL })),
  });
  return (await prisma.rMWorkOrder.findMany({ where: { item_id: { in: items.map((item) => item.id) }, ...period }, select: { id: true } })).map((row) => row.id);
}

describe("D09: totals over many WOs of new-flow units", () => {
  useApprovalRelease();

  test("Given 501 APPROVED WOs of a new-flow unit, then the read returns all 501 and runs the same number of statements as for one WO", async () => {
    await bulkApprovedWorkOrders(1, ONE);
    await bulkApprovedWorkOrders(501, MANY);
    const actor = forecastActor([FORECAST_SUBMIT]);

    let few: Awaited<ReturnType<typeof listCandidates>> = [];
    let many: Awaited<ReturnType<typeof listCandidates>> = [];
    const fewStatements = await statementsOf(async () => { few = await listCandidates("LOCAL", ONE, actor); });
    const manyStatements = await statementsOf(async () => { many = await listCandidates("LOCAL", MANY, actor); });

    expect(few).toHaveLength(1);
    expect(many).toHaveLength(501);
    expect(many.every((row) => row.work_order_flow === "RECOMMENDATION" && row.approved_qty === 10 && row.allocated_qty === 0 && row.remaining_qty === 10)).toBe(true);
    expect(manyStatements).toBe(fewStatements);
  });
});
