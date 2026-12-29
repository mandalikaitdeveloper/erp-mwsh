import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { findLinkedPoNumbers } from "../../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { stageNow } from "../../../forecast/recommendation/recommendation.action.fixtures.js";
import { KEY, cleanupT27, tokenWith } from "../../../forecast/recommendation/recommendation.fixtures.js";
import { approvedUnit, postRevise, reviseBody } from "../../../forecast/recommendation/recommendation.revise.fixtures.js";
import { raceBehindPoLock } from "../../../qc/incoming/incoming.coverage.fixture.js";
import { completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import { cleanupApproveFlow } from "../recommendation-approval/recommendation-approval.fixtures.js";

// T44 (be-return-revise), AB6: the revise of a unit against the submit of a Draft PO with a line of that unit. Each test holds the
// PO row from a second connection, starts the first operation (it queues), then the second, then releases the lock, so the lock queue
// decides the order (L381). The submit takes the PO row FOR UPDATE and the revise takes it FOR SHARE (flow.md → Lock order).
// The unit of this file sits in 2065 (months 7 and 8, apart from the gate test).
const YEAR = 2065;
const ACTOR = "t44.races@test.local";
const SYSTEM: RequestUser = { id: "t44-races", role: "system", perms: [], email: ACTOR, is_system: true };
const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });

let reviseToken: string;
const cleanup = async () => {
  await cleanupApproveFlow();
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  reviseToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

async function seedDraft(unit: SignOffUnit) {
  const seeded = await approvedUnit(unit, { quantities: [100], lines: [{ wo: 0, quantity: 100, settled: false }] });
  const line = seeded.poLines[0]!;
  // The PO date must sit in the month of the WO (BR date rule); the fixture PO has today's date.
  await prisma.purchaseOrder.update({ where: { id: line.po.id }, data: { po_date: new Date(Date.UTC(unit.year, unit.month - 1, 15)) } });
  await completeDraftForGate(line.po.slug);
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: line.po.id }, select: { id: true, slug: true, version: true } });
  return { po, approver: seeded.approver, workOrderId: seeded.seeded[0]!.order.id };
}

const reviseRequest = async (unit: SignOffUnit, approverId: string) => {
  const res = await postRevise(reviseBody(unit, approverId), reviseToken);
  return res.status;
};

describe("AB6: the revise of a unit against the submit of its Draft PO", () => {
  useApprovalRelease();

  test("the submit holds the PO FOR UPDATE and commits first: the revise then succeeds and the WO of the line is locked by the PO (BR13)", async () => {
    const unit = unitOf(7);
    const { po, approver, workOrderId } = await seedDraft(unit);

    const [submit, revise] = await raceBehindPoLock(
      po.id,
      () => submitPurchaseOrderData(po.slug, { expected_version: po.version }, SYSTEM, ACTOR),
      () => reviseRequest(unit, approver.id),
    );

    expect(submit).toMatchObject({ ok: true });
    expect(revise).toEqual({ ok: true, value: 200 });
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { status: true } })).status).toBe("PENDING_APPROVAL");
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    expect([...(await findLinkedPoNumbers(prisma, [workOrderId])).keys()]).toEqual([workOrderId]);
  });

  test("the revise holds the PO FOR SHARE and commits first: the submit then answers 422 PO_INCOMPLETE and the PO stays a draft", async () => {
    const unit = unitOf(8);
    const { po, approver } = await seedDraft(unit);

    const [revise, submit] = await raceBehindPoLock(
      po.id,
      () => reviseRequest(unit, approver.id),
      () => submitPurchaseOrderData(po.slug, { expected_version: po.version }, SYSTEM, ACTOR),
    );

    expect(revise).toEqual({ ok: true, value: 200 });
    expect(submit.ok).toBe(false);
    const error = (submit as { ok: false; error: unknown }).error;
    expect(error).toBeInstanceOf(ValidationError);
    expect([(error as ValidationError).statusCode, (error as ValidationError).code]).toEqual([422, "PO_INCOMPLETE"]);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { status: true } })).status).toBe("DRAFT");
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });
});
