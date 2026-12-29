import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationReviseSchema, type ResponseRecommendationReviseDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { stageNow } from "./recommendation.action.fixtures.js";
import { BASE, KEY, cleanupT27, dataOf, tokenWith } from "./recommendation.fixtures.js";
import { approvedUnit, postRevise, reviseBody, setPoState } from "./recommendation.revise.fixtures.js";
import app from "../../../app.js";

// T42 (be-return-revise): the revise without the open-PO refusal (BR12, AC18, AC19), the WO lock (BR13, AC20), the Priority
// write of a linked WO, and the race of the revise against a submit (AB6, revise part). Every unit sits in 2069.
const YEAR = 2069;
const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const WRITER = "t42.writer@wosg.test";

let submitToken: string;
const cleanup = async () => {
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterAll(cleanup);

const parse = async (res: Response): Promise<ResponseRecommendationReviseDTO> => ResponseRecommendationReviseSchema.parse(await dataOf(res));
const saveBody = (itemId: string, unit: SignOffUnit, quantity: number, wo: { id: number; version: number }) => ({
  item_id: itemId, month: unit.month, year: unit.year, work_order_quantity: quantity, expected_work_order_id: wo.id, expected_version: wo.version,
});
const patchPriority = async (unit: SignOffUnit, rows: Array<{ work_order_id: number; expected_version: number }>): Promise<Response> =>
  app.request(`${BASE}/work-orders/priority`, {
    method: "PATCH",
    headers: { "content-type": "application/json", Authorization: `Bearer ${submitToken}` },
    body: JSON.stringify({ unit: { kind: unit.scope, key: unit.scope === "RM_GROUP" ? unit.group : "x", month: unit.month, year: unit.year }, rows, priority: "PRIORITY" }),
  });

describe("released: the revise with Purchase Orders (BR12, BR13)", () => {
  useApprovalRelease();

  test("AC18: a unit whose WOs hold open lines only on Draft POs revises; the Draft PO is not a blocker", async () => {
    const unit = unitOf(1);
    const { approver, poLines } = await approvedUnit(unit, { quantities: [100], lines: [{ wo: 0, quantity: 100, settled: false }] });

    const res = await postRevise(reviseBody(unit, approver.id), submitToken);

    expect(res.status).toBe(200);
    const body = await parse(res);
    expect([body.linked_work_order_count, body.draft_adjust_work_order_count]).toEqual([0, 1]);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item_id: poLines[0]!.item.id } })).toBe(1);
  });

  test("AC19: WO-010 on an Ordered PO (open 20) and WO-011 on a Draft PO: the revise succeeds and counts 1 linked and 1 draft-adjust", async () => {
    const unit = unitOf(2);
    const { approver, poLines } = await approvedUnit(unit, {
      quantities: [100, 100], lines: [{ wo: 0, quantity: 20, settled: false }, { wo: 1, quantity: 100, settled: false }],
    });
    await setPoState(poLines[0]!.po.id, "ORDERED", "T42-PO-AC19");

    const res = await postRevise(reviseBody(unit, approver.id), submitToken);

    expect(res.status).toBe(200);
    const body = await parse(res);
    expect([body.linked_work_order_count, body.draft_adjust_work_order_count]).toEqual([1, 1]);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });

  test("AC20, BR13: in the revision WO-010 100 → 80 answers 409 WORK_ORDER_LINKED_TO_PO with the PO number and stays 100; WO-011 100 → 80 succeeds", async () => {
    const unit = unitOf(3);
    const { approver, seeded, poLines } = await approvedUnit(unit, {
      quantities: [100, 100], lines: [{ wo: 0, quantity: 20, settled: false }, { wo: 1, quantity: 100, settled: false }],
    });
    await setPoState(poLines[0]!.po.id, "ORDERED", "T42-PO-AC20");
    expect((await postRevise(reviseBody(unit, approver.id), submitToken)).status).toBe(200);
    const [linked, drafted] = await Promise.all(seeded.map((entry) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: entry.order.id } })));

    await expect(saveWorkOrder(saveBody(seeded[0]!.item.id, unit, 80, linked!), WRITER)).rejects.toMatchObject({
      statusCode: 409, code: "WORK_ORDER_LINKED_TO_PO", details: { po_numbers: ["T42-PO-AC20"] },
    });
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: linked!.id } })).quantity)).toBe(100);

    await saveWorkOrder(saveBody(seeded[1]!.item.id, unit, 80, drafted!), WRITER);
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: drafted!.id } })).quantity)).toBe(80);
  });

  test("BR13: the Priority write refuses a linked WO with 409 WORK_ORDER_LINKED_TO_PO and changes nothing; a draft-only WO is written", async () => {
    const unit = unitOf(4);
    const { approver, seeded, poLines } = await approvedUnit(unit, {
      quantities: [100, 100], lines: [{ wo: 0, quantity: 20, settled: false }, { wo: 1, quantity: 100, settled: false }],
    });
    await setPoState(poLines[0]!.po.id, "PENDING_APPROVAL", "T42-PO-PRIO");
    expect((await postRevise(reviseBody(unit, approver.id), submitToken)).status).toBe(200);
    const rowOf = async (index: number) => {
      const order = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: seeded[index]!.order.id } });
      return { work_order_id: order.id, expected_version: order.version };
    };

    const refused = await patchPriority(unit, [await rowOf(0)]);

    expect([refused.status, ((await refused.json()) as { code: string }).code]).toEqual([409, "WORK_ORDER_LINKED_TO_PO"]);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: seeded[0]!.order.id } })).priority).not.toBe("PRIORITY");
    expect((await patchPriority(unit, [await rowOf(1)])).status).toBe(200);
  });

  test("AB6 (revise part): the revise waits on the PO row lock of a submit, then still succeeds, and the WO of that line is locked (BR13)", async () => {
    const unit = unitOf(5);
    const { approver, seeded, poLines } = await approvedUnit(unit, { quantities: [100], lines: [{ wo: 0, quantity: 100, settled: false }] });
    const holder = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${poLines[0]!.po.id} FOR UPDATE`;
      // The submit commits with the holder: the PO is pending approval when the revise reads it.
      await tx.purchaseOrder.update({ where: { id: poLines[0]!.po.id }, data: { status: "PENDING_APPROVAL", po_number: "T42-PO-AB6" } });
    });
    const revise = postRevise(reviseBody(unit, approver.id), submitToken).then((res) => res);
    await waitForLockWaiters(1);

    await holder.release();
    const res = await revise;

    expect(res.status).toBe(200);
    const body = await parse(res);
    expect([body.linked_work_order_count, body.draft_adjust_work_order_count]).toEqual([1, 0]);
    const order = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: seeded[0]!.order.id } });
    await expect(saveWorkOrder(saveBody(seeded[0]!.item.id, unit, 50, order), WRITER)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_LINKED_TO_PO" });
  });
});
