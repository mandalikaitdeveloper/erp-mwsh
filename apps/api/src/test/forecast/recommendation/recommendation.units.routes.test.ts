import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationUnitsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationUnitsDTO, ResponseRecommendationUnitsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { traceStatements } from "../../fixtures/statements.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { ACTOR as PRODEV_ACTOR, cleanupProdev, createGroup, createRmItem } from "../../prodev/prodev.fixtures.js";
import { createCandidateItem, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { createFlowWorkOrder, discontinueUnit, signLegacyUnit } from "../sign-off/recommendation-flow.fixtures.js";
import {
  KEY, cleanupT27, codeOf, countByStatement, dataOf, get, legacyFingerprintOf, setForecastStatus, tokenWith, unitsUrl, withoutValidRateSnapshot,
} from "./recommendation.fixtures.js";

// T27 (be-core): GET /api/app/forecast/recommendation/units (the Sheet "Persetujuan Bulan"). Each file of this suite uses
// its own year, so the units of the month list hold only the rows of the test (4 groups, Discontinue, open Projections).
const YEAR = 2053;
const group = (name: "FFO" | "FP_IMPORT" | "FP_LOCAL" | "TESTER", month: number, year = YEAR): SignOffUnit => ({ scope: "RM_GROUP", group: name, month, year });
const disc = (month: number, year = YEAR) => discontinueUnit(month, year);

let token: string;
beforeAll(async () => {
  await cleanupT27();
  token = await tokenWith([KEY.approve]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

useApprovalRelease();

const read = async (months: string, extra: Record<string, string> = {}): Promise<ResponseRecommendationUnitsDTO> => {
  const res = await get(unitsUrl(months, extra), token);
  expect(res.status).toBe(200);
  return ResponseRecommendationUnitsSchema.parse(await dataOf(res));
};
const rowOf = (data: ResponseRecommendationUnitsDTO, unit: SignOffUnit): ResponseRecommendationUnitsRowDTO | undefined =>
  data.units.find((row) => row.unit.kind === unit.scope && row.unit.month === unit.month && row.unit.year === unit.year
    && row.unit.key === (unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE"));

/** A Discontinue unit with one WO and a local preferred supplier, so no cause blocks it (IDR, one supplier). */
async function discontinueWithWo(unit: ReturnType<typeof disc>, suffix: string, quantity = 5) {
  const item = await createItemRm(suffix, "FP_LOCAL");
  const wo = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year }, source: "DISCONTINUE" });
  return { item, wo };
}

describe("GET units: the rows of a month (C10, BR1)", () => {
  test("AC9 Given a month with no data, then the list holds 4 groups and Discontinue in the order of the cursor key, all DRAFT and empty", async () => {
    const data = await read(`1-${YEAR}`);

    expect(data.units.map((row) => `${row.unit.kind}:${row.unit.key}`)).toEqual([
      "DISCONTINUE:DISCONTINUE", "RM_GROUP:FFO", "RM_GROUP:FP_IMPORT", "RM_GROUP:FP_LOCAL", "RM_GROUP:TESTER",
    ]);
    expect(data.units.every((row) => row.flow === "RECOMMENDATION" && row.stage === "DRAFT" && row.empty)).toBe(true);
    expect(data.counts).toEqual({ all: 5, ready: 0, empty: 5, not_ready: 0, done: 0 });
    expect(data.next_cursor).toBeNull();
  });

  test("Given two months, then the rows sort by year, month, kind, and key", async () => {
    const data = await read(`2-${YEAR},1-${YEAR}`);

    expect(data.units.map((row) => `${row.unit.month}:${row.unit.kind}:${row.unit.key}`)).toEqual([
      "1:DISCONTINUE:DISCONTINUE", "1:RM_GROUP:FFO", "1:RM_GROUP:FP_IMPORT", "1:RM_GROUP:FP_LOCAL", "1:RM_GROUP:TESTER",
      "2:DISCONTINUE:DISCONTINUE", "2:RM_GROUP:FFO", "2:RM_GROUP:FP_IMPORT", "2:RM_GROUP:FP_LOCAL", "2:RM_GROUP:TESTER",
    ]);
  });

  test("Given a WAITING_APPROVAL unit, then its row carries the counts, the sign-off ids, the maker, the fingerprint, and ready true", async () => {
    const unit = disc(1);
    const { wo } = await discontinueWithWo(unit, "T27UA");
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");

    const row = rowOf(await read(`1-${YEAR}`), unit)!;

    expect(row).toMatchObject({
      flow: "RECOMMENDATION", stage: "WAITING_APPROVAL", empty: false, lifecycle_id: maker!.id, maker_sign_off_id: maker!.id,
      approver_sign_off_id: null, work_order_count: 1, priority_count: 0, non_priority_count: 1, draft_po_count: 0, ready: true,
      label: expect.stringContaining("Discontinue"), maker: { sign_off_id: maker!.id, signer_name: "Stage Maker" },
    });
    expect(row.blockers).toEqual([{ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" }]);
    expect(wo.id).toBeGreaterThan(0);
  });

  test("Given an APPROVED unit with a Draft PO of its APPROVER row, then draft_po_count is 1 and the row is in the done tab", async () => {
    const unit = group("FFO", 2);
    const item = await createItemRm("T27UB", "FFO");
    const wo = await createWorkOrder(item.id, 10, { period: { month: 2, year: YEAR } });
    const supplier = await createSupplier("t27ub", "LOCAL");
    const { item: line } = await createPoLine({ key: "t27ub", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: wo.id, qty: 10 }] });
    const { approver } = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: line.id }, data: { recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" } });

    const data = await read(`2-${YEAR}`);

    expect(rowOf(data, unit)).toMatchObject({ stage: "APPROVED", draft_po_count: 1, approver_sign_off_id: approver!.id, ready: false });
    expect(data.counts.done).toBe(1);
  });

  test("Given an OPEN Projection in its launch window, then a Prodev row shows with the Projection name; outside the window it does not (README C10)", async () => {
    const rm = await createRmItem("T27UC");
    const seeded = await seedProjection("T27 sheet projection", [{ key: "T27UCM", bom: [{ component: rm, quantity: 1 }] }]);

    const inside = await read("6-2031");
    const outside = await read("9-2031");

    const row = inside.units.find((entry) => entry.unit.kind === "PRODEV" && entry.unit.key === seeded.projection.id);
    expect(row).toMatchObject({ flow: "RECOMMENDATION", stage: "DRAFT", empty: true });
    expect(row?.label).toContain(seeded.projection.group_name);
    expect(outside.units.some((entry) => entry.unit.kind === "PRODEV" && entry.unit.key === seeded.projection.id)).toBe(false);

    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 9, year: 2031 });
    const withWorkOrder = await read("9-2031");
    expect(withWorkOrder.units.find((entry) => entry.unit.kind === "PRODEV" && entry.unit.key === seeded.projection.id))
      .toMatchObject({ empty: false, work_order_count: 1 });
  });
});

describe("GET units: a page with both flows (PF3)", () => {
  test("Given a legacy unit and a new-flow unit in one page, then the rows carry flow LEGACY with legacy_finished and flow RECOMMENDATION", async () => {
    const legacy = group("FFO", 3);
    const item = await createItemRm("T27UD", "FFO");
    const order = await createWorkOrder(item.id, 10, { period: { month: 3, year: YEAR } });
    await signLegacyUnit(legacy, legacyFingerprintOf([{ id: order.id, itemId: item.id, quantity: 10 }]), "DIAJUKAN");
    await discontinueWithWo(disc(3), "T27UE");
    await setRecommendationStage(disc(3), "WAITING_APPROVAL");

    const data = await read(`3-${YEAR}`);

    expect(rowOf(data, legacy)).toMatchObject({ flow: "LEGACY", stage: "DIAJUKAN", legacy_finished: false, empty: false, ready: false });
    expect(rowOf(data, legacy)?.blockers).toEqual([{ cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "FINISH_ON_CANDIDATES" }]);
    expect(rowOf(data, disc(3))).toMatchObject({ flow: "RECOMMENDATION", legacy_finished: null, ready: true });
  });

  test("AC43c Given a legacy unit with no WO, a CONFIRMED_EMPTY unit, and a new-flow empty unit, then the empty tab and counts.empty hold only the new-flow empty unit", async () => {
    const legacyEmpty = group("FP_LOCAL", 4);
    await signLegacyUnit(legacyEmpty, "9".repeat(64), "DIAJUKAN");
    await setRecommendationStage(group("TESTER", 4), "CONFIRMED_EMPTY");

    const tab = await read(`4-${YEAR}`, { filter: "EMPTY" });
    const all = await read(`4-${YEAR}`);

    expect(tab.units.map((row) => `${row.unit.kind}:${row.unit.key}`)).toEqual(["DISCONTINUE:DISCONTINUE", "RM_GROUP:FFO", "RM_GROUP:FP_IMPORT"]);
    // C2-R1-F4: `empty` is the content only; the flow keeps the legacy unit out of the EMPTY tab.
    expect(rowOf(all, legacyEmpty)).toMatchObject({ flow: "LEGACY", empty: true });
    expect(all.counts).toEqual({ all: 5, ready: 0, empty: 3, not_ready: 1, done: 1 });
  });
});

describe("GET units: the tabs and counts (BR8, AC43c)", () => {
  test("Given one unit of each tab, then each filter lists its units and the counts cover every tab", async () => {
    const readyUnit = disc(5);
    await discontinueWithWo(readyUnit, "T27UF");
    await setRecommendationStage(readyUnit, "WAITING_APPROVAL");
    const doneUnit = group("FFO", 5);
    const item = await createItemRm("T27UG", "FFO");
    await createWorkOrder(item.id, 5, { period: { month: 5, year: YEAR } });
    await setRecommendationStage(doneUnit, "APPROVED");
    const pending = await createItemRm("T27UH", "FP_LOCAL");
    await createWorkOrder(pending.id, 5, { period: { month: 5, year: YEAR } });

    const keysOf = (data: ResponseRecommendationUnitsDTO) => data.units.map((row) => `${row.unit.kind}:${row.unit.key}`);

    expect(keysOf(await read(`5-${YEAR}`, { filter: "READY" }))).toEqual(["DISCONTINUE:DISCONTINUE"]);
    expect(keysOf(await read(`5-${YEAR}`, { filter: "DONE" }))).toEqual(["RM_GROUP:FFO"]);
    expect(keysOf(await read(`5-${YEAR}`, { filter: "NOT_READY" }))).toEqual(["RM_GROUP:FP_LOCAL"]);
    expect(keysOf(await read(`5-${YEAR}`, { filter: "EMPTY" }))).toEqual(["RM_GROUP:FP_IMPORT", "RM_GROUP:TESTER"]);
    expect((await read(`5-${YEAR}`)).counts).toEqual({ all: 5, ready: 1, empty: 2, not_ready: 1, done: 1 });
  });

  test("AC43 Given stale units before the ready unit in the order of the cursor, then the filter runs before the limit and the first page holds the ready unit", async () => {
    // Months 1 to 5: a stale WAITING_APPROVAL unit each (fingerprint differs). Month 6: one ready unit. limit = 1.
    for (const month of [1, 2, 3, 4, 5]) {
      await discontinueWithWo(disc(month), `T27US${month}`);
      await setRecommendationStage(disc(month), "WAITING_APPROVAL", { fingerprint: "0".repeat(64) });
    }
    await discontinueWithWo(disc(6), "T27UR");
    await setRecommendationStage(disc(6), "WAITING_APPROVAL");

    const page = await read(`1-${YEAR},2-${YEAR},3-${YEAR},4-${YEAR},5-${YEAR},6-${YEAR}`, { filter: "READY", limit: "1" });

    expect(page.units.map((row) => `${row.unit.month}:${row.unit.key}`)).toEqual(["6:DISCONTINUE"]);
    expect(page.next_cursor).toBeNull();
    expect(page.counts.ready).toBe(1);
  });

  test("AC43 Given three ready units and limit 2, then the first page has next_cursor, the second page ends with null, and no unit repeats", async () => {
    for (const month of [1, 2, 3]) {
      await discontinueWithWo(disc(month), `T27UT${month}`);
      await setRecommendationStage(disc(month), "WAITING_APPROVAL");
    }
    const months = `1-${YEAR},2-${YEAR},3-${YEAR}`;

    const first = await read(months, { filter: "READY", limit: "2" });
    const second = await read(months, { filter: "READY", limit: "2", cursor: first.next_cursor! });

    expect(first.units.map((row) => row.unit.month)).toEqual([1, 2]);
    expect(first.next_cursor).toEqual(expect.any(String));
    expect(second.units.map((row) => row.unit.month)).toEqual([3]);
    expect(second.next_cursor).toBeNull();
    expect(first.counts).toEqual(second.counts);
    expect(first.counts.ready).toBe(3);
  });

  test("AC43c Given 4 stale units and 2 ready units, then the ready tab and counts.ready exclude the stale ones", async () => {
    for (const [index, month] of [1, 2, 3, 4].entries()) {
      await discontinueWithWo(disc(month), `T27UU${index}`);
      await setRecommendationStage(disc(month), "WAITING_APPROVAL", { fingerprint: "2".repeat(64) });
    }
    for (const month of [5, 6]) {
      await discontinueWithWo(disc(month), `T27UV${month}`);
      await setRecommendationStage(disc(month), "WAITING_APPROVAL");
    }

    const data = await read(Array.from({ length: 6 }, (_, index) => `${index + 1}-${YEAR}`).join(","), { filter: "READY" });

    expect(data.units.map((row) => row.unit.month)).toEqual([5, 6]);
    expect(data.counts.ready).toBe(2);
    expect(data.counts.not_ready).toBeGreaterThanOrEqual(4);
  });
});

describe("GET units: a cause that the approve would skip takes the unit out of READY (BR8, AC43c)", () => {
  const MONTH = 7;
  const unit = disc(MONTH);

  test("Given no cause, then the unit is ready and holds only the WAITING_APPROVAL blocker (control)", async () => {
    await discontinueWithWo(unit, "T27UW0");
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    expect(rowOf(await read(`${MONTH}-${YEAR}`), unit)).toMatchObject({ ready: true });
  });

  test("Given an item with no preferred supplier, then SUPPLIER_MISSING shows and the unit is not ready", async () => {
    const item = await createItemRm("T27UW1", "NONE");
    await createWorkOrder(item.id, 5, { period: { month: MONTH, year: YEAR }, source: "DISCONTINUE" });
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const data = await read(`${MONTH}-${YEAR}`, { filter: "READY" });
    const row = rowOf(await read(`${MONTH}-${YEAR}`), unit)!;

    expect(data.units).toEqual([]);
    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause)).toContain("SUPPLIER_MISSING");
  });

  test("Given a changed content, then SIGN_OFF_STALE shows and the unit is not ready", async () => {
    await discontinueWithWo(unit, "T27UW2");
    await setRecommendationStage(unit, "WAITING_APPROVAL", { fingerprint: "3".repeat(64) });

    const row = rowOf(await read(`${MONTH}-${YEAR}`), unit)!;

    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause)).toContain("SIGN_OFF_STALE");
  });

  test("Given a finalized period, then RM_PERIOD_FINALIZED shows and the unit is not ready", async () => {
    const { item } = await discontinueWithWo(unit, "T27UW3");
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await setForecastStatus(item, MONTH, YEAR, "FINALIZED");

    const row = rowOf(await read(`${MONTH}-${YEAR}`), unit)!;

    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause)).toContain("RM_PERIOD_FINALIZED");
  });

  test("Given a USD preferred supplier and no valid rate, then RATE_MISSING shows and the unit is not ready", async () => {
    const supplier = await createSupplier("t27uw4", "IMPORT");
    const item = await createCandidateItem("T27UW4", supplier.id);
    await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: MONTH, year: YEAR, source: "DISCONTINUE" });
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const row = await withoutValidRateSnapshot(async () => rowOf(await read(`${MONTH}-${YEAR}`), unit)!);

    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause)).toContain("RATE_MISSING");
  });

  test("B1-R1-F2 Given a USD preferred supplier, no valid rate, and a WO that a PO allocates in full, then RATE_MISSING does not show and the unit is ready", async () => {
    const supplier = await createSupplier("t27uw4c", "IMPORT");
    const item = await createCandidateItem("T27UW4C", supplier.id);
    const order = await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: MONTH, year: YEAR, source: "DISCONTINUE" });
    await createPoLine({ key: "t27uw4c", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: 5 }] });
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const row = await withoutValidRateSnapshot(async () => rowOf(await read(`${MONTH}-${YEAR}`), unit)!);

    expect(row.blockers.map((blocker) => blocker.cause)).not.toContain("RATE_MISSING");
    expect(row.ready).toBe(true);
  });

  test("Given a DRAFT unit with WOs, then the unit is not ready and the blocker is NOT_SUBMITTED", async () => {
    await discontinueWithWo(unit, "T27UW5");

    expect(rowOf(await read(`${MONTH}-${YEAR}`), unit)).toMatchObject({
      stage: "DRAFT", ready: false, blockers: [{ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" }],
    });
  });
});

describe("GET units: the query (api.md → Endpoints)", () => {
  const bad = async (months: string, extra: Record<string, string> = {}) => get(unitsUrl(months, extra), token);

  test("Given more than 12 months, a duplicate month, a bad pair, an unknown filter, a limit above 200, or a cursor that is no cursor, then the answer is 400", async () => {
    const thirteen = Array.from({ length: 13 }, (_, index) => `${(index % 12) + 1}-${2060 + Math.floor(index / 12)}`).join(",");
    expect((await bad(thirteen)).status).toBe(400);
    expect((await bad(`1-${YEAR},1-${YEAR}`)).status).toBe(400);
    expect((await bad("13-2053")).status).toBe(400);
    expect((await bad(`1-${YEAR}`, { filter: "NOPE" })).status).toBe(400);
    expect((await bad(`1-${YEAR}`, { limit: "201" })).status).toBe(400);
    const res = await bad(`1-${YEAR}`, { cursor: "not-a-cursor" });
    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBeDefined();
  });

  test("Given the default limit and a full year of months, then the page holds at most 50 rows and next_cursor is set", async () => {
    const months = Array.from({ length: 12 }, (_, index) => `${index + 1}-${YEAR}`).join(",");

    const data = await read(months);

    expect(data.units).toHaveLength(50);
    expect(data.next_cursor).toEqual(expect.any(String));
    expect(data.counts.all).toBe(60);
  });
});

describe("GET units: the number of statements does not depend on the number of units (D09, R18)", () => {
  test("Given one month (5 units) and then ten months (50 units), then each statement runs the same number of times", async () => {
    for (const month of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      await discontinueWithWo(disc(month), `T27UX${month}`);
      await setRecommendationStage(disc(month), "WAITING_APPROVAL");
    }
    const one = await traceStatements(() => get(unitsUrl(`1-${YEAR}`, { limit: "200" }), token));
    const many = await traceStatements(() => get(unitsUrl(Array.from({ length: 10 }, (_, index) => `${index + 1}-${YEAR}`).join(","), { limit: "200" }), token));

    expect(one.result.status).toBe(200);
    expect(many.result.status).toBe(200);
    expect((await dataOf<ResponseRecommendationUnitsDTO>(one.result)).units).toHaveLength(5);
    expect((await dataOf<ResponseRecommendationUnitsDTO>(many.result)).units).toHaveLength(50);
    expect(countByStatement(many.statements)).toEqual(countByStatement(one.statements));
  });
});

describe("C2-R1-F5: only a Projection that is OPEN shows in the Sheet (BR1, C10)", () => {
  test("a FINISHED Projection that still holds a WO is not a row and is not counted; the OPEN control is", async () => {
    const rm = await createRmItem("T34F5");
    const finished = await seedProjection("T34 finished projection", [{ key: "T34F5M", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: finished.projection.id, quantity: 4, month: 9, year: 2031 });
    const before = await read("9-2031");
    expect(before.units.some((row) => row.unit.kind === "PRODEV" && row.unit.key === finished.projection.id)).toBe(true);

    await prisma.prodevProjection.update({ where: { id: finished.projection.id }, data: { status: "FINISHED", finished_at: new Date(), finished_by: "t34@wosg.test" } });
    const after = await read("9-2031");

    expect(after.units.some((row) => row.unit.kind === "PRODEV" && row.unit.key === finished.projection.id)).toBe(false);
    expect(after.counts.all).toBe(before.counts.all - 1);
  });
});

describe("C2-R1-F6: a finalized period of ANY WO of the unit is a cause, also for a WO of quantity 0 (BR8, BR24)", () => {
  test("a unit with a WO of 30 in an open period and a WO of 0 in a finalized period is not ready and lists RM_PERIOD_FINALIZED", async () => {
    const unit = disc(8);
    await discontinueWithWo(unit, "T34F6A", 30);
    const zero = await discontinueWithWo(unit, "T34F6B", 0);
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await setForecastStatus(zero.item, 8, YEAR, "FINALIZED");

    const row = rowOf(await read(`8-${YEAR}`), unit)!;

    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause)).toContain("RM_PERIOD_FINALIZED");
  });
});

describe("C2-R1-F8: a cursor must name a real unit (H03)", () => {
  const cursorOf = (value: unknown[]) => Buffer.from(JSON.stringify(value)).toString("base64url");

  for (const [label, value] of [
    ["a month of 13 and an unknown kind", [2027, 13, "UNKNOWN", "bad"]],
    ["a valid year and month with a key that does not fit the kind", [YEAR, 1, "RM_GROUP", "NOPE"]],
    ["a year outside 2000 to 2100", [1999, 1, "DISCONTINUE", "DISCONTINUE"]],
    ["a Prodev kind with a key that is no id", [YEAR, 1, "PRODEV", "not-a-guid"]],
  ] as const) {
    test(`${label}: 400 and no page`, async () => {
      const res = await get(unitsUrl(`1-${YEAR}`, { cursor: cursorOf([...value]) }), token);

      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBeDefined();
    });
  }

  test("C2-R2-F2: a key with a leading space is read as the unit it names: the page starts after FFO and never repeats it", async () => {
    const page = await read(`1-${YEAR}`, { cursor: cursorOf([YEAR, 1, "RM_GROUP", " FFO"]) });

    expect(page.units.map((row) => `${row.unit.kind}:${row.unit.key}`)).toEqual(["RM_GROUP:FP_IMPORT", "RM_GROUP:FP_LOCAL", "RM_GROUP:TESTER"]);
  });

  test("the cursor that the endpoint gave works (control)", async () => {
    const first = await read(`1-${YEAR}`, { limit: "2" });

    const second = await read(`1-${YEAR}`, { limit: "2", cursor: first.next_cursor! });

    expect(second.units).toHaveLength(2);
  });
});

describe("C2-R1-F9: the stage read of the Sheet runs in batches (S22, flow.md → bounds)", () => {
  test("1,400 OPEN Projections over 12 months (16,800 Prodev units, above the 65,535-parameter limit of one statement) answer 200", async () => {
    const reference = await createGroup("PRDV T34 mass ref");
    const groups = await prisma.forecastGroup.createManyAndReturn({
      data: Array.from({ length: 1400 }, (_, index) => ({ name: `PRDV T34 mass ${index}`, name_key: `PRDV T34 MASS ${index}`, created_by: PRODEV_ACTOR })),
      select: { id: true },
    });
    await prisma.prodevProjection.createMany({
      data: groups.map((groupRow) => ({
        forecast_group_id: groupRow.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2060, horizon: 12, created_by: PRODEV_ACTOR,
      })),
    });
    try {
      const res = await get(unitsUrl(Array.from({ length: 12 }, (_, index) => `${index + 1}-2060`).join(","), { limit: "200" }), token);

      expect(res.status).toBe(200);
      expect(ResponseRecommendationUnitsSchema.parse(await dataOf(res)).counts.all).toBe(12 * 5 + 1400 * 12);
    } finally {
      await cleanupProdev();
    }
  }, 240_000);
});

describe("C2-R1-F12: the four causes of NOT READY at once on GET units (T27, P2-R4-F7)", () => {
  test("a WAITING_APPROVAL unit with a stale content, a finalized period, a missing rate, and two items without a supplier lists every cause with its owners, action, and rows", async () => {
    const supplier = await createSupplier("t34u", "IMPORT");
    const usd = await createCandidateItem("T34U1", supplier.id);
    const none1 = await createItemRm("T34U2", "NONE");
    const none2 = await createItemRm("T34U3", "NONE");
    for (const item of [usd, none1, none2]) await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 7, year: YEAR, source: "GENERAL" });
    const unit = group("FP_IMPORT", 7);
    await setRecommendationStage(unit, "WAITING_APPROVAL", { fingerprint: "1".repeat(64) });
    await setForecastStatus(usd, 7, YEAR, "FINALIZED");

    const row = (await withoutValidRateSnapshot(() => read(`7-${YEAR}`))).units.find((entry) => entry.unit.kind === "RM_GROUP" && entry.unit.key === "FP_IMPORT")!;

    expect(row.ready).toBe(false);
    expect(row.blockers.map((blocker) => blocker.cause).sort()).toEqual(["RATE_MISSING", "RM_PERIOD_FINALIZED", "SIGN_OFF_STALE", "SUPPLIER_MISSING", "WAITING_APPROVAL"]);
    expect(row.blockers.find((blocker) => blocker.cause === "SUPPLIER_MISSING")).toMatchObject({ owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER" });
    expect(row.blockers.find((blocker) => blocker.cause === "SUPPLIER_MISSING")?.rows?.map((entry) => entry.item_id).sort()).toEqual([none1.id, none2.id].sort());
    expect(row.blockers.find((blocker) => blocker.cause === "RATE_MISSING")).toMatchObject({ owners: ["ADMIN_KURS"], action: "REFRESH_RATE" });
    expect(row.blockers.find((blocker) => blocker.cause === "RATE_MISSING")?.rows?.map((entry) => entry.item_id)).toEqual([usd.id]);
    expect(row.blockers.find((blocker) => blocker.cause === "RM_PERIOD_FINALIZED")).toMatchObject({ owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" });
    expect(row.blockers.find((blocker) => blocker.cause === "SIGN_OFF_STALE")).toMatchObject({ owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" });
  });
});
