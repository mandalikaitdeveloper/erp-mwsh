import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponsePurchaseRmCandidateBucketSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { cleanupProdev, createRmItem } from "../../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../../prodev/prodev.seed.js";
import { cleanupLegacyWorkOrders, seedLegacyWorkOrder } from "../../../fixtures/legacy-rows.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf, submitUnitsOf, cleanupUnitFixtures, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupRecommendationStages, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { computeRecommendationStates, unitKeyOf } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// BR24, BR30, AC38, AC50: the candidates list hides the WOs of DRAFT units (legacy WOs stay); the approvers response
// carries units[] and the approver sign-off of the main group, and never a name, signature, or approval of a DRAFT unit.
const BASE = "/api/app/purchase/po/candidates";
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;
const READ = ["purchase:po:fragrance:read"];
const READ_AND_APPROVE = [...READ, "purchase:po:fragrance:candidate-approve"];

let reader: SignerFixture;
let planner: SignerFixture;
let legacyApprover: SignerFixture;
let leakApprover: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupLegacyWorkOrders();
  await cleanupRecommendationStages();
  await cleanupUnitFixtures();
  await cleanupSignOff();
  await cleanupProdev();
}
// T48: the reads answer 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
  await cleanup();
  reader = await createSigner("ReaderU");
  planner = await createSigner("PlannerU", { signature: true });
  legacyApprover = await createSigner("LegacyD", { signature: true });
  leakApprover = await createSigner("LeakE", { signature: true });
});
afterAll(cleanup);

let counter = 0;
// S4-1 BR4: the list shows item Work Orders, and a unit holds item Work Orders (BR3, BR14). `itemWorkOrderId` is the
// Work Order itself, kept so the assertions below read as before.
async function ffoWorkOrder(options: { approver?: SignerFixture } = {}) {
  counter += 1;
  const item = await createItemRm(`UI${counter}`, "FFO");
  const wo = await createWorkOrder(item.id, 100);
  // The old stages answer a legacy unit only (recommendation approval BR20, T10): also the DRAFT unit without a sign-off.
  await markLegacyUnitsOf([wo.id]);
  const listed = options.approver ? await approve(wo.id, options.approver) : wo;
  return Object.assign(listed, { itemWorkOrderId: listed.id });
}
// T48 (AC28b): the list needs a candidate key of the category (or a forecast key); the read key alone is 403.
const list = async (perms = READ_AND_APPROVE) => getJson(`${BASE}/fragrance?${QUERY}`, await tokenFor(reader, perms));
const approvers = async (perms = READ) => getJson(`${BASE}/fragrance/approvers?${QUERY}`, await tokenFor(reader, perms));
const parsedApprovers = async (perms = READ) => ResponseApproversSchema.parse(await dataOf(await approvers(perms)));
const listedIds = async (perms?: string[]) => (await dataOf<Array<{ work_order_id: number }>>(await list(perms))).map((row) => row.work_order_id).sort();

describe("AC38: a DRAFT unit is hidden", () => {
  test("3 DRAFT WOs of FFO with no maker sign-off are not listed; the unit shows label, stage, and WO count only", async () => {
    await ffoWorkOrder();
    await ffoWorkOrder();
    await ffoWorkOrder();

    const res = await list();
    const data = await parsedApprovers();

    expect(res.status).toBe(200);
    expect(await dataOf<unknown[]>(res)).toHaveLength(0);
    expect(data.units).toEqual([{ kind: "RM_GROUP", key: "FFO", label: "FFO Juli 2037", stage: "DRAFT", wo_count: 3 }]);
    expect(data.approvers).toEqual([]);
    expect(data.approver_sign_off).toBeNull();
  });

  test("a DIAJUKAN unit lists its WOs; a stale maker row (quantity changed) hides them again (A8)", async () => {
    const wo = await ffoWorkOrder();
    await submitUnitsOf([wo.id]);
    expect(await listedIds()).toEqual([wo.id]);

    // The content of the unit is its item Work Orders: a change of the item twin makes the maker row stale.
    await prisma.rMWorkOrder.update({ where: { id: wo.itemWorkOrderId }, data: { quantity: 101, version: { increment: 1 } } });

    expect(await listedIds()).toEqual([]);
    expect((await parsedApprovers()).units[0]).toMatchObject({ stage: "DRAFT" });
  });
});

describe("AC50 and the BR24 leak case", () => {
  test("a legacy WO is listed and its approver shown; a non-legacy WO of the DRAFT unit and its approver are not in the response", async () => {
    const legacy = await ffoWorkOrder({ approver: legacyApprover });
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: legacy.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });
    const fresh = await ffoWorkOrder({ approver: leakApprover });

    const res = await approvers();
    const body = JSON.stringify(await res.clone().json());
    const data = ResponseApproversSchema.parse(await dataOf(res));

    expect(await listedIds()).toEqual([legacy.id]);
    expect(data.approvers.map((row) => row.email)).toEqual([legacyApprover.email]);
    expect(body).not.toContain(leakApprover.email);
    expect(body).not.toContain(leakApprover.name);
    expect(body).not.toContain(leakApprover.signatureKey as string);
    expect(body).not.toContain(planner.email);
    expect(data.units).toHaveLength(1);
    expect(data.units[0]).toEqual(expect.objectContaining({ stage: "DRAFT", wo_count: 2 }));
    expect(Object.keys(data.units[0]!).sort()).toEqual(["key", "kind", "label", "stage", "wo_count"]);
    expect(fresh.id).not.toBe(legacy.id);
  });
});

describe("units[] per stage", () => {
  test("DIAJUKAN: approved_count, all_approved, and the can_sign hint follow the actor key", async () => {
    const approved = await ffoWorkOrder({ approver: legacyApprover });
    const open = await ffoWorkOrder();
    await submitUnitsOf([approved.id, open.id]);

    const partial = await parsedApprovers(READ_AND_APPROVE);
    expect(partial.units[0]).toMatchObject({ stage: "DIAJUKAN", wo_count: 2, approved_count: 1, all_approved: false, can_sign: false, can_revoke: false });
    expect(partial.approver_sign_off).toBeNull();

    await approve(open.id, leakApprover);
    await approve(open.itemWorkOrderId, leakApprover);
    await submitUnitsOf([approved.id, open.id]);
    expect((await parsedApprovers(READ_AND_APPROVE)).units[0]).toMatchObject({ approved_count: 2, all_approved: true, can_sign: true, can_revoke: false });
    expect((await parsedApprovers(READ)).units[0]).toMatchObject({ all_approved: true, can_sign: false });
  });

  test("DIRILIS: approver_sign_off of the main group is set, can_revoke follows the key", async () => {
    const wo = await ffoWorkOrder({ approver: legacyApprover });
    await releaseUnitsOf([wo.id]);

    const withKey = await parsedApprovers(READ_AND_APPROVE);
    expect(withKey.approver_sign_off).toMatchObject({ signer_name: "Unit Fixture" });
    expect(withKey.units[0]).toMatchObject({ stage: "DIRILIS", can_revoke: true, can_sign: false });
    expect((await parsedApprovers(READ)).units[0]).toMatchObject({ can_revoke: false });
  });

  test("BR4: Discontinue and Prodev Work Orders of old RM make no unit and no row in Kandidat WO", async () => {
    // OLD-ROW guard (legacy-rows.ts, BR4): the old RMs have an FFO supplier, so only their `rm_id` key keeps them out.
    const ffo = await createItemRm("UND", "FFO");
    const supplierId = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: ffo.id }, select: { supplier_id: true } })).supplier_id;
    const { workOrder: oldDiscontinue } = await seedLegacyWorkOrder({ tag: "und", source: "DISCONTINUE", quantity: 20, ...PERIOD, supplierId });
    const discontinue = await approve(oldDiscontinue.id, legacyApprover);
    const { projection } = await seedProjection("UNP", [{ key: "UNP", bom: [{ component: await createRmItem("un-p-bom"), quantity: 1 }] }]);
    const { workOrder: prodevWo } = await seedLegacyWorkOrder({ tag: "un-p1", source: "PRODEV", projectionId: projection.id, quantity: 10, ...PERIOD, supplierId });
    await submitUnitsOf([discontinue.id, prodevWo.id]);

    const data = await parsedApprovers();

    expect(data.units).toEqual([]);
    // No legacy unit holds a row here, so only a forecast key reads the list (AC28d); it shows nothing.
    expect(await listedIds(["forecast:rm:submit"])).toEqual([]);
    expect(projection.id).toBeDefined();
  });
});

describe("transition interface (T11, P1-R3-F5, L446)", () => {
  test("Given a legacy DIAJUKAN unit and a new-flow WAITING_APPROVAL unit, then units[] answers the legacy stage union, and the separate result carries the flow and the new stage", async () => {
    const legacy = await ffoWorkOrder();
    await submitUnitsOf([legacy.id]);
    const localItem = await createItemRm("UNF", "FP_LOCAL");
    await createWorkOrder(localItem.id, 10);
    const LOCAL_UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
    const FFO_UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
    await setRecommendationStage(LOCAL_UNIT, "WAITING_APPROVAL");

    const ffoUnits = (await parsedApprovers()).units;
    const localRes = await getJson(`${BASE}/general/local/approvers?${QUERY}`, await tokenFor(reader, ["purchase:po:local:read"]));
    const localUnits = ResponseApproversSchema.parse(await dataOf(localRes)).units;
    const states = await computeRecommendationStates(prisma, [FFO_UNIT, LOCAL_UNIT]);

    expect(ffoUnits[0]).toMatchObject({ key: "FFO", stage: "DIAJUKAN" });
    // T48 (BR27, AC27e): the approvers read is a collection of legacy units, so the unit of the new flow has no entry.
    expect(localUnits).toEqual([]);
    expect(states.get(unitKeyOf(FFO_UNIT))).toMatchObject({ flow: "LEGACY", stage: "DIAJUKAN", approvalStage: null });
    expect(states.get(unitKeyOf(LOCAL_UNIT))).toMatchObject({ flow: "RECOMMENDATION", stage: "DIAJUKAN", approvalStage: "WAITING_APPROVAL" });
  });
});

describe("units[].key is the natural key (api.md)", () => {
  test("an FP_LOCAL unit of the local category has the key FP_LOCAL, not the internal map key", async () => {
    const rm = await createItemRm("UNL", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 10)).id, legacyApprover);
    await submitUnitsOf([wo.id]);

    const res = await getJson(`${BASE}/general/local/approvers?${QUERY}`, await tokenFor(reader, ["purchase:po:local:read"]));
    const data = ResponseApproversSchema.parse(await dataOf(res));

    expect(data.units).toHaveLength(1);
    expect(data.units[0]).toMatchObject({ kind: "RM_GROUP", key: "FP_LOCAL", label: "FP Local Juli 2037", stage: "DIAJUKAN" });
  });
});

describe("work_order_released per bucket row (BR28, BR30, AC48)", () => {
  const rows = async () => ResponsePurchaseRmCandidateBucketSchema.array().parse(await dataOf(await list()));

  test("a DIRILIS unit gives true; a DIAJUKAN unit gives false", async () => {
    const released = await ffoWorkOrder({ approver: legacyApprover });
    await releaseUnitsOf([released.id]);
    expect((await rows()).find((row) => row.work_order_id === released.id)?.work_order_released).toBe(true);

    await submitUnitsOf([released.id]);
    expect((await rows()).find((row) => row.work_order_id === released.id)?.work_order_released).toBe(false);
  });

  test("AC48: a legacy WO in a DRAFT unit is listed and true, and a non-legacy WO of that unit stays hidden", async () => {
    const legacy = await ffoWorkOrder({ approver: legacyApprover });
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: legacy.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });
    await ffoWorkOrder({ approver: leakApprover });

    const listed = await rows();

    expect(listed.map((row) => [row.work_order_id, row.work_order_released])).toEqual([[legacy.id, true]]);
  });
});

describe("the 500-row cap counts visible WOs only (D10, BR24)", () => {
  test("more than 500 hidden DRAFT WOs ahead of a DIRILIS WO: the DIRILIS WO is listed, and no hidden WO is", async () => {
    // The visible WO is a legacy WO (approved before the release date) of the DRAFT FFO unit; the 510 DRAFT WOs sort ahead of it.
    const visibleItem = await createItemRm("CAPZ", "FFO");
    const visibleRow = await prisma.item.update({ where: { id: visibleItem.id }, data: { name: "ZZZ last by name" }, select: { category_id: true, unit_id: true } });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: visibleItem.id, is_preferred: true } });
    const skus = Array.from({ length: 510 }, (_, index) => `WOSG-CAP-${String(index).padStart(4, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, type: "RM" as const, name: `AAA ${sku}`, category_id: visibleRow.category_id, unit_id: visibleRow.unit_id, updated_by: "wosg.cap@wosg.test" })) });
    const hidden = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true } });
    await prisma.itemSupplier.createMany({ data: hidden.map((row) => ({ item_id: row.id, supplier_id: link.supplier_id, currency: "IDR" as const, unit_price: 1000, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: hidden.map((row) => ({ item_id: row.id, item_type: "RM" as const, month: PERIOD.month, year: PERIOD.year, quantity: 1, status: "DRAFT" as const, created_by: "wosg.cap@wosg.test" })) });
    const released = await approve((await createWorkOrder(visibleItem.id, 20)).id, legacyApprover);
    // T48: only the legacy units are read (BR21, BR27). The unit that holds the pre-release WO is a legacy unit (BR20).
    await markLegacyUnitsOf([released.id]);
    const releasedAt = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: released.id }, data: { approved_at: new Date(releasedAt.getTime() - 86_400_000) } });

    const listed = await dataOf<Array<{ work_order_id: number }>>(await list());

    expect(listed.map((row) => row.work_order_id)).toEqual([released.id]);
  });
});
