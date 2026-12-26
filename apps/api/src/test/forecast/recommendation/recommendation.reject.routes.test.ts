import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  ResponseRecommendationHistoryListSchema, ResponseRecommendationRejectSchema, ResponseRecommendationSubmitSchema,
  type ResponseRecommendationRejectDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { insertSignOffRow } from "../sign-off/recommendation-flow.fixtures.js";
import { createItemRm, createSigner, createWorkOrder, type PreferredKind } from "../sign-off/sign-off.fixtures.js";
import {
  actionRowsOf, createBulkItems, createBulkWorkOrders, fingerprintNow, lifecycleNow, logsContaining, postAction, rowsOf, shapeOf, stageNow, uniqueUnitEntries, issuePathsOf, unitBody,
} from "./recommendation.action.fixtures.js";
import { ACTOR_EMAIL, BASE, KEY, cleanupT27, codeOf, dataOf, get, tokenWith } from "./recommendation.fixtures.js";

// T31 (be-core): POST /api/app/forecast/recommendation/reject (BR12, BR13, BR19, BR25, S02, S11, D12, D14, AC8b reject part,
// AC16f, AC17, AC18, AC35, AC38, AC45, AB12, AB13, N9, N10, PJ4, PJ5, P2-R4-F10, P2-R5-F4, P2-R9-F2). Every RM_GROUP and
// Discontinue unit of this file sits in 2066, far from the periods of the other files, because a unit covers the whole month.
const YEAR = 2066;
const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER", month: number): SignOffUnit => ({ scope: "RM_GROUP", group, month, year: YEAR });
const discontinueOf = (month: number): SignOffUnit => ({ scope: "DISCONTINUE", month, year: YEAR });

let approveToken: string;
let submitToken: string;
const cleanup = async () => {
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  approveToken = await tokenWith([KEY.approve]);
  submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterAll(cleanup);

const post = (body: unknown, bearer?: string): Promise<Response> => postAction("reject", body, bearer);

let counter = 0;
/** One RM item of the kind and its General WO in the month of the unit. */
async function seedWo(unit: SignOffUnit, kind: PreferredKind = "FFO", quantity = 10) {
  counter += 1;
  const item = await createItemRm(`T31R${counter}`, kind);
  const order = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year } });
  return { item, order };
}

/** A WAITING_APPROVAL unit with one WO; returns the id of its MAKER row. */
async function waitingUnit(unit: SignOffUnit, kind: PreferredKind = "FFO") {
  const seeded = await seedWo(unit, kind);
  const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
  return { ...seeded, makerId: maker!.id };
}

type Entry = { unit: SignOffUnit; makerId?: string; fingerprint?: string };
/** The body that a screen would send now: the fingerprint of each unit as it reads at this moment and its active MAKER row. */
async function bodyOf(entries: Entry[], override: Record<string, unknown> = {}) {
  return {
    idempotency_key: crypto.randomUUID(),
    units: await Promise.all(entries.map(async (entry) => ({
      unit: unitBody(entry.unit),
      fingerprint: entry.fingerprint ?? await fingerprintNow(entry.unit),
      maker_sign_off_id: entry.makerId ?? crypto.randomUUID(),
    }))),
    reason: "Qty RM-003 terlalu besar",
    ...override,
  };
}

const parseResult = async (res: Response): Promise<ResponseRecommendationRejectDTO> => ResponseRecommendationRejectSchema.parse(await dataOf(res));
const unchanged = async (units: SignOffUnit[], key: string) => {
  for (const unit of units) expect(await shapeOf(unit)).toEqual([["MAKER", null, false]]);
  expect(await actionRowsOf(key)).toEqual([]);
};

describe("released: the reject", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    const unit = unitOf("FFO", 1);
    const { makerId } = await waitingUnit(unit);

    expect((await post(await bodyOf([{ unit, makerId }]))).status).toBe(401);
  });

  test("403 for a token that holds only forecast:rm:submit, and for a read-only token (PJ4): no unit row changes and no action request", async () => {
    const unit = unitOf("FFO", 1);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);

    const submitOnly = await post(body, await tokenWith([KEY.submit]));
    const readOnly = await post(body, await tokenWith([KEY.read, KEY.prodevRead]));

    expect([submitOnly.status, readOnly.status]).toEqual([403, 403]);
    await unchanged([unit], body.idempotency_key);
    expect(await stageNow(unit)).toBe("WAITING_APPROVAL");
  });

  test("AC35: an act-as session that holds forecast:rm:approve answers 403 ACT_AS_BLOCKED and writes nothing", async () => {
    const unit = unitOf("FFO", 1);
    const { makerId } = await waitingUnit(unit);
    const { actor, target } = await createActAsPair([KEY.approve]);
    try {
      const body = await bodyOf([{ unit, makerId }]);

      const res = await post(body, await actAsTokenFor(actor, target, [KEY.approve]));

      expect([res.status, await codeOf(res)]).toEqual([403, "ACT_AS_BLOCKED"]);
      await unchanged([unit], body.idempotency_key);
    } finally {
      await endActAs(actor);
      await cleanupActAsPair();
    }
  });

  test("AC18, AC38, N10: no reason, a blank reason, a reason of 501 characters, a duplicate unit, a missing or malformed key, an unknown field, a short fingerprint, an empty list, and 201 units answer 400 and write nothing", async () => {
    const unit = unitOf("FFO", 1);
    const { makerId } = await waitingUnit(unit);
    const good = await bodyOf([{ unit, makerId }]);
    const { reason: _reason, ...withoutReason } = good;
    const { idempotency_key: _key, ...withoutKey } = good;
    const entry = good.units[0]!;

    const statuses = [
      await post(withoutReason, approveToken),
      await post({ ...good, reason: "   " }, approveToken),
      await post({ ...good, reason: "x".repeat(501) }, approveToken),
      await post({ ...good, units: [entry, entry] }, approveToken),
      await post(withoutKey, approveToken),
      await post({ ...good, idempotency_key: "not-a-uuid" }, approveToken),
      await post({ ...good, grouping: "MERGE" }, approveToken),
      await post({ ...good, units: [{ ...entry, fingerprint: "abc" }] }, approveToken),
      await post({ ...good, units: [] }, approveToken),
    ].map((res) => res.status);

    expect(statuses).toEqual([400, 400, 400, 400, 400, 400, 400, 400, 400]);
    await unchanged([unit], good.idempotency_key);
  });

  test("AC38, QA1-F1: 200 unique valid units pass the validation (404 for the unknown Projections, not 400); 201 unique valid units answer 400 on the list length only (details: units, too_big) and write nothing", async () => {
    const makerId = () => ({ maker_sign_off_id: crypto.randomUUID() });
    const atLimit = { idempotency_key: crypto.randomUUID(), units: uniqueUnitEntries(200, makerId), reason: "Qty terlalu besar" };
    const overLimit = { idempotency_key: crypto.randomUUID(), units: uniqueUnitEntries(201, makerId), reason: "Qty terlalu besar" };

    const accepted = await post(atLimit, approveToken);
    const refused = await post(overLimit, approveToken);

    expect(accepted.status).toBe(404);
    expect(refused.status).toBe(400);
    expect(await issuePathsOf(refused)).toEqual([["units", "too_big"]]);
    for (const key of [atLimit.idempotency_key, overLimit.idempotency_key]) expect(await actionRowsOf(key)).toEqual([]);
  });

  test("AC45: a legacy unit answers 409 RECOMMENDATION_LEGACY_UNIT and writes no row", async () => {
    const unit = unitOf("FFO", 1);
    await seedWo(unit);
    await markLegacyUnits([unit]);
    const body = await bodyOf([{ unit }]);

    const res = await post(body, approveToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LEGACY_UNIT"]);
    expect(await rowsOf(unit)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  test("BR13, AC17: the reject of a WAITING_APPROVAL unit ends the MAKER row with REJECTED, the reason in end_note, and the actor; the unit reads REVISION_REQUIRED with the reject note; the history shows the ended level-1 row with the reason", async () => {
    const unit = unitOf("FFO", 2);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }], { reason: "Qty RM-003 terlalu besar" });

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ rejected_count: 1, skipped_count: 0, replayed: false });
    expect(data.results).toEqual([{ unit: unitBody(unit), label: expect.stringContaining("FFO"), result: "REJECTED", cause: null }]);
    const rows = await rowsOf(unit);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: makerId, role: "MAKER", end_reason: "REJECTED", end_note: "Qty RM-003 terlalu besar", ended_by: ACTOR_EMAIL });
    expect(rows[0]!.ended_at!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    expect(await lifecycleNow(unit)).toBe(makerId);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    const reader = await tokenWith([KEY.read]);
    const unitRead = await dataOf<{ stage: string; reject_note: string | null }>(await get(`${BASE}/unit?kind=RM_GROUP&key=FFO&month=2&year=${YEAR}`, reader));
    expect(unitRead).toMatchObject({ stage: "REVISION_REQUIRED", reject_note: "Qty RM-003 terlalu besar" });
    const history = ResponseRecommendationHistoryListSchema.parse(await dataOf(await get(`${BASE}/unit/history?kind=RM_GROUP&key=FFO&month=2&year=${YEAR}`, reader)));
    expect(history.items.find((row) => row.event === "REJECTED")).toMatchObject({ sign_off_id: makerId, note: "Qty RM-003 terlalu besar", actor_email: ACTOR_EMAIL });
  });

  test("BR25, AC32: one activity log row per rejected unit with the actor, the unit, the sign-off id, and the reason; a replay and a skipped unit write none", async () => {
    const first = unitOf("FFO", 3);
    const second = unitOf("FP_LOCAL", 3);
    const draft = unitOf("FP_IMPORT", 3);
    const one = await waitingUnit(first);
    const two = await waitingUnit(second, "FP_LOCAL");
    await seedWo(draft, "FP_IMPORT");
    const body = await bodyOf([{ unit: first, makerId: one.makerId }, { unit: second, makerId: two.makerId }, { unit: draft }], { reason: "Ulang" });
    const before = await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: "Reject Recommendation" } } });

    expect((await post(body, approveToken)).status).toBe(200);
    expect((await post(body, approveToken)).status).toBe(200);

    const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL, description: { contains: "Reject Recommendation" } } });
    expect(logs).toHaveLength(before + 2);
    const firstLog = await logsContaining(one.makerId);
    const secondLog = await logsContaining(two.makerId);
    expect([firstLog.length, secondLog.length]).toEqual([1, 1]);
    expect(firstLog[0]).toMatchObject({ activity: "UPDATE", email: ACTOR_EMAIL });
    expect(firstLog[0]!.description).toContain(`FFO 3/${YEAR}`);
    expect(firstLog[0]!.description).toContain("Ulang");
    expect(await logsContaining(`FP_IMPORT 3/${YEAR}`)).toEqual([]);
  });

  test("S26, L139, C3-R1-F5: a reason with line breaks, a tab, and a DEL reaches the activity log and end_note without them", async () => {
    const unit = unitOf("FFO", 5);
    const { makerId } = await waitingUnit(unit);
    const reason = "Qty RM-003\nINFO forged\r\n\tterlalu\u007fbesar";
    const body = await bodyOf([{ unit, makerId }], { reason });

    expect((await post(body, approveToken)).status).toBe(200);

    const logs = await logsContaining(makerId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.description).toContain("reason: Qty RM-003INFO forgedterlalubesar");
    expect(logs[0]!.description).not.toMatch(/[\u0000-\u001f\u007f]/u);
    const stored = await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: makerId }, select: { end_note: true } });
    expect(stored.end_note).toBe("Qty RM-003INFO forgedterlalubesar");
  });

  test("C3-R1-F5: a reason with a NUL stores the stripped text and answers 200, not 500", async () => {
    const unit = unitOf("FP_LOCAL", 1);
    const { makerId } = await waitingUnit(unit, "FP_LOCAL");
    const body = await bodyOf([{ unit, makerId }], { reason: "A\u0000B" });

    expect((await post(body, approveToken)).status).toBe(200);

    const stored = await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: makerId }, select: { end_note: true, end_reason: true } });
    expect(stored.end_reason).toBe("REJECTED");
    expect(stored.end_note).toBe("AB");
  });

  test("C3-R1-F5: a reason of control characters only answers 400 VALIDATION_ERROR; the sign-off and the idempotency rows stay unchanged", async () => {
    const unit = unitOf("FP_LOCAL", 2);
    const { makerId } = await waitingUnit(unit, "FP_LOCAL");
    const body = await bodyOf([{ unit, makerId }], { reason: "\u0000\u0001\n\t\u2028" });

    const res = await post(body, approveToken);

    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    await unchanged([unit], body.idempotency_key);
    expect(await stageNow(unit)).toBe("WAITING_APPROVAL");
  });

  test("BR13, AC8b (reject part): a unit that changed after level 1 rejects with the reloaded fingerprint; the MAKER fingerprint of level 1 answers 409 SIGN_OFF_STALE and writes nothing", async () => {
    const unit = unitOf("FFO", 4);
    const { order, makerId } = await waitingUnit(unit);
    const makerFingerprint = (await rowsOf(unit))[0]!.fingerprint;
    await prisma.rMWorkOrder.update({ where: { id: order.id }, data: { quantity: 11, version: { increment: 1 } } });
    expect(await fingerprintNow(unit)).not.toBe(makerFingerprint);
    const stale = await bodyOf([{ unit, makerId, fingerprint: makerFingerprint }]);
    const reloaded = await bodyOf([{ unit, makerId }]);

    const refused = await post(stale, approveToken);
    await unchanged([unit], stale.idempotency_key);
    const accepted = await post(reloaded, approveToken);

    expect([refused.status, await codeOf(refused)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect(accepted.status).toBe(200);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });

  test("check 5 before check 6: a DRAFT unit and an APPROVED unit answer 409 RECOMMENDATION_WRONG_STAGE with current_stage; a WAITING_APPROVAL unit with another MAKER id answers 409 SIGN_OFF_STALE; nothing is stored", async () => {
    const draft = unitOf("FFO", 5);
    const approved = unitOf("FP_LOCAL", 5);
    const waiting = unitOf("FP_IMPORT", 5);
    await seedWo(draft);
    await seedWo(approved, "FP_LOCAL");
    const { maker } = await setRecommendationStage(approved, "APPROVED");
    await waitingUnit(waiting, "FP_IMPORT");
    const draftBody = await bodyOf([{ unit: draft }]);
    const approvedBody = await bodyOf([{ unit: approved, makerId: maker!.id }]);
    const staleBody = await bodyOf([{ unit: waiting }]);

    const first = await post(draftBody, approveToken);
    const second = await post(approvedBody, approveToken);
    const third = await post(staleBody, approveToken);

    const firstError = (await first.json()) as { code?: string; details?: unknown };
    const secondError = (await second.json()) as { code?: string; details?: unknown };
    expect([first.status, firstError.code, firstError.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "DRAFT" }]);
    expect([second.status, secondError.code, secondError.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }]);
    expect([third.status, await codeOf(third)]).toEqual([409, "SIGN_OFF_STALE"]);
    for (const key of [draftBody, approvedBody, staleBody].map((body) => body.idempotency_key)) expect(await actionRowsOf(key)).toEqual([]);
    expect(await stageNow(waiting)).toBe("WAITING_APPROVAL");
  });

  test("N10: the same request sent again answers 200 with the stored first result and replayed true; no second change, no second action request, no second log row", async () => {
    const unit = unitOf("FFO", 6);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);
    const first = await post(body, approveToken);
    const firstData = await parseResult(first);

    const replay = await post(body, approveToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...firstData, replayed: true });
    expect(await shapeOf(unit)).toEqual([["MAKER", "REJECTED", true]]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(makerId)).toHaveLength(1);
  });

  test("C3-R1-F6, N10 parallel: two identical requests that wait on the unit lock end the MAKER row once, store one result, and write one log row; one answers replayed true", async () => {
    const unit = unitOf("FFO", 8);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const first = post(body, approveToken);
    const second = post(body, approveToken);
    await waitForLockWaiters(2);
    await hold.release();

    const results = await Promise.all([first, second]);

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect((await Promise.all(results.map(parseResult))).map((data) => data.replayed).sort()).toEqual([false, true]);
    expect(await shapeOf(unit)).toEqual([["MAKER", "REJECTED", true]]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(makerId)).toHaveLength(1);
  });

  test("AB13, N10: the same key with another reason answers 409 IDEMPOTENCY_CONFLICT and changes nothing; the same key of another actor does not replay and runs on its own state", async () => {
    const unit = unitOf("FFO", 7);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);
    expect((await post(body, approveToken)).status).toBe(200);
    const other = await createSigner("T31Other");
    const otherToken = await tokenFor(other, [KEY.approve]);

    const changed = await post({ ...body, reason: "Alasan lain" }, approveToken);
    const otherActor = await post(body, otherToken);

    expect([changed.status, await codeOf(changed)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    expect([otherActor.status, await codeOf(otherActor)]).toEqual([409, "RECOMMENDATION_WRONG_STAGE"]);
    expect(await shapeOf(unit)).toEqual([["MAKER", "REJECTED", true]]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("P2-R4-F10: a bulk request with one done unit, one WRONG_STAGE, and one LEGACY answers 200 with the cause of each skipped unit and the counts; only the done unit changes; a replay returns the first result", async () => {
    const done = unitOf("FFO", 8);
    const draft = unitOf("FP_LOCAL", 8);
    const legacy = unitOf("FP_IMPORT", 8);
    const { makerId } = await waitingUnit(done);
    await seedWo(draft, "FP_LOCAL");
    await seedWo(legacy, "FP_IMPORT");
    await markLegacyUnits([legacy]);
    const body = await bodyOf([{ unit: done, makerId }, { unit: draft }, { unit: legacy }]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ rejected_count: 1, skipped_count: 2, replayed: false });
    expect(data.results.map((row) => [row.unit.kind, row.unit.key, row.result, row.cause, row.current_stage ?? null])).toEqual([
      ["RM_GROUP", "FFO", "REJECTED", null, null],
      ["RM_GROUP", "FP_LOCAL", "SKIPPED", "WRONG_STAGE", "DRAFT"],
      ["RM_GROUP", "FP_IMPORT", "SKIPPED", "LEGACY", null],
    ]);
    expect(await shapeOf(done)).toEqual([["MAKER", "REJECTED", true]]);
    expect(await rowsOf(draft)).toEqual([]);
    expect(await rowsOf(legacy)).toEqual([]);
    const replay = await post(body, approveToken);
    expect(await parseResult(replay)).toEqual({ ...data, replayed: true });
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("P2-R5-F4: a bulk request where every unit is skipped answers 200 with count 0, changes no unit row, and stores one action request; after a unit of the request changes its stage the same key returns the stored all-skipped result with replayed true", async () => {
    const first = unitOf("FFO", 9);
    const second = unitOf("FP_LOCAL", 9);
    await seedWo(first);
    await seedWo(second, "FP_LOCAL");
    const body = await bodyOf([{ unit: first }, { unit: second }]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ rejected_count: 0, skipped_count: 2, replayed: false });
    expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "WRONG_STAGE"], ["SKIPPED", "WRONG_STAGE"]]);
    expect(await rowsOf(first)).toEqual([]);
    expect(await rowsOf(second)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: `FFO 9/${YEAR}` } } })).toBe(0);

    await setRecommendationStage(first, "WAITING_APPROVAL");
    const replay = await post(body, approveToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...data, replayed: true });
    expect(await stageNow(first)).toBe("WAITING_APPROVAL");
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("AC16f, AB12 (reject half): PPIC submits with key K, Manager SC rejects; the old submit request (K) returns its stored first result and writes no level-1 row; a new key with the old lifecycle id answers 409 SIGN_OFF_STALE", async () => {
    const unit = unitOf("FFO", 10);
    await seedWo(unit);
    const submitBody = {
      idempotency_key: crypto.randomUUID(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit),
    };
    const submit = (body: unknown) => postJson(`${BASE}/submit`, body, submitToken);
    const submitted = ResponseRecommendationSubmitSchema.parse(await dataOf(await submit(submitBody)));
    const rejected = await post(await bodyOf([{ unit, makerId: submitted.maker_sign_off_id }]), approveToken);
    expect(rejected.status).toBe(200);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");

    const replay = await submit(submitBody);
    const newKeyOldId = await submit({ ...submitBody, idempotency_key: crypto.randomUUID() });

    expect(replay.status).toBe(200);
    expect(ResponseRecommendationSubmitSchema.parse(await dataOf(replay))).toEqual({ ...submitted, replayed: true });
    expect([newKeyOldId.status, await codeOf(newKeyOldId)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect(await shapeOf(unit)).toEqual([["MAKER", "REJECTED", true]]);
  });

  test("S1-F5 on a request: the recovery ends the stale empty confirmation of a unit of the request with EMPTY_ENDED under the same locks; that unit is skipped as WRONG_STAGE", async () => {
    const waiting = unitOf("FFO", 11);
    const stale = unitOf("FP_LOCAL", 11);
    const { makerId } = await waitingUnit(waiting);
    await seedWo(stale, "FP_LOCAL", 25);
    const empty = await insertSignOffRow(stale, { role: "APPROVER", fingerprint: "c".repeat(64), is_empty_confirmation: true });
    const body = await bodyOf([{ unit: waiting, makerId }, { unit: stale }]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data.results.map((row) => [row.result, row.cause])).toEqual([["REJECTED", null], ["SKIPPED", "WRONG_STAGE"]]);
    expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: empty.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR_EMAIL });
  });

  test("S05, BR13: a holder of forecast:rm:approve alone rejects a Prodev unit; a Projection that does not exist answers 404 and writes nothing", async () => {
    const rm = await createRmItem("T31R");
    const seeded = await seedProjection("T31 reject", [{ key: "T31RM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: 2031 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
    const unknown: SignOffUnit = { scope: "PRODEV", projectionId: crypto.randomUUID(), month: 6, year: 2031 };
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");

    const missing = await post(await bodyOf([{ unit: unknown }]), approveToken);
    const res = await post(await bodyOf([{ unit, makerId: maker!.id }]), approveToken);

    expect(missing.status).toBe(404);
    expect(res.status).toBe(200);
    expect(await shapeOf(unit)).toEqual([["MAKER", "REJECTED", true]]);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });

  test("D12, D14 held-lock test of the stage: a reject waits on the unit lock; another writer makes the unit APPROVED; the reject then answers 409 RECOMMENDATION_WRONG_STAGE with current_stage APPROVED and changes nothing", async () => {
    const unit = unitOf("FFO", 12);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    const { maker } = await setRecommendationStage(unit, "APPROVED");
    await hold.release();

    const res = await waiting;

    const error = (await res.json()) as { code?: string; details?: unknown };
    expect([res.status, error.code, error.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "APPROVED" }]);
    expect((await rowsOf(unit)).filter((row) => row.ended_at === null).map((row) => row.role).sort()).toEqual(["APPROVER", "MAKER"]);
    expect(maker).not.toBeNull();
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  test("D12, D14 held-lock test of the id: a reject waits on the unit lock; the MAKER row is replaced by another submit; the reject with the old MAKER id then answers 409 SIGN_OFF_STALE and the new MAKER row stays active", async () => {
    const unit = unitOf("FFO", 12);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    const { maker: replacement } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    await hold.release();

    const res = await waiting;

    expect([res.status, await codeOf(res)]).toEqual([409, "SIGN_OFF_STALE"]);
    const active = (await rowsOf(unit)).filter((row) => row.ended_at === null);
    expect(active.map((row) => row.id)).toEqual([replacement!.id]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  describe("the WO bound of a request of several units (PJ5, S22, AC54, AC54b)", () => {
    /** Disc Jan holds 1000 WOs, FP_IMPORT Jan holds 999: together 1999, both WAITING_APPROVAL. */
    async function twoUnitsAt1999() {
      const itemIds = await createBulkItems(1001);
      const disc = discontinueOf(1);
      const general = unitOf("FP_IMPORT", 1);
      await createBulkWorkOrders(itemIds.slice(0, 1000), disc, 1);
      await createBulkWorkOrders(itemIds.slice(0, 999), general, 1);
      const first = await setRecommendationStage(disc, "WAITING_APPROVAL");
      const second = await setRecommendationStage(general, "WAITING_APPROVAL");
      return { itemIds, disc, general, discMaker: first.maker!.id, generalMaker: second.maker!.id };
    }

    test("a second connection holds the locks of the two units; the request starts at 1999 WOs and waits; two WOs of quantity 0 commit; the request counts 2001 under its locks and answers 422 RECOMMENDATION_BATCH_TOO_LARGE with no write", async () => {
      const { itemIds, disc, general, discMaker, generalMaker } = await twoUnitsAt1999();
      const body = await bodyOf([{ unit: disc, makerId: discMaker }, { unit: general, makerId: generalMaker }]);
      const hold = await holdLock((tx) => lockUnits(tx, [disc, general], "EXCLUSIVE"));
      const waiting = post(body, approveToken);
      await waitForLockWaiters(1);
      await createBulkWorkOrders([itemIds[1000]!], disc, 0);
      await createBulkWorkOrders([itemIds[999]!], general, 0);
      await hold.release();

      const res = await waiting;

      expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_BATCH_TOO_LARGE"]);
      expect(await shapeOf(disc)).toEqual([["MAKER", null, false]]);
      expect(await shapeOf(general)).toEqual([["MAKER", null, false]]);
      expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
    });

    test("at exactly 2000 WOs the request is accepted", async () => {
      const { itemIds, disc, general, discMaker, generalMaker } = await twoUnitsAt1999();
      await createBulkWorkOrders([itemIds[999]!], general, 1);
      const body = await bodyOf([{ unit: disc, makerId: discMaker }, { unit: general, makerId: generalMaker }]);

      const res = await post(body, approveToken);

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toMatchObject({ rejected_count: 2, skipped_count: 0 });
    });

    test("S11 order of checks: a key whose first request committed while this request waited on the held lock returns the stored first result with replayed true, not 422, although the units now hold above 2000 WOs", async () => {
      const itemIds = await createBulkItems(5);
      const disc = discontinueOf(1);
      const general = unitOf("FP_IMPORT", 1);
      await createBulkWorkOrders(itemIds.slice(0, 2), disc, 1);
      await createBulkWorkOrders(itemIds.slice(0, 2), general, 1);
      const first = await setRecommendationStage(disc, "WAITING_APPROVAL");
      const second = await setRecommendationStage(general, "WAITING_APPROVAL");
      const body = await bodyOf([{ unit: disc, makerId: first.maker!.id }, { unit: general, makerId: second.maker!.id }]);
      const firstRun = await post(body, approveToken);
      expect(firstRun.status).toBe(200);
      const firstData = await parseResult(firstRun);
      const stored = await prisma.recommendationActionRequest.findFirstOrThrow({ where: { idempotency_key: body.idempotency_key } });
      await prisma.recommendationActionRequest.delete({ where: { id: stored.id } });
      const hold = await holdLock((tx) => lockUnits(tx, [disc, general], "EXCLUSIVE"));
      const waiting = post(body, approveToken);
      await waitForLockWaiters(1);
      // The "parallel first request" commits its stored row, and the units grow above 2000 WOs, while this request waits.
      await prisma.recommendationActionRequest.create({
        data: { idempotency_scope: stored.idempotency_scope, idempotency_key: stored.idempotency_key, request_hash: stored.request_hash, result: stored.result as object },
      });
      await createBulkWorkOrders(await createBulkItems(2100), disc, 0);
      await hold.release();

      const res = await waiting;

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toEqual({ ...firstData, replayed: true });
      expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
      expect(await shapeOf(disc)).toEqual([["MAKER", "REJECTED", true]]);
    });

    test("P2-R9-F2, A15: a request of one unit has no WO bound: a WAITING_APPROVAL unit with 2001 WOs and a matching fingerprint rejects; a bound that counts one unit would fail both endpoints", async () => {
      const itemIds = await createBulkItems(2001);
      const disc = discontinueOf(2);
      await createBulkWorkOrders(itemIds, disc, 1);
      const { maker } = await setRecommendationStage(disc, "WAITING_APPROVAL");
      const body = await bodyOf([{ unit: disc, makerId: maker!.id }]);

      const res = await post(body, approveToken);

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toMatchObject({ rejected_count: 1, skipped_count: 0 });
      expect(await stageNow(disc)).toBe("REVISION_REQUIRED");
    });
  });
});

describe("before the backfill (N9)", () => {
  test("503 RECOMMENDATION_NOT_RELEASED while approval_released_at is not stored; nothing is written", async () => {
    const unit = unitOf("FFO", 1);
    const { makerId } = await waitingUnit(unit);
    const body = await bodyOf([{ unit, makerId }]);

    const res = await post(body, approveToken);

    expect([res.status, await codeOf(res)]).toEqual([503, "RECOMMENDATION_NOT_RELEASED"]);
    await unchanged([unit], body.idempotency_key);
  });
});
