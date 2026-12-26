import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationConfirmEmptySchema, type ResponseRecommendationConfirmEmptyDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { restoreItem } from "../../../modules/application/item/item-trash.service.js";
import { discard } from "../../../modules/application/prodev/work-order/work-order.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { ACTOR as PRODEV_ACTOR, createRmItem } from "../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { insertSignOffRow, trashItem } from "../sign-off/recommendation-flow.fixtures.js";
import { createItemRm, createSigner, createWorkOrder, type PreferredKind } from "../sign-off/sign-off.fixtures.js";
import {
  actionRowsOf, createBulkItems, createBulkWorkOrders, fingerprintNow, lifecycleNow, logsContaining, postAction, rowsOf, shapeOf, stageNow, uniqueUnitEntries, issuePathsOf, unitBody,
} from "./recommendation.action.fixtures.js";
import { ACTOR_EMAIL, KEY, cleanupT27, codeOf, dataOf, tokenWith } from "./recommendation.fixtures.js";

// T31 (be-core): POST /api/app/forecast/recommendation/confirm-empty (BR12, BR14, BR14b, BR19, BR25, S02, S11, D12, D14, AC16g,
// AC19, AC20, AC20e, AC20f confirm part, AC35, AC38, AC40g, AC45, AB12, AB13, N9, N10, PJ4, PJ5, PK4, PX1, RA6, SB2, P2-R4-F10,
// P2-R5-F4, P2-R9-F2). Every RM_GROUP and Discontinue unit of this file sits in 2067, far from the periods of the other files.
const YEAR = 2067;
const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER", month: number): SignOffUnit => ({ scope: "RM_GROUP", group, month, year: YEAR });
const discontinueOf = (month: number): SignOffUnit => ({ scope: "DISCONTINUE", month, year: YEAR });

let approveToken: string;
const cleanup = async () => {
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  approveToken = await tokenWith([KEY.approve]);
});
beforeEach(cleanup);
afterAll(cleanup);

const post = (body: unknown, bearer?: string): Promise<Response> => postAction("confirm-empty", body, bearer);

let counter = 0;
/** One RM item of the kind and its General WO of `quantity` in the month of the unit. */
async function seedWo(unit: SignOffUnit, kind: PreferredKind = "FFO", quantity = 10) {
  counter += 1;
  const item = await createItemRm(`T31E${counter}`, kind);
  const order = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year } });
  return { item, order };
}

type Entry = { unit: SignOffUnit; lifecycleId?: string | null; fingerprint?: string };
/** The body that a screen would send now: the fingerprint and the lifecycle id of each unit as it reads at this moment. */
async function bodyOf(entries: Entry[], override: Record<string, unknown> = {}) {
  return {
    idempotency_key: crypto.randomUUID(),
    units: await Promise.all(entries.map(async (entry) => ({
      unit: unitBody(entry.unit),
      fingerprint: entry.fingerprint ?? await fingerprintNow(entry.unit),
      lifecycle_id: entry.lifecycleId === undefined ? await lifecycleNow(entry.unit) : entry.lifecycleId,
    }))),
    ...override,
  };
}

const parseResult = async (res: Response): Promise<ResponseRecommendationConfirmEmptyDTO> => ResponseRecommendationConfirmEmptySchema.parse(await dataOf(res));
const nothingWritten = async (units: SignOffUnit[], key: string) => {
  for (const unit of units) expect(await rowsOf(unit)).toEqual([]);
  expect(await actionRowsOf(key)).toEqual([]);
};

describe("released: the confirm empty", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    expect((await post(await bodyOf([{ unit: unitOf("FFO", 1) }]))).status).toBe(401);
  });

  test("403 for a token that holds only forecast:rm:submit, and for a read-only token (PJ4, api.md:295): no unit row changes and no action request", async () => {
    const unit = unitOf("FFO", 1);
    const body = await bodyOf([{ unit }]);

    const submitOnly = await post(body, await tokenWith([KEY.submit]));
    const readOnly = await post(body, await tokenWith([KEY.read, KEY.prodevRead]));

    expect([submitOnly.status, readOnly.status]).toEqual([403, 403]);
    await nothingWritten([unit], body.idempotency_key);
    expect(await stageNow(unit)).toBe("DRAFT");
  });

  test("AC35: an act-as session that holds forecast:rm:approve answers 403 ACT_AS_BLOCKED and writes nothing", async () => {
    const unit = unitOf("FFO", 1);
    const { actor, target } = await createActAsPair([KEY.approve]);
    try {
      const body = await bodyOf([{ unit }]);

      const res = await post(body, await actAsTokenFor(actor, target, [KEY.approve]));

      expect([res.status, await codeOf(res)]).toEqual([403, "ACT_AS_BLOCKED"]);
      await nothingWritten([unit], body.idempotency_key);
    } finally {
      await endActAs(actor);
      await cleanupActAsPair();
    }
  });

  test("AC20e, AC38, N10: units of two months, a duplicate unit, a missing or malformed key, an unknown field, a short fingerprint, an empty list, and 201 units answer 400 and write nothing", async () => {
    const january = unitOf("FFO", 1);
    const february = unitOf("FFO", 2);
    const good = await bodyOf([{ unit: january }]);
    const { idempotency_key: _key, ...withoutKey } = good;
    const entry = good.units[0]!;
    const februaryEntry = (await bodyOf([{ unit: february }])).units[0]!;

    const statuses = [
      await post({ ...good, units: [entry, februaryEntry] }, approveToken),
      await post({ ...good, units: [entry, entry] }, approveToken),
      await post(withoutKey, approveToken),
      await post({ ...good, idempotency_key: "not-a-uuid" }, approveToken),
      await post({ ...good, reason: "x" }, approveToken),
      await post({ ...good, units: [{ ...entry, fingerprint: "abc" }] }, approveToken),
      await post({ ...good, units: [] }, approveToken),
    ].map((res) => res.status);

    expect(statuses).toEqual([400, 400, 400, 400, 400, 400, 400]);
    await nothingWritten([january, february], good.idempotency_key);
  });

  test("AC38, QA1-F1: 200 unique valid units of one month pass the validation (404 for the unknown Projections, not 400); 201 unique valid units of one month answer 400 on the list length only (details: units, too_big) and write nothing", async () => {
    const lifecycle = () => ({ lifecycle_id: null });
    const atLimit = { idempotency_key: crypto.randomUUID(), units: uniqueUnitEntries(200, lifecycle, 1, YEAR) };
    const overLimit = { idempotency_key: crypto.randomUUID(), units: uniqueUnitEntries(201, lifecycle, 1, YEAR) };

    const accepted = await post(atLimit, approveToken);
    const refused = await post(overLimit, approveToken);

    expect(accepted.status).toBe(404);
    expect(refused.status).toBe(400);
    expect(await issuePathsOf(refused)).toEqual([["units", "too_big"]]);
    for (const key of [atLimit.idempotency_key, overLimit.idempotency_key]) expect(await actionRowsOf(key)).toEqual([]);
  });

  test("AC45: a legacy unit answers 409 RECOMMENDATION_LEGACY_UNIT and writes no row", async () => {
    const unit = unitOf("FFO", 1);
    await markLegacyUnits([unit]);
    const body = await bodyOf([{ unit }]);

    const res = await post(body, approveToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LEGACY_UNIT"]);
    await nothingWritten([unit], body.idempotency_key);
  });

  test("BR14, AC19: 15 empty units of one month confirm in one request: each unit is CONFIRMED_EMPTY with the signer, the signature snapshot, and the empty fingerprint; no Draft PO and no allocation exist", async () => {
    const units: SignOffUnit[] = [unitOf("FFO", 1), unitOf("FP_LOCAL", 1), unitOf("FP_IMPORT", 1), unitOf("TESTER", 1), discontinueOf(1)];
    await seedWo(units[0]!, "FFO", 0);
    await seedWo(units[1]!, "FP_LOCAL", 0);
    for (let index = 0; index < 10; index += 1) {
      const rm = await createRmItem(`T31P${index}`);
      const seeded = await seedProjection(`T31 projection ${index}`, [{ key: `T31PM${index}`, bom: [{ component: rm, quantity: 1 }] }]);
      units.push({ scope: "PRODEV", projectionId: seeded.projection.id, month: 1, year: YEAR });
    }
    const signer = await createSigner("T31Approver", { signature: true });
    const token = await tokenFor(signer, [KEY.approve]);
    const body = await bodyOf(units.map((unit) => ({ unit })));
    const [poBefore, allocationBefore] = [await prisma.purchaseOrder.count(), await prisma.pOWorkOrderAllocation.count()];

    const res = await post(body, token);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ confirmed_empty_count: 15, skipped_count: 0, replayed: false });
    expect(data.results.every((row) => row.result === "CONFIRMED_EMPTY" && row.cause === null)).toBe(true);
    for (const unit of units) {
      expect(await stageNow(unit)).toBe("CONFIRMED_EMPTY");
      const rows = await rowsOf(unit);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        role: "APPROVER", is_empty_confirmation: true, maker_sign_off_id: null, fingerprint: (await loadUnitContent(prisma, unit)).fingerprint,
        signer_account_id: signer.accountId, signer_email: signer.email, signer_name: "T31Approver Tester", user_signature_id: signer.signatureId, ended_at: null,
      });
      expect(rows[0]!.signed_at.getTime()).toBeGreaterThan(Date.now() - 60_000);
    }
    expect([await prisma.purchaseOrder.count(), await prisma.pOWorkOrderAllocation.count()]).toEqual([poBefore, allocationBefore]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await prisma.loggingActivity.count({ where: { email: signer.email, description: { contains: "Confirm empty Recommendation" } } })).toBe(15);
  });

  test("BR25, AC32: one activity log row per confirmed unit with the actor and the unit; a replay and a skipped unit write none", async () => {
    const empty = unitOf("FFO", 2);
    const filled = unitOf("FP_LOCAL", 2);
    await seedWo(filled, "FP_LOCAL", 10);
    const body = await bodyOf([{ unit: empty }, { unit: filled }]);
    const before = await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: "Confirm empty Recommendation" } } });

    expect((await post(body, approveToken)).status).toBe(200);
    expect((await post(body, approveToken)).status).toBe(200);

    const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL, description: { contains: "Confirm empty Recommendation" } } });
    expect(logs).toHaveLength(before + 1);
    const mine = await logsContaining(`FFO 2/${YEAR}`);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ activity: "CREATE", email: ACTOR_EMAIL });
    expect(await logsContaining(`FP_LOCAL 2/${YEAR}`)).toEqual([]);
  });

  test("AC20: a unit with one WO of quantity 10 answers 422 RECOMMENDATION_NOT_EMPTY, the unit is unchanged, and no action request is stored", async () => {
    const unit = unitOf("FFO", 3);
    await seedWo(unit, "FFO", 10);
    const body = await bodyOf([{ unit }]);

    const res = await post(body, approveToken);

    expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
    await nothingWritten([unit], body.idempotency_key);
    expect(await stageNow(unit)).toBe("DRAFT");
  });

  test("AC20f (confirm part): the checks run in the order stage, id, NOT_EMPTY, fingerprint, with the cause of each skipped unit; the empty unit of the request is confirmed", async () => {
    const approved = unitOf("FFO", 4);
    const staleId = unitOf("FP_LOCAL", 4);
    const notEmpty = unitOf("FP_IMPORT", 4);
    const staleFingerprint = unitOf("TESTER", 4);
    const done = discontinueOf(4);
    await seedWo(approved, "FFO", 10);
    await setRecommendationStage(approved, "APPROVED");
    await seedWo(staleId, "FP_LOCAL", 10);
    await seedWo(notEmpty, "FP_IMPORT", 10);
    const body = await bodyOf([
      { unit: approved },
      { unit: staleId, lifecycleId: crypto.randomUUID() },
      { unit: notEmpty },
      { unit: staleFingerprint, fingerprint: "d".repeat(64) },
      { unit: done },
    ]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ confirmed_empty_count: 1, skipped_count: 4 });
    expect(data.results.map((row) => [row.result, row.cause, row.current_stage ?? null])).toEqual([
      ["SKIPPED", "WRONG_STAGE", "APPROVED"],
      ["SKIPPED", "SIGN_OFF_STALE", null],
      ["SKIPPED", "NOT_EMPTY", null],
      ["SKIPPED", "SIGN_OFF_STALE", null],
      ["CONFIRMED_EMPTY", null, null],
    ]);
    expect(await rowsOf(staleId)).toEqual([]);
    expect(await rowsOf(notEmpty)).toEqual([]);
    expect(await rowsOf(staleFingerprint)).toEqual([]);
    expect(await stageNow(done)).toBe("CONFIRMED_EMPTY");
  });

  test("single unit causes answer their status: a CONFIRMED_EMPTY unit 409 RECOMMENDATION_WRONG_STAGE with current_stage; an old lifecycle id 409 SIGN_OFF_STALE; a stale fingerprint 409 SIGN_OFF_STALE; nothing is stored", async () => {
    const confirmed = unitOf("FFO", 5);
    const empty = unitOf("FP_LOCAL", 5);
    await setRecommendationStage(confirmed, "CONFIRMED_EMPTY");
    const wrongStage = await bodyOf([{ unit: confirmed }]);
    const oldId = await bodyOf([{ unit: empty, lifecycleId: crypto.randomUUID() }]);
    const oldFingerprint = await bodyOf([{ unit: empty, fingerprint: "e".repeat(64) }]);

    const first = await post(wrongStage, approveToken);
    const second = await post(oldId, approveToken);
    const third = await post(oldFingerprint, approveToken);

    const firstError = (await first.json()) as { code?: string; details?: unknown };
    expect([first.status, firstError.code, firstError.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "CONFIRMED_EMPTY" }]);
    expect([second.status, await codeOf(second)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect([third.status, await codeOf(third)]).toEqual([409, "SIGN_OFF_STALE"]);
    for (const body of [wrongStage, oldId, oldFingerprint]) expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
    expect(await rowsOf(empty)).toEqual([]);
  });

  test("BR14: a REVISION_REQUIRED unit that PPIC emptied confirms with the id of the rejected row; the new APPROVER row follows the REJECTED row", async () => {
    const unit = unitOf("FFO", 6);
    const rejected = await insertSignOffRow(unit, {
      role: "MAKER", fingerprint: "a".repeat(64), ended_at: new Date(), ended_by: "manager@test.local", end_reason: "REJECTED", end_note: "Kosongkan",
    });
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    const body = await bodyOf([{ unit }]);
    expect(body.units[0]!.lifecycle_id).toBe(rejected.id);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    expect((await rowsOf(unit)).map((row) => [row.role, row.end_reason, row.ended_at !== null])).toEqual([["MAKER", "REJECTED", true], ["APPROVER", null, false]]);
    expect(await stageNow(unit)).toBe("CONFIRMED_EMPTY");
  });

  test("N10: the same request sent again answers 200 with the stored first result and replayed true; no second APPROVER row, no second action request, no second log row", async () => {
    const unit = unitOf("FFO", 7);
    const body = await bodyOf([{ unit }]);
    const first = await post(body, approveToken);
    const firstData = await parseResult(first);

    const replay = await post(body, approveToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...firstData, replayed: true });
    expect(await rowsOf(unit)).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(`FFO 7/${YEAR}`)).toHaveLength(1);
  });

  test("C3-R1-F6, N10 parallel: two identical requests that wait on the unit lock give one APPROVER row, one stored result, and one log row; one answers replayed true", async () => {
    const unit = unitOf("FFO", 8);
    const body = await bodyOf([{ unit }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const first = post(body, approveToken);
    const second = post(body, approveToken);
    await waitForLockWaiters(2);
    await hold.release();

    const results = await Promise.all([first, second]);

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect((await Promise.all(results.map(parseResult))).map((data) => data.replayed).sort()).toEqual([false, true]);
    expect(await rowsOf(unit)).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await logsContaining(`FFO 8/${YEAR}`)).toHaveLength(1);
  });

  test("C3-R1-F3: a Projection that a delete removes while the confirmation waits answers 404 (not a 500 from the foreign key) and writes no APPROVER row and no stored request", async () => {
    const rm = await createRmItem("T34CE");
    const seeded = await seedProjection("T34 confirm projection", [{ key: "T34CEM", bom: [{ component: rm, quantity: 1 }] }]);
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
    const body = await bodyOf([{ unit }]);
    const hold = await holdLock(async (tx) => { await tx.prodevProjection.delete({ where: { id: seeded.projection.id } }); });
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    await hold.release();

    const res = await waiting;

    expect(res.status).toBe(404);
    expect(await rowsOf(unit)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  test("AB13, N10: the same key with another payload answers 409 IDEMPOTENCY_CONFLICT and changes nothing; the same key of another actor does not replay and runs on its own state", async () => {
    const unit = unitOf("FFO", 8);
    const other = unitOf("FP_LOCAL", 8);
    const body = await bodyOf([{ unit }]);
    expect((await post(body, approveToken)).status).toBe(200);
    const stranger = await createSigner("T31Other");
    const strangerToken = await tokenFor(stranger, [KEY.approve]);

    const changed = await post({ ...body, units: (await bodyOf([{ unit: other }])).units }, approveToken);
    const otherActor = await post(body, strangerToken);

    expect([changed.status, await codeOf(changed)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    expect([otherActor.status, await codeOf(otherActor)]).toEqual([409, "RECOMMENDATION_WRONG_STAGE"]);
    expect(await rowsOf(unit)).toHaveLength(1);
    expect(await rowsOf(other)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("AC16g, AB12: confirmed with key K, a WO of 25 ended the confirmation, PPIC emptied the WO again; the old request (K) returns the stored result and creates no confirmation; a new key with the old lifecycle id answers 409 SIGN_OFF_STALE; a new key with the current id confirms again", async () => {
    const unit = unitOf("FFO", 9);
    const body = await bodyOf([{ unit }]);
    expect(body.units[0]!.lifecycle_id).toBeNull();
    const first = await post(body, approveToken);
    const firstData = await parseResult(first);
    const confirmation = (await rowsOf(unit))[0]!;
    const { order } = await seedWo(unit, "FFO", 25);
    // What the WO writer of BR14b does in its own transaction: it ends the confirmation, then PPIC empties the WO.
    await prisma.recommendationSignOff.update({ where: { id: confirmation.id }, data: { ended_at: new Date(), ended_by: "ppic@test.local", end_reason: "EMPTY_ENDED" } });
    await prisma.rMWorkOrder.update({ where: { id: order.id }, data: { quantity: 0, version: { increment: 1 } } });
    expect(await stageNow(unit)).toBe("DRAFT");

    const replay = await post(body, approveToken);
    const oldId = await post({ ...body, idempotency_key: crypto.randomUUID() }, approveToken);
    const current = await post(await bodyOf([{ unit }]), approveToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...firstData, replayed: true });
    expect([oldId.status, await codeOf(oldId)]).toEqual([409, "SIGN_OFF_STALE"]);
    expect(current.status).toBe(200);
    expect((await rowsOf(unit)).map((row) => [row.role, row.end_reason, row.ended_at !== null])).toEqual([["APPROVER", "EMPTY_ENDED", true], ["APPROVER", null, false]]);
  });

  test("P2-R4-F10: a bulk request with one done unit, one WRONG_STAGE, and one LEGACY answers 200 with the cause of each skipped unit and the counts; only the done unit changes; a replay returns the first result", async () => {
    const done = unitOf("FFO", 10);
    const confirmed = unitOf("FP_LOCAL", 10);
    const legacy = unitOf("FP_IMPORT", 10);
    await setRecommendationStage(confirmed, "CONFIRMED_EMPTY");
    await markLegacyUnits([legacy]);
    const confirmedRows = await shapeOf(confirmed);
    const body = await bodyOf([{ unit: done }, { unit: confirmed }, { unit: legacy }]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ confirmed_empty_count: 1, skipped_count: 2, replayed: false });
    expect(data.results.map((row) => [row.unit.key, row.result, row.cause, row.current_stage ?? null])).toEqual([
      ["FFO", "CONFIRMED_EMPTY", null, null],
      ["FP_LOCAL", "SKIPPED", "WRONG_STAGE", "CONFIRMED_EMPTY"],
      ["FP_IMPORT", "SKIPPED", "LEGACY", null],
    ]);
    expect(await stageNow(done)).toBe("CONFIRMED_EMPTY");
    expect(await shapeOf(confirmed)).toEqual(confirmedRows);
    expect(await rowsOf(legacy)).toEqual([]);
    const replay = await post(body, approveToken);
    expect(await parseResult(replay)).toEqual({ ...data, replayed: true });
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("P2-R5-F4: a bulk request where every unit is skipped answers 200 with count 0, changes no unit row, and stores one action request; after a unit of the request changes its stage the same key returns the stored all-skipped result with replayed true", async () => {
    const first = unitOf("FFO", 11);
    const second = unitOf("FP_LOCAL", 11);
    await seedWo(first, "FFO", 10);
    await seedWo(second, "FP_LOCAL", 10);
    const body = await bodyOf([{ unit: first }, { unit: second }]);

    const res = await post(body, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data).toMatchObject({ confirmed_empty_count: 0, skipped_count: 2, replayed: false });
    expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "NOT_EMPTY"], ["SKIPPED", "NOT_EMPTY"]]);
    expect(await rowsOf(first)).toEqual([]);
    expect(await rowsOf(second)).toEqual([]);
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
    expect(await prisma.loggingActivity.count({ where: { email: ACTOR_EMAIL, description: { contains: `FFO 11/${YEAR}` } } })).toBe(0);

    await setRecommendationStage(first, "WAITING_APPROVAL");
    const replay = await post(body, approveToken);

    expect(replay.status).toBe(200);
    expect(await parseResult(replay)).toEqual({ ...data, replayed: true });
    expect(await stageNow(first)).toBe("WAITING_APPROVAL");
    expect(await actionRowsOf(body.idempotency_key)).toHaveLength(1);
  });

  test("S1-F5 (AC16l on a request): a unit that holds a stale empty confirmation E1 and a WO above 0 gets E1 ended with EMPTY_ENDED by the recovery when another unit of the request commits, and is skipped as NOT_EMPTY; a single-unit refusal rolls the recovery back", async () => {
    const empty = unitOf("FFO", 12);
    const stale = unitOf("FP_LOCAL", 12);
    await seedWo(stale, "FP_LOCAL", 25);
    const confirmation = await insertSignOffRow(stale, { role: "APPROVER", fingerprint: "c".repeat(64), is_empty_confirmation: true });
    const single = await bodyOf([{ unit: stale, lifecycleId: confirmation.id }]);
    const refused = await post(single, approveToken);
    expect([refused.status, await codeOf(refused)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
    expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: confirmation.id } })).ended_at).toBeNull();
    const bulk = await bodyOf([{ unit: empty }, { unit: stale, lifecycleId: confirmation.id }]);

    const res = await post(bulk, approveToken);

    expect(res.status).toBe(200);
    const data = await parseResult(res);
    expect(data.results.map((row) => [row.result, row.cause])).toEqual([["CONFIRMED_EMPTY", null], ["SKIPPED", "NOT_EMPTY"]]);
    expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: confirmation.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR_EMAIL });
    expect(await stageNow(stale)).toBe("DRAFT");
  });

  test("D12, D14 held-lock test of the content: a confirm waits on the unit lock; a WO of 10 appears in the unit; the confirm then answers 422 RECOMMENDATION_NOT_EMPTY and writes nothing", async () => {
    const unit = unitOf("FFO", 1);
    const body = await bodyOf([{ unit }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    await seedWo(unit, "FFO", 10);
    await hold.release();

    const res = await waiting;

    expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
    await nothingWritten([unit], body.idempotency_key);
  });

  test("flow.md → Lock order, lock 7: a connection holds a WO row of the unit `FOR UPDATE` and raises it to 10; the confirm waits on the row and, after the commit, reads the WO above 0 and answers 422 RECOMMENDATION_NOT_EMPTY", async () => {
    const unit = unitOf("FFO", 2);
    const { order } = await seedWo(unit, "FFO", 0);
    const body = await bodyOf([{ unit }]);
    // The writer holds no unit lock: only the WO row lock keeps the confirm from reading the old quantity.
    const hold = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${order.id} FOR UPDATE`;
      await tx.$executeRaw`UPDATE rm_work_orders SET quantity = 10 WHERE id = ${order.id}`;
    });
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    await hold.release();

    const res = await waiting;

    expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
    await nothingWritten([unit], body.idempotency_key);
  });

  test("D12, D14 held-lock test of the stage: a confirm waits on the unit lock; another writer confirms the unit first; the confirm then answers 409 RECOMMENDATION_WRONG_STAGE and writes no second row", async () => {
    const unit = unitOf("FFO", 1);
    const body = await bodyOf([{ unit }]);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = post(body, approveToken);
    await waitForLockWaiters(1);
    await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    await hold.release();

    const res = await waiting;

    const error = (await res.json()) as { code?: string; details?: unknown };
    expect([res.status, error.code, error.details]).toEqual([409, "RECOMMENDATION_WRONG_STAGE", { current_stage: "CONFIRMED_EMPTY" }]);
    expect(await rowsOf(unit)).toHaveLength(1);
    expect(await actionRowsOf(body.idempotency_key)).toEqual([]);
  });

  describe("the WO bound of a request of several units (PJ5, PK4, S22, AC54, AC54b)", () => {
    /** Discontinue January holds 1000 WOs, FP_IMPORT January holds 999 General WOs, all of quantity 0: together 1999. */
    async function twoUnitsAt1999() {
      const itemIds = await createBulkItems(1001);
      const disc = discontinueOf(1);
      const general = unitOf("FP_IMPORT", 1);
      await createBulkWorkOrders(itemIds.slice(0, 1000), disc, 0);
      await createBulkWorkOrders(itemIds.slice(0, 999), general, 0);
      return { itemIds, disc, general };
    }

    test("a second connection holds the locks of the two units; the request starts at 1999 WOs and waits; two WOs of quantity 0 commit; the request counts 2001 under its locks and answers 422 RECOMMENDATION_BATCH_TOO_LARGE with no write", async () => {
      const { itemIds, disc, general } = await twoUnitsAt1999();
      const body = await bodyOf([{ unit: disc }, { unit: general }]);
      const hold = await holdLock((tx) => lockUnits(tx, [disc, general], "EXCLUSIVE"));
      const waiting = post(body, approveToken);
      await waitForLockWaiters(1);
      await createBulkWorkOrders([itemIds[1000]!], disc, 0);
      await createBulkWorkOrders([itemIds[999]!], general, 0);
      await hold.release();

      const res = await waiting;

      expect([res.status, await codeOf(res)]).toEqual([422, "RECOMMENDATION_BATCH_TOO_LARGE"]);
      await nothingWritten([disc, general], body.idempotency_key);
    });

    test("at exactly 2000 WOs the request is accepted", async () => {
      const { itemIds, general, disc } = await twoUnitsAt1999();
      await createBulkWorkOrders([itemIds[999]!], general, 0);
      const body = await bodyOf([{ unit: disc }, { unit: general }]);

      const res = await post(body, approveToken);

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toMatchObject({ confirmed_empty_count: 2, skipped_count: 0 });
    });

    test("S11 order of checks: a key whose first request committed while this request waited on the held lock returns the stored first result with replayed true, not 422, although the units now hold above 2000 WOs", async () => {
      const itemIds = await createBulkItems(5);
      const disc = discontinueOf(1);
      const general = unitOf("FP_IMPORT", 1);
      await createBulkWorkOrders(itemIds.slice(0, 2), disc, 0);
      await createBulkWorkOrders(itemIds.slice(0, 2), general, 0);
      const body = await bodyOf([{ unit: disc }, { unit: general }]);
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
      expect(await rowsOf(disc)).toHaveLength(1);
    });

    test("P2-R9-F2, A15: a request of one unit has no WO bound: an empty unit whose 2001 WOs all have quantity 0 confirms; a bound that counts one unit would fail both endpoints", async () => {
      const itemIds = await createBulkItems(2001);
      const disc = discontinueOf(2);
      await createBulkWorkOrders(itemIds, disc, 0);
      const body = await bodyOf([{ unit: disc }]);

      const res = await post(body, approveToken);

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toMatchObject({ confirmed_empty_count: 1, skipped_count: 0 });
      expect(await stageNow(disc)).toBe("CONFIRMED_EMPTY");
    });
  });

  describe("an item in Trash (PX1, SB2, RA6, AC40g, BR14b)", () => {
    test("PX1: a DRAFT Discontinue unit whose only WO above 0 belongs to an item in Trash confirms empty; the content read does not count the WO", async () => {
      const disc = discontinueOf(3);
      const [itemId] = await createBulkItems(1);
      const [workOrderId] = await createBulkWorkOrders([itemId!], disc, 10);
      const before = await post(await bodyOf([{ unit: disc }]), approveToken);
      expect([before.status, await codeOf(before)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
      await trashItem(itemId!);
      expect((await loadUnitContent(prisma, disc)).workOrderIds).not.toContain(workOrderId);
      const body = await bodyOf([{ unit: disc }]);

      const res = await post(body, approveToken);

      expect(res.status).toBe(200);
      expect(await parseResult(res)).toMatchObject({ confirmed_empty_count: 1 });
      expect(await stageNow(disc)).toBe("CONFIRMED_EMPTY");
    });

    test("PX1, RA6, AC40g: a DRAFT Prodev unit whose only WO above 0 belongs to an item in Trash confirms empty; the discard of that WO with its old version answers 404 and the WO stays; the real restoreItem ends the confirmation with EMPTY_ENDED and the unit holds the WO again; the next confirm refuses the unit as not empty and writes no second end row", async () => {
      const rm = await createRmItem("T31R");
      const seeded = await seedProjection("T31 trash", [{ key: "T31TM", bom: [{ component: rm, quantity: 1 }] }]);
      const wo = await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 100, month: 6, year: 2031 });
      const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
      await trashItem(rm.id);
      const body = await bodyOf([{ unit }]);

      const confirmed = await post(body, approveToken);

      expect(confirmed.status).toBe(200);
      expect(await stageNow(unit)).toBe("CONFIRMED_EMPTY");
      const confirmation = (await rowsOf(unit))[0]!;
      await expect(discard(seeded.projection.id, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] }, PRODEV_ACTOR))
        .rejects.toMatchObject({ statusCode: 404 });
      expect(await prisma.rMWorkOrder.findUnique({ where: { id: wo.id } })).not.toBeNull();

      await restoreItem("RM", rm.id, PRODEV_ACTOR);

      // Right after the restore, before any next signed action, the same row reads as ended and the unit holds the WO again.
      expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: confirmation.id } })).toMatchObject({
        end_reason: "EMPTY_ENDED", ended_by: PRODEV_ACTOR, ended_at: expect.any(Date),
      });
      expect((await loadUnitContent(prisma, unit)).workOrderIds).toContain(wo.id);
      expect(await stageNow(unit)).toBe("DRAFT");
      const next = await post(await bodyOf([{ unit }]), approveToken);
      expect([next.status, await codeOf(next)]).toEqual([422, "RECOMMENDATION_NOT_EMPTY"]);
      expect((await rowsOf(unit)).map((row) => [row.role, row.end_reason])).toEqual([["APPROVER", "EMPTY_ENDED"]]);
    });

    test("SB2: a General unit whose only WO above 0 belongs to an item in Trash confirms empty (the confirmation is active); the real restoreItem with no other action between ends the confirmation with EMPTY_ENDED and the unit holds the WO", async () => {
      const unit = unitOf("FFO", 4);
      const { item, order } = await seedWo(unit, "FFO", 10);
      await trashItem(item.id);
      const body = await bodyOf([{ unit }]);

      const confirmed = await post(body, approveToken);

      expect(confirmed.status).toBe(200);
      const confirmation = (await rowsOf(unit))[0]!;
      expect(confirmation.ended_at).toBeNull();
      expect(await stageNow(unit)).toBe("CONFIRMED_EMPTY");

      await restoreItem("RM", item.id, PRODEV_ACTOR);

      expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: confirmation.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: PRODEV_ACTOR });
      expect((await loadUnitContent(prisma, unit)).workOrderIds).toContain(order.id);
      expect(await stageNow(unit)).toBe("DRAFT");
    });
  });
});

describe("before the backfill (N9)", () => {
  test("503 RECOMMENDATION_NOT_RELEASED while approval_released_at is not stored; nothing is written", async () => {
    const unit = unitOf("FFO", 1);
    const body = await bodyOf([{ unit }]);

    const res = await post(body, approveToken);

    expect([res.status, await codeOf(res)]).toEqual([503, "RECOMMENDATION_NOT_RELEASED"]);
    await nothingWritten([unit], body.idempotency_key);
  });
});
