import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationUnitSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { fingerprintOf, workOrderTuple } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { traceStatements } from "../../fixtures/statements.js";
import { UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { SUPPLIER_PREFIX, createCandidateItem, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createItemRm, createWorkOrder, setPreferred } from "../sign-off/sign-off.fixtures.js";import {
  cancelPoOfLine, createFlowWorkOrder, discontinueUnit, openAllocation, signLegacyUnit,
} from "../sign-off/recommendation-flow.fixtures.js";
import {
  ACTOR_EMAIL, KEY, cleanupT27, codeOf, countByStatement, createValidRateSnapshot, dataOf, get, legacyFingerprintOf, removeValidSnapshot,
  setForecastStatus, setPriority, tokenWith, unitUrl, unitsUrl, withoutValidRateSnapshot,
} from "./recommendation.fixtures.js";
import { otherUnitId } from "./recommendation.revise.fixtures.js";

// T27 (be-core): GET /api/app/forecast/recommendation/unit. The stage and the fingerprint come from be-basis; the cases here
// are the response of the read: flow, stage, totals, signers, the reject note, legacy_finished, and the blockers with their
// owners, action, rows, and pos (api.md → Request and response shape, ui.md → Blocking indicators).
// Every unit sits in 2052 (General and Discontinue) or in the launch window of the Projection (2031).
const YEAR = 2052;
const ffo = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const fpImport = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_IMPORT", month, year: YEAR });
const MONTH_LABEL = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

let token: string;
beforeAll(async () => {
  await cleanupT27();
  token = await tokenWith([KEY.read, KEY.approve]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

useApprovalRelease();

const readUnit = async (unit: SignOffUnit, bearer = token): Promise<ResponseRecommendationUnitDTO> => {
  const res = await get(unitUrl(unit), bearer);
  expect(res.status).toBe(200);
  return ResponseRecommendationUnitSchema.parse(await dataOf(res));
};

/** An FFO unit of one month with one positive WO per quantity. Returns the unit, the items, and the WOs. */
async function ffoUnit(month: number, quantities: number[], prefix: string) {
  const items = [];
  const orders = [];
  for (const [index, quantity] of quantities.entries()) {
    const item = await createItemRm(`${prefix}${index}`, "FFO");
    items.push(item);
    orders.push(await createWorkOrder(item.id, quantity, { period: { month, year: YEAR } }));
  }
  return { unit: ffo(month), items, orders };
}

const causesOf = (unit: ResponseRecommendationUnitDTO): string[] => unit.blockers.map((blocker) => blocker.cause);
const blockerOf = (unit: ResponseRecommendationUnitDTO, cause: string) => unit.blockers.find((blocker) => blocker.cause === cause);

describe("GET unit: the new flow, stage by stage", () => {
  test("AC3 Given a DRAFT unit with a PRIORITY and a NON_PRIORITY WO, then the totals, the label, and the fingerprint are those of the content, and the blocker is NOT_SUBMITTED", async () => {
    const { unit, items, orders } = await ffoUnit(1, [5, 7], "T27A");
    await setPriority([orders[0]!.id], "PRIORITY");

    const read = await readUnit(unit);

    const fingerprint = fingerprintOf([
      workOrderTuple(orders[0]!.id, items[0]!.id, 5, "PRIORITY"),
      workOrderTuple(orders[1]!.id, items[1]!.id, 7, "NON_PRIORITY"),
    ]);
    expect(read).toMatchObject({
      flow: "RECOMMENDATION", stage: "DRAFT", empty: false, fingerprint, lifecycle_id: null, maker: null, approver: null,
      reject_note: null, legacy_finished: null, label: `FFO ${MONTH_LABEL[0]} ${YEAR}`,
      unit: { kind: "RM_GROUP", key: "FFO", month: 1, year: YEAR },
      totals: { work_order_count: 2, priority_count: 1, non_priority_count: 1 },
    });
    expect(read.blockers).toEqual([{ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" }]);
  });

  test("Given a WAITING_APPROVAL unit, then the maker box and the lifecycle id name the active MAKER row and the blocker waits for Manager SC", async () => {
    const { unit } = await ffoUnit(2, [5], "T27B");
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ stage: "WAITING_APPROVAL", lifecycle_id: maker!.id, approver: null, reject_note: null });
    expect(read.maker).toEqual({
      sign_off_id: maker!.id, signer_name: "Stage Maker", signer_email: "stage.maker@recommendation.test", signature_url: null,
      signed_at: maker!.signed_at,
    });
    expect(read.blockers).toEqual([{ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" }]);
  });

  test("Given an APPROVED unit with no Draft PO, then the approver box carries is_empty_confirmation false and no blocker shows", async () => {
    const { unit } = await ffoUnit(3, [5], "T27C");
    const { maker, approver } = await setRecommendationStage(unit, "APPROVED");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ stage: "APPROVED", lifecycle_id: approver!.id, maker: { sign_off_id: maker!.id } });
    expect(read.approver).toMatchObject({ sign_off_id: approver!.id, signer_name: "Stage Approver", is_empty_confirmation: false });
    expect(read.blockers).toEqual([]);
  });

  test("AC20a Given a DRAFT unit with no WO at all, then empty is true and the blocker asks Manager SC to confirm", async () => {
    const read = await readUnit(ffo(4));

    expect(read).toMatchObject({ flow: "RECOMMENDATION", stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } });
    expect(read.blockers).toEqual([{ cause: "EMPTY_CONFIRMATION_REQUIRED", owners: ["MANAGER_SC"], action: "CONFIRM_EMPTY" }]);
  });

  test("Given a CONFIRMED_EMPTY unit, then the approver box is the empty confirmation and no blocker shows", async () => {
    const { unit } = await ffoUnit(5, [0], "T27D");
    const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ stage: "CONFIRMED_EMPTY", empty: true, maker: null, lifecycle_id: approver!.id });
    expect(read.approver).toMatchObject({ sign_off_id: approver!.id, is_empty_confirmation: true });
    expect(read.blockers).toEqual([]);
  });

  test("Given a unit that Manager SC rejected, then the stage is REVISION_REQUIRED and reject_note holds the note of the REJECTED row", async () => {
    const { unit } = await ffoUnit(6, [5], "T27E");
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    await prisma.recommendationSignOff.update({
      where: { id: maker!.id }, data: { ended_at: new Date(), ended_by: ACTOR_EMAIL, end_reason: "REJECTED", end_note: "Qty terlalu besar" },
    });

    const read = await readUnit(unit);

    expect(read).toMatchObject({ stage: "REVISION_REQUIRED", reject_note: "Qty terlalu besar", lifecycle_id: maker!.id, maker: null });
    expect(read.blockers).toEqual([{ cause: "REVISION_REQUIRED", owners: ["PPIC"], action: "EDIT_AND_RESUBMIT" }]);
  });

  test("Given a unit that PPIC revised, then reject_note is null (only a REJECTED row carries a note)", async () => {
    const { unit } = await ffoUnit(7, [5], "T27F");
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    await prisma.recommendationSignOff.update({ where: { id: maker!.id }, data: { ended_at: new Date(), ended_by: ACTOR_EMAIL, end_reason: "REVISED" } });

    const read = await readUnit(unit);

    expect(read).toMatchObject({ stage: "REVISION_REQUIRED", reject_note: null });
  });

  test("Given a Discontinue unit, then the label has no group and the key is the literal DISCONTINUE", async () => {
    const unit = discontinueUnit(8, YEAR);
    const item = await createItemRm("T27G", "NONE");
    await createWorkOrder(item.id, 3, { period: { month: 8, year: YEAR }, source: "DISCONTINUE" });

    const read = await readUnit(unit);

    expect(read).toMatchObject({ label: `Discontinue ${MONTH_LABEL[7]} ${YEAR}`, unit: { kind: "DISCONTINUE", key: "DISCONTINUE" }, totals: { work_order_count: 1 } });
  });
});

describe("GET unit: a legacy unit (PF3, BR20, BR27)", () => {
  test("AC27e Given an unfinished legacy unit, then the read answers 200 with flow LEGACY, the old stage, legacy_finished false, and the LEGACY blocker with both owners", async () => {
    const { unit, items, orders } = await ffoUnit(9, [30], "T27H");
    const supplier = await createSupplier("t27h", "LOCAL");
    await openAllocation("t27h", items[0]!.id, supplier.id, orders[0]!.id);
    await signLegacyUnit(unit, legacyFingerprintOf([{ id: orders[0]!.id, itemId: items[0]!.id, quantity: 30 }]), "DIAJUKAN");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ flow: "LEGACY", stage: "DIAJUKAN", legacy_finished: false, empty: false });
    expect(read.blockers).toEqual([{ cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "FINISH_ON_CANDIDATES" }]);
  });

  test("AC27e AC59 Given a finished legacy unit (every WO fully allocated), then legacy_finished is true and the blocker is LEGACY_FINISHED with both owners kept", async () => {
    const { unit, items, orders } = await ffoUnit(10, [10], "T27I");
    const supplier = await createSupplier("t27i", "LOCAL");
    await createPoLine({ key: "t27i", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 10 }] });
    await signLegacyUnit(unit, legacyFingerprintOf([{ id: orders[0]!.id, itemId: items[0]!.id, quantity: 10 }]), "DIRILIS");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ flow: "LEGACY", stage: "DIRILIS", legacy_finished: true });
    expect(read.blockers).toEqual([{ cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" }]);
  });

  test("BR27 Given a WO that holds more than its quantity on a PO (an over-allocation), then the legacy unit is finished", async () => {
    const { unit, items, orders } = await ffoUnit(11, [10], "T27J");
    const supplier = await createSupplier("t27j", "LOCAL");
    await createPoLine({ key: "t27j", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 15 }] });
    await signLegacyUnit(unit, "c".repeat(64), "DIAJUKAN");

    expect((await readUnit(unit)).legacy_finished).toBe(true);
  });

  test("BR27 Given a cancelled quantity, then the sum of allocated minus cancelled decides: 10 of 30 cancelled leaves the unit open", async () => {
    const { unit, items, orders } = await ffoUnit(12, [30], "T27K");
    const supplier = await createSupplier("t27k", "LOCAL");
    await createPoLine({ key: "t27k", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 30, cancelledQty: 10 }] });
    await signLegacyUnit(unit, "d".repeat(64), "DIAJUKAN");

    expect((await readUnit(unit)).legacy_finished).toBe(false);
  });

  test("BR27 Given a legacy unit whose only WO has quantity 0, then it counts as finished", async () => {
    const { unit } = await ffoUnit(1, [0], "T27L");
    await signLegacyUnit({ ...unit, year: YEAR }, "e".repeat(64), "DIAJUKAN");

    // C2-R1-F4: the WO is 0, so the unit has no WO above 0: `empty` is true and the flow keeps it out of the empty confirmation.
    expect(await readUnit(unit)).toMatchObject({ flow: "LEGACY", legacy_finished: true, empty: true });
  });
});

describe("GET unit: Prodev units and the scope key check (S05, AC50, AB10)", () => {
  const LAUNCH_YEAR = 2031;
  async function prodevUnit() {
    const rm = await createRmItem("T27P");
    const seeded = await seedProjection("T27 projection", [{ key: "T27PM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: LAUNCH_YEAR });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: LAUNCH_YEAR };
    return { unit, name: seeded.projection.group_name };
  }

  test("Given a Projection with a WO and a token with prodev:read, then the read answers 200 and the label names the Projection", async () => {
    const { unit, name } = await prodevUnit();

    const read = await readUnit(unit, await tokenWith([KEY.prodevRead]));

    expect(read).toMatchObject({ unit: { kind: "PRODEV", key: unit.scope === "PRODEV" ? unit.projectionId : "" }, totals: { work_order_count: 1 } });
    expect(read.label).toBe(`Prodev: ${name} ${MONTH_LABEL[5]} ${LAUNCH_YEAR}`);
  });

  test("AC50 AB10 Given a token with forecast:rm:read and no Prodev access, then a Projection that exists and one that does not both answer 403", async () => {
    const { unit } = await prodevUnit();
    const rmRead = await tokenWith([KEY.read]);

    const knownRes = await get(unitUrl(unit), rmRead);
    const unknown = `/api/app/forecast/recommendation/unit?kind=PRODEV&key=${UNKNOWN_ID}&month=6&year=${LAUNCH_YEAR}`;
    const unknownRes = await get(unknown, rmRead);

    expect([knownRes.status, unknownRes.status]).toEqual([403, 403]);
    // AB10: the same code, so the answer does not tell whether the Projection exists.
    expect([await codeOf(knownRes), await codeOf(unknownRes)]).toEqual(["FORBIDDEN", "FORBIDDEN"]);
  });

  test("Given a token with prodev:read, then a Projection id that does not exist answers 404", async () => {
    const unknown = `/api/app/forecast/recommendation/unit?kind=PRODEV&key=${UNKNOWN_ID}&month=6&year=${LAUNCH_YEAR}`;
    expect((await get(unknown, await tokenWith([KEY.prodevRead]))).status).toBe(404);
  });

  test("A13 Given a token with only forecast:rm:submit, then the read answers 200 for a Prodev unit and for a General unit", async () => {
    const { unit } = await prodevUnit();
    const submit = await tokenWith([KEY.submit]);

    expect((await get(unitUrl(unit), submit)).status).toBe(200);
    expect((await get(unitUrl(ffo(1)), submit)).status).toBe(200);
  });

  test("Given a token with only prodev:read, then a General unit answers 403 (the key of the scope decides)", async () => {
    expect((await get(unitUrl(ffo(1)), await tokenWith([KEY.prodevRead]))).status).toBe(403);
  });

  test("Given a bad key for the kind, then the answer is 400", async () => {
    const res = await get(`/api/app/forecast/recommendation/unit?kind=RM_GROUP&key=NOPE&month=1&year=${YEAR}`, token);
    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBeDefined();
  });
});

describe("GET unit: blockers of a WAITING_APPROVAL unit (P2-R3-F6, SE2, BR24)", () => {
  test("AC5 Given an item with no preferred supplier, then SUPPLIER_MISSING lists the item with NO_PREFERRED_SUPPLIER and the owner is Purchase", async () => {
    const item = await createItemRm("T27M", "NONE");
    await createWorkOrder(item.id, 5, { period: { month: 1, year: YEAR } });
    const unit = fpImport(1);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const read = await readUnit(unit);

    expect(blockerOf(read, "SUPPLIER_MISSING")).toEqual({
      cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER",
      rows: [{ item_id: item.id, sku: item.sku, name: expect.any(String), cause: "NO_PREFERRED_SUPPLIER" }],
    });
  });

  test("Given the preferred supplier is deleted, then the item counts as having no active preferred supplier", async () => {
    const item = await createItemRm("T27N", "FFO");
    await createWorkOrder(item.id, 5, { period: { month: 2, year: YEAR } });
    await prisma.supplier.updateMany({ where: { item_suppliers: { some: { item_id: item.id } } }, data: { deleted_at: new Date() } });
    const unit = fpImport(2);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    expect(blockerOf(await readUnit(unit), "SUPPLIER_MISSING")?.rows).toEqual([expect.objectContaining({ item_id: item.id, cause: "NO_PREFERRED_SUPPLIER" })]);
  });

  test("Given an item with a WO of quantity 0 and no supplier, then no SUPPLIER_MISSING cause shows (only an item with quantity above 0 counts)", async () => {
    const supplied = await createItemRm("T27O1", "NONE");
    const zero = await createItemRm("T27O2", "NONE");
    await createWorkOrder(supplied.id, 5, { period: { month: 3, year: YEAR } });
    await createWorkOrder(zero.id, 0, { period: { month: 3, year: YEAR } });
    await setPreferred(supplied.id, "FP_IMPORT");
    const unit = fpImport(3);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    expect(causesOf(await readUnit(unit))).not.toContain("SUPPLIER_MISSING");
  });

  test("SE2 Given the unit content changed after level 1, then SIGN_OFF_STALE names Manager SC and the action is reject then resubmit", async () => {
    const { unit } = await ffoUnit(4, [5], "T27Q");
    await setRecommendationStage(unit, "WAITING_APPROVAL", { fingerprint: "0".repeat(64) });

    const read = await readUnit(unit);

    expect(blockerOf(read, "SIGN_OFF_STALE")).toEqual({ cause: "SIGN_OFF_STALE", owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" });
  });

  test("Given a WO of a finalized period, then RM_PERIOD_FINALIZED names Admin Forecast", async () => {
    const { unit, items } = await ffoUnit(5, [5], "T27R");
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await setForecastStatus(items[0]!, 5, YEAR, "FINALIZED");

    expect(blockerOf(await readUnit(unit), "RM_PERIOD_FINALIZED")).toEqual({ cause: "RM_PERIOD_FINALIZED", owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" });
  });

  test("Given a draft forecast period, then RM_PERIOD_FINALIZED does not show", async () => {
    const { unit, items } = await ffoUnit(5, [5], "T27R2");
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await setForecastStatus(items[0]!, 5, YEAR, "DRAFT");

    expect(causesOf(await readUnit(unit))).not.toContain("RM_PERIOD_FINALIZED");
  });

  test("Given a non-IDR preferred supplier and no valid rate snapshot, then RATE_MISSING lists the item and names Admin Kurs", async () => {
    const supplier = await createSupplier("t27s", "IMPORT");
    const item = await createCandidateItem("T27S", supplier.id);
    await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 6, year: YEAR, source: "GENERAL" });
    const unit = fpImport(6);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const read = await withoutValidRateSnapshot(() => readUnit(unit));

    expect(blockerOf(read, "RATE_MISSING")).toEqual({
      cause: "RATE_MISSING", owners: ["ADMIN_KURS"], action: "REFRESH_RATE",
      rows: [{ item_id: item.id, sku: item.sku, name: expect.any(String), cause: "RATE_MISSING" }],
    });
  });

  test("B1-R1-F2 Given a WO that a PO already allocates in full and a USD link, then RATE_MISSING does not show (the approve makes no line)", async () => {
    const supplier = await createSupplier("t27cov", "IMPORT");
    const item = await createCandidateItem("T27COV", supplier.id);
    const order = await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 8, year: YEAR, source: "GENERAL" });
    await createPoLine({ key: "t27cov", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: 5 }] });
    const unit = fpImport(8);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const read = await withoutValidRateSnapshot(() => readUnit(unit));

    expect(causesOf(read)).not.toContain("RATE_MISSING");
  });

  test("B1-R1-F2 Given a WO that a PO allocates only in part and a USD link, then RATE_MISSING still shows the item", async () => {
    const supplier = await createSupplier("t27par", "IMPORT");
    const item = await createCandidateItem("T27PAR", supplier.id);
    const order = await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 9, year: YEAR, source: "GENERAL" });
    await createPoLine({ key: "t27par", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: 2 }] });
    const unit = fpImport(9);
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const read = await withoutValidRateSnapshot(() => readUnit(unit));

    expect(blockerOf(read, "RATE_MISSING")?.rows?.map((row) => row.item_id)).toEqual([item.id]);
  });

  test("Given a valid rate snapshot, then RATE_MISSING does not show for the same unit", async () => {
    const supplier = await createSupplier("t27t", "IMPORT");
    const item = await createCandidateItem("T27T", supplier.id);
    await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 6, year: YEAR, source: "GENERAL" });
    const unit = fpImport(6);
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    const snapshot = await createValidRateSnapshot();
    try {
      expect(causesOf(await readUnit(unit))).not.toContain("RATE_MISSING");
    } finally {
      await removeValidSnapshot(snapshot.id);
    }
  });

  test("P2-R4-F7 Given a WAITING_APPROVAL unit with four causes at once, then the read lists every cause with its owners, action, and rows, not only the first", async () => {
    const supplier = await createSupplier("t27u", "IMPORT");
    const usd = await createCandidateItem("T27U1", supplier.id);
    const none1 = await createItemRm("T27U2", "NONE");
    const none2 = await createItemRm("T27U3", "NONE");
    for (const item of [usd, none1, none2]) await createFlowWorkOrder({ itemId: item.id, quantity: 5, month: 7, year: YEAR, source: "GENERAL" });
    const unit = fpImport(7);
    await setRecommendationStage(unit, "WAITING_APPROVAL", { fingerprint: "1".repeat(64) });
    await setForecastStatus(usd, 7, YEAR, "FINALIZED");

    const read = await withoutValidRateSnapshot(() => readUnit(unit));

    expect(causesOf(read).sort()).toEqual(["RATE_MISSING", "RM_PERIOD_FINALIZED", "SIGN_OFF_STALE", "SUPPLIER_MISSING", "WAITING_APPROVAL"]);
    expect(blockerOf(read, "SUPPLIER_MISSING")?.rows?.map((row) => row.item_id).sort()).toEqual([none1.id, none2.id].sort());
    expect(blockerOf(read, "RATE_MISSING")?.rows?.map((row) => row.item_id)).toEqual([usd.id]);
    for (const blocker of read.blockers) {
      expect(blocker.owners.length).toBeGreaterThanOrEqual(1);
      expect(blocker.action).toBeDefined();
    }
  });
});

describe("GET unit: PO blockers of an APPROVED unit (BR15, BR17, BR18)", () => {
  /** An APPROVED FFO unit with one WO, and a PO line of 10 that holds the allocation of the APPROVER row. */
  async function approvedWithPo(month: number, key: string, status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "CANCELLED", poNumber: string | null) {
    const { unit, items, orders } = await ffoUnit(month, [10], key.toUpperCase());
    const supplier = await createSupplier(key, "LOCAL");
    const { po, item: line } = await createPoLine({ key, supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 10 }] });
    const { approver } = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({
      where: { po_item_id: line.id }, data: { recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" },
    });
    if (status === "CANCELLED") await cancelPoOfLine(line.id, 10);
    else if (status !== "DRAFT") await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status, po_number: poNumber } });
    // D2 (merge CODE r1): each entry names the SKU and the unit of its PO line.
    const lineItem = await prisma.item.findUniqueOrThrow({ where: { id: items[0]!.id }, select: { sku: true, unit: { select: { name: true } } } });
    return { unit, po, supplier, line: { item_sku: lineItem.sku, unit_name: lineItem.unit.name } };
  }

  // T43, D17 (BR12): the revise no longer refuses for an open PO, so the three open-PO causes are not emitted. DRAFT_PO_CREATED stays
  // and lists the POs; the other PO causes below stay in the shared enum only.
  const GONE = ["DRAFT_PO_OPEN", "PO_PENDING_APPROVAL", "PO_OPEN_QTY"];

  test("Given a Draft PO of the unit, then only DRAFT_PO_CREATED lists it with a null po_number and the open quantity", async () => {
    const { unit, po, supplier, line } = await approvedWithPo(1, "t27v", "DRAFT", null);

    const read = await readUnit(unit);

    const pos = [{ po_slug: po.slug, po_number: null, supplier_name: supplier.name, status: "DRAFT" as const, open_qty: 10, ...line }];
    expect(blockerOf(read, "DRAFT_PO_CREATED")).toEqual({ cause: "DRAFT_PO_CREATED", owners: ["PURCHASE"], action: "VIEW_DRAFT_PO", pos });
    expect(causesOf(read).filter((cause) => GONE.includes(cause))).toEqual([]);
  });

  test("Given a PO that waits for the commercial approval, then DRAFT_PO_CREATED lists it and PO_PENDING_APPROVAL is not emitted", async () => {
    const { unit, po, supplier, line } = await approvedWithPo(2, "t27w", "PENDING_APPROVAL", "PO-T27-0002");

    const read = await readUnit(unit);

    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos).toEqual([{ po_slug: po.slug, po_number: "PO-T27-0002", supplier_name: supplier.name, status: "PENDING_APPROVAL", open_qty: 10, ...line }]);
    expect(causesOf(read).filter((cause) => GONE.includes(cause))).toEqual([]);
  });

  test("Given an ordered PO with quantity open, then DRAFT_PO_CREATED lists the PO with its number, supplier, status, and open_qty and PO_OPEN_QTY is not emitted", async () => {
    const { unit, po, supplier, line } = await approvedWithPo(3, "t27x", "ORDERED", "PO-T27-0003");

    const read = await readUnit(unit);

    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos).toEqual([{ po_slug: po.slug, po_number: "PO-T27-0003", supplier_name: supplier.name, status: "ORDERED", open_qty: 10, ...line }]);
    expect(causesOf(read).filter((cause) => GONE.includes(cause))).toEqual([]);
  });

  test("R2-F1 Given a PO line whose snapshot SKU and unit differ from the master, then the blocker shows the snapshot values like the PO detail", async () => {
    const { unit, po } = await approvedWithPo(10, "t27snap", "ORDERED", "PO-T27-0010");
    await prisma.purchaseOrderItem.updateMany({ where: { po_id: po.id }, data: { rm_code_snapshot: "T27-OLD-SKU", rm_uom_snapshot: "T27-OLD-UNIT" } });

    const read = await readUnit(unit);

    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos?.map((entry) => [entry.item_sku, entry.unit_name])).toEqual([["T27-OLD-SKU", "T27-OLD-UNIT"]]);
  });

  test("R2-F1 Given a PO line with an empty snapshot, then the blocker falls back to the master SKU and unit name", async () => {
    const { unit, po, line } = await approvedWithPo(11, "t27snapnull", "ORDERED", "PO-T27-0011");
    await prisma.purchaseOrderItem.updateMany({ where: { po_id: po.id }, data: { rm_code_snapshot: "", rm_uom_snapshot: null } });

    const read = await readUnit(unit);

    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos?.map((entry) => [entry.item_sku, entry.unit_name])).toEqual([[line.item_sku, line.unit_name]]);
  });

  test("AC22 Given a PO that was cancelled in full, then it never blocks and no PO cause shows", async () => {
    const { unit } = await approvedWithPo(4, "t27y", "CANCELLED", null);

    expect(await readUnit(unit)).toMatchObject({ stage: "APPROVED", blockers: [] });
  });
});

describe("GET unit: the number of statements does not depend on the WOs of the unit (D09, R18)", () => {
  test("Given one WO and then 500 WOs in one unit, then each statement runs the same number of times", async () => {
    const small = await ffoUnit(8, [5], "T27Z");
    await setRecommendationStage(small.unit, "WAITING_APPROVAL");
    const smallTrace = await traceStatements(() => get(unitUrl(small.unit), token));
    expect(smallTrace.result.status).toBe(200);

    // 500 more WOs of one month: items and WOs are written in bulk, one statement each.
    const base = await createItemRm("T27Z-BASE", "FFO");
    const category = await prisma.item.findUniqueOrThrow({ where: { id: base.id }, select: { category_id: true, unit_id: true } });
    const created = await prisma.item.createManyAndReturn({
      data: Array.from({ length: 500 }, (_, index) => ({
        sku: `WOSG-T27BIG${index}`, type: "RM" as const, name: `WOSG T27 big ${index}`, category_id: category.category_id, unit_id: category.unit_id,
        updated_by: ACTOR_EMAIL,
      })),
      select: { id: true },
    });
    await prisma.itemSupplier.createMany({
      data: (await prisma.itemSupplier.findMany({ where: { item_id: base.id } })).flatMap((row) =>
        created.map((item) => ({ item_id: item.id, supplier_id: row.supplier_id, unit_price: row.unit_price, currency: row.currency, is_preferred: true }))),
    });
    await prisma.rMWorkOrder.createMany({
      data: created.map((item) => ({ item_id: item.id, item_type: "RM" as const, month: 9, year: YEAR, quantity: 3, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL })),
    });
    const big = ffo(9);
    await setRecommendationStage(big, "WAITING_APPROVAL");
    const bigTrace = await traceStatements(() => get(unitUrl(big), token));

    expect(bigTrace.result.status).toBe(200);
    expect((await dataOf<ResponseRecommendationUnitDTO>(bigTrace.result)).totals.work_order_count).toBe(500);
    expect(countByStatement(bigTrace.statements)).toEqual(countByStatement(smallTrace.statements));
  });
});

describe("C2-R1-F1: one response reads one snapshot", () => {
  const readOnlyStarts = (statements: readonly string[]) => statements.filter((text) => /SET TRANSACTION READ ONLY/i.test(text)).length;

  test("GET unit runs the stage read and the facts read in ONE read-only transaction", async () => {
    const { unit } = await ffoUnit(10, [5], "T34S");
    await setRecommendationStage(unit, "WAITING_APPROVAL");

    const trace = await traceStatements(() => get(unitUrl(unit), token));

    expect(trace.result.status).toBe(200);
    expect(readOnlyStarts(trace.statements)).toBe(1);
  });

  test("GET unit of a Projection: the existence read of the Projection runs inside the read-only transaction, after its start", async () => {
    const rm = await createRmItem("T34SP");
    const seeded = await seedProjection("T34 snapshot projection", [{ key: "T34SPM", bom: [{ component: rm, quantity: 1 }] }]);
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };

    const trace = await traceStatements(() => get(unitUrl(unit), token));

    expect(trace.result.status).toBe(200);
    const start = trace.statements.findIndex((text) => /SET TRANSACTION READ ONLY/i.test(text));
    const existence = trace.statements.findIndex((text) => /prodev_projections/i.test(text) && /SELECT/i.test(text));
    expect(readOnlyStarts(trace.statements)).toBe(1);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(existence).toBeGreaterThan(start);
  });
});

describe("C2-R1-F3: the PO blockers read the allocations of every approval cycle (BR15, BR24)", () => {
  test("a PO of the first approval with quantity open still shows after a second approval made a new Draft PO: DRAFT_PO_CREATED lists both (D17: no PO_OPEN_QTY)", async () => {
    const { unit, items, orders } = await ffoUnit(11, [10, 5], "T34P");
    const firstSupplier = await createSupplier("t34p1", "LOCAL");
    const first = await createPoLine({ key: "t34p1", supplierId: firstSupplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 10 }] });
    const cycle1 = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: first.item.id }, data: { recommendation_sign_off_id: cycle1.approver!.id, work_order_priority: "NON_PRIORITY" } });
    await prisma.purchaseOrder.update({ where: { id: first.po.id }, data: { status: "ORDERED", po_number: "PO-T34-0001" } });
    const secondSupplier = await createSupplier("t34p2", "LOCAL");
    const second = await createPoLine({ key: "t34p2", supplierId: secondSupplier.id, currency: "IDR", itemId: items[1]!.id, allocations: [{ workOrderId: orders[1]!.id, qty: 5 }] });
    const cycle2 = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: second.item.id }, data: { recommendation_sign_off_id: cycle2.approver!.id, work_order_priority: "NON_PRIORITY" } });

    const read = await readUnit(unit);

    expect(causesOf(read)).not.toContain("PO_OPEN_QTY");
    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos?.map((po) => po.po_slug).sort()).toEqual([first.po.slug, second.po.slug].sort());
  });

  test("a second approval without a new PO still shows the PO of the first approval", async () => {
    const { unit, items, orders } = await ffoUnit(12, [10], "T34Q");
    const supplier = await createSupplier("t34q1", "LOCAL");
    const first = await createPoLine({ key: "t34q1", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 10 }] });
    const cycle1 = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: first.item.id }, data: { recommendation_sign_off_id: cycle1.approver!.id, work_order_priority: "NON_PRIORITY" } });
    await setRecommendationStage(unit, "APPROVED");

    const read = await readUnit(unit);

    expect(blockerOf(read, "DRAFT_PO_CREATED")?.pos?.map((po) => po.po_slug)).toEqual([first.po.slug]);
  });
});

describe("C2-R2-F1, R3-F1: every PO cause keeps the open quantity of each PO line in its own unit (BR15, BR24)", () => {
  // The PO has two lines (10 and 3, two units). Each PO cause lists the PO once per line, never once with 13. The Sheet counts one PO.
  // T43, D17: DRAFT_PO_CREATED is the only PO cause now, whatever the PO status.
  const CAUSES_OF = {
    ORDERED: ["DRAFT_PO_CREATED"],
    DRAFT: ["DRAFT_PO_CREATED"],
    PENDING_APPROVAL: ["DRAFT_PO_CREATED"],
  } as const;
  for (const status of ["ORDERED", "DRAFT", "PENDING_APPROVAL"] as const) test(`a ${status} PO with a line of 10 and a line of 3 in another unit lists two entries in each of ${CAUSES_OF[status].join(" and ")}, and the Sheet counts one PO`, async () => {
    const { unit, items, orders } = await ffoUnit(9, [10, 3], "T34R");
    const supplier = await createSupplier("t34r1", "LOCAL");
    const first = await createPoLine({ key: "t34r1", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: orders[0]!.id, qty: 10 }] });
    const firstItem = await prisma.item.findUniqueOrThrow({ where: { id: items[0]!.id }, select: { sku: true, unit_id: true, unit: { select: { name: true } } } });
    const secondUnitId = await otherUnitId(firstItem.unit_id);
    const line = await prisma.purchaseOrderItem.create({
      data: {
        slug: `${SUPPLIER_PREFIX}line-t34r1b`, po_id: first.po.id, item_id: items[1]!.id, item_type: "RM", unit_id: secondUnitId,
        item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_name_snapshot: "T34 second unit", ordered_qty: 3, unit_price: 10,
      },
    });
    const secondItem = {
      sku: (await prisma.item.findUniqueOrThrow({ where: { id: items[1]!.id }, select: { sku: true } })).sku,
      unit: await prisma.unit.findUniqueOrThrow({ where: { id: secondUnitId }, select: { name: true } }),
    };
    await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: orders[1]!.id, po_item_id: line.id, allocated_qty: 3, created_by: ACTOR_EMAIL } });
    const { approver } = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({
      where: { po_item_id: { in: [first.item.id, line.id] } }, data: { recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" },
    });
    if (status !== "DRAFT") await prisma.purchaseOrder.update({ where: { id: first.po.id }, data: { status, po_number: "PO-T34-0009" } });

    const read = await readUnit(unit);

    for (const cause of CAUSES_OF[status]) {
      const pos = blockerOf(read, cause)?.pos ?? [];
      expect({ cause, slugs: pos.map((po) => po.po_slug) }).toEqual({ cause, slugs: [first.po.slug, first.po.slug] });
      expect({ cause, quantities: pos.map((po) => po.open_qty).sort((left, right) => left - right) }).toEqual({ cause, quantities: [3, 10] });
      // D2 (merge CODE r1): each entry names the SKU and the unit of its own line, so 3 and 10 are not matched by guess.
      expect({ cause, lines: [...pos].sort((left, right) => left.open_qty - right.open_qty).map((po) => [po.open_qty, po.item_sku, po.unit_name]) })
        .toEqual({ cause, lines: [[3, secondItem.sku, secondItem.unit.name], [10, firstItem.sku, firstItem.unit.name]] });
    }
    const sheet = await dataOf<{ units: Array<{ unit: { key: string; month: number }; draft_po_count: number }> }>(await get(unitsUrl(`9-${YEAR}`), await tokenWith([KEY.approve])));
    expect(sheet.units.find((row) => row.unit.key === "FFO" && row.unit.month === 9)?.draft_po_count).toBe(1);
  });
});

describe("C2-R1-F4: a legacy unit without a WO is empty but finishes in the old flow (BR14, AC43c, AC61)", () => {
  test("the panel answers flow LEGACY, empty true, and a legacy blocker (never the empty confirmation)", async () => {
    const unit = ffo(10);
    await signLegacyUnit(unit, "9".repeat(64), "DIAJUKAN");

    const read = await readUnit(unit);

    expect(read).toMatchObject({ flow: "LEGACY", empty: true });
    expect(causesOf(read)).toEqual(["LEGACY_FINISHED"]);
    expect(causesOf(read)).not.toContain("EMPTY_CONFIRMATION_REQUIRED");
  });
});
