import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { approverSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import { signOff, revokeSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { resetWorkOrder, saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { discard, upsert } from "../../../modules/application/prodev/work-order/work-order.service.js";
import { setCorrections } from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder } from "./sign-off.fixtures.js";

// Every WO writer refuses a DIAJUKAN or DIRILIS unit with 409 RECOMMENDATION_LOCKED and changes nothing (BR22, AC40, AB8).
const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const FERNANDO = "wosg.writer@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };

async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
// The old sign-off functions work only for an unfinished legacy unit (recommendation approval BR20, BR27): FFO and the
// Prodev unit of `seedProdev` are legacy units.
beforeEach(async () => {
  await cleanup();
  await markLegacyUnits([FFO]);
});
afterAll(cleanup);
// The tests lock units through the sign and revoke functions, which are writes that need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

const fingerprintOf = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const makerSign = async (unit: SignOffUnit, maker: { actor: { id: string; email: string } }) => signOff(prisma, unit, await fingerprintOf(unit), maker.actor);
const approverSign = async (unit: SignOffUnit, approver: { actor: { id: string; email: string } }) =>
  approverSignOff(prisma, unit, await fingerprintOf(unit), { ...approver.actor, perms: [], is_system: true });

async function seedRm() {
  const approver = await createSigner("ApproverC");
  const maker = await createSigner("MakerA");
  const rm = await createItemRm("GATE", "FFO");
  const wo = await createWorkOrder(rm.id, 10);
  return { approver, maker, rm, wo };
}
const saveBody = (itemId: string, quantity: number, wo: { id: number; version: number } | null) => ({
  item_id: itemId, ...PERIOD, work_order_quantity: quantity, expected_work_order_id: wo?.id ?? null, expected_version: wo?.version ?? 0,
});
const current = (id: number) => prisma.rMWorkOrder.findUnique({ where: { id } });

describe("RM save and reset (BR22)", () => {
  test("DRAFT unit: the save and the reset work as before", async () => {
    const { rm, wo } = await seedRm();

    const saved = await saveWorkOrder(saveBody(rm.id, 25, wo), FERNANDO);
    expect(saved).toMatchObject({ id: wo.id, quantity: 25 });

    await resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, wo.id, saved.version ?? wo.version + 1, FERNANDO);
    expect(await current(wo.id)).toBeNull();
  });

  test("AC40: DIAJUKAN refuses save (change and create) and reset with 409 RECOMMENDATION_LOCKED, nothing changes", async () => {
    const { maker, rm, wo } = await seedRm();
    await makerSign(FFO, maker);
    const other = await createItemRm("GATE2", "FFO");

    await expect(saveWorkOrder(saveBody(rm.id, 25, wo), FERNANDO)).rejects.toMatchObject(LOCKED);
    await expect(saveWorkOrder(saveBody(other.id, 5, null), FERNANDO)).rejects.toMatchObject(LOCKED);
    await expect(resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, wo.id, wo.version, FERNANDO)).rejects.toMatchObject(LOCKED);

    expect(Number((await current(wo.id))?.quantity)).toBe(10);
    expect(await prisma.rMWorkOrder.count({ where: { rm_id: other.id } })).toBe(0);
  });

  test("DIRILIS refuses save and reset with 409 RECOMMENDATION_LOCKED", async () => {
    const { maker, approver, rm, wo } = await seedRm();
    await approve(wo.id, approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver);
    const fresh = (await current(wo.id))!;

    await expect(saveWorkOrder(saveBody(rm.id, 25, fresh), FERNANDO)).rejects.toMatchObject(LOCKED);
    await expect(resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, fresh.id, fresh.version, FERNANDO)).rejects.toMatchObject(LOCKED);
    expect(Number((await current(wo.id))?.quantity)).toBe(10);
  });

  test("AC41: after a maker revoke the APPROVED WOs stay APPROVED, a changed WO is DRAFT, and the maker signs again", async () => {
    const { maker, approver, rm } = await seedRm();
    const rm2 = await createItemRm("GATE3", "FFO");
    const wo1 = await approve((await createWorkOrder(rm2.id, 5)).id, approver);
    const wo2 = await createWorkOrder((await createItemRm("GATE4", "FFO")).id, 7);
    await makerSign(FFO, maker);
    await revokeSignOff(prisma, FFO, maker.actor);
    const wo3 = (await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: rm.id } }));
    const target = await approve(wo3.id, approver);

    const changed = await saveWorkOrder(saveBody(rm.id, 99, target), FERNANDO);
    await makerSign(FFO, maker);

    expect(changed.status).toBe("DRAFT");
    expect((await current(wo1.id))?.status).toBe("APPROVED");
    expect((await current(wo2.id))?.status).toBe("DRAFT");
    expect((await current(target.id))?.status).toBe("DRAFT");
    expect((await prisma.recommendationSignOff.findMany({ where: { ended_at: null, role: "MAKER", signer_email: maker.email } }))).toHaveLength(1);
  });

  test("AB8: a writer waits for an EXCLUSIVE unit lock and then sees the stage that the holder committed", async () => {
    const { maker, rm, wo } = await seedRm();
    const fingerprint = await fingerprintOf(FFO);
    const hold = await holdLock(async (tx) => {
      await lockUnits(tx, [FFO], "EXCLUSIVE");
      await tx.recommendationSignOff.create({
        data: {
          scope: "RM_GROUP", planning_group: "FFO", ...PERIOD, fingerprint, signer_account_id: maker.accountId, signer_email: maker.email, signer_name: maker.name,
        },
      });
    });
    const outcome = saveWorkOrder(saveBody(rm.id, 25, wo), FERNANDO).then(() => "ok", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("RECOMMENDATION_LOCKED");
    expect(Number((await current(wo.id))?.quantity)).toBe(10);
  });
});

describe("Prodev upsert, discard, and corrections (BR22)", () => {
  async function seedProdev() {
    // S9a: the Work Orders and corrections of a Projection are keyed by the component item.
    const rm = await createRmItem("gate1");
    const { projection } = await seedProjection("Gate1", [{ key: "GT1", bom: [{ component: rm, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: rm.id, projectionId: projection.id, quantity: 10 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    await markLegacyUnits([unit]);
    const maker = await createSigner("MakerA");
    return { rm, projection, wo, unit, maker };
  }
  const upsertBody = (itemId: string, quantity: number, wo: { id: number; version: number } | null) => ({
    idempotency_key: randomUUID(),
    rows: [{ item_id: itemId, month: LAUNCH.month, year: LAUNCH.year, quantity, expected_work_order_id: wo?.id ?? null, expected_version: wo?.version ?? null }],
  });

  test("DRAFT unit: upsert, correction, and discard work as before", async () => {
    const { rm, projection, wo } = await seedProdev();

    const result = await upsert(projection.id, upsertBody(rm.id, 30, wo), { id: "a", email: FERNANDO });
    expect(result.result.results[0]).toMatchObject({ action: "UPDATED", quantity: 30 });
    await setCorrections(projection.id, { rows: [{ item_id: rm.id, quantity: 40, reason: "x", version: 0 }] }, FERNANDO);
    await discard(projection.id, { rows: [{ work_order_id: wo.id, expected_version: result.result.results[0]!.version }] }, FERNANDO);

    expect(await current(wo.id)).toBeNull();
  });

  test("AB8: DIAJUKAN refuses upsert, discard, and corrections with 409 RECOMMENDATION_LOCKED, nothing changes", async () => {
    const { rm, projection, wo, unit, maker } = await seedProdev();
    await makerSign(unit, maker);

    await expect(upsert(projection.id, upsertBody(rm.id, 30, wo), { id: "a", email: FERNANDO })).rejects.toMatchObject(LOCKED);
    await expect(discard(projection.id, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] }, FERNANDO)).rejects.toMatchObject(LOCKED);
    await expect(setCorrections(projection.id, { rows: [{ item_id: rm.id, quantity: 40, reason: "x", version: 0 }] }, FERNANDO)).rejects.toMatchObject(LOCKED);

    expect(Number((await current(wo.id))?.quantity)).toBe(10);
    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(0);
  });

  test("DIRILIS refuses the same writers", async () => {
    const { rm, projection, wo, unit, maker } = await seedProdev();
    const approver = await createSigner("ApproverC");
    await approve(wo.id, approver);
    await makerSign(unit, maker);
    await approverSign(unit, approver);

    await expect(upsert(projection.id, upsertBody(rm.id, 30, (await current(wo.id))!), { id: "a", email: FERNANDO })).rejects.toMatchObject(LOCKED);
    await expect(setCorrections(projection.id, { rows: [{ item_id: rm.id, quantity: 40, reason: "x", version: 0 }] }, FERNANDO)).rejects.toMatchObject(LOCKED);
  });

  test("a stale maker sign-off is DRAFT again: the writers work (A8)", async () => {
    const { rm, projection, wo, unit, maker } = await seedProdev();
    // A8 is a rule of the old stages, so the unit is legacy (BR20): in the new flow the fingerprint never chooses the stage (AC8b).
    await markLegacyUnits([unit]);
    await makerSign(unit, maker);
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { quantity: 11, version: { increment: 1 } } });

    const result = await upsert(projection.id, upsertBody(rm.id, 30, (await current(wo.id))!), { id: "a", email: FERNANDO });

    expect(result.result.results[0]?.quantity).toBe(30);
  });
});
