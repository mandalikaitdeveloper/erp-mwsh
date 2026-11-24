import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { PERIOD, approve, cleanupSignOff, createRm, createSigner, createWorkOrder } from "../sign-off/sign-off.fixtures.js";

// BR13, AC22: a WO back in DRAFT has no approval signature and no approval name (the same as approved_by).
async function cleanup() {
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("WO save that demotes an APPROVED WO to DRAFT (BR13)", () => {
  test("AC22: clears approved_by, approved_by_name, and approved_signature_id", async () => {
    const approver = await createSigner("ApproverC", { signature: true });
    const rm = await createRm("Q1", "FFO");
    const wo = await approve((await createWorkOrder(rm.id, 100)).id, approver);
    expect(wo.approved_signature_id).toBe(approver.signatureId);

    await saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 120, expected_work_order_id: wo.id, expected_version: wo.version }, "planner@wosg.test");

    const stored = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } });
    expect(stored).toMatchObject({ status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null });
  });

  test("a save of a DRAFT WO leaves the snapshot columns null", async () => {
    const rm = await createRm("Q2", "FFO");
    const wo = await createWorkOrder(rm.id, 100);

    await saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 130, expected_work_order_id: wo.id, expected_version: wo.version }, "planner@wosg.test");

    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "DRAFT", approved_by_name: null, approved_signature_id: null });
  });
});
