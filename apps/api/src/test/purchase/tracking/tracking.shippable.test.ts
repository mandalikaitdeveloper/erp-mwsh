import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverageForItems } from "../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb, lockPurchaseOrder } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { shippableQty, toQty } from "../../../modules/application/purchase/tracking/tracking.shared.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { seedItemCountCorrection, seedItemReceipt } from "../po/po-item-qc.fixture.js";
import { seedItemUncountedLot } from "../../qc/incoming/incoming.coverage.fixture.js";
import { TRACKING_WRITER, cleanupTracking, day, seedItemTrackingPo, seedShipment, type ItemTrackingPoFixture as TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, finishProduction, updateShipmentDoc } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shippable.test.ts
// Tracking BR31, BR32 and AC44–AC47: a shipment quantity may not exceed the shippable quantity of its PO Item.
// S4-2b T9: every PO is an item PO. The receipt and the count of the cases are direct item rows (`po-item-qc.fixture.ts`): the
// QC receive and count of item rows are T10 and T12. A shipment that must carry an incoming goes through the real save.
const WRITER = TRACKING_WRITER;
const MESSAGE = (qty: number): string => `Kuantitas melebihi sisa yang dapat dikirim (${qty})`;

beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

/** The sessions that wait for a lock now: the held-lock race below starts its attempts behind the lock of the test. */
const lockWaiters = async (): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
};

const seedCountPo = (ordered: number): Promise<TrackingPoFixture> => seedItemTrackingPo({ quantities: [ordered] });

/** The status follows the coverage again after a direct count row: a received quantity that no count confirmed leaves the PO open. */
const syncPoStatus = (po: TrackingPoFixture) =>
    prisma.$transaction(async (tx) => {
        await tx.purchaseOrder.update({ where: { id: po.po_id }, data: { status: await derivePurchaseOrderStatusFromDb(tx, po.po_id) } });
    });

const create = (po: TrackingPoFixture, qty: number, over: Record<string, unknown> = {}) =>
    createShipmentDoc(po.po_slug, {
        idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: qty }], ...over,
    }, WRITER);

const patch = (po: TrackingPoFixture, shipmentSlug: string, revision: number, over: Record<string, unknown>) =>
    updateShipmentDoc(po.po_slug, shipmentSlug, { idempotency_key: crypto.randomUUID(), expected_revision: revision, ...over }, WRITER);

/**
 * The shippable quantity of one PO item (BR31, BR32): the formula of the detail read. The detail hides an old-row PO (BR3),
 * and this suite seeds old rows (BR22 refuses an item PO), so the helper reads the same two facts the detail reads: the
 * coverage of the item and the open shipments of the PO item. The item PO twin is in `tracking.item-lines.test.ts`.
 * The detail holds back the quantity whose production is not finished (PB-BR3): these cases test the BR31 room, so the
 * production is finished first.
 */
const shippableOf = async (po: TrackingPoFixture, index = 0): Promise<number> => {
    await finishProduction(po.po_slug);
    const itemId = po.po_item_ids[index]!;
    const [coverage] = await loadSupplierCoverageForItems(prisma, [itemId]);
    const open = await prisma.purchaseTrackingShipmentItem.aggregate({
        _sum: { quantity: true },
        where: { po_item_id: itemId, shipment: { arrived_on: null, NOT: { qc_incoming: { is: { status: "AWAITING_RECEIPT" } } } } },
    });
    return toQty(shippableQty(coverage, open._sum.quantity ?? undefined));
};
const shipmentCount = (po: TrackingPoFixture): Promise<number> => prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } });

/**
 * The PO Item of 100 arrived in full and is received but not counted: the arrival room is 0 (AC44). A count in full would
 * complete the PO, and a completed PO answers 409 PO_NOT_EDITABLE before the quantity check.
 */
const countedInFull = async (): Promise<TrackingPoFixture> => {
    const po = await seedCountPo(100);
    await seedItemUncountedLot(po, 100);
    await syncPoStatus(po);
    return po;
};

const refusal = (path: string, qty: number) => ({
    statusCode: 422,
    code: "VALIDATION_ERROR",
    details: [expect.objectContaining({ path: path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)), message: MESSAGE(qty) })],
});

describe("AC44: a shipment above the shippable quantity is refused", () => {
  test("counted in full: shippable 0, a shipment of 200 is refused at items.0.quantity and nothing is saved", async () => {
    const po = await countedInFull();
    const before = await shipmentCount(po);

    await expect(create(po, 200)).rejects.toMatchObject(refusal("items.0.quantity", 0));

    expect(await shipmentCount(po)).toBe(before);
    expect(await shippableOf(po)).toBe(0);
  });

  test("AC44 real shape: item 1 arrived and counted in full, item 2 still open: 200 for item 1 is refused with shippable 0", async () => {
    // The PO has two items, so counting item 1 in full leaves the PO editable (PARTIALLY_RECEIVED, not RECEIVED).
    const po = await seedItemTrackingPo({ quantities: [100, 50] });
    await seedItemReceipt(po, { item_index: 0, qty: 100 });
    const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { status: true } });
    expect(poRow.status).toBe("PARTIALLY_RECEIVED");
    const before = await shipmentCount(po);

    await expect(create(po, 200)).rejects.toMatchObject(refusal("items.0.quantity", 0));

    expect(await shipmentCount(po)).toBe(before);
    expect(await shippableOf(po, 0)).toBe(0);
    expect(await shippableOf(po, 1)).toBe(50);
  });

  test("the over-shipment reason no longer allows an excess", async () => {
    const po = await seedCountPo(1000);

    await expect(create(po, 1025, { note: "Bonus supplier" })).rejects.toMatchObject(refusal("items.0.quantity", 1000));

    expect(await shipmentCount(po)).toBe(0);
  });

  test("every offending row is listed in the details", async () => {
    const po = await seedItemTrackingPo({ quantities: [100, 50, 80] });

    await expect(createShipmentDoc(po.po_slug, {
      idempotency_key: crypto.randomUUID(),
      transport_method: "SEA",
      items: [
        { po_item_slug: po.po_item_slugs[0]!, quantity: 101 },
        { po_item_slug: po.po_item_slugs[1]!, quantity: 50 },
        { po_item_slug: po.po_item_slugs[2]!, quantity: 90 },
      ],
    }, WRITER)).rejects.toMatchObject({
      details: [
        expect.objectContaining({ path: ["items", 0, "quantity"], message: MESSAGE(100) }),
        expect.objectContaining({ path: ["items", 2, "quantity"], message: MESSAGE(80) }),
      ],
    });

    expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
  });
});

describe("AC45: a QC count shortage makes a follow-up shipment fit again", () => {
  test("counted 98 of 100: 3 is refused (shippable 2) and 2 is saved", async () => {
    const po = await seedCountPo(100);
    const receipt = await seedItemReceipt(po, { qty: 100 });
    await seedItemCountCorrection(po, receipt, 98);
    await syncPoStatus(po);
    expect(await shippableOf(po)).toBe(2);

    await expect(create(po, 3)).rejects.toMatchObject(refusal("items.0.quantity", 2));
    const saved = await create(po, 2);

    expect(saved.shipment.items[0]?.quantity).toBe(2);
  });
});

describe("AC46: planned shipments that have not arrived count against the room", () => {
  test("planned 60 not arrived: 50 is refused (shippable 40) and 40 is saved", async () => {
    const po = await seedCountPo(100);
    await seedShipment(po, { items: [{ index: 0, qty: 60 }] });
    expect(await shippableOf(po)).toBe(40);

    await expect(create(po, 50)).rejects.toMatchObject(refusal("items.0.quantity", 40));
    await create(po, 40);

    expect(await shippableOf(po)).toBe(0);
  });

  test("a confirmed shipment that has not arrived counts too", async () => {
    const po = await seedCountPo(100);
    await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 70 }] });

    await expect(create(po, 31)).rejects.toMatchObject(refusal("items.0.quantity", 30));
  });
});

describe("AC47: an old excess shipment stays editable", () => {
  const seedExcess = async () => {
    const po = await seedCountPo(100);
    const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), transit_days: 18, items: [{ index: 0, qty: 200 }] });
    return { po, shipment };
  };

  test("an ETA change and a lower quantity are saved", async () => {
    const { po, shipment } = await seedExcess();

    // BR36: the first save of this legacy shipment attaches its document, and the incoming must fit the room of 100,
    // so the same save lowers the quantity from 200 to 100.
    const eta = await patch(po, shipment.slug, 1, { transit_days: 23, note: "Jadwal berubah", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 100 }] });
    const lowered = await patch(po, shipment.slug, 2, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 80 }] });

    expect(eta.shipment.revision).toBe(2);
    expect(lowered.shipment.items[0]?.quantity).toBe(80);
  });

  test("a raised quantity is refused at items.0.quantity and the old quantity stays", async () => {
    const { po, shipment } = await seedExcess();

    await expect(patch(po, shipment.slug, 1, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 201 }] }))
      .rejects.toMatchObject(refusal("items.0.quantity", 100));

    const row = await prisma.purchaseTrackingShipmentItem.findFirstOrThrow({ where: { shipment_id: shipment.id } });
    expect(Number(row.quantity)).toBe(200);
  });

  test("a raise that fits the room is saved; the edited shipment is not counted against itself", async () => {
    const po = await seedCountPo(100);
    const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 40 }] });

    const raised = await patch(po, shipment.slug, 1, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 100 }] });

    expect(raised.shipment.items[0]?.quantity).toBe(100);
    await expect(patch(po, shipment.slug, 2, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 101 }] })).rejects.toMatchObject(refusal("items.0.quantity", 100));
  });
});

describe("AC8 BR13: a shipment with an AWAITING_RECEIPT incoming counts once", () => {
  const withIncoming = async (qty: number) => {
    const po = await seedCountPo(100);
    // The real save creates the shipment and its AWAITING_RECEIPT incoming at Q in one step (BR35).
    const saved = await create(po, qty);
    const shipment = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: saved.shipment.slug } });
    return { po, shipment };
  };

  test("incoming 60 of 100: the shippable quantity is 40, not 100 and not -20", async () => {
    const { po } = await withIncoming(60);

    expect(await shippableOf(po)).toBe(40);
  });

  test("a new shipment of 41 is refused (shippable 40) and 40 is saved", async () => {
    const { po } = await withIncoming(60);

    await expect(create(po, 41)).rejects.toMatchObject(refusal("items.0.quantity", 40));
    await create(po, 40);

    expect(await shippableOf(po)).toBe(0);
  });

  test("a shipment without an incoming still counts as open", async () => {
    const po = await seedCountPo(100);
    await seedShipment(po, { shipped_on: day("2026-12-12"), items: [{ index: 0, qty: 60 }] });

    expect(await shippableOf(po)).toBe(40);
  });

  test("a cancelled incoming is not counted as active: the shipment returns to the open count", async () => {
    const { po, shipment } = await withIncoming(60);
    await prisma.qCIncoming.update({ where: { tracking_shipment_id: shipment.id }, data: { status: "CANCELLED", cancel_reason: "Test", cancelled_by: "shippable@test.local", cancelled_at: new Date() } });

    // CANCELLED leaves the active incoming quantity (coverage) and the shipment counts as open again: 100 - 60.
    expect(await shippableOf(po)).toBe(40);
  });
});

describe("BR32: the shippable quantity (the detail read of an item PO is tested in tracking.item-lines.test.ts)", () => {
  test("the room minus the shipments that have not arrived, never below 0", async () => {
    const po = await seedCountPo(100);
    expect(await shippableOf(po)).toBe(100);

    await seedShipment(po, { items: [{ index: 0, qty: 30 }] });
    expect(await shippableOf(po)).toBe(70);

    await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 200 }] });
    expect(await shippableOf(po)).toBe(0);
  });
});

describe("T07: held-lock race on one arrival room", () => {
  test("two shipments that each fit alone but not together: exactly one succeeds", async () => {
    const po = await seedCountPo(100);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await lockPurchaseOrder(tx, po.po_slug);
      await gate;
    }, { timeout: 30_000 });
    await Bun.sleep(100);

    const attempts = [create(po, 60), create(po, 60)].map((promise) =>
      promise.then(() => "ok" as const, (error: { statusCode?: number }) => `error-${error.statusCode}`));
    const deadline = Date.now() + 5_000;
    while ((await lockWaiters()) < 2 && Date.now() < deadline) await Bun.sleep(25);
    release();
    await holder;
    const outcomes = await Promise.all(attempts);

    expect(outcomes.filter((outcome) => outcome === "ok")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === "error-422")).toHaveLength(1);
    expect(await shipmentCount(po)).toBe(1);
  });
});
