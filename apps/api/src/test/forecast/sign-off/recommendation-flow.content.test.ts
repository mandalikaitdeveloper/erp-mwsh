import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import {
  correctionTuple, fingerprintOf, loadUnitContent, type SignOffUnit,
} from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { assertUnitStage, computeUnitStage, lockUnits, lockUnitsByMode } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { APPROVE_GATE, WRITER_GATE } from "../../../modules/application/forecast/internal/sign-off/recommendation-gate.shared.js";
import { approverSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createCandidateItem, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { LAUNCH, createProdevWorkOrder, createRmItem, seedProjection } from "../../prodev/prodev.seed.js";
import { ACTOR, PERIOD, createItemRm, createSigner, createWorkOrder } from "./sign-off.fixtures.js";
import {
  cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit, openAllocation, periodOf, restoreItem, revisionRequiredUnit, signLegacyUnit, trashItem,
} from "./recommendation-flow.fixtures.js";

// T11 (be-basis): the content read and the gates choose their rules by the flow of the unit (data.md → Fingerprint,
// README BR3, api.md → Changed behavior, flow.md → Lock order). Every Discontinue unit of this file is in 2047 or 2048,
// far from the periods of the other files; a Prodev unit is one Projection of the test.
const YEAR = 2047;
const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const prodevUnit = (projectionId: string): SignOffUnit => ({ scope: "PRODEV", projectionId, month: LAUNCH.month, year: LAUNCH.year });

beforeEach(cleanupRecommendationFlow);
afterAll(cleanupRecommendationFlow);

/**
 * The fingerprint of a legacy unit as the version before the migration wrote it (B1-R1-F7): the SHA-256 hex of
 * `[<tuple>,<tuple>]`, each tuple the JSON text `["wo",<id>,"<item id>","<quantity with two decimals>"]` (four fields, no
 * priority), sorted by that text. It does not use `workOrderTuple` or `fingerprintOf`, so a change of either cannot move
 * the input and the result of a compatibility test together.
 */
const legacyFingerprint = (...orders: Array<[id: number, itemId: string, quantity: number]>): string => {
  const lines = orders.map(([id, itemId, quantity]) => `["wo",${id},"${itemId}","${quantity.toFixed(2)}"]`).sort();
  return createHash("sha256").update(`[${lines.join(",")}]`).digest("hex");
};

const fingerprint = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const setPriority = (workOrderId: number, priority: "PRIORITY" | "NON_PRIORITY") =>
  prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { priority } });

describe("fingerprint by flow (data.md → Fingerprint, BR9)", () => {
  test("Given a new-flow Discontinue unit, then the WO tuple holds priority as the fifth field, so a Priority change changes the fingerprint", async () => {
    const unit = discontinueUnit(1, YEAR);
    const item = await createItemRm("FPD1", "NONE");
    const wo = await createWorkOrder(item.id, 10, { source: "DISCONTINUE", period: periodOf(unit) });

    const before = await fingerprint(unit);
    await setPriority(wo.id, "PRIORITY");
    const after = await fingerprint(unit);

    expect(before).toBe(fingerprintOf([["wo", wo.id, item.id, "10.00", "NON_PRIORITY"]]));
    expect(after).toBe(fingerprintOf([["wo", wo.id, item.id, "10.00", "PRIORITY"]]));
  });

  test("Given a new-flow RM_GROUP unit, then a Priority change changes the fingerprint", async () => {
    const item = await createItemRm("FPG1", "FFO");
    const wo = await createWorkOrder(item.id, 12);

    const before = await fingerprint(FFO);
    await setPriority(wo.id, "PRIORITY");

    expect(before).toBe(fingerprintOf([["wo", wo.id, item.id, "12.00", "NON_PRIORITY"]]));
    expect(await fingerprint(FFO)).toBe(fingerprintOf([["wo", wo.id, item.id, "12.00", "PRIORITY"]]));
  });

  test("Given a legacy unit, then the WO tuple keeps four fields, so a Priority change keeps the fingerprint", async () => {
    const unit = discontinueUnit(2, YEAR);
    const item = await createItemRm("FPL1", "NONE");
    const wo = await createWorkOrder(item.id, 10, { source: "DISCONTINUE", period: periodOf(unit) });
    await markLegacyUnits([unit]);

    const before = await fingerprint(unit);
    await setPriority(wo.id, "PRIORITY");

    expect(before).toBe(legacyFingerprint([wo.id, item.id, 10]));
    expect(await fingerprint(unit)).toBe(before);
  });
});

describe("Trash filter of a new-flow unit (README BR3, PX1)", () => {
  test("Given a new-flow Prodev unit whose only WO above 0 belongs to an item in Trash, then the content holds no WO and no correction; a restore brings both back", async () => {
    const component = await createRmItem("T11TR1");
    const { projection } = await seedProjection("T11Tr1", [{ key: "T11TR1", bom: [{ component, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    await prisma.prodevRecommendationCorrection.create({
      data: { projection_id: projection.id, item_id: component.id, item_type: "RM", quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR },
    });
    const unit = prodevUnit(projection.id);
    const live = await loadUnitContent(prisma, unit);

    await trashItem(component.id);
    const inTrash = await loadUnitContent(prisma, unit);
    await restoreItem(component.id);

    expect(live.workOrderIds).toEqual([wo.id]);
    expect(live.fingerprint).toBe(fingerprintOf([["wo", wo.id, component.id, "100.00", "NON_PRIORITY"], correctionTuple(component.id, 9, "r")]));
    expect(inTrash.workOrderIds).toEqual([]);
    expect(inTrash.fingerprint).toBe(fingerprintOf([]));
    expect(await loadUnitContent(prisma, unit)).toMatchObject({ workOrderIds: [wo.id], fingerprint: live.fingerprint });
  });

  test("Given a new-flow Discontinue unit whose only WO above 0 belongs to an item in Trash, then the content is empty; a restore brings the WO back", async () => {
    const unit = discontinueUnit(3, YEAR);
    const item = await createItemRm("T11TR2", "NONE");
    const wo = await createWorkOrder(item.id, 40, { source: "DISCONTINUE", period: periodOf(unit) });

    await trashItem(item.id);
    const inTrash = await loadUnitContent(prisma, unit);
    await restoreItem(item.id);

    expect(inTrash.workOrderIds).toEqual([]);
    expect(inTrash.fingerprint).toBe(fingerprintOf([]));
    expect((await loadUnitContent(prisma, unit)).workOrderIds).toEqual([wo.id]);
  });
});

describe("legacy content read stays as the base read (PY1, N18)", () => {
  test("Given a legacy Prodev unit at DIRILIS with a WO of an item in Trash and a DRAFT WO of a live item, then its fingerprint and stage equal the base read", async () => {
    const trashed = await createRmItem("T11LG1");
    const live = await createRmItem("T11LG2");
    const { projection } = await seedProjection("T11Lg1", [{ key: "T11LG1", bom: [{ component: trashed, quantity: 1 }, { component: live, quantity: 1 }] }]);
    const woTrashed = await createProdevWorkOrder({ itemId: trashed.id, projectionId: projection.id, quantity: 100, status: "APPROVED" });
    const woLive = await createProdevWorkOrder({ itemId: live.id, projectionId: projection.id, quantity: 50 });
    await trashItem(trashed.id);
    const unit = prodevUnit(projection.id);
    // The base read (four-field tuples, no Trash filter for Prodev) includes the WO of the item in Trash.
    const base = legacyFingerprint([woTrashed.id, trashed.id, 100], [woLive.id, live.id, 50]);
    await signLegacyUnit(unit, base, "DIRILIS");

    const state = await computeUnitStage(prisma, unit);

    expect(state.stage).toBe("DIRILIS");
    expect(state.fingerprint).toBe(base);
    expect(state.workOrderIds).toEqual([woTrashed.id, woLive.id].sort((a, b) => a - b));
  });

  test("Given a legacy Discontinue unit at DIAJUKAN with a WO of an item in Trash and a DRAFT WO of a live item, then its fingerprint and stage equal the base read", async () => {
    const unit = discontinueUnit(4, YEAR);
    const trashed = await createItemRm("T11LG3", "NONE");
    const live = await createItemRm("T11LG4", "NONE");
    const woTrashed = await createWorkOrder(trashed.id, 20, { source: "DISCONTINUE", period: periodOf(unit), status: "APPROVED" });
    const woLive = await createWorkOrder(live.id, 30, { source: "DISCONTINUE", period: periodOf(unit) });
    await trashItem(trashed.id);
    const base = legacyFingerprint([woTrashed.id, trashed.id, 20], [woLive.id, live.id, 30]);
    await signLegacyUnit(unit, base, "DIAJUKAN");

    const state = await computeUnitStage(prisma, unit);

    expect(state.stage).toBe("DIAJUKAN");
    expect(state.fingerprint).toBe(base);
    expect(state.workOrderIds).toEqual([woTrashed.id, woLive.id].sort((a, b) => a - b));
  });

  describe("APPROVER sign on a second legacy Discontinue unit (PZ2)", () => {
    // The approver sign is a write: it needs the release (L1-R2-F1, BR20, N19).
    useApprovalRelease();
    const unit = discontinueUnit(5, YEAR);

    /** A valid MAKER sign-off over a WO of an item in Trash and a WO of a live item, an open allocation, and no APPROVER row. */
    async function legacyUnitForApprover(liveStatus: "APPROVED" | "DRAFT") {
      const supplier = await createSupplier("t11apr", "LOCAL");
      const trashed = await createCandidateItem("T11APT", supplier.id);
      const live = await createCandidateItem("T11APL", supplier.id);
      const woTrashed = await createFlowWorkOrder({ itemId: trashed.id, quantity: 15, ...unit, status: "APPROVED" });
      const woLive = await createFlowWorkOrder({ itemId: live.id, quantity: 25, ...unit, status: liveStatus });
      await openAllocation("t11apr", live.id, supplier.id, woLive.id);
      await trashItem(trashed.id);
      const base = legacyFingerprint([woTrashed.id, trashed.id, 15], [woLive.id, live.id, 25]);
      await signLegacyUnit(unit, base, "DIAJUKAN");
      const signer = await createSigner("ApproverT11");
      return { base, actor: { id: signer.accountId, email: signer.email, perms: [PERMISSIONS.purchase.localCandidateApprove], is_system: false } };
    }

    test("Given every WO of the legacy content APPROVED, then the APPROVER sign works and the unit reads DIRILIS", async () => {
      const { base, actor } = await legacyUnitForApprover("APPROVED");

      await approverSignOff(prisma, unit, base, actor);

      expect((await computeUnitStage(prisma, unit)).stage).toBe("DIRILIS");
    });

    test("Given one WO of the legacy content left DRAFT, then the APPROVER sign answers 422 RECOMMENDATION_NOT_ALL_APPROVED", async () => {
      const { base, actor } = await legacyUnitForApprover("DRAFT");

      await expect(approverSignOff(prisma, unit, base, actor)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_ALL_APPROVED" });
    });
  });
});

describe("gates by flow (api.md → Changed behavior, BR3, BR21)", () => {
  const gate = (unit: SignOffUnit, which: typeof WRITER_GATE) => assertUnitStage(prisma, [unit], which);

  test("Given new-flow units, then WRITER_GATE admits DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY", async () => {
    const draft = discontinueUnit(6, YEAR);
    const revision = discontinueUnit(7, YEAR);
    const empty = discontinueUnit(8, YEAR);
    await createWorkOrder((await createItemRm("T11GD1", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(draft) });
    await revisionRequiredUnit(revision, "t11grv");
    await setRecommendationStage(empty, "CONFIRMED_EMPTY");

    await gate(draft, WRITER_GATE);
    await gate(revision, WRITER_GATE);
    await gate(empty, WRITER_GATE);
  });

  test("Given a new-flow WAITING_APPROVAL unit whose content changed, then WRITER_GATE answers 409 RECOMMENDATION_LOCKED (the fingerprint does not choose the stage, AC8b)", async () => {
    const unit = discontinueUnit(9, YEAR);
    const wo = await createWorkOrder((await createItemRm("T11GW1", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(unit) });
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { quantity: new Prisma.Decimal(7) } });

    await expect(gate(unit, WRITER_GATE)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });
  });

  test("Given a new-flow APPROVED unit, then WRITER_GATE answers 409 RECOMMENDATION_LOCKED", async () => {
    const unit = discontinueUnit(10, YEAR);
    await createWorkOrder((await createItemRm("T11GA1", "NONE")).id, 5, { source: "DISCONTINUE", period: periodOf(unit) });
    await setRecommendationStage(unit, "APPROVED");

    await expect(gate(unit, WRITER_GATE)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });
  });

  test("Given a legacy unit, then WRITER_GATE admits DRAFT only, and DIAJUKAN answers 409 RECOMMENDATION_LOCKED", async () => {
    const draft = discontinueUnit(11, YEAR);
    const submitted = discontinueUnit(12, YEAR);
    const item = await createItemRm("T11GL1", "NONE");
    await createWorkOrder(item.id, 5, { source: "DISCONTINUE", period: periodOf(draft) });
    const wo = await createWorkOrder(item.id, 6, { source: "DISCONTINUE", period: periodOf(submitted) });
    await markLegacyUnits([draft]);
    await signLegacyUnit(submitted, legacyFingerprint([wo.id, item.id, 6]), "DIAJUKAN");

    await gate(draft, WRITER_GATE);
    await expect(gate(submitted, WRITER_GATE)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });
  });

  test("Given a new-flow unit in DRAFT or WAITING_APPROVAL, then APPROVE_GATE answers 409 RECOMMENDATION_FLOW_UNIT", async () => {
    const draft = discontinueUnit(1, YEAR + 1);
    const waiting = discontinueUnit(2, YEAR + 1);
    const item = await createItemRm("T11AP1", "NONE");
    await createWorkOrder(item.id, 5, { source: "DISCONTINUE", period: periodOf(draft) });
    await createWorkOrder(item.id, 6, { source: "DISCONTINUE", period: periodOf(waiting) });
    await setRecommendationStage(waiting, "WAITING_APPROVAL");

    await expect(gate(draft, APPROVE_GATE)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" });
    await expect(gate(waiting, APPROVE_GATE)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" });
  });

  test("Given a legacy unit, then APPROVE_GATE admits DIAJUKAN and answers 422 RECOMMENDATION_NOT_SUBMITTED for DRAFT", async () => {
    const draft = discontinueUnit(3, YEAR + 1);
    const submitted = discontinueUnit(4, YEAR + 1);
    const item = await createItemRm("T11AP2", "NONE");
    await createWorkOrder(item.id, 5, { source: "DISCONTINUE", period: periodOf(draft) });
    const wo = await createWorkOrder(item.id, 6, { source: "DISCONTINUE", period: periodOf(submitted) });
    await markLegacyUnits([draft]);
    await signLegacyUnit(submitted, legacyFingerprint([wo.id, item.id, 6]), "DIAJUKAN");

    await gate(submitted, APPROVE_GATE);
    await expect(gate(draft, APPROVE_GATE)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_SUBMITTED" });
  });
});

describe("lockUnits (flow.md → Lock order, PD2, L153)", () => {
  const LOCK_YEAR = YEAR + 1;
  const first = discontinueUnit(5, LOCK_YEAR);
  const middle = discontinueUnit(6, LOCK_YEAR);
  const last = discontinueUnit(7, LOCK_YEAR);
  const keyOf = (unit: SignOffUnit) => `DISCONTINUE:${unit.year}-${String(unit.month).padStart(2, "0")}`;

  /** Granted and waiting advisory locks of the unit namespace for each key (pg_locks: classid and objid hold the two int4 keys). */
  async function advisoryLocks(units: SignOffUnit[]) {
    const keys = units.map(keyOf);
    const rows = await prisma.$queryRaw<Array<{ key: string; granted: number; waiting: number }>>`
      SELECT k.key,
             COUNT(l.pid) FILTER (WHERE l.granted)::int AS granted,
             COUNT(l.pid) FILTER (WHERE NOT l.granted)::int AS waiting
      FROM unnest(${keys}::text[]) AS k(key)
      LEFT JOIN pg_locks l ON l.locktype = 'advisory' AND l.objsubid = 2
        AND l.classid::bigint = (hashtext('recommendation_unit')::bigint & 4294967295)
        AND l.objid::bigint = (hashtext(k.key)::bigint & 4294967295)
      GROUP BY k.key ORDER BY k.key`;
    return rows;
  }

  test("Given one unit and three units, then lockUnits runs one statement for each set", async () => {
    let one = 0;
    let three = 0;
    await prisma.$transaction((tx) => lockUnits(countingTx(tx, () => { one += 1; }), [first], "SHARED"));
    await prisma.$transaction((tx) => lockUnits(countingTx(tx, () => { three += 1; }), [last, first, middle, first], "EXCLUSIVE"));

    expect(one).toBe(1);
    expect(three).toBe(1);
  });

  test("Given a holder of the middle key, then a lock of three keys in any order holds the first key, waits on the middle key, and never takes the last key", async () => {
    const hold = await holdLock((tx) => lockUnits(tx, [middle], "EXCLUSIVE"));
    const waiting = prisma.$transaction((tx) => lockUnits(tx, [last, middle, first], "EXCLUSIVE"), { timeout: 30_000, maxWait: 10_000 });
    let locks: Awaited<ReturnType<typeof advisoryLocks>>;
    try {
      await waitForLockWaiters(1);
      locks = await advisoryLocks([first, middle, last]);
    } finally {
      // A timeout of the waiter wait or a failed inspection must not leave the holder open until its own timeout (B1-R1-F8).
      await hold.release();
      await waiting;
    }

    expect(locks).toEqual([
      { key: keyOf(first), granted: 1, waiting: 0 },
      { key: keyOf(middle), granted: 1, waiting: 1 },
      { key: keyOf(last), granted: 0, waiting: 0 },
    ]);
  });

  test("B3-R2-F3: Given a mode per unit, then lockUnitsByMode takes every key in one statement with the mode asked", async () => {
    let calls = 0;
    const exclusiveFor = new Set([keyOf(first), keyOf(last)]);

    const held = await prisma.$transaction(async (tx) => {
      await lockUnitsByMode(countingTx(tx, () => { calls += 1; }), [last, middle, first], (unit) => (exclusiveFor.has(keyOf(unit)) ? "EXCLUSIVE" : "SHARED"));
      return tx.$queryRaw<Array<{ key: string; mode: string }>>`
        SELECT k.key, l.mode FROM unnest(${[first, middle, last].map(keyOf)}::text[]) AS k(key)
        JOIN pg_locks l ON l.locktype = 'advisory' AND l.pid = pg_backend_pid() AND l.objsubid = 2
          AND l.classid::bigint = (hashtext('recommendation_unit')::bigint & 4294967295)
          AND l.objid::bigint = (hashtext(k.key)::bigint & 4294967295)
        ORDER BY k.key`;
    });

    expect(calls).toBe(1);
    expect(held).toEqual([
      { key: keyOf(first), mode: "ExclusiveLock" },
      { key: keyOf(middle), mode: "ShareLock" },
      { key: keyOf(last), mode: "ExclusiveLock" },
    ]);
  });

  test("B3-R2-F3: Given a SHARED holder of the middle key, then a mixed lock on all three keys waits for it only on the EXCLUSIVE ask of that key", async () => {
    const hold = await holdLock((tx) => lockUnits(tx, [middle], "SHARED"));
    let exclusiveAsk: Promise<void> | undefined;
    // Both holders are released in `finally`, also when the SHARED ask fails (B1-R3-F4).
    try {
      await prisma.$transaction((tx) => lockUnitsByMode(tx, [first, middle, last], (unit) => (unit === middle ? "SHARED" : "EXCLUSIVE")), { timeout: 30_000, maxWait: 10_000 });
      exclusiveAsk = prisma.$transaction((tx) => lockUnitsByMode(tx, [first, middle, last], () => "EXCLUSIVE"), { timeout: 30_000, maxWait: 10_000 });
      await waitForLockWaiters(1);
    } finally {
      await hold.release();
      await exclusiveAsk;
    }
  });

  // B1-R3-F3, B2-R3-F2, B3-R3-F3: two unit objects with one key ask different modes. The held lock must be exclusive in both orders,
  // so an implementation that keeps the first or the last ask fails one of the two cases.
  for (const [name, askedFirst, askedSecond] of [["SHARED then EXCLUSIVE", "SHARED", "EXCLUSIVE"], ["EXCLUSIVE then SHARED", "EXCLUSIVE", "SHARED"]] as const) {
    test(`B3-R3-F3: Given two unit objects of one key that ask ${name}, then PostgreSQL holds an ExclusiveLock for the key`, async () => {
      const twin = discontinueUnit(6, LOCK_YEAR);
      expect(twin).not.toBe(middle);
      expect(keyOf(twin)).toBe(keyOf(middle));

      const held = await prisma.$transaction(async (tx) => {
        await lockUnitsByMode(tx, [middle, twin], (unit) => (unit === middle ? askedFirst : askedSecond));
        return tx.$queryRaw<Array<{ mode: string }>>`
          SELECT l.mode FROM pg_locks l
          WHERE l.locktype = 'advisory' AND l.pid = pg_backend_pid() AND l.objsubid = 2
            AND l.classid::bigint = (hashtext('recommendation_unit')::bigint & 4294967295)
            AND l.objid::bigint = (hashtext(${keyOf(middle)})::bigint & 4294967295)`;
      });

      expect(held).toEqual([{ mode: "ExclusiveLock" }]);
    });
  }

  test("Given two overlapping key sets in reverse order, then both lock in one order and finish without a deadlock", async () => {
    const a = prisma.$transaction(async (tx) => { await lockUnits(tx, [first, middle, last], "EXCLUSIVE"); await Bun.sleep(50); });
    const b = prisma.$transaction(async (tx) => { await lockUnits(tx, [last, middle, first], "EXCLUSIVE"); await Bun.sleep(50); });

    await Promise.all([a, b]);
  });
});
