import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { ResponseRecommendationSubmitSchema, ResponseRecommendationUnitSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { computeRecommendationState, lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage, unitShape } from "../../fixtures/recommendation-units.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { insertSignOffRow } from "../sign-off/recommendation-flow.fixtures.js";
import { createItemRm, createSigner, createWorkOrder, type PreferredKind } from "../sign-off/sign-off.fixtures.js";
import { ACTOR_EMAIL, BASE, KEY, cleanupT27, codeOf, dataOf, get, tokenWith, unitUrl } from "./recommendation.fixtures.js";

// T30 (be-core): POST /api/app/forecast/recommendation/submit (BR1, BR5, BR6, BR12, BR14, BR14b, BR19, BR25, AC1, AC5, AC6, AC16h,
// AC16l, AC20a server clause, AC20c submit clause, AC35, AC40c, AC40f first clause, AC45, AC55b, N9, N10). Every RM_GROUP unit of
// this file sits in 2058, far from the periods of the other files, because a unit covers the whole month. The Prodev cases sit
// in the launch window of the Projection (2031).
const YEAR = 2058;
const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER", month: number): SignOffUnit => ({ scope: "RM_GROUP", group, month, year: YEAR });
const unitBody = (unit: SignOffUnit) => ({
  kind: unit.scope,
  key: unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE",
  month: unit.month,
  year: unit.year,
});

// The unit read presigns the signature image; CI has no S3 credentials, so the presign is stubbed (L666).
spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

let submitToken: string;
const cleanup = async () => {
  await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: YEAR } });
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:submit:" } } });
};
beforeAll(async () => {
  await cleanup();
  submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterAll(async () => {
  mock.restore();
  await cleanup();
});

const post = async (body: unknown, bearer?: string): Promise<Response> =>
  app.request(`${BASE}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });

const fingerprintNow = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const lifecycleNow = async (unit: SignOffUnit) => (await computeRecommendationState(prisma, unit)).lifecycleId;

/** The body that a screen would send now: the fingerprint and the lifecycle id of the unit as it reads at this moment. */
async function bodyOf(unit: SignOffUnit, override: Record<string, unknown> = {}) {
  return { idempotency_key: crypto.randomUUID(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit), ...override };
}

let counter = 0;
/** One RM item of the kind and its General WO in the month of the unit. */
async function seedWo(unit: SignOffUnit, kind: PreferredKind = "FFO", quantity = 10) {
  counter += 1;
  const item = await createItemRm(`T30${counter}`, kind);
  const order = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year } });
  return { item, order };
}

const makerRowsOf = (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({ where: { ...unitShape(unit), role: "MAKER" }, orderBy: { seq: "asc" } });
const allRowsOf = (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({ where: unitShape(unit), orderBy: { seq: "asc" } });
const actionRowsOf = (key: string) => prisma.recommendationActionRequest.findMany({ where: { idempotency_key: key } });
const logsOf = (signOffId: string) => prisma.loggingActivity.findMany({ where: { description: { contains: signOffId } } });
const stageOf = async (unit: SignOffUnit) => (await computeRecommendationState(prisma, unit)).approvalStage;
const nothingWritten = async (unit: SignOffUnit, key: string) => {
  expect(await allRowsOf(unit)).toEqual([]);
  expect(await actionRowsOf(key)).toEqual([]);
};

describe("released: the submit", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);

    expect((await post(await bodyOf(unit))).status).toBe(401);
  });

  test("403 for a token without forecast:rm:submit, also one with only forecast:rm:approve (PJ4); no sign-off row and the unit stays DRAFT", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    const approveOnly = await tokenWith([KEY.approve]);
    const readOnly = await tokenWith([KEY.read, KEY.prodevRead]);
    const body = await bodyOf(unit);

    const first = await post(body, approveOnly);
    const second = await post(body, readOnly);

    expect([first.status, second.status]).toEqual([403, 403]);
    await nothingWritten(unit, body.idempotency_key);
    expect(await stageOf(unit)).toBe("DRAFT");
  });

  test("AC35: an act-as session that holds forecast:rm:submit answers 403 ACT_AS_BLOCKED and writes nothing", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    const { actor, target } = await createActAsPair([KEY.submit]);
    try {
      const actAsToken = await actAsTokenFor(actor, target, [KEY.submit]);
      const body = await bodyOf(unit);

      const res = await post(body, actAsToken);

      expect([res.status, await codeOf(res)]).toEqual([403, "ACT_AS_BLOCKED"]);
      await nothingWritten(unit, body.idempotency_key);
    } finally {
      await endActAs(actor);
      await cleanupActAsPair();
    }
  });

  test("N10: a missing, a malformed, and an unknown field answer 400 and write nothing; a key that does not fit the kind answers 400", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    const good = await bodyOf(unit);
    const { idempotency_key: _dropped, ...withoutKey } = good;

    const missing = await post(withoutKey, submitToken);
    const malformed = await post({ ...good, idempotency_key: "not-a-uuid" }, submitToken);
    const unknownField = await post({ ...good, quantity: 5 }, submitToken);
    const badFingerprint = await post({ ...good, fingerprint: "abc" }, submitToken);
    const badKey = await post({ ...good, unit: { ...good.unit, key: "NOT_A_GROUP" } }, submitToken);

    expect([missing.status, malformed.status, unknownField.status, badFingerprint.status, badKey.status]).toEqual([400, 400, 400, 400, 400]);
    await nothingWritten(unit, good.idempotency_key);
  });

  test("AC45: a legacy unit answers 409 RECOMMENDATION_LEGACY_UNIT and writes no sign-off row", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    await markLegacyUnits([unit]);
    const body = await bodyOf(unit);

    const res = await post(body, submitToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LEGACY_UNIT"]);
    await nothingWritten(unit, body.idempotency_key);
  });

  test("AC1, AC6: FP_LOCAL January with 3 WOs submits alone: the MAKER row keeps the signer, the time, the signature, and the fingerprint; FFO January stays DRAFT", async () => {
    const local = unitOf("FP_LOCAL", 1);
    const ffo = unitOf("FFO", 1);
    for (let index = 0; index < 3; index += 1) await seedWo(local, "FP_LOCAL");
    await seedWo(ffo, "FFO");
    const signer = await createSigner("T30Signer", { signature: true });
    const token = await tokenFor(signer, [KEY.submit]);
    const body = await bodyOf(local);

    const res = await post(body, token);

    expect(res.status).toBe(201);
    const data = ResponseRecommendationSubmitSchema.parse(await dataOf(res));
    expect(data).toMatchObject({ unit: unitBody(local), stage: "WAITING_APPROVAL", replayed: false });
    const rows = await makerRowsOf(local);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: data.maker_sign_off_id, role: "MAKER", fingerprint: body.fingerprint, signer_account_id: signer.accountId, signer_email: signer.email,
      signer_name: "T30Signer Tester", user_signature_id: signer.signatureId, ended_at: null, is_empty_confirmation: false,
    });
    expect(rows[0]!.signed_at.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(await stageOf(local)).toBe("WAITING_APPROVAL");
    expect(await stageOf(ffo)).toBe("DRAFT");
    expect(await allRowsOf(ffo)).toEqual([]);
    const unitRead = ResponseRecommendationUnitSchema.parse(await dataOf(await get(unitUrl(local), await tokenWith([KEY.read])))) as ResponseRecommendationUnitDTO;
    expect(unitRead).toMatchObject({ stage: "WAITING_APPROVAL", lifecycle_id: data.maker_sign_off_id });
    expect(unitRead.maker).toMatchObject({ sign_off_id: data.maker_sign_off_id, signer_name: "T30Signer Tester" });
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("BR25, AC32: one activity log row on the first success with the actor, the unit, and the sign-off id", async () => {
    const unit = unitOf("FFO", 2);
    await seedWo(unit);
    const body = await bodyOf(unit);

    const res = await post(body, submitToken);

    expect(res.status).toBe(201);
    const { maker_sign_off_id: id } = ResponseRecommendationSubmitSchema.parse(await dataOf(res));
    const logs = await logsOf(id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ activity: "CREATE", email: ACTOR_EMAIL });
    expect(logs[0]!.description).toContain("FFO");
    expect(logs[0]!.description).toContain(`${unit.month}/${unit.year}`);
  });

  test("AC5: an item with quantity above 0 and no preferred supplier answers 422 RECOMMENDATION_SUPPLIER_MISSING with its row; the unit stays DRAFT and nothing is stored; an item with quantity 0 and no supplier is no blocker", async () => {
    const unit = unitOf("FP_IMPORT", 3);
    const blocked = await seedWo(unit, "NONE", 10);
    await seedWo(unit, "NONE", 0);
    await seedWo(unit, "FP_IMPORT", 10);
    const body = await bodyOf(unit);

    const res = await post(body, submitToken);

    const error = (await res.json()) as { code?: string; details?: { rows: Array<Record<string, unknown>> } };
    expect([res.status, error.code]).toEqual([422, "RECOMMENDATION_SUPPLIER_MISSING"]);
    const stored = await prisma.item.findUniqueOrThrow({ where: { id: blocked.item.id }, select: { sku: true, name: true } });
    expect(error.details?.rows).toEqual([{ item_id: blocked.item.id, sku: stored.sku, name: stored.name, cause: "NO_PREFERRED_SUPPLIER" }]);
    await nothingWritten(unit, body.idempotency_key);
    expect(await stageOf(unit)).toBe("DRAFT");
  });

  test("AC20a server clause, BR14: a unit with no WO above 0 answers 422 RECOMMENDATION_EMPTY, with no MAKER row, no action request, and no activity log row", async () => {
    const unit = unitOf("FFO", 4);
    await seedWo(unit, "FFO", 0);
    const body = await bodyOf(unit);
    const logsBefore = await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: "Submit Recommendation" } } });

    const res = await post(body, submitToken);

    expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_EMPTY"]);
    await nothingWritten(unit, body.idempotency_key);
    expect(await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: "Submit Recommendation" } } })).toBe(logsBefore);
  });

  test("check 5 before check 6: a WAITING_APPROVAL or APPROVED unit answers 409 RECOMMENDATION_WRONG_STAGE with current_stage, also when the lifecycle id is old; nothing is stored", async () => {
    const waiting = unitOf("FFO", 5);
    const approved = unitOf("FFO", 6);
    await seedWo(waiting);
    await seedWo(approved);
    await setRecommendationStage(waiting, "WAITING_APPROVAL");
    await setRecommendationStage(approved, "APPROVED");
    const waitingBody = await bodyOf(waiting, { lifecycle_id: null });
    const approvedBody = await bodyOf(approved);

    const first = await post(waitingBody, submitToken);
    const second = await post(approvedBody, submitToken);

    const firstError = (await first.json()) as { code?: string; details?: unknown };
    const secondError = (await second.json()) as { code?: string; details?: unknown };
    expect([first.status, firstError.code, firstError.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "WAITING_APPROVAL" }]);
    expect([second.status, secondError.code, secondError.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }]);
    expect(await actionRowsOf(waitingBody.idempotency_key)).toEqual([]);
    expect(await makerRowsOf(waiting)).toHaveLength(1);
  });

  test("check 6, 7: an old lifecycle id and a stale fingerprint answer 409 SIGN_OFF_STALE; nothing is stored and the unit stays DRAFT", async () => {
    const unit = unitOf("FFO", 7);
    const { order } = await seedWo(unit);
    const oldFingerprint = await fingerprintNow(unit);
    await prisma.rMWorkOrder.update({ where: { id: order.id }, data: { quantity: 11, version: { increment: 1 } } });
    const staleFingerprint = await bodyOf(unit, { fingerprint: oldFingerprint });
    const strangeLifecycle = await bodyOf(unit, { lifecycle_id: crypto.randomUUID() });

    const first = await post(staleFingerprint, submitToken);
    const second = await post(strangeLifecycle, submitToken);

    expect([first.status, await codeOf(first)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect([second.status, await codeOf(second)]).toEqual([409, "SIGN_OFF_STALE"]);
    await nothingWritten(unit, staleFingerprint.idempotency_key);
    expect(await actionRowsOf(strangeLifecycle.idempotency_key)).toEqual([]);
  });

  test("AC16h, N10: the same request sent again answers 200 with the stored result and replayed true; no second MAKER row, no second action request, no second log row", async () => {
    const unit = unitOf("FFO", 8);
    await seedWo(unit);
    const body = await bodyOf(unit);
    const first = await post(body, submitToken);
    const firstData = ResponseRecommendationSubmitSchema.parse(await dataOf(first));

    const replay = await post(body, submitToken);

    expect([first.status, replay.status]).toEqual([201, 200]);
    expect(ResponseRecommendationSubmitSchema.parse(await dataOf(replay))).toEqual({ ...firstData, replayed: true });
    expect(await makerRowsOf(unit)).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsOf(firstData.maker_sign_off_id)).toHaveLength(1);
  });

  test("AB13, N10: the same key with another payload answers 409 IDEMPOTENCY_CONFLICT and changes nothing; the same key from another actor does not replay and runs on its own state", async () => {
    const unit = unitOf("FFO", 9);
    await seedWo(unit);
    const body = await bodyOf(unit);
    const first = await post(body, submitToken);
    const firstData = ResponseRecommendationSubmitSchema.parse(await dataOf(first));
    const other = await createSigner("T30Other");
    const otherToken = await tokenFor(other, [KEY.submit]);

    const changed = await post({ ...body, fingerprint: "0".repeat(64) }, submitToken);
    const otherActor = await post(body, otherToken);

    expect([changed.status, await codeOf(changed)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    expect([otherActor.status, await codeOf(otherActor)]).toEqual([409, "RECOMMENDATION_WRONG_STAGE"]);
    const rows = await makerRowsOf(unit);
    expect(rows.map((row) => row.id)).toEqual([firstData.maker_sign_off_id]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("AB12, AC16f (submit half): after a reject the old request (same key) returns the stored first result and writes no row; a new key with the old lifecycle id answers 409 SIGN_OFF_STALE", async () => {
    const unit = unitOf("FFO", 10);
    await seedWo(unit);
    const body = await bodyOf(unit);
    const first = ResponseRecommendationSubmitSchema.parse(await dataOf(await post(body, submitToken)));
    await prisma.recommendationSignOff.update({
      where: { id: first.maker_sign_off_id },
      data: { ended_at: new Date(), ended_by: "manager@test.local", end_reason: "REJECTED", end_note: "Perlu revisi" },
    });
    expect(await stageOf(unit)).toBe("REVISION_REQUIRED");

    const replay = await post(body, submitToken);
    const newKeyOldId = await post({ ...body, idempotency_key: crypto.randomUUID() }, submitToken);

    expect(replay.status).toBe(200);
    expect(ResponseRecommendationSubmitSchema.parse(await dataOf(replay))).toEqual({ ...first, replayed: true });
    expect([newKeyOldId.status, await codeOf(newKeyOldId)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect(await makerRowsOf(unit)).toHaveLength(1);
  });

  test("BR6 after a reject: a REVISION_REQUIRED unit submits with the id of the rejected row and gets a new MAKER row; the old row stays ended", async () => {
    const unit = unitOf("FFO", 11);
    await seedWo(unit);
    const rejected = await insertSignOffRow(unit, {
      role: "MAKER", fingerprint: "a".repeat(64), ended_at: new Date(), ended_by: "manager@test.local", end_reason: "REJECTED", end_note: "Perlu revisi",
    });
    expect(await stageOf(unit)).toBe("REVISION_REQUIRED");
    const body = await bodyOf(unit);
    expect(body.lifecycle_id).toBe(rejected.id);

    const res = await post(body, submitToken);

    expect(res.status).toBe(201);
    const rows = await makerRowsOf(unit);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: rejected.id, end_reason: "REJECTED" });
    expect(rows[1]).toMatchObject({ ended_at: null, fingerprint: body.fingerprint });
    expect(await stageOf(unit)).toBe("WAITING_APPROVAL");
  });

  test("AC20c, AC16l: a rejected unit that was confirmed empty and then got a WO of 25 reads DRAFT with the lifecycle id of the confirmation E1; the submit with E1 ends it with EMPTY_ENDED and passes; an older id answers 409 SIGN_OFF_STALE", async () => {
    const unit = unitOf("FFO", 3);
    const rejected = await insertSignOffRow(unit, {
      role: "MAKER", fingerprint: "b".repeat(64), ended_at: new Date(), ended_by: "manager@test.local", end_reason: "REJECTED", end_note: "Kosongkan",
    });
    const empty = await insertSignOffRow(unit, { role: "APPROVER", fingerprint: await fingerprintNow(unit), is_empty_confirmation: true });
    await seedWo(unit, "FFO", 25);
    expect(await stageOf(unit)).toBe("DRAFT");
    expect(await lifecycleNow(unit)).toBe(empty.id);
    const stale = await bodyOf(unit, { lifecycle_id: rejected.id });
    const fresh = await bodyOf(unit);

    const refused = await post(stale, submitToken);
    const accepted = await post(fresh, submitToken);

    expect([refused.status, await codeOf(refused)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect(accepted.status).toBe(201);
    const rows = await allRowsOf(unit);
    expect(rows.map((row) => [row.role, row.end_reason, row.ended_at !== null])).toEqual([
      ["MAKER", "REJECTED", true], ["APPROVER", "EMPTY_ENDED", true], ["MAKER", null, false],
    ]);
    expect(rows[1]).toMatchObject({ id: empty.id, ended_by: ACTOR_EMAIL });
    expect(await stageOf(unit)).toBe("WAITING_APPROVAL");
  });

  test("S05, S01: a holder of forecast:rm:submit without prodev:read submits a Prodev unit; an unknown Projection answers 404", async () => {
    const rm = await createRmItem("T30P");
    const seeded = await seedProjection("T30 projection", [{ key: "T30PM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: 2031 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
    const unknown: SignOffUnit = { scope: "PRODEV", projectionId: crypto.randomUUID(), month: 6, year: 2031 };
    // BR5: the item of a WO above 0 needs one preferred supplier. The link goes before the cleanup of the item.
    const supplier = await prisma.supplier.create({ data: { code: "WOSG-T30PS", name: "WOSG T30 Prodev", slug: "wosg-t30-prodev", is_fragrance: false, source: "LOCAL" }, select: { id: true } });
    await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
    try {
      const missing = await post(await bodyOf(unknown), submitToken);
      const res = await post(await bodyOf(unit), submitToken);

      expect(missing.status).toBe(404);
      expect(res.status).toBe(201);
      expect(await makerRowsOf(unit)).toMatchObject([{ scope: "PRODEV", prodev_projection_id: seeded.projection.id, planning_group: null }]);
    } finally {
      await prisma.itemSupplier.deleteMany({ where: { item_id: rm.id } });
    }
  });

  test("N10 parallel: two identical requests wait on the unit lock; then one is 201 and one is 200 replayed, with one MAKER row, one action request, and one log row", async () => {
    const unit = unitOf("FFO", 12);
    await seedWo(unit);
    const body = await bodyOf(unit);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const first = post(body, submitToken);
    const second = post(body, submitToken);
    await waitForLockWaiters(2);
    await hold.release();

    const results = await Promise.all([first, second]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 201]);
    const replayed = results.map((res) => res).find((res) => res.status === 200)!;
    expect(ResponseRecommendationSubmitSchema.parse(await dataOf(replayed))).toMatchObject({ replayed: true });
    const rows = await makerRowsOf(unit);
    expect(rows).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsOf(rows[0]!.id)).toHaveLength(1);
  });

  test("held-lock test of the unit gate (D12, D14): a submit waits on the unit lock; the unit becomes WAITING_APPROVAL by another writer; the submit then answers 409 RECOMMENDATION_WRONG_STAGE and writes no second MAKER row", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    const body = await bodyOf(unit);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = post(body, submitToken);
    await waitForLockWaiters(1);
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    await hold.release();

    const res = await waiting;

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_WRONG_STAGE"]);
    expect((await makerRowsOf(unit)).map((row) => row.id)).toEqual([maker!.id]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  test("a Priority write and a submit of the same unit run one after the other: either the Priority commits and the submit answers 409 SIGN_OFF_STALE, or the submit commits and the Priority answers 409 RECOMMENDATION_LOCKED; the MAKER fingerprint is always the content at commit", async () => {
    const unit = unitOf("FFO", 2);
    const { order } = await seedWo(unit);
    const body = await bodyOf(unit);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const priority = app.request(`${BASE}/work-orders/priority`, {
      method: "PATCH",
      headers: { "content-type": "application/json", Authorization: `Bearer ${submitToken}` },
      body: JSON.stringify({ unit: unitBody(unit), rows: [{ work_order_id: order.id, expected_version: order.version }], priority: "PRIORITY" }),
    });
    const submit = post(body, submitToken);
    await waitForLockWaiters(2);
    await hold.release();

    const [priorityRes, submitRes] = await Promise.all([priority, submit]);

    const stored = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } });
    const rows = await makerRowsOf(unit);
    if (submitRes.status === 201) {
      expect(priorityRes.status).toBe(409);
      expect(await codeOf(priorityRes)).toBe("RECOMMENDATION_LOCKED");
      expect(stored.priority).toBe("NON_PRIORITY");
      expect(rows).toHaveLength(1);
    } else {
      expect([priorityRes.status, submitRes.status, await codeOf(submitRes)]).toEqual([200, 409, "SIGN_OFF_STALE"]);
      expect(stored.priority).toBe("PRIORITY");
      expect(rows).toHaveLength(0);
    }
    if (rows[0]) expect(rows[0].fingerprint).toBe(await fingerprintNow(unit));
  });

  test("AC40c (full race): a March WO is created and submitted while the group move of an item holds its read; the mover then reads the months again and answers 409 RECOMMENDATION_LOCK_SET_CHANGED; the March unit is never moved without its lock", async () => {
    const { item, order: january } = await seedWo(unitOf("FFO", 1));
    const february = await createWorkOrder(item.id, 10, { period: { month: 2, year: YEAR } });
    const target = await prisma.supplier.create({ data: { code: "WOSG-T30MV", name: "WOSG T30 mover", slug: "wosg-t30-mover", is_fragrance: false, source: "LOCAL" }, select: { slug: true } });
    const oldSlug = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
    const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, include: { category: true, unit: true } });
    const hold = await holdLock((tx) => lockUnits(tx, [unitOf("FFO", 1)], "EXCLUSIVE"));
    const mover = updateItem({
      type: "RM", id: item.id,
      data: { name: row.name, category: row.category.name, unit: row.unit.name, version: row.version, suppliers: [{ supplier_slug: target.slug, unit_price: 1, currency: "IDR", is_preferred: true }] },
    }, "item.group.move@wosg.test").then((value) => ({ value }), (error: unknown) => ({ error }));
    await waitForLockWaiters(1);
    const march = unitOf("FFO", 3);
    const created = await createWorkOrder(item.id, 10, { period: { month: 3, year: YEAR } });
    const body = await bodyOf(march);

    const submitted = await post(body, submitToken);
    await hold.release();

    expect(submitted.status).toBe(201);
    expect(await mover).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" } });
    expect(await stageOf(march)).toBe("WAITING_APPROVAL");
    const preferred = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
    expect(preferred).toBe(oldSlug);
    expect((await loadUnitContent(prisma, march)).workOrderIds).toEqual([created.id]);
    expect((await loadUnitContent(prisma, unitOf("FFO", 1))).workOrderIds).toEqual([january.id]);
    expect((await loadUnitContent(prisma, unitOf("FFO", 2))).workOrderIds).toEqual([february.id]);
    expect(await prisma.recommendationUnitEvent.count({ where: { work_order_id: { in: [january.id, february.id, created.id] } } })).toBe(0);
  });

  describe("AC40f, first clause: the supplier writer holds SUPPLIER_CATEGORY exclusive and the submit takes it shared first", () => {
    const putSource = (slug: string, source: "LOCAL" | "IMPORT", token: string) =>
      app.request(`/api/app/suppliers/${slug}`, {
        method: "PUT",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ source }),
      });

    test("a held supplier write makes the submit wait; the supplier write moves a WO out of the unit; the submit then reads the state after that commit and answers 409 SIGN_OFF_STALE", async () => {
      const unit = unitOf("FP_LOCAL", 1);
      const moving = await seedWo(unit, "FP_LOCAL");
      await seedWo(unit, "FP_LOCAL");
      const supplier = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: moving.item.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier;
      const supplierToken = await tokenWith(["supplier:update"]);
      const body = await bodyOf(unit);
      // The unit lock held by the test stops the supplier write after it took SUPPLIER_CATEGORY exclusive.
      const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
      const write = putSource(supplier.slug, "IMPORT", supplierToken);
      await waitForLockWaiters(1);
      const submit = post(body, submitToken);
      await waitForLockWaiters(2);
      // Two sessions wait on an advisory lock: the supplier write on the unit lock, and the submit on SUPPLIER_CATEGORY.
      const waiters = await prisma.$queryRaw<Array<{ pid: number }>>`
        SELECT DISTINCT l.pid FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE NOT l.granted AND l.locktype = 'advisory' AND a.datname = current_database()`;
      expect(waiters).toHaveLength(2);
      await hold.release();

      const [writeRes, submitRes] = await Promise.all([write, submit]);

      expect(writeRes.status).toBe(200);
      expect([submitRes.status, await codeOf(submitRes)]).toEqual([409, "SIGN_OFF_STALE"]);
      expect(await allRowsOf(unit)).toEqual([]);
      expect((await loadUnitContent(prisma, unit)).workOrderIds).not.toContain(moving.order.id);
    });

    test("a March unit that is WAITING_APPROVAL before the supplier write makes the write answer 409 RECOMMENDATION_LOCKED with nothing written; the submit that waited then answers from the unchanged state and passes", async () => {
      const unit = unitOf("FP_LOCAL", 1);
      const moving = await seedWo(unit, "FP_LOCAL");
      const marchOrder = await createWorkOrder(moving.item.id, 10, { period: { month: 3, year: YEAR } });
      const march = unitOf("FP_LOCAL", 3);
      await setRecommendationStage(march, "WAITING_APPROVAL");
      const supplier = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: moving.item.id, is_preferred: true }, select: { supplier: { select: { slug: true, source: true } } } })).supplier;
      const supplierToken = await tokenWith(["supplier:update"]);
      const body = await bodyOf(unit);
      const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
      const write = putSource(supplier.slug, "IMPORT", supplierToken);
      await waitForLockWaiters(1);
      const submit = post(body, submitToken);
      await waitForLockWaiters(2);
      await hold.release();

      const [writeRes, submitRes] = await Promise.all([write, submit]);

      expect([writeRes.status, await codeOf(writeRes)]).toEqual([409, "RECOMMENDATION_LOCKED"]);
      expect((await prisma.supplier.findUniqueOrThrow({ where: { slug: supplier.slug } })).source).toBe(supplier.source);
      expect(submitRes.status).toBe(201);
      expect(await stageOf(unit)).toBe("WAITING_APPROVAL");
      expect(await stageOf(march)).toBe("WAITING_APPROVAL");
      expect((await loadUnitContent(prisma, march)).workOrderIds).toEqual([marchOrder.id]);
    });
  });

  test("AC55b: the item save changes the preferred supplier A to B in the same group, takes only B FOR SHARE and the item row, and stops before its commit; the submit locks A, waits on the item lock, and re-reads after it: 409 RECOMMENDATION_SUPPLIER_CHANGED, no MAKER row, no action request, the unit unchanged", async () => {
    const unit = unitOf("FFO", 1);
    const { item } = await seedWo(unit, "FFO");
    const supplierA = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true }, select: { supplier_id: true } })).supplier_id;
    const supplierB = await prisma.supplier.create({ data: { code: "WOSG-T30B", name: "WOSG T30 B", slug: "wosg-t30-b", is_fragrance: true, source: "IMPORT" }, select: { id: true, slug: true } });
    const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, include: { category: true, unit: true } });
    const body = await bodyOf(unit);
    // The barrier: the link row of A is locked, so the save stops at its first write on item_suppliers, after the item row lock.
    const barrier = await holdLock(async (tx) => { await tx.$queryRaw`SELECT item_id FROM item_suppliers WHERE item_id = ${item.id} AND supplier_id = ${supplierA} FOR UPDATE`; });
    const save = updateItem({
      type: "RM", id: item.id,
      data: { name: row.name, category: row.category.name, unit: row.unit.name, version: row.version, suppliers: [{ supplier_slug: supplierB.slug, unit_price: 1, currency: "IDR", is_preferred: true }] },
    }, "item.supplier.change@wosg.test").then((value) => ({ value }), (error: unknown) => ({ error }));
    await waitForLockWaiters(1);
    const submit = post(body, submitToken);
    await waitForLockWaiters(2);
    // The submit holds the supplier row of A FOR UPDATE while it waits on the item row lock of the save.
    const probe = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '300ms'`;
      await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplierA} FOR UPDATE`;
    });
    await expect(probe).rejects.toThrow();
    await barrier.release();

    const res = await submit;

    expect("value" in (await save)).toBe(true);
    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_SUPPLIER_CHANGED"]);
    expect(await allRowsOf(unit)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
    expect(await stageOf(unit)).toBe("DRAFT");
    expect((await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true } })).supplier_id).toBe(supplierB.id);
  });
});

describe("C3-R1-F2: a Prodev submit locks the Projection row before the item rows (D14)", () => {
  useApprovalRelease();

  test("a Projection edit that holds the Projection row `FOR UPDATE` makes the submit wait before it locks the item and supplier rows; after the release the submit answers 201", async () => {
    const rm = await createRmItem("T34SB");
    const seeded = await seedProjection("T34 submit projection", [{ key: "T34SBM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: 2031 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
    const supplier = await prisma.supplier.create({ data: { code: "WOSG-T34SB", name: "WOSG T34 submit", slug: "wosg-t34-submit", is_fragrance: false, source: "LOCAL" }, select: { id: true } });
    await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
    const body = await bodyOf(unit);
    const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM prodev_projections WHERE id = ${seeded.projection.id} FOR UPDATE`; });
    try {
      const waiting = post(body, submitToken);
      await waitForLockWaiters(1);

      expect(await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
      expect(await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM suppliers WHERE id = ${supplier.id} FOR UPDATE NOWAIT`).toHaveLength(1);
      await hold.release();

      expect((await waiting).status).toBe(201);
      expect(await makerRowsOf(unit)).toHaveLength(1);
    } finally {
      await hold.release();
      await prisma.itemSupplier.deleteMany({ where: { item_id: rm.id } });
    }
  });
});

describe("before the backfill (N9)", () => {
  test("503 RECOMMENDATION_NOT_RELEASED while approval_released_at is not stored; nothing is written", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    const body = await bodyOf(unit);

    const res = await post(body, submitToken);

    expect([res.status, await codeOf(res)]).toEqual([503, "RECOMMENDATION_NOT_RELEASED"]);
    await nothingWritten(unit, body.idempotency_key);
  });
});
