import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { AppError, ValidationError } from "../../../../lib/errors.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { recommendationUnitLabel } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.label.shared.js";
import { replaceDraft, resolveDetail } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { PoRecommendationInRevisionDetailsSchema } from "@erp/shared/purchase/po/po.schema";
import { cleanupRecommendationStages, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { KEY, cleanupT27, tokenWith } from "../../../forecast/recommendation/recommendation.fixtures.js";
import { approvedUnit, postRevise, reviseBody } from "../../../forecast/recommendation/recommendation.revise.fixtures.js";
import { completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import { cleanupApproveFlow } from "../recommendation-approval/recommendation-approval.fixtures.js";

// T44 (be-return-revise): the BR15 submit gate. A draft with a line of a unit in revision cannot be submitted (422 PO_INCOMPLETE,
// key `items[<slug>].recommendation_revision`), the detail blocker lists the unit with its WO ids and every line of the unit
// (ASSUMPTION-A1), and a line of another unit is not blocked. The blocker ends when the unit has an active APPROVER row again.
// Every unit sits in 2065. The races of the revise against the submit (AB6) are in `submit-revision-gate.races.test.ts`.
const YEAR = 2065;
const ACTOR = "t44.submitter@test.local";
const SYSTEM: RequestUser = { id: "t44", role: "system", perms: [], email: ACTOR, is_system: true };
// U1 and U4 are two units of one month (the PO date rule), so the draft of both has one valid PO date.
const U1: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 1, year: YEAR };
const U4: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", month: 1, year: YEAR };

let reviseToken: string;
const cleanup = async () => {
  await cleanupApproveFlow();
  await cleanupT27();
  await cleanupRecommendationStages();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  reviseToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterAll(cleanup);

/**
 * D3: two lines of U1 (two WOs) and one line of U4, all on one Draft PO. The fixture makes one PO per line, so the lines of the
 * second and third PO move onto the first, and the empty POs go away.
 */
async function seedDraftD3() {
  const one = await approvedUnit(U1, { quantities: [100, 60], lines: [{ wo: 0, quantity: 100, settled: false }, { wo: 1, quantity: 60, settled: false }] });
  const four = await approvedUnit(U4, { quantities: [40], kind: "FP_LOCAL", lines: [{ wo: 0, quantity: 40, settled: false }] });
  const [first, second] = one.poLines;
  const [other] = four.poLines;
  await prisma.purchaseOrderItem.updateMany({ where: { id: { in: [second!.item.id, other!.item.id] } }, data: { po_id: first!.po.id } });
  await prisma.purchaseOrder.deleteMany({ where: { id: { in: [second!.po.id, other!.po.id] } } });
  await prisma.purchaseOrder.update({ where: { id: first!.po.id }, data: { po_date: new Date(Date.UTC(YEAR, U1.month - 1, 15)) } });
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: first!.po.id }, select: { id: true, slug: true, version: true } });
  return { one, four, po, u1Lines: [first!.item, second!.item], u4Line: other!.item };
}

const submitError = async (slug: string, version: number): Promise<ValidationError> => {
  try {
    await submitPurchaseOrderData(slug, { expected_version: version }, SYSTEM, ACTOR);
  } catch (error) {
    if (error instanceof ValidationError) return error;
    throw error;
  }
  throw new Error("the submit did not fail");
};

describe("BR15: a draft with a line of a unit in revision cannot be submitted", () => {
  useApprovalRelease();

  test("AC21: the submit of D3 gives 422 PO_INCOMPLETE with the key of each U1 line and none for the U4 line", async () => {
    const { one, po, u1Lines, u4Line } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);
    await completeDraftForGate(po.slug);

    const error = await submitError(po.slug, po.version);

    expect([error.statusCode, error.code]).toEqual([422, "PO_INCOMPLETE"]);
    const missing = (error.details as { missing: string[] }).missing;
    expect(missing.filter((key) => key.endsWith(".recommendation_revision")).sort()).toEqual(u1Lines.map((line) => `items[${line.slug}].recommendation_revision`).sort());
    expect(missing.some((key) => key.includes(u4Line.slug))).toBe(false);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { status: true } })).status).toBe("DRAFT");
  });

  type ReplaceLine = { item_id: string; unit_id: number; ordered_qty: number; manual_qty: number; manual_reason?: string; unit_price: number; allocations: Array<{ work_order_id: number; allocated_qty: number }> };
  /** The stored draft as a replace body; `change` edits the lines. */
  async function replaceWith(poId: string, slug: string, change: (lines: Array<ReplaceLine & { id: string }>) => ReplaceLine[]) {
    const stored = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: poId },
      include: { supplier: { select: { slug: true } }, items: { include: { allocations: true }, orderBy: { created_at: "asc" } } },
    });
    const lines = stored.items.map((line) => ({
      id: line.id, item_id: line.item_id as string, unit_id: line.unit_id as number, ordered_qty: line.ordered_qty.toNumber(), manual_qty: line.manual_qty.toNumber(),
      ...(line.manual_reason === null ? {} : { manual_reason: line.manual_reason }), unit_price: line.unit_price.toNumber(),
      allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty.toNumber() })),
    }));
    return replaceDraft(slug, { supplier_slug: stored.supplier.slug, po_date: stored.po_date, expected_version: stored.version, items: change(lines) }, SYSTEM, undefined, ACTOR);
  }
  const replaceError = async (run: Promise<unknown>): Promise<AppError> => {
    try {
      await run;
    } catch (error) {
      if (error instanceof AppError) return error;
      throw error;
    }
    throw new Error("the replace did not fail");
  };

  test("AC21: Staff A can still change the unit price of the U4 line while U1 is in revision, and the submit still answers 422", async () => {
    const { one, po, u4Line } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);

    const u4Itemid = (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: u4Line.id }, select: { item_id: true } })).item_id as string;

    await replaceWith(po.id, po.slug, (lines) => lines.map((line) => ({ ...line, unit_price: line.id === u4Line.id ? 25 : line.unit_price })));

    // The replace writes the lines again, so the line is found by its item.
    expect((await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id, item_id: u4Itemid }, select: { unit_price: true } })).unit_price.toNumber()).toBe(25);
    await completeDraftForGate(po.slug);
    const fresh = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } });
    const error = await submitError(po.slug, fresh.version);
    expect([error.statusCode, error.code]).toEqual([422, "PO_INCOMPLETE"]);
    expect((await resolveDetail(po.slug, SYSTEM, false)).blockers?.map((row) => row.cause)).toContain("RECOMMENDATION_IN_REVISION");
  });

  // A changed allocation of a WO of a unit in revision is refused (fail-closed). The allocation gate answers 409 RECOMMENDATION_FLOW_UNIT
  // before the status check of `collectWorkOrders` (a new-flow unit is never edited through the old flow), so the 422 text is the second guard.
  test("BR15: a replace that raises the quantity of the U1 allocation is refused (409 RECOMMENDATION_FLOW_UNIT) and changes nothing", async () => {
    const { one, po, u1Lines } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);
    const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } });

    const error = await replaceError(replaceWith(po.id, po.slug, (lines) => lines.map((line) => (line.id === u1Lines[0]!.id
      ? { ...line, ordered_qty: line.ordered_qty + 5, allocations: line.allocations.map((allocation) => ({ ...allocation, allocated_qty: allocation.allocated_qty + 5 })) }
      : line))));

    expect([error.statusCode, error.code]).toEqual([409, "RECOMMENDATION_FLOW_UNIT"]);
    expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).toEqual(before);
  });

  test("a new allocation of a DRAFT WO on a line of another item is refused: the item pairing rule stays (422)", async () => {
    const { one, po, u4Line } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);
    const draftWo = one.seeded[0]!.order.id;

    const error = await replaceError(replaceWith(po.id, po.slug, (lines) => lines.map((line) => (line.id === u4Line.id
      ? { ...line, ordered_qty: line.ordered_qty + 3, allocations: [...line.allocations, { work_order_id: draftWo, allocated_qty: 3 }] }
      : line))));

    expect(error.statusCode).toBe(422);
  });

  test("AC21: the detail blocker row of the unit has details { unit_label, work_order_ids } ascending and the slugs of every line of its WOs", async () => {
    const { one, po, u1Lines } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);
    await completeDraftForGate(po.slug);

    const detail = await resolveDetail(po.slug, SYSTEM, false);

    const rows = (detail.blockers ?? []).filter((row) => row.cause === "RECOMMENDATION_IN_REVISION");
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect([row.owners, row.action]).toEqual([["PPIC"], "WAIT_PPIC_REVISION"]);
    expect([...row.item_slugs].sort()).toEqual(u1Lines.map((line) => line.slug).sort());
    const details = PoRecommendationInRevisionDetailsSchema.parse(row.details);
    expect(details.unit_label).toBe(recommendationUnitLabel({ scope: "RM_GROUP", group: "FFO", projectionName: null, month: U1.month, year: U1.year }, "NAME"));
    expect(details.work_order_ids).toEqual(one.seeded.map((entry) => entry.order.id).sort((left, right) => left - right));
  });

  test("AC21: a unit that is not in revision has no blocker row and the draft submits", async () => {
    const { po } = await seedDraftD3();
    await completeDraftForGate(po.slug);

    const detail = await resolveDetail(po.slug, SYSTEM, false);
    const submitted = await submitPurchaseOrderData(po.slug, { expected_version: po.version }, SYSTEM, ACTOR);

    expect((detail.blockers ?? []).map((row) => row.cause)).not.toContain("RECOMMENDATION_IN_REVISION");
    expect(submitted.status).toBe("PENDING_APPROVAL");
  });

  test("the blocker ends when the unit has an active APPROVER row again", async () => {
    const { one, po } = await seedDraftD3();
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);
    await completeDraftForGate(po.slug);
    expect((await resolveDetail(po.slug, SYSTEM, false)).blockers?.map((row) => row.cause)).toContain("RECOMMENDATION_IN_REVISION");

    await setRecommendationStage(U1, "APPROVED");

    const detail = await resolveDetail(po.slug, SYSTEM, false);
    expect((detail.blockers ?? []).map((row) => row.cause)).not.toContain("RECOMMENDATION_IN_REVISION");
    expect((await submitPurchaseOrderData(po.slug, { expected_version: po.version }, SYSTEM, ACTOR)).status).toBe("PENDING_APPROVAL");
  });

  test("a PENDING_APPROVAL PO has no revision blocker and its gate input has no revision key (the blocker never stops a submitted PO)", async () => {
    const { one, po } = await seedDraftD3();
    await completeDraftForGate(po.slug);
    await submitPurchaseOrderData(po.slug, { expected_version: po.version }, SYSTEM, ACTOR);
    expect((await postRevise(reviseBody(U1, one.approver.id), reviseToken)).status).toBe(200);

    const detail = await resolveDetail(po.slug, SYSTEM, false);

    expect((detail.completeness_missing ?? []).some((key) => key.endsWith(".recommendation_revision"))).toBe(false);
    expect((detail.blockers ?? []).map((row) => row.cause)).toEqual(["IN_APPROVAL"]);
  });
});
