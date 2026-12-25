import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resolveItemPlanningGroups } from "../../../modules/application/forecast/rm/internal/rm-planning.item-scope.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { KEY, tokenWith } from "../../forecast/recommendation/recommendation.fixtures.js";
import { postRevise, reviseBody, stampAllocations } from "../../forecast/recommendation/recommendation.revise.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { PERIOD, createWorkOrder } from "../../forecast/sign-off/sign-off.fixtures.js";
import { ACTOR, cleanupProdev, createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { seedProjection } from "../prodev.seed.js";

// CODE review r1 of the be-core track (T34), C3-R1-F1 (BR3, BR15, BR16, D14): the Projection edit and the Projection delete move
// the items that Prodev created to Trash. That is an item Trash writer: it takes the unit locks before the Projection row and the
// item rows, and the stage rule of the unit refuses it (409 RECOMMENDATION_LOCKED) like `trashItem` does.
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };

// The revise route answers 503 until the release is stored (N9): this file turns the release on for its cases.
useApprovalRelease();

const holds: Array<{ release: () => Promise<void> }> = [];
async function cleanup() {
  const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
  await prisma.purchaseOrder.deleteMany({ where: mine });
  await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
  await cleanupRecommendationFlow();
  await cleanupProdev();
}

let restoreSetting: () => Promise<void>;
beforeAll(async () => { restoreSetting = await pinSalesHistoryMonths(3); });
afterAll(async () => {
  await cleanup();
  await restoreSetting();
});
beforeEach(cleanup);
afterEach(async () => { for (const hold of holds.splice(0)) await hold.release(); });

let counter = 0;
const nextKey = () => { counter += 1; return `T34${counter}`; };

/** A Projection with two members. The second one is "created by Prodev" and has a General WO of 10 (an FG item with plan_purchase). */
async function seedWorld() {
  const component = await createRmItem(`t34c${nextKey()}`);
  const { projection, members } = await seedProjection(nextKey(), [
    { key: nextKey(), bom: [{ component, quantity: 1 }] },
    { key: nextKey(), bom: [{ component, quantity: 1 }] },
  ]);
  const [kept, leaving] = members as [(typeof members)[number], (typeof members)[number]];
  await prisma.prodevProjectionMember.updateMany({ where: { projection_id: projection.id, item_id: leaving.id }, data: { fg_created: true } });
  const wo = await createWorkOrder(leaving.id, 10);
  const group = (await resolveItemPlanningGroups(prisma, [{ id: leaving.id, sku: leaving.sku, type: "FG", plan_purchase: false }])).get(leaving.id)!.group;
  const unit: SignOffUnit = { scope: "RM_GROUP", group, ...PERIOD };
  const row = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
  const memberRows = await prisma.prodevProjectionMember.findMany({ where: { projection_id: projection.id } });
  const referenceOf = (itemId: string) => memberRows.find((member) => member.item_id === itemId)!.reference_item_id!;
  const body = {
    group: { mode: "ADOPT" as const, group_id: row.forecast_group_id, gender: "UNISEX" as const },
    reference_group_id: row.reference_group_id,
    launch_month: row.launch_month, launch_year: row.launch_year, horizon: row.horizon, version: row.version,
    members: [{ item_id: kept.id, reference_item_id: referenceOf(kept.id), bom: [{ component_item_id: component.id, quantity: 1 }] }],
  };
  return { projection, kept, leaving, wo, unit, body };
}
const isTrashed = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } }).then((row) => row.deleted_at !== null);
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));

describe("C3-R1-F1: the Projection edit and delete follow the Trash guard of the unit", () => {
  for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
    test(`the edit that removes a member with a WO in a ${stage} unit answers 409 RECOMMENDATION_LOCKED: the member stays and the item stays live`, async () => {
      const world = await seedWorld();
      await setRecommendationStage(world.unit, stage);

      await expect(projectionService.update(world.projection.id, world.body, ACTOR)).rejects.toMatchObject(LOCKED);

      expect(await isTrashed(world.leaving.id)).toBe(false);
      expect(await prisma.prodevProjectionMember.count({ where: { projection_id: world.projection.id, item_id: world.leaving.id } })).toBe(1);
    });

    test(`the delete of a Projection whose created member has a WO in a ${stage} unit answers 409 RECOMMENDATION_LOCKED: the Projection and the item stay`, async () => {
      const world = await seedWorld();
      await setRecommendationStage(world.unit, stage);

      await expect(projectionService.destroy(world.projection.id, ACTOR)).rejects.toMatchObject(LOCKED);

      expect(await isTrashed(world.leaving.id)).toBe(false);
      expect(await prisma.prodevProjection.count({ where: { id: world.projection.id } })).toBe(1);
    });
  }

  test("C3-R2-F1: the WO of the member holds an open PO allocation in an APPROVED unit: the edit is refused, and the revise still answers 409 RECOMMENDATION_HAS_OPEN_PO", async () => {
    const world = await seedWorld();
    const supplier = await createSupplier("t34tg", "LOCAL");
    const { item: line } = await createPoLine({ key: "t34tg", supplierId: supplier.id, currency: "IDR", itemId: world.leaving.id, allocations: [{ workOrderId: world.wo.id, qty: 10 }] });
    const { approver } = await setRecommendationStage(world.unit, "APPROVED");
    await stampAllocations([line.id], approver!.id);

    await expect(projectionService.update(world.projection.id, world.body, ACTOR)).rejects.toMatchObject(LOCKED);
    const res = await postRevise(reviseBody(world.unit, approver!.id), await tokenWith([KEY.submit]));

    expect(await isTrashed(world.leaving.id)).toBe(false);
    expect([res.status, ((await res.json()) as { code?: string }).code]).toEqual([409, "RECOMMENDATION_HAS_OPEN_PO"]);
  });

  test("a DRAFT unit lets the edit work: the removed member goes to Trash", async () => {
    const world = await seedWorld();

    const changed = await projectionService.update(world.projection.id, world.body, ACTOR);

    expect(changed.trashedSkus).toEqual([world.leaving.sku]);
    expect(await isTrashed(world.leaving.id)).toBe(true);
  });

  test("a removed member without a WO leaves a WAITING_APPROVAL unit alone: the edit works", async () => {
    const world = await seedWorld();
    await prisma.rMWorkOrder.deleteMany({ where: { id: world.wo.id } });

    await projectionService.update(world.projection.id, world.body, ACTOR);

    expect(await isTrashed(world.leaving.id)).toBe(true);
  });

  test("held lock: the edit waits on the unit lock before the Projection row lock", async () => {
    const world = await seedWorld();
    const hold = await holdLock((tx) => lockUnits(tx, [world.unit], "EXCLUSIVE"));
    holds.push(hold);
    const waiting = settle(projectionService.update(world.projection.id, world.body, ACTOR));
    await waitForLockWaiters(1);

    expect(await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM prodev_projections WHERE id = ${world.projection.id} FOR UPDATE NOWAIT`).toHaveLength(1);
    await hold.release();

    expect(await waiting).toMatchObject({ value: expect.anything() });
  });

  test("held lock: the delete waits on the unit lock before the Projection row lock", async () => {
    // The delete needs a Projection without Prodev WOs; the General WO of the created member stays and decides the unit.
    const world = await seedWorld();
    const hold = await holdLock((tx) => lockUnits(tx, [world.unit], "EXCLUSIVE"));
    holds.push(hold);
    const waiting = settle(projectionService.destroy(world.projection.id, ACTOR));
    await waitForLockWaiters(1);

    expect(await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM prodev_projections WHERE id = ${world.projection.id} FOR UPDATE NOWAIT`).toHaveLength(1);
    await hold.release();

    expect(await waiting).toMatchObject({ value: expect.anything() });
    expect(await prisma.prodevProjection.count({ where: { id: world.projection.id } })).toBe(0);
  });

  test("the unit becomes WAITING_APPROVAL while the edit waits for the unit lock: 409 RECOMMENDATION_LOCKED, nothing is trashed", async () => {
    const world = await seedWorld();
    const hold = await holdLock((tx) => lockUnits(tx, [world.unit], "EXCLUSIVE"));
    holds.push(hold);
    const waiting = settle(projectionService.update(world.projection.id, world.body, ACTOR));
    await waitForLockWaiters(1);
    await setRecommendationStage(world.unit, "WAITING_APPROVAL");
    await hold.release();

    expect(await waiting).toMatchObject({ error: LOCKED });
    expect(await isTrashed(world.leaving.id)).toBe(false);
  });
});
