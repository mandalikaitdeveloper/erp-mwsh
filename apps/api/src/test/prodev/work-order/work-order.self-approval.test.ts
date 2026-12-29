import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { approveWorkOrderWithClient } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import * as workOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import { cleanupProdev, createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, seedProjection } from "../prodev.seed.js";

// AC16 and AB4 (BR11, S14): Prodev creates, Purchasing decides. The creator and the last updater of a Prodev item Work Order never
// approve it; another actor does. The test calls the shared approval writer that the PO Candidate uses for one Work Order
// (`approveWorkOrderWithClient`, item owner), so the item key path of S9a is proved here. The old candidate route and its
// bulk approval were removed with the Kandidat WO endpoints (purchase-estimate BR14).
const CREATOR = "prodev.creator@test.local";
const EDITOR = "prodev.editor@test.local";
const APPROVER = "purchase.approver@test.local";

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

async function seedDraft() {
  const component = await createRmItem("sa1");
  const { projection } = await seedProjection("Sa", [{ key: "SA1", bom: [{ component, quantity: 1 }] }]);
  const saved = await workOrderService.upsert(projection.id, {
    idempotency_key: randomUUID(),
    rows: [{ item_id: component.id, month: LAUNCH.month, year: LAUNCH.year, quantity: 40, expected_work_order_id: null, expected_version: null }],
  }, { id: randomUUID(), email: CREATOR });
  const row = saved.result.results[0]!;
  return { component, workOrderId: row.work_order_id, version: row.version };
}

const approveAs = (actorEmail: string, seeded: Awaited<ReturnType<typeof seedDraft>>) =>
  prisma.$transaction((tx) => approveWorkOrderWithClient(
    tx,
    { id: seeded.component.id, itemType: "RM" },
    { month: LAUNCH.month, year: LAUNCH.year, work_order_id: seeded.workOrderId, expected_version: seeded.version },
    actorEmail,
    null,
  ));

describe("AB4: the creator of a Prodev item Work Order cannot approve it", () => {
  test("the creator gets 403 SELF_APPROVAL, and the Work Order stays DRAFT with no approval change row", async () => {
    const seeded = await seedDraft();

    await expect(approveAs(CREATOR, seeded)).rejects.toMatchObject({ statusCode: 403, code: "SELF_APPROVAL" });

    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: seeded.workOrderId } })).toMatchObject({ status: "DRAFT", approved_by: null, source: "PRODEV" });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: seeded.workOrderId, type: "APPROVED" } })).toBe(0);
  });

  test("the last updater gets 403 SELF_APPROVAL too", async () => {
    const seeded = await seedDraft();
    await prisma.rMWorkOrder.update({ where: { id: seeded.workOrderId }, data: { updated_by: EDITOR } });

    await expect(approveAs(EDITOR, seeded)).rejects.toMatchObject({ statusCode: 403, code: "SELF_APPROVAL" });
    await expect(approveAs(CREATOR, seeded)).rejects.toMatchObject({ statusCode: 403 });

    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: seeded.workOrderId } })).status).toBe("DRAFT");
  });

  test("AC16: another actor approves the Work Order", async () => {
    const seeded = await seedDraft();

    const approved = await approveAs(APPROVER, seeded);

    expect(approved).toMatchObject({ id: seeded.workOrderId, status: "APPROVED", approved_by: APPROVER });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: seeded.workOrderId, type: "APPROVED", item_id: seeded.component.id } })).toBe(1);
  });
});
