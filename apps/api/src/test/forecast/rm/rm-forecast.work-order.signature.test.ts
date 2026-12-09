import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { PERIOD, approve, cleanupSignOff, createSigner } from "../sign-off/sign-off.fixtures.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// BR13, AC22: an item WO back in DRAFT has no approval signature and no approval name (the same as approved_by).
const fixture = itemPlanningFixture("RMWS-");
const PLANNER = "planner@wosg.test";

async function cleanup() {
  await fixture.cleanup();
  await cleanupSignOff();
}
beforeEach(async () => {
  await cleanup();
  await fixture.pinSetting();
});
afterEach(async () => {
  await cleanup();
  await fixture.restoreSetting();
});

const createItemWorkOrder = async (itemId: string, quantity: number) =>
  prisma.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...PERIOD, quantity, created_by: PLANNER, updated_by: PLANNER } });

describe("WO save that demotes an APPROVED WO to DRAFT (BR13)", () => {
  test("AC22: clears approved_by, approved_by_name, and approved_signature_id", async () => {
    const approver = await createSigner("ApproverC", { signature: true });
    const item = await fixture.createRm({ sku: "RMWS-Q1" });
    const wo = await approve((await createItemWorkOrder(item.id, 100)).id, approver);
    expect(wo.approved_signature_id).toBe(approver.signatureId);

    await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 120, expected_work_order_id: wo.id, expected_version: wo.version }, PLANNER);

    const stored = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } });
    expect(stored).toMatchObject({ status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null });
  });

  test("a save of a DRAFT WO leaves the snapshot columns null", async () => {
    const item = await fixture.createRm({ sku: "RMWS-Q2" });
    const wo = await createItemWorkOrder(item.id, 100);

    await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 130, expected_work_order_id: wo.id, expected_version: wo.version }, PLANNER);

    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "DRAFT", approved_by_name: null, approved_signature_id: null });
  });
});
