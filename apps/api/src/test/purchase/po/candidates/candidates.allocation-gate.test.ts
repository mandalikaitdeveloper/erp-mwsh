import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import * as s3Lib from "../../../../lib/s3.js";
import { addToDraft } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, releaseUnitsOf,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// T14 (recommendation approval be-basis): "Tambah ke PO" goes through the allocation gate seam of the draft create and
// replace (README BR20, BR27, BR28, AC45; flow.md → Legacy closing). The candidates scope check runs before the gate.
const EMAIL = "wosg.candgate@wosg.test";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
let writeToken = "";

beforeAll(async () => {
  writeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write"], is_system: false, email: EMAIL });
});
async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

const supplierOf = async (itemId: string) =>
  (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
const addBody = (wo: { id: number; version: number }, supplierSlug: string, qty: number, idempotencyKey = randomUUID()) => ({
  supplier_slug: supplierSlug, qty, unit_price: 1000, currency: "IDR" as const, work_order_id: wo.id,
  expected_work_order_version: wo.version, ...PERIOD, idempotency_key: idempotencyKey,
});
const allocationsOf = (workOrderId: number) =>
  prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrderId }, select: { allocated_qty: true, po_item: { select: { po_id: true } } } });

describe("add-to-draft through the allocation gate seam (T14)", () => {
  test("P4-R4-F1: a draft that holds the allocation of a finished legacy WO A takes the allocation of an unfinished legacy WO B", async () => {
    const approver = await createSigner("CandGateA", { signature: true });
    const item = await createItemRm("CG1", "FP_LOCAL");
    const supplierSlug = await supplierOf(item.id);
    // A: a Discontinue WO of 30 (its own legacy unit). B: a General WO of 100 of the same item (the FP_LOCAL legacy unit).
    const a = await approve((await createWorkOrder(item.id, 30, { source: "DISCONTINUE" })).id, approver);
    const b = await approve((await createWorkOrder(item.id, 100)).id, approver);
    await releaseUnitsOf([a.id, b.id]);
    const first = await addToDraft("LOCAL", item.id, addBody(a, supplierSlug, 30), system, EMAIL);
    // The draft allocates the whole of A: the Discontinue legacy unit is finished (BR27).

    const second = await addToDraft("LOCAL", item.id, addBody(b, supplierSlug, 40), system, EMAIL);

    expect(second.data.slug).toBe(first.data.slug);
    expect((await allocationsOf(a.id)).map((row) => Number(row.allocated_qty))).toEqual([30]);
    expect((await allocationsOf(b.id)).map((row) => Number(row.allocated_qty))).toEqual([40]);
  });

  test("a new-flow DRAFT WO answers 403 from the scope check, before the gate, and writes no PO", async () => {
    const item = await createItemRm("CG2", "FP_LOCAL");
    const supplierSlug = await supplierOf(item.id);
    const wo = await createWorkOrder(item.id, 100);

    await expect(addToDraft("LOCAL", item.id, addBody(wo, supplierSlug, 40), system, EMAIL)).rejects.toMatchObject({ statusCode: 403 });

    expect(await allocationsOf(wo.id)).toHaveLength(0);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("PX3: an APPROVED new-flow WO through the Kandidat WO route answers 409 RECOMMENDATION_FLOW_UNIT; no PO, allocation, key row, or activity row", async () => {
    const approver = await createSigner("CandGateC", { signature: true });
    const item = await createItemRm("CG3", "FP_LOCAL");
    const supplierSlug = await supplierOf(item.id);
    const wo = await approve((await createWorkOrder(item.id, 100)).id, approver);
    const idempotencyKey = randomUUID();

    const res = await app.request(`/api/app/purchase/po/candidates/general/local/${item.id}/add-to-draft`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify(addBody(wo, supplierSlug, 40, idempotencyKey)),
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_FLOW_UNIT" });
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
    expect(await allocationsOf(wo.id)).toHaveLength(0);
    expect(await prisma.purchaseCandidateDraftRequest.count({ where: { idempotency_key: idempotencyKey } })).toBe(0);
    expect(await prisma.loggingActivity.count({ where: { email: EMAIL } })).toBe(0);
  });
});
