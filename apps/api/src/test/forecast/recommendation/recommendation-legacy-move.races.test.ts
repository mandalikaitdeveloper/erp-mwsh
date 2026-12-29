import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runLegacyMove } from "../../../../scripts/recommendation-legacy-move.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { waitForLockWaiters } from "../../fixtures/race.js";
import { createItemRm, createSigner, createWorkOrder, releaseUnitsOf, type SignerFixture } from "../sign-off/sign-off.fixtures.js";
import { cleanupRecommendationFlow } from "../sign-off/recommendation-flow.fixtures.js";

// T15 (be-legacy), AB5: the release step twice or in parallel (purchase-estimate flow.md → Lock order row 0, Idempotency). One run
// moves; the other changes nothing. The held-lock test keeps one lock poller and reads inside the holder step (L381, L475, L679).
const YEAR = 2049;

let mover: SignerFixture;
const cleanup = async () => {
  await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: "LEGACY_MOVED", actor_email: { endsWith: "@wosg.test" } } });
  await cleanupRecommendationFlow();
};
beforeEach(async () => {
  await cleanup();
  mover = await createSigner("Racer");
});
afterAll(cleanup);

useApprovalRelease();

async function seedUnit() {
  const item = await createItemRm("RACE", "FP_LOCAL");
  const workOrder = await createWorkOrder(item.id, 100, { period: { month: 6, year: YEAR }, status: "APPROVED" });
  await releaseUnitsOf([workOrder.id]);
  return workOrder;
}

const countsOfMove = async (workOrderId: number) => ({
  events: await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED", year: YEAR } }),
  resets: await prisma.rMWorkOrderChange.count({ where: { work_order_id: workOrderId, type: "RESET" } }),
  ended: await prisma.recommendationSignOff.count({ where: { year: YEAR, end_reason: "LEGACY_MOVED" } }),
  version: (await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrderId } })).version,
});

describe("AB5: the release step twice", () => {
  test("held lock: run 1 holds the release row lock in afterLock; run 2 waits, then answers NOTHING_TO_MOVE and changes nothing", async () => {
    const workOrder = await seedUnit();
    let releaseHolder!: () => void;
    const holderGate = new Promise<void>((resolve) => { releaseHolder = resolve; });
    let holderReached!: () => void;
    const reached = new Promise<void>((resolve) => { holderReached = resolve; });

    const first = runLegacyMove(prisma, { actor: mover.email, apply: true }, {
      afterLock: async () => { holderReached(); await holderGate; },
    });
    await reached;
    // Run 2 starts while run 1 holds the lock of the release row, and waits on it.
    const second = runLegacyMove(prisma, { actor: mover.email, apply: true });
    await waitForLockWaiters(1);
    releaseHolder();
    const [firstRun, secondRun] = await Promise.all([first, second]);

    expect(firstRun.outcome).toBe("MOVED");
    expect(secondRun.outcome).toBe("NOTHING_TO_MOVE");
    expect(secondRun.moved_units).toEqual({ RM_GROUP: 0, PRODEV: 0, DISCONTINUE: 0 });
    expect(await countsOfMove(workOrder.id)).toEqual({ events: 1, resets: 1, ended: 2, version: workOrder.version + 1 });
  }, 30_000);

  test("two runs start together: one moves, the other changes nothing", async () => {
    const workOrder = await seedUnit();

    const runs = await Promise.all([
      runLegacyMove(prisma, { actor: mover.email, apply: true }),
      runLegacyMove(prisma, { actor: mover.email, apply: true }),
    ]);

    expect(runs.map((run) => run.outcome).sort()).toEqual(["MOVED", "NOTHING_TO_MOVE"]);
    expect(await countsOfMove(workOrder.id)).toEqual({ events: 1, resets: 1, ended: 2, version: workOrder.version + 1 });
  }, 30_000);
});
