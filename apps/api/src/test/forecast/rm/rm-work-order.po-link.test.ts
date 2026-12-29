import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { upsert } from "../../../modules/application/prodev/work-order/work-order.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { setPoState } from "../recommendation/recommendation.revise.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cleanupRecommendationFlow } from "../sign-off/recommendation-flow.fixtures.js";
import { PERIOD, createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { PERIOD as DISC_PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemRm as createDiscRm, setItemAnchor, setItemRecipe } from "../discontinue/discontinue.fixtures.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";

// T42 (be-return-revise): the WO writers refuse a WO that a PO links (BR13, AC20) and the floor of the quantity counts only
// the allocations on POs that are not DRAFT and not CANCELLED (BR16, api.md → WO writers). Writers: General save, Prodev upsert,
// Discontinue save. The Priority write is in recommendation.revise.transaction-control.test.ts.
const WRITER = "t42.po-link@wosg.test";
const actor = () => ({ id: randomUUID(), email: WRITER });
const LINKED = { statusCode: 409, code: "WORK_ORDER_LINKED_TO_PO" };
const BELOW = { statusCode: 422, code: "WORK_ORDER_BELOW_ALLOCATED" };

async function cleanup() {
  const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
  await prisma.purchaseOrder.deleteMany({ where: mine });
  await cleanupRecommendationFlow();
  await cleanupDiscontinue();
}
beforeEach(cleanup);
afterAll(cleanup);

let counter = 0;
type Status = Parameters<typeof setPoState>[1];
/** An allocation of the WO on a PO line in `status`; the PO carries a number so that the refusal can name it. */
async function allocate(itemId: string, workOrderId: number, qty: number, status: Status, options: { cancelledQty?: number; lineCancelled?: boolean } = {}) {
  counter += 1;
  const supplier = await createSupplier(`pl${counter}`, "LOCAL");
  const created = await createPoLine({ key: `pl${counter}`, supplierId: supplier.id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty: options.cancelledQty ?? 0 }] });
  await setPoState(created.po.id, status, status === "DRAFT" ? null : `T42-PL-${counter}`);
  if (options.lineCancelled) await prisma.purchaseOrderItem.update({ where: { id: created.item.id }, data: { cancelled_qty: qty } });
  return created;
}
const current = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const generalBody = (itemId: string, quantity: number, wo: { id: number; version: number }) => ({
  item_id: itemId, ...PERIOD, work_order_quantity: quantity, expected_work_order_id: wo.id, expected_version: wo.version,
});
async function seedGeneral(quantity = 100) {
  counter += 1;
  const rm = await createItemRm(`PL${counter}`, "FFO");
  return { rm, wo: await createWorkOrder(rm.id, quantity) };
}

describe("General WO save", () => {
  test.each(["PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED"] as const)("BR13: a WO with open allocation on a %s PO refuses 100 → 80 with the PO number; it stays 100", async (status) => {
    const { rm, wo } = await seedGeneral();
    const { po } = await allocate(rm.id, wo.id, 20, status);
    const { po_number } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { po_number: true } });

    await expect(saveWorkOrder(generalBody(rm.id, 80, wo), WRITER)).rejects.toMatchObject({ ...LINKED, details: { po_numbers: [po_number as string] } });

    expect(Number((await current(wo.id)).quantity)).toBe(100);
    expect((await current(wo.id)).version).toBe(wo.version);
  });

  test("BR12: a WO that holds a Draft PO allocation only changes 100 → 80: the draft leaves the floor and the lock", async () => {
    const { rm, wo } = await seedGeneral();
    await allocate(rm.id, wo.id, 100, "DRAFT");

    await saveWorkOrder(generalBody(rm.id, 80, wo), WRITER);

    expect(Number((await current(wo.id)).quantity)).toBe(80);
  });

  test("floor: an allocation on a CANCELLED PO is not on the floor; one on a RECEIVED PO is (422, not 409)", async () => {
    const cancelled = await seedGeneral();
    await allocate(cancelled.rm.id, cancelled.wo.id, 100, "CANCELLED");
    const received = await seedGeneral();
    await allocate(received.rm.id, received.wo.id, 100, "RECEIVED");

    await saveWorkOrder(generalBody(cancelled.rm.id, 10, cancelled.wo), WRITER);
    await expect(saveWorkOrder(generalBody(received.rm.id, 50, received.wo), WRITER)).rejects.toMatchObject(BELOW);

    expect(Number((await current(cancelled.wo.id)).quantity)).toBe(10);
    expect(Number((await current(received.wo.id)).quantity)).toBe(100);
  });

  test("BR13: an Ordered allocation whose line has no open quantity is not linked: the floor answers 422, not 409", async () => {
    const { rm, wo } = await seedGeneral();
    await allocate(rm.id, wo.id, 100, "ORDERED", { lineCancelled: true });

    await expect(saveWorkOrder(generalBody(rm.id, 80, wo), WRITER)).rejects.toMatchObject(BELOW);
  });

  test("held lock (L679, L381): a save waits on the WO row while a submit commits; it then reads PENDING_APPROVAL and refuses with 409; nothing changes", async () => {
    const { rm, wo } = await seedGeneral();
    const { po } = await allocate(rm.id, wo.id, 100, "DRAFT");
    const holder = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${wo.id} FOR UPDATE`;
      await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "PENDING_APPROVAL", po_number: "T42-PL-HELD" } });
    });
    const save = saveWorkOrder(generalBody(rm.id, 80, wo), WRITER).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
    await waitForLockWaiters(1);

    await holder.release();
    const outcome = await save;

    expect(outcome.ok).toBe(false);
    expect((outcome as { error: { statusCode: number; code: string } }).error).toMatchObject(LINKED);
    expect(Number((await current(wo.id)).quantity)).toBe(100);
  });
});

describe("Prodev WO upsert and discard", () => {
  async function seedProdev(quantity = 100) {
    counter += 1;
    const item = await createRmItem(`pl${counter}`);
    const { projection } = await seedProjection(`Pl${counter}`, [{ key: `PL${counter}`, bom: [{ component: item, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity, ...LAUNCH });
    return { item, projection, wo };
  }
  const upsertBody = (itemId: string, quantity: number, wo: { id: number; version: number }) => ({
    idempotency_key: randomUUID(),
    rows: [{ item_id: itemId, ...LAUNCH, quantity, expected_work_order_id: wo.id, expected_version: wo.version }],
  });

  test("BR13: the upsert of a WO with open allocation on an Ordered PO refuses 100 → 80 with 409; a Draft allocation does not block", async () => {
    const linked = await seedProdev();
    await allocate(linked.item.id, linked.wo.id, 20, "ORDERED");
    const drafted = await seedProdev();
    await allocate(drafted.item.id, drafted.wo.id, 100, "DRAFT");

    await expect(upsert(linked.projection.id, upsertBody(linked.item.id, 80, linked.wo), actor())).rejects.toMatchObject(LINKED);
    await upsert(drafted.projection.id, upsertBody(drafted.item.id, 80, drafted.wo), actor());

    expect(Number((await current(linked.wo.id)).quantity)).toBe(100);
    expect(Number((await current(drafted.wo.id)).quantity)).toBe(80);
  });

  test("floor: an allocation on a RECEIVED PO still answers 422 on the upsert", async () => {
    const { item, projection, wo } = await seedProdev();
    await allocate(item.id, wo.id, 100, "RECEIVED");

    await expect(upsert(projection.id, upsertBody(item.id, 50, wo), actor())).rejects.toMatchObject(BELOW);
  });
});

describe("Discontinue save", () => {
  async function seedDisc(target: number) {
    const fg = await createItemFg("PLG");
    const a = await createDiscRm("pla");
    await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }]);
    await setItemAnchor(fg, a, target);
    return { fg, a };
  }
  // `cleanupDiscontinue` removes the batch rows of an actor whose email starts with "fdisc.".
  const discActor = () => ({ id: randomUUID(), email: "fdisc.t42-po-link@test.local" });
  const body = () => ({ ...DISC_PERIOD, idempotency_key: randomUUID() });

  test("BR13: a computed target 100 → 80 of a WO with open allocation on an Ordered PO refuses with 409 and changes nothing", async () => {
    const { a } = await seedDisc(80);
    const wo = await createItemDiscontinueOrder(a, 100);
    await allocate(a.id, wo.id, 20, "ORDERED");

    await expect(saveWorkOrders(body(), discActor())).rejects.toMatchObject(LINKED);

    expect(Number((await current(wo.id)).quantity)).toBe(100);
  });

  test("BR12: the same target on a Draft-only allocation succeeds", async () => {
    const { a } = await seedDisc(80);
    const wo = await createItemDiscontinueOrder(a, 100);
    await allocate(a.id, wo.id, 100, "DRAFT");

    const result = await saveWorkOrders(body(), discActor());

    expect(result).toMatchObject({ updated: 1 });
    expect(Number((await current(wo.id)).quantity)).toBe(80);
  });
});
