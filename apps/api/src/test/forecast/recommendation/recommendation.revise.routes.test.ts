import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponseRecommendationReviseSchema, type ResponseRecommendationReviseDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { SUPPLIER_PREFIX } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs } from "../sign-off/sign-off.route-helpers.js";
import { insertSignOffRow } from "../sign-off/recommendation-flow.fixtures.js";
import { actionRowsOf, lifecycleNow, logsContaining, rowsOf, shapeOf, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { ACTOR_EMAIL, KEY, cleanupT27, codeOf, createValidRateSnapshot, dataOf, removeValidSnapshot, tokenWith } from "./recommendation.fixtures.js";
import { approvedUnit, otherUnitId, postRevise, reviseBody, seedPoLine, seedWorkOrder } from "./recommendation.revise.fixtures.js";

// T32 (be-core): POST /api/app/forecast/recommendation/revise (BR12, BR15, BR16, BR19, BR22, BR25, S02, S11, D12, D14, AB5, AC16k,
// AC21, AC22, AC23k, AC35, AC45, N9, N10, PJ4, PM4, PO2, PN4). Every unit of this file sits in 2068, far from the periods of the
// other files. The races against a receipt, a cancel, and a count correction are in recommendation.revise.races.test.ts.
const YEAR = 2068;
const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER", month: number): SignOffUnit => ({ scope: "RM_GROUP", group, month, year: YEAR });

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

const parseResult = async (res: Response): Promise<ResponseRecommendationReviseDTO> => ResponseRecommendationReviseSchema.parse(await dataOf(res));
const workOrderOf = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const resetRowsOf = (ids: number[]) => prisma.rMWorkOrderChange.findMany({ where: { work_order_id: { in: ids }, type: "RESET" }, orderBy: { id: "asc" } });

/** Nothing changed: both rows of the unit are still active, the WOs are APPROVED, no RESET row, and no action request. */
const unchanged = async (unit: SignOffUnit, workOrderIds: number[], key: string) => {
  expect(await shapeOf(unit)).toEqual([["MAKER", null, false], ["APPROVER", null, false]]);
  expect(await stageNow(unit)).toBe("APPROVED");
  expect((await prisma.rMWorkOrder.findMany({ where: { id: { in: workOrderIds } } })).map((order) => order.status)).toEqual(workOrderIds.map(() => "APPROVED"));
  expect(await resetRowsOf(workOrderIds)).toEqual([]);
  expect(await actionRowsOf(key)).toEqual([]);
};

describe("released: the revise", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    const unit = unitOf("FFO", 1);
    const { approver } = await approvedUnit(unit);

    expect((await postRevise(reviseBody(unit, approver.id))).status).toBe(401);
  });

  test("PJ4, api.md:294: 403 for a token that holds only forecast:rm:approve, and for a read-only token; no sign-off row ends and no WO changes", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);

    const approveOnly = await postRevise(body, await tokenWith([KEY.approve]));
    const readOnly = await postRevise(body, await tokenWith([KEY.read, KEY.prodevRead]));

    expect([approveOnly.status, readOnly.status]).toEqual([403, 403]);
    await unchanged(unit, seeded.map((entry) => entry.order.id), body.idempotency_key);
  });

  test("AC35, BR19: an act-as session that holds forecast:rm:submit starts a revision; it is not a signature", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    const { actor, target } = await createActAsPair([KEY.submit]);
    try {
      const res = await postRevise(reviseBody(unit, approver.id), await actAsTokenFor(actor, target, [KEY.submit]));

      expect(res.status).toBe(200);
      expect((await parseResult(res)).stage).toBe("REVISION_REQUIRED");
      expect((await workOrderOf(seeded[0]!.order.id)).status).toBe("DRAFT");
    } finally {
      await endActAs(actor);
      await cleanupActAsPair();
    }
  });

  test("N9 and the body: a missing or malformed key, a malformed approver id, an unknown field, and a bad unit answer 400 and write nothing", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    const good = reviseBody(unit, approver.id);
    const { idempotency_key: _key, ...withoutKey } = good;

    const statuses = [
      await postRevise(withoutKey, submitToken),
      await postRevise({ ...good, idempotency_key: "not-a-uuid" }, submitToken),
      await postRevise({ ...good, approver_sign_off_id: "nope" }, submitToken),
      await postRevise({ ...good, extra: 1 }, submitToken),
      await postRevise({ ...good, unit: { ...good.unit, month: 13 } }, submitToken),
    ].map((res) => res.status);

    expect(statuses).toEqual([400, 400, 400, 400, 400]);
    await unchanged(unit, seeded.map((entry) => entry.order.id), good.idempotency_key);
  });

  test("AC45: a legacy unit answers 409 RECOMMENDATION_LEGACY_UNIT and changes nothing", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    await markLegacyUnits([unit]);
    const body = reviseBody(unit, approver.id);

    const res = await postRevise(body, submitToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LEGACY_UNIT"]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
    expect((await workOrderOf(seeded[0]!.order.id)).status).toBe("APPROVED");
  });

  test("check 5: a DRAFT unit and a WAITING_APPROVAL unit answer 409 RECOMMENDATION_WRONG_STAGE with current_stage; a REVISION_REQUIRED unit answers it too", async () => {
    const draft = unitOf("FFO", 1);
    const waiting = unitOf("FFO", 2);
    await seedWorkOrder(draft, 10);
    await seedWorkOrder(waiting, 10);
    await setRecommendationStage(waiting, "WAITING_APPROVAL");
    const revised = unitOf("FFO", 3);
    const { approver } = await approvedUnit(revised);
    const first = reviseBody(revised, approver.id);
    expect((await postRevise(first, submitToken)).status).toBe(200);

    const results = [];
    for (const [unit, approverId] of [[draft, crypto.randomUUID()], [waiting, crypto.randomUUID()], [revised, approver.id]] as const) {
      const res = await postRevise(reviseBody(unit, approverId), submitToken);
      const error = (await res.json()) as { code: string; details: unknown };
      results.push([res.status, error.code, error.details]);
    }

    expect(results).toEqual([
      [409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "DRAFT" }],
      [409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "WAITING_APPROVAL" }],
      [409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "REVISION_REQUIRED" }],
    ]);
  });

  test("check 6: an APPROVED unit with another approver id (also the MAKER id) answers 409 SIGN_OFF_STALE; nothing is stored", async () => {
    const unit = unitOf("FFO", 1);
    const { maker, seeded } = await approvedUnit(unit);
    const other = reviseBody(unit, crypto.randomUUID());
    const withMakerId = reviseBody(unit, maker.id);

    const first = await postRevise(other, submitToken);
    const second = await postRevise(withMakerId, submitToken);

    expect([first.status, await codeOf(first), second.status, await codeOf(second)]).toEqual([409, "SIGN_OFF_STALE", 409, "SIGN_OFF_STALE"]);
    await unchanged(unit, seeded.map((entry) => entry.order.id), other.idempotency_key);
  });

  test("AC16k: the MAKER and the APPROVER row have the same signed_at; the revise reads the APPROVER row as the lifecycle id and succeeds with it", async () => {
    const unit = unitOf("FFO", 1);
    const signedAt = new Date("2068-01-15T08:00:00.000Z");
    await seedWorkOrder(unit, 30);
    const { maker, approver } = await setRecommendationStage(unit, "APPROVED", { makerRow: { signedAt }, approverRow: { signedAt } });
    expect(await lifecycleNow(unit)).toBe(approver!.id);

    const res = await postRevise(reviseBody(unit, approver!.id), submitToken);

    expect(res.status).toBe(200);
    expect((await parseResult(res)).ended_sign_off_ids.sort()).toEqual([maker!.id, approver!.id].sort());
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });

  test("AC21, AB5: a WO on an active Draft PO answers 409 RECOMMENDATION_HAS_OPEN_PO and lists the PO with its supplier, status, and open quantity; nothing changes", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded, poLines } = await approvedUnit(unit, { lines: [{ wo: 0, quantity: 10, settled: false }] });
    const body = reviseBody(unit, approver.id);

    const res = await postRevise(body, submitToken);

    const error = (await res.json()) as { code: string; details: { blocking_pos: unknown[] } };
    expect([res.status, error.code]).toEqual([409, "RECOMMENDATION_HAS_OPEN_PO"]);
    // D2 (merge CODE r1): the entry names the SKU and the unit of its PO line.
    const lineItem = await prisma.item.findUniqueOrThrow({ where: { id: seeded[0]!.item.id }, select: { sku: true, unit: { select: { name: true } } } });
    expect(error.details.blocking_pos).toEqual([
      {
        po_slug: poLines[0]!.po.slug, po_number: null, supplier_name: poLines[0]!.supplier.name, status: "DRAFT", open_qty: 10,
        item_sku: lineItem.sku, unit_name: lineItem.unit.name,
      },
    ]);
    await unchanged(unit, seeded.map((entry) => entry.order.id), body.idempotency_key);
  });

  test("R2-F1: the 409 entry shows the snapshot SKU and unit of the PO line, and the master values when the snapshot is empty", async () => {
    const unit = unitOf("FFO", 11);
    const { approver, seeded, poLines } = await approvedUnit(unit, { lines: [{ wo: 0, quantity: 10, settled: false }] });
    const lineItem = await prisma.item.findUniqueOrThrow({ where: { id: seeded[0]!.item.id }, select: { sku: true, unit: { select: { name: true } } } });
    await prisma.purchaseOrderItem.updateMany({ where: { po_id: poLines[0]!.po.id }, data: { rm_code_snapshot: "T34-OLD-SKU", rm_uom_snapshot: "T34-OLD-UNIT" } });

    const withSnapshot = await postRevise(reviseBody(unit, approver.id), submitToken);

    const first = (await withSnapshot.json()) as { details: { blocking_pos: Array<{ item_sku: string | null; unit_name: string | null }> } };
    expect(first.details.blocking_pos.map((po) => [po.item_sku, po.unit_name])).toEqual([["T34-OLD-SKU", "T34-OLD-UNIT"]]);

    await prisma.purchaseOrderItem.updateMany({ where: { po_id: poLines[0]!.po.id }, data: { rm_code_snapshot: "", rm_uom_snapshot: null } });

    const withoutSnapshot = await postRevise(reviseBody(unit, approver.id), submitToken);

    const second = (await withoutSnapshot.json()) as { details: { blocking_pos: Array<{ item_sku: string | null; unit_name: string | null }> } };
    expect(second.details.blocking_pos.map((po) => [po.item_sku, po.unit_name])).toEqual([[lineItem.sku, lineItem.unit.name]]);
  });

  test("C3-R1-F4, C3-R2-F2: one PO with two open lines (10 and 3) in two different units lists one entry per line with its own open quantity, never a sum of 13", async () => {
    const unit = unitOf("FFO", 10);
    const { approver, seeded, poLines } = await approvedUnit(unit, { quantities: [10, 3], lines: [{ wo: 0, quantity: 10, settled: false }] });
    const second = seeded[1]!;
    // C3-R2-F2: the second line has another unit than the first one.
    const firstItem = await prisma.item.findUniqueOrThrow({ where: { id: seeded[0]!.item.id }, select: { unit_id: true } });
    const secondUnitId = await otherUnitId(firstItem.unit_id);
    const line = await prisma.purchaseOrderItem.create({
      data: {
        slug: `${SUPPLIER_PREFIX}line-t34f4b`, po_id: poLines[0]!.po.id, item_id: second.item.id, item_type: "RM", unit_id: secondUnitId,
        item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_name_snapshot: "T34 second line", ordered_qty: 3, unit_price: 10,
      },
    });
    await prisma.pOWorkOrderAllocation.create({
      data: { work_order_id: second.order.id, po_item_id: line.id, allocated_qty: 3, created_by: "t34.fixture@wosg.test", recommendation_sign_off_id: approver.id, work_order_priority: "NON_PRIORITY" },
    });

    const res = await postRevise(reviseBody(unit, approver.id), submitToken);

    const error = (await res.json()) as { code: string; details: { blocking_pos: Array<{ po_slug: string; open_qty: number; item_sku: string | null; unit_name: string | null }> } };
    expect([res.status, error.code]).toEqual([409, "RECOMMENDATION_HAS_OPEN_PO"]);
    expect(error.details.blocking_pos.map((po) => po.po_slug)).toEqual([poLines[0]!.po.slug, poLines[0]!.po.slug]);
    expect(error.details.blocking_pos.map((po) => po.open_qty).sort((left, right) => left - right)).toEqual([3, 10]);
    // D2 (merge CODE r1): each entry names the SKU and the unit of its own line.
    const firstSku = await prisma.item.findUniqueOrThrow({ where: { id: seeded[0]!.item.id }, select: { sku: true, unit: { select: { name: true } } } });
    const secondSku = await prisma.item.findUniqueOrThrow({ where: { id: second.item.id }, select: { sku: true } });
    const secondUnit = await prisma.unit.findUniqueOrThrow({ where: { id: secondUnitId }, select: { name: true } });
    expect([...error.details.blocking_pos].sort((left, right) => left.open_qty - right.open_qty).map((po) => [po.open_qty, po.item_sku, po.unit_name])).toEqual([
      [3, secondSku.sku, secondUnit.name], [10, firstSku.sku, firstSku.unit.name],
    ]);
  });

  test("BR15: every linked PO with open quantity is listed, a settled PO is not listed, and a CANCELLED PO never blocks", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded, poLines } = await approvedUnit(unit, {
      quantities: [30, 20, 10, 8],
      lines: [{ wo: 0, quantity: 10, settled: false }, { wo: 1, quantity: 5, settled: false }, { wo: 2, quantity: 7, settled: true }],
    });
    // The second PO is CANCELLED without a cancelled quantity on its line: the status alone settles it (BR15).
    await prisma.purchaseOrder.update({ where: { id: poLines[1]!.po.id }, data: { status: "CANCELLED", cancelled_by: ACTOR_EMAIL, cancelled_at: new Date() } });
    const extra = await seedPoLine(seeded[3]!.item.id, seeded[3]!.order.id, 4);
    await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: extra.item.id }, data: { recommendation_sign_off_id: approver.id, work_order_priority: "NON_PRIORITY" } });
    const body = reviseBody(unit, approver.id);

    const res = await postRevise(body, submitToken);

    const error = (await res.json()) as { code: string; details: { blocking_pos: Array<{ po_slug: string; open_qty: number; status: string }> } };
    expect([res.status, error.code]).toEqual([409, "RECOMMENDATION_HAS_OPEN_PO"]);
    expect(error.details.blocking_pos.map((po) => [po.po_slug, po.open_qty, po.status])).toEqual(
      [poLines[0]!.po.slug, extra.po.slug].sort().map((slug) => [slug, slug === poLines[0]!.po.slug ? 10 : 4, "DRAFT"]),
    );
  });

  test("AC22: Purchase deleted the Draft PO with a reason, so the allocation is gone; the revise then ends the unit in REVISION_REQUIRED", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded, poLines } = await approvedUnit(unit, { lines: [{ wo: 0, quantity: 10, settled: false }] });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item_id: poLines[0]!.item.id } });
    await prisma.purchaseOrderItem.delete({ where: { id: poLines[0]!.item.id } });
    await prisma.purchaseOrder.delete({ where: { id: poLines[0]!.po.id } });

    const res = await postRevise(reviseBody(unit, approver.id), submitToken);

    expect(res.status).toBe(200);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    expect((await workOrderOf(seeded[0]!.order.id)).status).toBe("DRAFT");
  });

  test("AC23k, BR16, R37: an APPROVED WO of 30 and a DRAFT WO of 0 give reset_work_order_count 1, one RESET row with the unit identity for the 30 kg WO, and no row for the 0 kg WO", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit, { quantities: [30, 0] });
    const [big, zero] = [seeded[0]!.order.id, seeded[1]!.order.id];
    expect((await workOrderOf(zero)).status).toBe("DRAFT");
    const before = await workOrderOf(big);

    const res = await postRevise(reviseBody(unit, approver.id), submitToken);

    expect(res.status).toBe(200);
    expect(await parseResult(res)).toMatchObject({ stage: "REVISION_REQUIRED", reset_work_order_count: 1, replayed: false });
    const rows = await resetRowsOf([big, zero]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      work_order_id: big, item_id: seeded[0]!.item.id, month: unit.month, year: unit.year,
      unit_scope: "RM_GROUP", unit_planning_group: "FFO", unit_prodev_projection_id: null, created_by: ACTOR_EMAIL,
      before: { quantity: 30, status: "APPROVED", version: before.version },
      after: { quantity: 30, status: "DRAFT", version: before.version + 1 },
    });
    expect((await workOrderOf(zero)).version).toBe(1);
  });

  test("BR16, BR12, BR25: both rows end with REVISED by the actor, ended_sign_off_ids names them, the stage reads REVISION_REQUIRED, and one activity log row names the actor and the unit", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, maker } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);

    const res = await postRevise(body, submitToken);

    const data = await parseResult(res);
    expect(res.status).toBe(200);
    expect(data.unit).toEqual({ kind: "RM_GROUP", key: "FFO", month: 1, year: YEAR });
    expect(data.ended_sign_off_ids).toEqual([maker.id, approver.id]);
    expect((await rowsOf(unit)).map((row) => [row.role, row.end_reason, row.ended_by, row.ended_at !== null])).toEqual([
      ["MAKER", "REVISED", ACTOR_EMAIL, true], ["APPROVER", "REVISED", ACTOR_EMAIL, true],
    ]);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    const logs = await logsContaining(`Revise Recommendation unit RM_GROUP FFO 1/2068: sign-off ${approver.id}`);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.email).toBe(ACTOR_EMAIL);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("PM4, PN4, PO2: the allocation row read before the revise equals the row read after it; the WO is DRAFT with its approval columns and its rate snapshot cleared", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded, poLines } = await approvedUnit(unit, { lines: [{ wo: 0, quantity: 10, settled: true }] });
    const snapshot = await createValidRateSnapshot();
    try {
      const orderId = seeded[0]!.order.id;
      await prisma.rMWorkOrder.update({ where: { id: orderId }, data: { exchange_rate_history_id: snapshot.id } });
      const allocationBefore = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: poLines[0]!.item.id } });
      const approved = await workOrderOf(orderId);
      expect([approved.status, approved.approved_by, approved.exchange_rate_history_id]).toEqual(["APPROVED", expect.any(String), snapshot.id]);
      expect(allocationBefore).toMatchObject({ recommendation_sign_off_id: approver.id, work_order_priority: "NON_PRIORITY" });
      expect(Number(allocationBefore.cancelled_qty)).toBeGreaterThan(0);

      const res = await postRevise(reviseBody(unit, approver.id), submitToken);

      expect(res.status).toBe(200);
      const order = await workOrderOf(orderId);
      expect([order.status, order.approved_by, order.approved_at, order.approved_by_name, order.approved_signature_id, order.exchange_rate_history_id])
        .toEqual(["DRAFT", null, null, null, null, null]);
      expect(order.version).toBe(approved.version + 1);
      expect(await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: poLines[0]!.item.id } })).toEqual(allocationBefore);
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { exchange_rate_history_id: snapshot.id }, data: { exchange_rate_history_id: null } });
      await removeValidSnapshot(snapshot.id);
    }
  });

  test("a DISCONTINUE unit revises through the same route and writes the DISCONTINUE unit identity on its RESET row", async () => {
    const unit: SignOffUnit = { scope: "DISCONTINUE", month: 4, year: YEAR };
    const item = await seedWorkOrder(unit, 10);
    await prisma.rMWorkOrder.update({ where: { id: item.order.id }, data: { source: "DISCONTINUE" } });
    const { approver } = await setRecommendationStage(unit, "APPROVED");

    const res = await postRevise(reviseBody(unit, approver!.id), submitToken);

    expect(res.status).toBe(200);
    expect((await parseResult(res)).unit.kind).toBe("DISCONTINUE");
    expect((await resetRowsOf([item.order.id]))[0]).toMatchObject({ unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null });
  });

  test("S01: a PRODEV unit whose Projection does not exist answers 404 and changes nothing", async () => {
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: crypto.randomUUID(), month: 5, year: YEAR };
    const body = { idempotency_key: crypto.randomUUID(), unit: unitBody(unit), approver_sign_off_id: crypto.randomUUID() };

    const res = await postRevise(body, submitToken);

    expect([res.status, ((await res.json()) as { message: string }).message]).toEqual([404, "Projection tidak ditemukan"]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  test("C3-R1-F6, N10 parallel: two identical requests that wait on the unit lock revise once: one RESET row, one stored result, one log row; one answers replayed true", async () => {
    const unit = unitOf("FFO", 9);
    const { approver, seeded } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const first = postRevise(body, submitToken);
    const second = postRevise(body, submitToken);
    await waitForLockWaiters(2);
    await hold.release();

    const results = await Promise.all([first, second]);

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect((await Promise.all(results.map(parseResult))).map((data) => data.replayed).sort()).toEqual([false, true]);
    expect(await resetRowsOf([seeded[0]!.order.id])).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(`Revise Recommendation unit RM_GROUP FFO 9/2068: sign-off ${approver.id}`)).toHaveLength(1);
  });

  test("N10: the same request sent again answers 200 with the stored first result and replayed true; no second change, no second action request, no second log row", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);
    const first = await postRevise(body, submitToken);
    const firstData = await parseResult(first);

    const replay = await postRevise(body, submitToken);

    expect([first.status, replay.status]).toEqual([200, 200]);
    expect(await parseResult(replay)).toEqual({ ...firstData, replayed: true });
    expect(await resetRowsOf([seeded[0]!.order.id])).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(`Revise Recommendation unit RM_GROUP FFO 1/2068: sign-off ${approver.id}`)).toHaveLength(1);
  });

  test("N10, check 2: after the unit moved on (a new submit), the same key still returns the stored result, never WRONG_STAGE; the same key with another approver id answers 409 IDEMPOTENCY_CONFLICT", async () => {
    const unit = unitOf("FFO", 1);
    const { approver } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);
    const firstData = await parseResult(await postRevise(body, submitToken));
    await insertSignOffRow(unit, { role: "MAKER", fingerprint: "0".repeat(64) });

    const replay = await postRevise(body, submitToken);
    const changed = await postRevise({ ...body, approver_sign_off_id: crypto.randomUUID() }, submitToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...firstData, replayed: true });
    expect([changed.status, await codeOf(changed)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
  });

  test("N10: the same key of another actor does not replay and runs on its own state", async () => {
    const unit = unitOf("FFO", 1);
    const { approver } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);
    expect((await postRevise(body, submitToken)).status).toBe(200);

    const otherToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: [KEY.submit], is_system: false, email: "another.actor@wosg.test" });

    const otherActor = await postRevise(body, otherToken);

    expect([otherActor.status, await codeOf(otherActor)]).toEqual([409, "RECOMMENDATION_WRONG_STAGE"]);
  });
});

describe("before the backfill (N9)", () => {
  test("503 RECOMMENDATION_NOT_RELEASED while approval_released_at is not stored; the 403 of a missing key still comes first; nothing is written", async () => {
    const unit = unitOf("FFO", 1);
    const { approver, seeded } = await approvedUnit(unit);
    const body = reviseBody(unit, approver.id);

    const res = await postRevise(body, submitToken);
    const forbidden = await postRevise(body, await tokenWith([KEY.read]));

    expect([res.status, await codeOf(res), forbidden.status]).toEqual([503, "RECOMMENDATION_NOT_RELEASED", 403]);
    await unchanged(unit, seeded.map((entry) => entry.order.id), body.idempotency_key);
  });
});
