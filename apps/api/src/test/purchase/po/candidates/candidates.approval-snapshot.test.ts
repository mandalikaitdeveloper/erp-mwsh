import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { approveWorkOrder, approveWorkOrdersBulk } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { PERIOD, cleanupSignOff, createItemRm, createSigner, createWorkOrder, deleteSignature, submitUnitsOf, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, endActAs, postJson,
} from "../../../forecast/sign-off/sign-off.route-helpers.js";

// WO approval snapshot (BR11, BR12, BR13, BR16; AC8 store, AC19-AC22, AC27; plan N6).
const LOCAL_APPROVE = "purchase:po:local:candidate-approve";
const asSystem = (email: string): RequestUser => ({ id: "system", role: "staff", perms: [], email, is_system: true });

let approverC: SignerFixture;
let approverD: SignerFixture;
let pair: Awaited<ReturnType<typeof createActAsPair>>;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupActAsPair();
}
// T47 (N9): the old approve answers 503 before the release, so these tests run in the released state.
useApprovalRelease();
beforeEach(async () => {
  await cleanup();
  approverC = await createSigner("ApproverC", { signature: true });
  approverD = await createSigner("ApproverD");
  pair = await createActAsPair([LOCAL_APPROVE]);
});
afterEach(() => endActAs(pair.actor));
afterAll(cleanup);

async function localWorkOrder(key: string) {
  // S4-1 (BR4): Kandidat WO takes item Work Orders; the paths name the item by id.
  const rm = await createItemRm(key, "FP_LOCAL");
  const wo = await createWorkOrder(rm.id, 100);
  // BR25: only a DIAJUKAN unit approves. Each new WO re-signs the unit, so the maker row never goes stale.
  await submitUnitsOf([wo.id]);
  return { rm, wo };
}
const stored = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const approvedChange = (workOrderId: number) => prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: workOrderId, type: "APPROVED" } });

describe("single approval (BR11)", () => {
  test("stores the approver signature id and name, and the change row after holds the signature id", async () => {
    const { rm, wo } = await localWorkOrder("S1");

    await approveWorkOrder("LOCAL", rm.id, { work_order_id: wo.id, expected_version: wo.version, ...PERIOD }, asSystem(approverC.email), approverC.email);

    expect(await stored(wo.id)).toMatchObject({ status: "APPROVED", approved_by: approverC.email, approved_by_name: approverC.name, approved_signature_id: approverC.signatureId });
    expect((await approvedChange(wo.id)).after).toMatchObject({ approved_by: approverC.email, approved_signature_id: approverC.signatureId });
  });

  test("AC20: an approver without an active signature approves; the row stores the name and no signature id", async () => {
    const { rm, wo } = await localWorkOrder("S2");

    await approveWorkOrder("LOCAL", rm.id, { work_order_id: wo.id, expected_version: wo.version, ...PERIOD }, asSystem(approverD.email), approverD.email);

    expect(await stored(wo.id)).toMatchObject({ status: "APPROVED", approved_by_name: approverD.name, approved_signature_id: null });
    expect((await approvedChange(wo.id)).after).toMatchObject({ approved_signature_id: null });
  });

  test("an approver with no user row stores the email as the name", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });
    await prisma.account.create({ data: { email: "nouser@wosg.test", password: "x", status: "ACTIVE", role_id: role.id } });
    const { rm, wo } = await localWorkOrder("S3");

    await approveWorkOrder("LOCAL", rm.id, { work_order_id: wo.id, expected_version: wo.version, ...PERIOD }, asSystem("nouser@wosg.test"), "nouser@wosg.test");

    expect(await stored(wo.id)).toMatchObject({ approved_by_name: "nouser@wosg.test", approved_signature_id: null });
  });

  test("AC21 and BR12: an approval creates no sign-off row and does not move the maker fingerprint", async () => {
    const { rm, wo } = await localWorkOrder("S4");
    const rowsBefore = await prisma.recommendationSignOff.count();

    await approveWorkOrder("LOCAL", rm.id, { work_order_id: wo.id, expected_version: wo.version, ...PERIOD }, asSystem(approverC.email), approverC.email);

    expect((await stored(wo.id)).status).toBe("APPROVED");
    expect(await prisma.recommendationSignOff.count()).toBe(rowsBefore);
  });

  test("AC8 (store): the snapshot id stays after the signature is deleted", async () => {
    const { rm, wo } = await localWorkOrder("S5");
    await approveWorkOrder("LOCAL", rm.id, { work_order_id: wo.id, expected_version: wo.version, ...PERIOD }, asSystem(approverC.email), approverC.email);

    await deleteSignature(approverC);

    expect((await stored(wo.id)).approved_signature_id).toBe(approverC.signatureId);
    expect((await prisma.userSignature.findUniqueOrThrow({ where: { id: approverC.signatureId as string } })).deactivated_at).not.toBeNull();
  });
});

describe("bulk approval (BR11, D09)", () => {
  test("AC19: five WOs each store the approver signature id and name, with one APPROVED change row each", async () => {
    const wos = [];
    for (const key of ["B1", "B2", "B3", "B4", "B5"]) wos.push((await localWorkOrder(key)).wo);

    const result = await approveWorkOrdersBulk("LOCAL", { rows: wos.map((wo) => ({ work_order_id: wo.id, expected_version: wo.version })) }, asSystem(approverC.email), approverC.email);

    expect(result).toMatchObject({ approved_count: 5, failed_count: 0 });
    for (const wo of wos) {
      expect(await stored(wo.id)).toMatchObject({ status: "APPROVED", approved_by_name: approverC.name, approved_signature_id: approverC.signatureId });
      expect((await approvedChange(wo.id)).after).toMatchObject({ approved_signature_id: approverC.signatureId });
    }
  });

  test("AC20: a bulk approver without a signature approves and stores no signature id", async () => {
    const { wo } = await localWorkOrder("B6");

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: wo.id, expected_version: wo.version }] }, asSystem(approverD.email), approverD.email);

    expect(result.approved_count).toBe(1);
    expect(await stored(wo.id)).toMatchObject({ approved_by_name: approverD.name, approved_signature_id: null });
  });

  test("a failed row stores no snapshot", async () => {
    const { wo } = await localWorkOrder("B7");

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: wo.id, expected_version: wo.version + 5 }] }, asSystem(approverC.email), approverC.email);

    expect(result.failed_count).toBe(1);
    expect(await stored(wo.id)).toMatchObject({ status: "DRAFT", approved_by_name: null, approved_signature_id: null });
  });
});

describe("AC27 and BR16: act-as approval", () => {
  test("a single approve under act-as answers 403 ACT_AS_BLOCKED and the WO stays DRAFT with no snapshot", async () => {
    const { rm, wo } = await localWorkOrder("A1");

    const res = await postJson(
      `/api/app/purchase/po/candidates/general/local/${rm.id}/work-order/approve`,
      { work_order_id: wo.id, expected_version: wo.version, ...PERIOD },
      await actAsTokenFor(pair.actor, pair.target, [LOCAL_APPROVE]),
    );

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await stored(wo.id)).toMatchObject({ status: "DRAFT", approved_signature_id: null, approved_by_name: null });
  });
});
