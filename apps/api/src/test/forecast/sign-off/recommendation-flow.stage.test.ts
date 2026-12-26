import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import {
  computeRecommendationState, computeRecommendationStates, endStaleEmptyConfirmations, unitKeyOf,
} from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { assertApprovalReleased } from "../../../modules/application/forecast/internal/sign-off/recommendation-gate.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { createItemRm, createWorkOrder } from "./sign-off.fixtures.js";
import {
  FLOW_FIXTURE_EMAIL, cleanupRecommendationFlow, discontinueUnit, insertSignOffRow, periodOf, revisionRequiredUnit, signLegacyUnit,
} from "./recommendation-flow.fixtures.js";

// T11 (be-basis): the stage of a new-flow unit (flow.md → Stage computation), its lifecycle id by `seq`, the EMPTY_ENDED
// recovery (S1-F5, AC16l), and the 503 guard (BR20, A20). Every unit is a Discontinue unit of 2049, or of 2060 to 2064
// for the statement count, far from the periods of the other files.
const YEAR = 2049;
const RECOVERY_ACTOR = "recovery.actor@wosg.test";
// Explicit `seq` values far above what the sequence gives in a test database (AC16k).
const SEQ_LOW = 9_000_000_000_000_001n;
const SEQ_HIGH = 9_000_000_000_000_002n;

beforeEach(cleanupRecommendationFlow);
afterAll(cleanupRecommendationFlow);

const stateOf = (unit: SignOffUnit) => computeRecommendationState(prisma, unit);
const addWorkOrder = async (unit: SignOffUnit & { scope: "DISCONTINUE" }, suffix: string, quantity: number) =>
  createWorkOrder((await createItemRm(suffix, "NONE")).id, quantity, { source: "DISCONTINUE", period: periodOf(unit) });

describe("stage table of the new flow (flow.md → Stage computation)", () => {
  test("Given a unit with no sign-off row, then the flow is RECOMMENDATION, the stage DRAFT, and the lifecycle id null", async () => {
    const unit = discontinueUnit(1, YEAR);
    await addWorkOrder(unit, "T11S1", 5);

    expect(await stateOf(unit)).toMatchObject({ flow: "RECOMMENDATION", approvalStage: "DRAFT", lifecycleId: null, hasPositiveWorkOrder: true });
  });

  test("Given WAITING_APPROVAL, APPROVED, and CONFIRMED_EMPTY units, then each lifecycle id is the active row that names the state", async () => {
    const waiting = discontinueUnit(2, YEAR);
    const approved = discontinueUnit(3, YEAR);
    const empty = discontinueUnit(4, YEAR);
    await addWorkOrder(waiting, "T11S2", 5);
    await addWorkOrder(approved, "T11S3", 5);
    await addWorkOrder(empty, "T11S4", 0);
    const w = await setRecommendationStage(waiting, "WAITING_APPROVAL");
    const a = await setRecommendationStage(approved, "APPROVED");
    const e = await setRecommendationStage(empty, "CONFIRMED_EMPTY");

    expect(await stateOf(waiting)).toMatchObject({ approvalStage: "WAITING_APPROVAL", lifecycleId: w.maker!.id });
    expect(await stateOf(approved)).toMatchObject({ approvalStage: "APPROVED", lifecycleId: a.approver!.id });
    expect(await stateOf(empty)).toMatchObject({ approvalStage: "CONFIRMED_EMPTY", lifecycleId: e.approver!.id, hasPositiveWorkOrder: false });
  });

  test("Given a revised unit, then the stage is REVISION_REQUIRED and the lifecycle id is the APPROVER row, the greater seq", async () => {
    const unit = discontinueUnit(5, YEAR);
    const revised = await revisionRequiredUnit(unit, "t11srv");

    expect(await stateOf(unit)).toMatchObject({ approvalStage: "REVISION_REQUIRED", lifecycleId: revised.approver!.id });
  });

  test("Given a legacy unit, then the flow is LEGACY, the new stage is null, and the old stage answers", async () => {
    const unit = discontinueUnit(6, YEAR);
    await addWorkOrder(unit, "T11S6", 5);
    await markLegacyUnits([unit]);
    await signLegacyUnit(unit, (await stateOf(unit)).fingerprint, "DIAJUKAN");

    expect(await stateOf(unit)).toMatchObject({ flow: "LEGACY", approvalStage: null, stage: "DIAJUKAN" });
  });

  test("AC8b (stage part): Given a WAITING_APPROVAL unit whose content changed, then it stays WAITING_APPROVAL and the fingerprint differs from the MAKER row", async () => {
    const unit = discontinueUnit(7, YEAR);
    const wo = await addWorkOrder(unit, "T11S7", 5);
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { quantity: new Prisma.Decimal(8) } });

    const state = await stateOf(unit);

    expect(state.approvalStage).toBe("WAITING_APPROVAL");
    expect(state.fingerprint).not.toBe(maker!.fingerprint);
  });
});

describe("lifecycle id by seq (AC16k, computation part)", () => {
  /** A MAKER and an APPROVER row with one signed_at and one ended_at, both REVISED, with the given seq values. */
  async function revisedPair(unit: SignOffUnit, makerSeq: bigint, approverSeq: bigint) {
    const at = new Date("2049-01-15T08:00:00.000Z");
    const ended = { signed_at: at, ended_at: at, ended_by: FLOW_FIXTURE_EMAIL, end_reason: "REVISED" as const, fingerprint: "f".repeat(64) };
    const maker = await insertSignOffRow(unit, { ...ended, role: "MAKER", seq: makerSeq });
    const approver = await insertSignOffRow(unit, { ...ended, role: "APPROVER", seq: approverSeq, maker_sign_off_id: maker.id });
    return { maker, approver };
  }

  test("Given a MAKER and an APPROVER row with equal signed_at, then the row with the greater seq is the latest row and the lifecycle id", async () => {
    const approverLater = discontinueUnit(8, YEAR);
    const makerLater = discontinueUnit(9, YEAR);
    const first = await revisedPair(approverLater, SEQ_LOW, SEQ_HIGH);
    const second = await revisedPair(makerLater, SEQ_HIGH + 10n, SEQ_LOW + 10n);

    expect(await stateOf(approverLater)).toMatchObject({ approvalStage: "REVISION_REQUIRED", lifecycleId: first.approver.id });
    expect(await stateOf(makerLater)).toMatchObject({ approvalStage: "REVISION_REQUIRED", lifecycleId: second.maker.id });
  });

  test("Given an APPROVED unit whose MAKER and APPROVER rows have equal signed_at, then the lifecycle id is the APPROVER row", async () => {
    const unit = discontinueUnit(10, YEAR);
    await addWorkOrder(unit, "T11S10", 5);
    const at = new Date("2049-02-01T00:00:00.000Z");
    const { approver } = await setRecommendationStage(unit, "APPROVED", { makerRow: { signedAt: at }, approverRow: { signedAt: at } });

    expect(await stateOf(unit)).toMatchObject({ approvalStage: "APPROVED", lifecycleId: approver!.id });
  });
});

describe("EMPTY_ENDED recovery (S1-F5, AC16l, AC20c)", () => {
  test("AC16l: Given a stale empty confirmation E1, then the unit reads DRAFT with lifecycle id E1, and after the recovery ends E1 the id is still E1", async () => {
    const unit = discontinueUnit(11, YEAR);
    const valid = discontinueUnit(12, YEAR);
    const { approver: e1 } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    const { approver: kept } = await setRecommendationStage(valid, "CONFIRMED_EMPTY");
    await addWorkOrder(unit, "T11R1", 5);

    const before = await stateOf(unit);
    const ended = await endStaleEmptyConfirmations(prisma, [unit, valid], RECOVERY_ACTOR);
    const after = await stateOf(unit);
    const row = await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: e1!.id } });

    expect(before).toMatchObject({ approvalStage: "DRAFT", lifecycleId: e1!.id });
    expect(ended).toEqual([e1!.id]);
    expect(row).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: RECOVERY_ACTOR });
    expect(row.ended_at).not.toBeNull();
    expect(after).toMatchObject({ approvalStage: "DRAFT", lifecycleId: e1!.id });
    expect(await stateOf(valid)).toMatchObject({ approvalStage: "CONFIRMED_EMPTY", lifecycleId: kept!.id });
  });

  test("AC20c: Given a unit rejected, emptied, confirmed empty, and refilled, then it reads DRAFT before and after the recovery, never REVISION_REQUIRED", async () => {
    const unit = discontinueUnit(1, YEAR + 1);
    await insertSignOffRow(unit, {
      role: "MAKER", fingerprint: "r".repeat(64), ended_at: new Date(), ended_by: FLOW_FIXTURE_EMAIL, end_reason: "REJECTED", end_note: "Kurang lengkap",
    });
    const rejected = await stateOf(unit);
    const { approver: confirmation } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
    const confirmed = await stateOf(unit);
    await addWorkOrder(unit, "T11R2", 5);
    const refilled = await stateOf(unit);
    await endStaleEmptyConfirmations(prisma, [unit], RECOVERY_ACTOR);

    expect(rejected.approvalStage).toBe("REVISION_REQUIRED");
    expect(confirmed.approvalStage).toBe("CONFIRMED_EMPTY");
    expect(refilled.approvalStage).toBe("DRAFT");
    expect(await stateOf(unit)).toMatchObject({ approvalStage: "DRAFT", lifecycleId: confirmation!.id });
  });
});

describe("set-based stage computation (D09)", () => {
  const COUNT_YEAR = 2060;
  const units = (count: number): SignOffUnit[] =>
    Array.from({ length: count }, (_, index) => discontinueUnit((index % 12) + 1, COUNT_YEAR + Math.floor(index / 12)));

  test("Given one unit and 50 units, then computeRecommendationStates runs the same number of statements", async () => {
    const all = units(50);
    const item = await createItemRm("T11CNT", "NONE");
    for (const unit of all.slice(0, 5)) await createWorkOrder(item.id, 3, { source: "DISCONTINUE", period: periodOf(unit) });
    await markLegacyUnits([all[1]!]);
    await setRecommendationStage(all[2]!, "WAITING_APPROVAL");

    const count = async (list: SignOffUnit[]) => {
      let calls = 0;
      const states = await prisma.$transaction((tx) => computeRecommendationStates(countingTx(tx, () => { calls += 1; }), list));
      return { calls, states };
    };
    const one = await count(all.slice(0, 1));
    const many = await count(all);

    expect(many.calls).toBe(one.calls);
    expect(many.states.size).toBe(50);
    expect(many.states.get(unitKeyOf(all[1]!))).toMatchObject({ flow: "LEGACY" });
    expect(many.states.get(unitKeyOf(all[2]!))).toMatchObject({ flow: "RECOMMENDATION", approvalStage: "WAITING_APPROVAL" });
  });
});

describe("503 guard (BR20, A20)", () => {
  test("Given approval_released_at is null, then assertApprovalReleased answers 503 RECOMMENDATION_NOT_RELEASED", async () => {
    await expect(assertApprovalReleased(prisma)).rejects.toMatchObject({ statusCode: 503, code: "RECOMMENDATION_NOT_RELEASED" });
  });

  describe("after the release", () => {
    useApprovalRelease();

    test("Given approval_released_at is stored, then assertApprovalReleased passes", async () => {
      await assertApprovalReleased(prisma);
    });
  });
});
