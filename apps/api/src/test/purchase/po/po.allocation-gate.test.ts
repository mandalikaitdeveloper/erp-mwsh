import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { approverRevoke } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { addToDraft } from "../../../modules/application/purchase/po/candidates/candidates.service.js";
import { createDraft, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, releaseUnitsOf, submitUnitsOf, withdrawUnitsOf,
} from "../../forecast/sign-off/sign-off.fixtures.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// BR28, BR30, AB7, AB11: every PO allocation writer (draft create, draft replace, candidates add-to-draft) needs a DIRILIS
// unit or a legacy WO; else 422 RECOMMENDATION_NOT_RELEASED and no allocation row.
const EMAIL = "wosg.alloc@wosg.test";
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
let writeToken = "";

beforeAll(async () => {
  writeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write"], is_system: false, email: EMAIL });
});
beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

/** An APPROVED WO of an RM with a preferred local supplier. */
async function approvedWorkOrder(suffix: string, period: { month: number; year: number } = PERIOD) {
  const approver = await createSigner(`Alloc${suffix}`, { signature: true });
  const rm = await createItemRm(suffix, "FP_LOCAL");
  const wo = await approve((await createWorkOrder(rm.id, 100, { period })).id, approver);
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });
  return { rm, wo, supplierSlug: link.supplier.slug };
}

const addBody = (wo: { id: number; version: number }, supplierSlug: string) => ({
  supplier_slug: supplierSlug, qty: 40, unit_price: 1000, currency: "IDR" as const, work_order_id: wo.id,
  expected_work_order_version: wo.version, ...PERIOD, idempotency_key: randomUUID(),
});
const allocations = (woId: number) => prisma.pOWorkOrderAllocation.count({ where: { work_order_id: woId } });

// BR2 (T7): a Work Order-backed PO keeps the WO month, and these fixtures work in PERIOD.
const periodDate = (day: number) => new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, day));
// The line unit is the item unit (T9): `unit_id` of the item row.
const unitOf = async (itemId: string): Promise<number> => (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { unit_id: true } })).unit_id;
const draftBody = (supplierSlug: string, rm: { id: string }, unitId: number, woId: number) => ({
  supplier_slug: supplierSlug, po_date: periodDate(15),
  items: [{ item_id: rm.id, unit_id: unitId, ordered_qty: 30, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: woId, allocated_qty: 30 }] }],
});

describe("add to draft (AC46)", () => {
  test("a DRAFT unit gives 422 RECOMMENDATION_NOT_RELEASED and writes no allocation", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL1");

    await expect(addToDraft("LOCAL", rm.id, addBody(wo, supplierSlug), system, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });

    expect(await allocations(wo.id)).toBe(0);
  });

  test("a DIAJUKAN unit gives 422; a DIRILIS unit allocates", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL2");
    await submitUnitsOf([wo.id]);
    await expect(addToDraft("LOCAL", rm.id, addBody(wo, supplierSlug), system, EMAIL)).rejects.toMatchObject({ code: "RECOMMENDATION_NOT_RELEASED" });

    await releaseUnitsOf([wo.id]);
    const { data } = await addToDraft("LOCAL", rm.id, addBody(wo, supplierSlug), system, EMAIL);

    expect(data.slug).toBeTruthy();
    expect(await allocations(wo.id)).toBe(1);
  });

  test("AB7 by route: add-to-draft of a non-released WO returns 422 and no allocation row is written", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL3");

    const res = await app.request(`/api/app/purchase/po/candidates/general/local/${rm.id}/add-to-draft`, {
      method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` }, body: JSON.stringify(addBody(wo, supplierSlug)),
    });

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_RELEASED" });
    expect(await allocations(wo.id)).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("AC48 (BR30): a legacy WO allocates in a DRAFT unit", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL4");
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });

    await addToDraft("LOCAL", rm.id, addBody(wo, supplierSlug), system, EMAIL);

    expect(await allocations(wo.id)).toBe(1);
  });
});

describe("draft create and replace (AC46, AB7)", () => {
  test("draft create with a non-released WO gives 422 and no PO row; DIRILIS creates it", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL5");

    await expect(createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);

    await releaseUnitsOf([wo.id]);
    const draft = await createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL);
    expect(draft.slug).toBeTruthy();
    expect(await allocations(wo.id)).toBe(1);
  });

  test("draft replace that adds a WO of a DRAFT unit gives 422 and the draft keeps its allocation", async () => {
    const first = await approvedWorkOrder("AL6");
    await releaseUnitsOf([first.wo.id]);
    const draft = await createDraft(draftBody(first.supplierSlug, first.rm, await unitOf(first.rm.id), first.wo.id), system, undefined, EMAIL);
    const second = await prisma.rMWorkOrder.create({ data: { item_id: first.rm.id, item_type: "RM", month: 9, year: PERIOD.year, quantity: 50, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
    const body = {
      supplier_slug: first.supplierSlug, po_date: periodDate(15), expected_version: draft.version,
      items: [{ item_id: first.rm.id, unit_id: await unitOf(first.rm.id), ordered_qty: 80, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: first.wo.id, allocated_qty: 30 }, { work_order_id: second.id, allocated_qty: 50 }] }],
    };

    await expect(replaceDraft(draft.slug, body, system, undefined, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });

    expect(await allocations(first.wo.id)).toBe(1);
    expect(await allocations(second.id)).toBe(0);
  });
});

describe("AB11: allocation against approver revoke", () => {
  test("an allocation that waits for a running revoke sees the unit DIAJUKAN and fails with 422", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL7");
    await releaseUnitsOf([wo.id]);
    const hold = await holdLock(async (tx) => {
      await lockUnits(tx, [LOCAL], "EXCLUSIVE");
      await tx.recommendationSignOff.updateMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD, role: "APPROVER", ended_at: null }, data: { ended_at: new Date(), ended_by: EMAIL, end_reason: "REVOKED" } });
    });
    const outcome = createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL).then(() => "ok", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("RECOMMENDATION_NOT_RELEASED");
    expect(await allocations(wo.id)).toBe(0);
  });

  test("a revoke waits for a running allocation (SHARED unit lock) and then ends the approver row", async () => {
    const { wo } = await approvedWorkOrder("AL8");
    await releaseUnitsOf([wo.id]);
    const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "SHARED"));
    const revoker = { id: TEST_STAFF_ID, email: EMAIL, perms: ["purchase:po:local:candidate-approve"], is_system: false };
    const outcome = approverRevoke(prisma, LOCAL, revoker).then(() => "ok", (error: { code?: string }) => error.code ?? "error");
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("ok");
    await withdrawUnitsOf([wo.id]);
  });
});
