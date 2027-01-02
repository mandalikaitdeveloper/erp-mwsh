import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ValidationError } from "../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../lib/locks.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { computeRecommendationState, lockUnits, unitKeyOf } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import {
  actionRequestKey, recommendationActionRequests, runRecommendationAction, type ActionRequestKey, type RecommendationActionOutcome,
} from "../../../modules/application/forecast/internal/sign-off/recommendation-action-request.shared.js";
import { holdLock, waitForLockWaiters, waitUntil } from "../../fixtures/race.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { createItemRm, createWorkOrder } from "./sign-off.fixtures.js";
import { FLOW_FIXTURE_EMAIL, cleanupRecommendationFlow, discontinueUnit, periodOf } from "./recommendation-flow.fixtures.js";

// T12 (be-basis, BR12, S11, D12, T07): the check order of a signed action (flow.md → Replay and idempotency, checks 1–4)
// and the lock order of its first locks (flow.md → Lock order, 1 and 2). Every unit is a Discontinue unit of 2052; the
// actors are fixed ids of this file, so the cleanup removes only its own key rows.
const YEAR = 2052;
const ACTOR_A = { id: "t12-actor-a", email: "t12.actor.a@wosg.test" };
const ACTOR_B = { id: "t12-actor-b", email: "t12.actor.b@wosg.test" };
type Result = { unit: string; marker: string };
const parse = (stored: unknown): Result => stored as Result;

async function cleanup() {
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { contains: ":t12-actor-" } } });
  await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);

const keyFor = (actor: { id: string }, idempotencyKey: string, units: SignOffUnit[], extra: Record<string, string> = {}): ActionRequestKey =>
  actionRequestKey({ action: "submit", actorId: actor.id, idempotencyKey, canonicalRequest: { units: units.map(unitKeyOf).sort(), ...extra } });

/** The write of the action: a MAKER row of the unit, so a rolled-back request leaves no row (signer `@wosg.test`). */
const writeMarker = async (tx: Prisma.TransactionClient, unit: SignOffUnit, marker: string) => {
  await tx.recommendationSignOff.create({
    data: {
      scope: unit.scope, month: unit.month, year: unit.year, planning_group: null, prodev_projection_id: null, role: "MAKER",
      fingerprint: marker.padEnd(64, "0").slice(0, 64), signer_account_id: "t12", signer_email: FLOW_FIXTURE_EMAIL, signer_name: "T12",
    },
  });
  return { unit: unitKeyOf(unit), marker };
};
const markerRows = (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({ where: { scope: unit.scope, month: unit.month, year: unit.year, role: "MAKER" } });
const keyRows = (key: ActionRequestKey) => prisma.recommendationActionRequest.findMany({ where: { idempotency_scope: key.scope, idempotency_key: key.key } });

/** A gate that a test opens later. */
const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { open, opened };
};

const action = (key: ActionRequestKey, units: SignOffUnit[], run: (tx: Prisma.TransactionClient) => Promise<Result>, actor = ACTOR_A, supplierCategory = false) =>
  runRecommendationAction(prisma, { request: key, lock: { units, supplierCategory, actorEmail: actor.email }, parse, run: (tx) => run(tx) });

describe("check order (flow.md → Replay and idempotency)", () => {
  test("Given a stored key with the same hash, then the first result returns with replayed true, and nothing runs (check 1)", async () => {
    const unit = discontinueUnit(1, YEAR);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    let runs = 0;
    const run = (tx: Prisma.TransactionClient) => { runs += 1; return writeMarker(tx, unit, `m${runs}`); };

    const first = await action(key, [unit], run);
    const second = await action(key, [unit], run);

    expect(first).toEqual({ result: { unit: unitKeyOf(unit), marker: "m1" }, replayed: false });
    expect(second).toEqual({ result: { unit: unitKeyOf(unit), marker: "m1" }, replayed: true });
    expect(runs).toBe(1);
    expect(await keyRows(key)).toHaveLength(1);
    expect(await markerRows(unit)).toHaveLength(1);
  });

  test("Given a stored key with another hash, then 409 IDEMPOTENCY_CONFLICT, and nothing runs (check 2)", async () => {
    const unit = discontinueUnit(2, YEAR);
    const idempotencyKey = randomUUID();
    await action(keyFor(ACTOR_A, idempotencyKey, [unit]), [unit], (tx) => writeMarker(tx, unit, "first"));
    let runs = 0;

    await expect(action(keyFor(ACTOR_A, idempotencyKey, [unit], { reason: "other" }), [unit], async (tx) => { runs += 1; return writeMarker(tx, unit, "second"); }))
      .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    expect(runs).toBe(0);
  });

  test("Given an upper-case key, then the helper lower-cases it once, and the lookup, the stored row, and a lower-case resend use one form (L469)", async () => {
    const unit = discontinueUnit(3, YEAR);
    // A fixed key with capitals. The uuid column accepts both cases, so the helper value is asserted before any database access (B2-R1-F4).
    const upperKey = "8B3C1D2E-0F6A-4B7C-9D8E-1A2B3C4D5E6F";
    const lowerKey = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
    const upperRequest = keyFor(ACTOR_A, upperKey, [unit]);
    expect(upperRequest.key).toBe(lowerKey);
    expect(keyFor(ACTOR_A, lowerKey, [unit]).key).toBe(lowerKey);

    await action(upperRequest, [unit], (tx) => writeMarker(tx, unit, "upper"));
    const again = await action(keyFor(ACTOR_A, lowerKey, [unit]), [unit], (tx) => writeMarker(tx, unit, "lower"));

    expect(again).toMatchObject({ replayed: true, result: { marker: "upper" } });
    expect((await keyRows(upperRequest)).map((row) => row.idempotency_key)).toEqual([lowerKey]);
  });

  test("Given a run that fails, then no key row is stored and its writes roll back; the same key runs again", async () => {
    const unit = discontinueUnit(4, YEAR);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);

    await expect(action(key, [unit], async (tx) => { await writeMarker(tx, unit, "fail"); throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await keyRows(key)).toHaveLength(0);
    expect(await markerRows(unit)).toHaveLength(0);

    expect(await action(key, [unit], (tx) => writeMarker(tx, unit, "retry"))).toMatchObject({ replayed: false, result: { marker: "retry" } });
  });

  test("Given the same key from another actor, then no stored replay: the request runs on its own scope", async () => {
    const unitA = discontinueUnit(5, YEAR);
    const unitB = discontinueUnit(6, YEAR);
    const idempotencyKey = randomUUID();
    const keyA = keyFor(ACTOR_A, idempotencyKey, [unitA]);
    const keyB = keyFor(ACTOR_B, idempotencyKey, [unitA]);

    const first = await action(keyA, [unitA], (tx) => writeMarker(tx, unitA, "actor-a"));
    const second = await action(keyB, [unitA], (tx) => writeMarker(tx, unitB, "actor-b"), ACTOR_B);

    expect(keyA.scope).toBe("recommendation:submit:t12-actor-a");
    expect(first.replayed).toBe(false);
    expect(second).toMatchObject({ replayed: false, result: { marker: "actor-b" } });
    expect(await keyRows(keyA)).toHaveLength(1);
    expect(await keyRows(keyB)).toHaveLength(1);
  });
});

describe("key again under the locks (check 4) and the P2002 read-back (L393)", () => {
  test("Given a first request that holds the unit lock, then a second request with the same key waits, then replays without a run or an insert", async () => {
    const unit = discontinueUnit(7, YEAR);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    const insertSpy = spyOn(recommendationActionRequests, "insert");
    const release = gate();
    let firstRunning = false;
    let secondRuns = 0;
    try {
      const first = action(key, [unit], async (tx) => { firstRunning = true; await release.opened; return writeMarker(tx, unit, "held"); });
      await waitUntil(async () => firstRunning, "first request under the lock");
      const second = action(key, [unit], async (tx) => { secondRuns += 1; return writeMarker(tx, unit, "second"); });
      await waitForLockWaiters(1);
      release.open();

      expect(await first).toMatchObject({ replayed: false, result: { marker: "held" } });
      expect(await second).toMatchObject({ replayed: true, result: { marker: "held" } });
      expect(secondRuns).toBe(0);
      expect(insertSpy).toHaveBeenCalledTimes(1);
      expect(await keyRows(key)).toHaveLength(1);
    } finally {
      insertSpy.mockRestore();
    }
  });

  test("Given three parallel first requests with one key for one unit, then one runs and the other two replay its result", async () => {
    const unit = discontinueUnit(8, YEAR);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    let runs = 0;
    const run = async (tx: Prisma.TransactionClient) => { runs += 1; return writeMarker(tx, unit, `p${runs}`); };

    const outcomes = await Promise.all([action(key, [unit], run), action(key, [unit], run), action(key, [unit], run)]);

    expect(runs).toBe(1);
    expect(outcomes.filter((outcome) => !outcome.replayed)).toHaveLength(1);
    expect(new Set(outcomes.map((outcome) => outcome.result.marker))).toEqual(new Set(["p1"]));
    expect(await keyRows(key)).toHaveLength(1);
    expect(await markerRows(unit)).toHaveLength(1);
  });

  test("PV3: Given one actor sends one key for two different units at once, then the loser gets P2002, rolls back, reads the winner row, and answers 409 IDEMPOTENCY_CONFLICT", async () => {
    const unitA = discontinueUnit(9, YEAR);
    const unitB = discontinueUnit(10, YEAR);
    const idempotencyKey = randomUUID();
    const keyA = keyFor(ACTOR_A, idempotencyKey, [unitA]);
    const keyB = keyFor(ACTOR_A, idempotencyKey, [unitB]);
    const findSpy = spyOn(recommendationActionRequests, "find");
    const insertSpy = spyOn(recommendationActionRequests, "insert");
    const release = gate();
    let arrived = 0;
    try {
      // Both runs start only after their second lookup (check 4) missed; the gate holds both, then both go to the insert.
      const hold = (unit: SignOffUnit, marker: string) => async (tx: Prisma.TransactionClient) => {
        arrived += 1;
        await release.opened;
        return writeMarker(tx, unit, marker);
      };
      const a = action(keyA, [unitA], hold(unitA, "unit-a")).then((value) => ({ ok: value }), (error: unknown) => ({ error }));
      const b = action(keyB, [unitB], hold(unitB, "unit-b")).then((value) => ({ ok: value }), (error: unknown) => ({ error }));
      await waitUntil(async () => arrived === 2, "both requests after check 4");
      const lookupsBeforeInsert = findSpy.mock.calls.length;
      release.open();
      const outcomes = [await a, await b];

      const winner = outcomes.find((outcome) => "ok" in outcome) as { ok: { result: Result; replayed: boolean } };
      const loser = outcomes.find((outcome) => "error" in outcome) as { error: { statusCode: number; code: string } };
      const winnerUnit = winner.ok.result.marker === "unit-a" ? unitA : unitB;
      const loserUnit = winnerUnit === unitA ? unitB : unitA;
      const rows = await keyRows(keyA);

      expect(lookupsBeforeInsert).toBe(4);
      expect(insertSpy).toHaveBeenCalledTimes(2);
      expect(winner.ok.replayed).toBe(false);
      expect(loser.error).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.result).toEqual(winner.ok.result);
      expect(rows[0]!.request_hash).toBe((winnerUnit === unitA ? keyA : keyB).requestHash);
      expect(await markerRows(winnerUnit)).toHaveLength(1);
      expect(await markerRows(loserUnit)).toHaveLength(0);
    } finally {
      findSpy.mockRestore();
      insertSpy.mockRestore();
    }
  });

  test("Given two requests with one key and one hash that lock no common unit, then the loser of the insert reads the winner row back and replays it", async () => {
    const unitA = discontinueUnit(11, YEAR);
    const unitB = discontinueUnit(12, YEAR);
    const key = keyFor(ACTOR_A, randomUUID(), [unitA]);
    const release = gate();
    let arrived = 0;
    const hold = (unit: SignOffUnit) => async (tx: Prisma.TransactionClient) => {
      arrived += 1;
      await release.opened;
      return writeMarker(tx, unit, "same");
    };

    const a = action(key, [unitA], hold(unitA));
    const b = action(key, [unitB], hold(unitB));
    await waitUntil(async () => arrived === 2, "both requests after check 4");
    release.open();
    const outcomes = await Promise.all([a, b]);

    const winner = outcomes.find((outcome) => !outcome.replayed) as RecommendationActionOutcome<Result>;
    const replay = outcomes.find((outcome) => outcome.replayed) as RecommendationActionOutcome<Result>;
    const rows = await keyRows(key);

    expect(outcomes.map((outcome) => outcome.replayed).sort()).toEqual([false, true]);
    // The two runs return different `unit` values: the replay must equal the winner result and the stored JSON (B2-R1-F5).
    expect(replay.result).toEqual(winner.result);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.result).toEqual(winner.result);
    expect((await markerRows(unitA)).length + (await markerRows(unitB)).length).toBe(1);
  });
});

describe("lock order of a signed action (flow.md → Lock order, 1 and 2)", () => {
  const LOCK_YEAR = YEAR + 1;
  const first = discontinueUnit(1, LOCK_YEAR);
  const middle = discontinueUnit(2, LOCK_YEAR);
  const last = discontinueUnit(3, LOCK_YEAR);

  /** Granted and waiting advisory locks of the unit namespace for each unit (pg_locks, L153). */
  async function unitLocks(units: SignOffUnit[]) {
    const keys = units.map(unitKeyOf);
    return prisma.$queryRaw<Array<{ key: string; granted: number; waiting: number }>>`
      SELECT k.key,
             COUNT(l.pid) FILTER (WHERE l.granted)::int AS granted,
             COUNT(l.pid) FILTER (WHERE NOT l.granted)::int AS waiting
      FROM unnest(${keys}::text[]) AS k(key)
      LEFT JOIN (pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid AND a.datname = current_database())
        ON l.locktype = 'advisory' AND l.objsubid = 2
        AND l.classid::bigint = (hashtext('recommendation_unit')::bigint & 4294967295)
        AND l.objid::bigint = (hashtext(k.key)::bigint & 4294967295)
      GROUP BY k.key ORDER BY k.key`;
  }

  test("Given a holder of SUPPLIER_CATEGORY, then an action with the supplier lock waits before it takes any unit lock", async () => {
    const hold = await holdLock((tx) => takeDomainLock(tx, SUPPLIER_CATEGORY));
    let runs = 0;
    const pending = action(keyFor(ACTOR_A, randomUUID(), [first, middle]), [middle, first], async (tx) => { runs += 1; return writeMarker(tx, first, "domain"); }, ACTOR_A, true);
    await waitForLockWaiters(1);

    const locks = await unitLocks([first, middle]);
    await hold.release();
    await pending;

    expect(locks.every((row) => row.granted === 0 && row.waiting === 0)).toBe(true);
    expect(runs).toBe(1);
  });

  test("Given a holder of the middle unit key, then an action over three units holds the first key, waits on the middle key, and never takes the last key", async () => {
    const hold = await holdLock((tx) => lockUnits(tx, [middle], "EXCLUSIVE"));
    const pending = action(keyFor(ACTOR_A, randomUUID(), [first, middle, last]), [last, first, middle], (tx) => writeMarker(tx, first, "order"));
    await waitForLockWaiters(1);

    const locks = await unitLocks([first, middle, last]);
    await hold.release();
    await pending;

    expect(locks).toEqual([
      { key: unitKeyOf(first), granted: 1, waiting: 0 },
      { key: unitKeyOf(middle), granted: 1, waiting: 1 },
      { key: unitKeyOf(last), granted: 0, waiting: 0 },
    ]);
  });
});

describe("EMPTY_ENDED recovery under the locks (S1-F5, AC16l)", () => {
  test("Given a stale empty confirmation E1, then the action ends E1 after the locks and before its run; the unit reads DRAFT with lifecycle id E1", async () => {
    const unit = discontinueUnit(4, YEAR + 1);
    const { approver: e1 } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    await createWorkOrder((await createItemRm("T12REC", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(unit) });
    const seen: Array<{ stage: string | null; lifecycleId: string | null; latestEnd: string | null }> = [];
    let ended: string[] = [];

    await runRecommendationAction(prisma, {
      request: keyFor(ACTOR_A, randomUUID(), [unit]),
      lock: { units: [unit], supplierCategory: false, actorEmail: ACTOR_A.email },
      parse,
      run: async (tx, context) => {
        ended = context.endedEmptyConfirmationIds;
        const state = await computeRecommendationState(tx, unit);
        seen.push({ stage: state.approvalStage, lifecycleId: state.lifecycleId, latestEnd: state.latest?.end_reason ?? null });
        return { unit: unitKeyOf(unit), marker: "recovered" };
      },
    });

    expect(ended).toEqual([e1!.id]);
    expect(seen).toEqual([{ stage: "DRAFT", lifecycleId: e1!.id, latestEnd: "EMPTY_ENDED" }]);
    expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: e1!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR_A.email });
  });

  test("B2-R1-F1: Given a stale empty confirmation and a WO bound that fails, then 422 and no EMPTY_ENDED row is written (check 4 before the recovery)", async () => {
    const unit = discontinueUnit(6, YEAR + 1);
    const { approver: e1 } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    await createWorkOrder((await createItemRm("T12BD", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(unit) });
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    let runs = 0;
    let boundCalls = 0;

    await expect(runRecommendationAction(prisma, {
      request: key,
      lock: { units: [unit], supplierCategory: false, actorEmail: ACTOR_A.email },
      parse,
      // The bound of a request of several units (flow.md check 4); the stand-in refuses with the code of AC54b.
      assertBound: async (tx) => {
        boundCalls += 1;
        // B2-R2-F2: read through the transaction. A recovery that ran before the bound would have ended the row here, and a
        // later rollback would hide it from the checks after the call.
        const row = await tx.recommendationSignOff.findUniqueOrThrow({ where: { id: e1!.id } });
        if (row.ended_at !== null) throw new Error("the EMPTY_ENDED recovery ran before the bound");
        throw new ValidationError("Terlalu banyak Work Order", undefined, 422, "RECOMMENDATION_BATCH_TOO_LARGE");
      },
      run: async () => { runs += 1; return { unit: unitKeyOf(unit), marker: "never" }; },
    })).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_BATCH_TOO_LARGE" });

    expect(boundCalls).toBe(1);
    expect(runs).toBe(0);
    expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: e1!.id } })).ended_at).toBeNull();
    expect(await prisma.recommendationSignOff.count({ where: { scope: unit.scope, month: unit.month, year: unit.year, end_reason: "EMPTY_ENDED" } })).toBe(0);
    expect(await keyRows(key)).toHaveLength(0);
  });

  test("B2-R1-F1: Given a stored key, then the replay answers before the bound runs (check 1 before check 4)", async () => {
    const unit = discontinueUnit(7, YEAR + 1);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    await action(key, [unit], async () => ({ unit: unitKeyOf(unit), marker: "stored" }));
    let boundCalls = 0;

    const again = await runRecommendationAction(prisma, {
      request: key,
      lock: { units: [unit], supplierCategory: false, actorEmail: ACTOR_A.email },
      parse,
      assertBound: async () => { boundCalls += 1; throw new ValidationError("Terlalu banyak Work Order", undefined, 422, "RECOMMENDATION_BATCH_TOO_LARGE"); },
      run: async () => ({ unit: unitKeyOf(unit), marker: "again" }),
    });

    expect(again).toMatchObject({ replayed: true, result: { marker: "stored" } });
    expect(boundCalls).toBe(0);
  });

  test("Given a replay of a stored key, then the recovery does not run (a replay writes nothing)", async () => {
    const unit = discontinueUnit(5, YEAR + 1);
    const key = keyFor(ACTOR_A, randomUUID(), [unit]);
    await action(key, [unit], async () => ({ unit: unitKeyOf(unit), marker: "stored" }));
    const { approver: e1 } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    await createWorkOrder((await createItemRm("T12RP", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(unit) });

    expect(await action(key, [unit], async () => ({ unit: unitKeyOf(unit), marker: "again" }))).toMatchObject({ replayed: true });
    expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: e1!.id } })).ended_at).toBeNull();
  });
});
