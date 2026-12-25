import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { ResponsePurchaseRmCandidateBucketSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { addToDraft, approveWorkOrder, approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { listProdevSources } from "../../../../modules/application/purchase/po/prodev-source/prodev-source.service.js";
import { seedLegacyWorkOrder } from "../../../fixtures/legacy-rows.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { releaseUnitsOf, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import type { RequestUser } from "../../../../types/index.js";
import {
  ACTOR, cleanupPurchaseProdev, createCandidateItem, createDiscontinueWorkOrder, createGeneralWorkOrder, createOpenProjection, createProdevWo, createSupplier,
} from "./prodev-source.fixture.js";

// S9a T14 (BR12, BR19, AC17, AC26, AC29; AC16 route part) and S9b T14 (BR11, AC13): the item PO Candidate lists PRODEV and
// DISCONTINUE item Work Orders. An old `rm_id` Work Order stays a non-candidate (BR1). Clock: 2027-01-11, so 2027-01 is current.
const NOW = new Date("2027-01-11T12:00:00.000Z");
const PERIOD = { month: 1, year: 2027 };
const CREATOR = "prodev.creator@test.local";
const APPROVER = "purchase.approver@test.local";
const system: RequestUser = { id: "t14-system", role: "staff", perms: [], email: APPROVER, is_system: true };

let supplier = { id: 0, slug: "" };
let ka = { id: "", sku: "" };

async function cleanup() {
  await cleanupPurchaseProdev();
}

const rowsOf = async () => ResponsePurchaseRmCandidateBucketSchema.array().parse(await listCandidates("LOCAL", PERIOD, system));
const addBody = (workOrder: { id: number; version: number }, qty: number) => ({
  supplier_slug: supplier.slug, qty, work_order_id: workOrder.id, expected_work_order_version: workOrder.version,
  ...PERIOD, unit_price: 250, currency: "IDR" as const, idempotency_key: crypto.randomUUID(),
});

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeAll(() => setSystemTime(NOW));
afterAll(async () => { setSystemTime(); await cleanup(); });
beforeEach(async () => {
  setSystemTime(NOW);
  await cleanup();
  supplier = await createSupplier("a", "LOCAL");
  ka = await createCandidateItem("t14-ka", supplier.id);
});
afterEach(async () => { setSystemTime(NOW); await cleanup(); });

describe("AC17, AC29, BR12, BR19: General and Prodev buckets of one item", () => {
  test("an approved General and an approved Prodev Work Order of item KA both show; the Prodev bucket names the Projection and its member SKUs", async () => {
    const general = await createGeneralWorkOrder({ itemId: ka.id, quantity: 100, status: "APPROVED", ...PERIOD });
    const projection = await createOpenProjection("m", ka, ["PW110E-MAG", "V2E-MAG"]);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 50, ...PERIOD });
    await releaseUnitsOf([general.id, prodev.id]);

    const rows = await rowsOf();

    expect(rows.map((row) => row.work_order_id)).toEqual([general.id, prodev.id]);
    expect(rows[0]).toMatchObject({ work_order_source: { kind: "GENERAL" }, approved_qty: 100, item: { id: ka.id } });
    expect(rows[1]).toMatchObject({
      work_order_source: { kind: "PRODEV", projection_id: projection.projectionId, name: projection.name, fg_names: projection.skus, finished: false },
      approved_qty: 50, item: { id: ka.id }, work_order_released: true,
    });
    // The fixture adds the "T15" key prefix and the "-PRDV" cleanup suffix to each member key (AC29: PW110E-MAG, V2E-MAG).
    expect(projection.skus).toEqual(["T15PW110E-MAG-PRDV", "T15V2E-MAG-PRDV"]);
  });

  test("a finished Projection shows finished: true", async () => {
    const projection = await createOpenProjection("f", ka);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 20, ...PERIOD });
    await releaseUnitsOf([prodev.id]);
    await prisma.prodevProjection.update({ where: { id: projection.projectionId }, data: { status: "FINISHED" } });

    const [row] = await rowsOf();

    expect(row?.work_order_source).toMatchObject({ kind: "PRODEV", finished: true });
  });

  test("the correction of the General recommendation shows on the General row only (BR21)", async () => {
    const general = await createGeneralWorkOrder({ itemId: ka.id, quantity: 100, status: "APPROVED", ...PERIOD });
    const projection = await createOpenProjection("c", ka);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 50, ...PERIOD });
    await prisma.rMRecommendationCorrection.create({ data: { item_id: ka.id, item_type: "RM", ...PERIOD, quantity: 90, reason: "koreksi", created_by: ACTOR } });
    await releaseUnitsOf([general.id, prodev.id]);

    const rows = await rowsOf();

    expect(rows.find((row) => row.work_order_id === general.id)?.correction).toMatchObject({ quantity: 90, reason: "koreksi" });
    expect(rows.find((row) => row.work_order_id === prodev.id)?.correction).toBeNull();
  });

  test("add-to-draft of both Work Orders makes one PO line with two allocations, and the label names the Projection", async () => {
    const general = await createGeneralWorkOrder({ itemId: ka.id, quantity: 100, status: "APPROVED", ...PERIOD });
    const projection = await createOpenProjection("d", ka);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 50, ...PERIOD });
    await releaseUnitsOf([general.id, prodev.id]);

    await addToDraft("LOCAL", ka.id, addBody(general, 100), system, APPROVER);
    await addToDraft("LOCAL", ka.id, addBody(prodev, 50), system, APPROVER);

    const lines = await prisma.purchaseOrderItem.findMany({ where: { item_id: ka.id }, include: { allocations: true } });
    expect(lines).toHaveLength(1);
    expect(lines[0]?.allocations.map((allocation) => allocation.work_order_id).sort((a, b) => a - b)).toEqual([general.id, prodev.id]);
    expect(Number(lines[0]?.ordered_qty)).toBe(150);
    const sources = await listProdevSources({ po_item_slugs: [lines[0]!.slug] }, system);
    expect(sources.items).toEqual([{ po_item_slug: lines[0]!.slug, projections: [{ projection_id: projection.projectionId, name: projection.name, finished: false }] }]);
  });
});

describe("S9b AC13, BR11: a Discontinue item Work Order is a candidate", () => {
  test("a submitted Discontinue item Work Order shows with the source DISCONTINUE and no correction; add-to-draft takes it once released", async () => {
    await prisma.rMRecommendationCorrection.create({ data: { item_id: ka.id, item_type: "RM", ...PERIOD, quantity: 7, reason: "koreksi", created_by: ACTOR } });
    const discontinue = await createDiscontinueWorkOrder({ itemId: ka.id, quantity: 30, status: "APPROVED", ...PERIOD });

    const [row] = await rowsOf();

    expect(row).toMatchObject({ work_order_id: discontinue.id, work_order_source: { kind: "DISCONTINUE" }, correction: null, work_order_released: false });
    await releaseUnitsOf([discontinue.id]);
    await addToDraft("LOCAL", ka.id, addBody(discontinue, 30), system, APPROVER);
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: discontinue.id } });
    expect(allocations).toHaveLength(1);
  });

  test("an old rm_id Discontinue Work Order does not show", async () => {
    // OLD-ROW guard (legacy-rows.ts, BR1).
    const { workOrder: old } = await seedLegacyWorkOrder({ tag: "t14-old-dsc", source: "DISCONTINUE", ...PERIOD, quantity: 9, status: "APPROVED", actor: ACTOR });
    await releaseUnitsOf([old.id]);

    expect(await rowsOf()).toEqual([]);
  });
});

describe("AC26, BR1: an old rm_id Prodev Work Order is not a candidate and cannot be allocated", () => {
  test("it is not listed, bulk approve fails as NOT_FOUND, and add-to-draft is denied", async () => {
    const projection = await createOpenProjection("o", ka);
    // OLD-ROW guard (legacy-rows.ts, AC26, BR1).
    const { workOrder: old } = await seedLegacyWorkOrder({ tag: "t14-old-prodev", source: "PRODEV", projectionId: projection.projectionId, quantity: 11, status: "APPROVED", ...PERIOD });
    await releaseUnitsOf([old.id]);

    expect(await rowsOf()).toEqual([]);
    const bulk = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: old.id, expected_version: old.version }] }, system, APPROVER);
    expect(bulk.results[0]).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
    await expect(addToDraft("LOCAL", ka.id, addBody(old, 11), system, APPROVER)).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: old.id } })).toBe(0);
  });
});

describe("bulk approve and single approve take PRODEV and DISCONTINUE item rows", () => {
  test("bulk approve approves a DRAFT Prodev and a DRAFT Discontinue item Work Order; the creator of the Prodev one fails as SELF_APPROVAL", async () => {
    const projection = await createOpenProjection("b", ka);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 50, status: "DRAFT", createdBy: CREATOR, ...PERIOD });
    const discontinue = await createDiscontinueWorkOrder({ itemId: ka.id, quantity: 30, status: "DRAFT", createdBy: CREATOR, ...PERIOD });
    await submitUnitsOf([prodev.id, discontinue.id]);
    const rows = [prodev, discontinue].map((order) => ({ work_order_id: order.id, expected_version: order.version }));

    const bySelf = await approveWorkOrdersBulk("LOCAL", { rows }, { ...system, email: CREATOR }, CREATOR);
    const byOther = await approveWorkOrdersBulk("LOCAL", { rows }, system, APPROVER);

    expect(bySelf.results.map((result) => [result.work_order_id, result.status, result.code])).toEqual([
      [prodev.id, "FAILED", "SELF_APPROVAL"],
      [discontinue.id, "APPROVED", null],
    ]);
    expect(byOther.results.find((result) => result.work_order_id === prodev.id)).toMatchObject({ status: "APPROVED", code: null });
  });

  test("AC16 route part: single approve of a Prodev item Work Order by its creator is 403 SELF_APPROVAL", async () => {
    const projection = await createOpenProjection("s", ka);
    const prodev = await createProdevWo({ itemId: ka.id, projectionId: projection.projectionId, quantity: 50, status: "DRAFT", createdBy: CREATOR, ...PERIOD });
    await submitUnitsOf([prodev.id]);
    const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-approve"], is_system: false, email: CREATOR });

    const response = await app.request(`/api/app/purchase/po/candidates/general/local/${ka.id}/work-order/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "SELF_APPROVAL" });
    await expect(approveWorkOrder("LOCAL", ka.id, { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, system, APPROVER)).resolves.toMatchObject({ status: "APPROVED" });
  });
});
