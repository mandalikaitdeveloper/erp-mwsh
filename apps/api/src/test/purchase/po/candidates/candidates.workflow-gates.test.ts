import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { computeUnitStage } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import {
  approveWorkOrder, approveWorkOrdersBulk, deleteCorrection, saveCorrection,
} from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { ResponsePurchaseRmCandidateBulkApproveSchema } from "../../../../modules/application/purchase/po/candidates/candidates.schema.js";
import type { RequestUser } from "../../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
  PERIOD, cleanupSignOff, createItemRm, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf, submitUnitsOf, withdrawUnitsOf,
} from "../../../forecast/sign-off/sign-off.fixtures.js";

// BR25, BR29, BR30, AB7: approve (single and bulk) needs a DIAJUKAN unit; a correction needs DIAJUKAN too.
// Every unit here is a legacy unit (recommendation approval BR20, T10): `submitUnitsOf` and `releaseUnitsOf` write the
// legacy row, and a DRAFT unit without a sign-off gets it from `markLegacyUnitsOf`.
const EMAIL = "wosg.cand@wosg.test";
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
const URL_BASE = "/api/app/purchase/po/candidates/general/local";
let approveToken = "";
let correctionToken = "";

beforeAll(async () => {
  approveToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-approve"], is_system: false, email: EMAIL });
  correctionToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-correction"], is_system: false, email: EMAIL });
});
// T47 (N9): the old approve and correction answer 503 before the release, so these tests run in the released state.
useApprovalRelease();
beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

const post = (path: string, token: string, body: unknown, method = "POST") =>
  app.request(`${URL_BASE}${path}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
const fresh = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const approveBody = (wo: { id: number; version: number }) => ({ ...PERIOD, work_order_id: wo.id, expected_version: wo.version });

describe("single approve (BR25, AC39, AB7)", () => {
  test("AC39: a DRAFT unit gives 422 RECOMMENDATION_NOT_SUBMITTED by route, and the WO stays DRAFT", async () => {
    const rm = await createItemRm("AP1", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await markLegacyUnitsOf([wo.id]);

    const res = await post(`/${rm.id}/work-order/approve`, approveToken, approveBody(wo));

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
    expect(await fresh(wo.id)).toMatchObject({ status: "DRAFT", version: wo.version, approved_by: null });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: wo.id, type: "APPROVED" } })).toBe(0);
  });

  test("a DIAJUKAN unit approves (200)", async () => {
    const rm = await createItemRm("AP2", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await submitUnitsOf([wo.id]);

    const res = await post(`/${rm.id}/work-order/approve`, approveToken, approveBody(wo));

    expect(res.status).toBe(200);
    expect((await fresh(wo.id)).status).toBe("APPROVED");
  });

  test("a DIRILIS unit with a DRAFT WO still gives 422 (only DIAJUKAN approves)", async () => {
    const rm = await createItemRm("AP3", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await releaseUnitsOf([wo.id]);

    await expect(approveWorkOrder("LOCAL", rm.id, approveBody(wo), system, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_SUBMITTED" });
  });

  test("a stale maker sign-off is DRAFT: the approve gives 422 (A8)", async () => {
    const rm = await createItemRm("AP4", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    // The unit holds item Work Orders (BR3): a change of the Work Order makes the maker row stale.
    await submitUnitsOf([wo.id]);
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { quantity: 11, version: { increment: 1 } } });

    await expect(approveWorkOrder("LOCAL", rm.id, approveBody(await fresh(wo.id)), system, EMAIL)).rejects.toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
  });

  test("BR30: a legacy WO is approvable in a DRAFT unit; a legacy WO whose quantity changes becomes DRAFT, non-legacy, and gated", async () => {
    const rm = await createItemRm("AP5", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10, { status: "APPROVED" });
    await markLegacyUnitsOf([wo.id]);
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { approved_by: EMAIL, approved_at: new Date(released.getTime() - 86_400_000) } });

    // A planner changes the quantity (the unit is DRAFT): the WO is DRAFT with no approval time, so it is no longer legacy.
    // The save service writes item Work Orders only (BR3), so the test writes the old row as the old save did.
    const changed = await prisma.rMWorkOrder.update({
      where: { id: wo.id },
      data: { quantity: 25, status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null, version: { increment: 1 } },
    });
    expect(changed.status).toBe("DRAFT");

    await expect(approveWorkOrder("LOCAL", rm.id, approveBody(await fresh(wo.id)), system, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_SUBMITTED" });
  });

  test("the approve waits for the EXCLUSIVE unit lock and then sees the stage that the holder committed", async () => {
    const rm = await createItemRm("AP6", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await submitUnitsOf([wo.id]);
    const hold = await holdLock(async (tx) => {
      await lockUnits(tx, [LOCAL], "EXCLUSIVE");
      await tx.recommendationSignOff.updateMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD, ended_at: null }, data: { ended_at: new Date(), ended_by: EMAIL, end_reason: "REVOKED" } });
    });
    const outcome = approveWorkOrder("LOCAL", rm.id, approveBody(wo), system, EMAIL).then(() => "ok", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("RECOMMENDATION_NOT_SUBMITTED");
    expect((await fresh(wo.id)).status).toBe("DRAFT");
  });
});

describe("bulk approve (BR25, AC39)", () => {
  test("a DRAFT unit fails the row with RECOMMENDATION_NOT_SUBMITTED and a DIAJUKAN unit approves, in one call", async () => {
    const rmA = await createItemRm("BK1", "FP_LOCAL");
    const woA = await createWorkOrder(rmA.id, 10);
    const rmB = await createItemRm("BK2", "FP_LOCAL");
    const woB = await createWorkOrder(rmB.id, 10, { period: { month: 8, year: 2037 } });
    await submitUnitsOf([woA.id]);
    await markLegacyUnitsOf([woB.id]);

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [
      { work_order_id: woA.id, expected_version: woA.version },
      { work_order_id: woB.id, expected_version: woB.version },
    ] }, system, EMAIL);

    expect(ResponsePurchaseRmCandidateBulkApproveSchema.safeParse(JSON.parse(JSON.stringify(result))).success).toBe(true);
    expect(result).toMatchObject({ approved_count: 1, failed_count: 1 });
    expect(result.results.find((row) => row.work_order_id === woB.id)).toMatchObject({ status: "FAILED", code: "RECOMMENDATION_NOT_SUBMITTED" });
    expect((await fresh(woA.id)).status).toBe("APPROVED");
    expect((await fresh(woB.id)).status).toBe("DRAFT");
  });

  test("AB7 by route: a DRAFT unit returns 200 with a failed row, and nothing is written", async () => {
    const rm = await createItemRm("BK3", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await markLegacyUnitsOf([wo.id]);

    const res = await post("/work-order/approve-bulk", approveToken, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { results: Array<{ code: string }> } }).data.results[0]?.code).toBe("RECOMMENDATION_NOT_SUBMITTED");
    expect((await fresh(wo.id)).status).toBe("DRAFT");
  });
});

describe("corrections (BR29, A7, AC47)", () => {
  const body = (quantity: number | null, expected_version = 0) => ({ ...PERIOD, quantity, reason: "cek", expected_version });
  const corrections = (itemId: string) => prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } });

  test("AB7 by route: a DRAFT unit gives 422 RECOMMENDATION_NOT_SUBMITTED on save and delete, and no row changes", async () => {
    const rm = await createItemRm("CR1", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await markLegacyUnitsOf([wo.id]);

    const res = await post(`/${rm.id}/correction`, correctionToken, body(12), "PUT");
    const del = await post(`/${rm.id}/correction`, correctionToken, { ...PERIOD, expected_version: 1 }, "DELETE");

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
    expect(del.status).toBe(422);
    expect(await corrections(rm.id)).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, type: { in: ["CORRECTION_UPDATED", "CORRECTION_CLEARED"] } } })).toBe(0);
  });

  test("AC47: DIAJUKAN accepts the correction and the maker sign-off stays VALID; DIRILIS refuses with 409 RECOMMENDATION_RELEASED", async () => {
    const rm = await createItemRm("CR2", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);
    await submitUnitsOf([wo.id]);
    const before = (await loadUnitContent(prisma, LOCAL)).fingerprint;

    const saved = await saveCorrection("LOCAL", rm.id, body(12), system, EMAIL);

    expect(saved).toMatchObject({ quantity: 12, version: 1 });
    expect((await loadUnitContent(prisma, LOCAL)).fingerprint).toBe(before);
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DIAJUKAN");

    await releaseUnitsOf([wo.id]);
    await expect(saveCorrection("LOCAL", rm.id, body(15, 1), system, EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_RELEASED" });
    await expect(deleteCorrection("LOCAL", rm.id, { ...PERIOD, expected_version: 1 }, system, EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_RELEASED" });
    expect(await corrections(rm.id)).toBe(1);

    await withdrawUnitsOf([wo.id]);
    await submitUnitsOf([wo.id]);
    await deleteCorrection("LOCAL", rm.id, { ...PERIOD, expected_version: 1 }, system, EMAIL);
    expect(await corrections(rm.id)).toBe(0);
  });
});
