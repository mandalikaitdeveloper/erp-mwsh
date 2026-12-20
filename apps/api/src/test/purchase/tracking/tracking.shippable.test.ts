import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { Prisma } from "@prisma/client";
import { lockPurchaseOrder } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { arriveShipmentOf, cleanupCoverage, countLot, lockWaiters, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { countedAs, MATCHES_SJ } from "../../qc/incoming/incoming.count-body.fixture.js";
import { syncShipmentIncoming } from "../../../modules/application/qc/incoming/internal/incoming-arrival.shared.js";
import { TRACKING_WRITER, day, seedShipment, seedTrackingPo, type TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, finishProduction, updateShipmentDoc } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shippable.test.ts
// Tracking BR31, BR32 and AC44–AC47: a shipment quantity may not exceed the shippable quantity of its PO Item.
const WRITER = TRACKING_WRITER;
const MESSAGE = (qty: number): string => `Kuantitas melebihi sisa yang dapat dikirim (${qty})`;

beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);
afterEach(cleanupShipping);

const create = (po: TrackingPoFixture, qty: number, over: Record<string, unknown> = {}) =>
    createShipmentDoc(po.po_slug, {
        idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: qty }], ...over,
    }, WRITER);

const patch = (po: TrackingPoFixture, shipmentSlug: string, revision: number, over: Record<string, unknown>) =>
    updateShipmentDoc(po.po_slug, shipmentSlug, { idempotency_key: crypto.randomUUID(), expected_revision: revision, ...over }, WRITER);

// The detail holds back the quantity whose production is not finished (PB-BR3): these cases test the BR31 room, so the production is finished.
const shippableOf = async (po: TrackingPoFixture): Promise<number | undefined> => {
  await finishProduction(po.po_slug);
  return (await trackingService.detail(po.po_slug, WRITER)).items[0]?.shippable_qty;
};
const shipmentCount = (po: TrackingPoFixture): Promise<number> => prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } });

/**
 * The PO Item of 100 arrived in full and is received but not counted: the arrival room is 0 (AC44). A count in full would
 * complete the PO, and a completed PO answers 409 PO_NOT_EDITABLE before the quantity check.
 */
const countedInFull = async (): Promise<TrackingPoFixture> => {
    const po = await seedCountPo(100);
    const { incomingSlug } = await arriveShipmentOf(po, 100, await seedCoverageWarehouse());
    await receivePhysical(po, incomingSlug, 100);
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
    // The coverage helpers act on item index 0, and this PO is not in their cleanup list, so the test removes its own receipt and stock rows.
    const po = await seedTrackingPo({ quantities: [100, 50] });
    try {
      const { incomingSlug } = await arriveShipmentOf(po, 100, await seedCoverageWarehouse());
      await receivePhysical(po, incomingSlug, 100);
      await countLot(incomingSlug, MATCHES_SJ);
      const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { status: true } });
      expect(poRow.status).toBe("PARTIALLY_RECEIVED");
      const before = await shipmentCount(po);

      await expect(create(po, 200)).rejects.toMatchObject(refusal("items.0.quantity", 0));

      expect(await shipmentCount(po)).toBe(before);
      const detail = await trackingService.detail(po.po_slug, WRITER);
      expect(detail.items[0]?.shippable_qty).toBe(0);
      expect(detail.items[1]?.shippable_qty).toBe(50);
    } finally {
      await cleanupCoverage();
      await prisma.purchaseReceiptItem.deleteMany({ where: { po_id: po.po_id } });
      await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: po.rm_ids }, correction_of_id: { not: null } } });
      await prisma.stockMovement.deleteMany({ where: { entity_type: "RM", entity_id: { in: po.rm_ids } } });
      await prisma.rMStock.deleteMany({ where: { rm_id: { in: po.rm_ids } } });
    }
  });

  test("the over-shipment reason no longer allows an excess", async () => {
    const po = await seedCountPo(1000);

    await expect(create(po, 1025, { note: "Bonus supplier" })).rejects.toMatchObject(refusal("items.0.quantity", 1000));

    expect(await shipmentCount(po)).toBe(0);
  });

  test("every offending row is listed in the details", async () => {
    const po = await seedTrackingPo({ quantities: [100, 50, 80] });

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
    const { incomingSlug } = await arriveShipmentOf(po, 100, await seedCoverageWarehouse());
    await receivePhysical(po, incomingSlug, 100);
    await countLot(incomingSlug, countedAs(98, "Kurang 2 saat hitung"));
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
    const destination = await seedCoverageWarehouse();
    const shipment = await seedShipment(po, { reference: "SH-01", shipped_on: day("2026-12-12"), items: [{ index: 0, qty }] });
    await prisma.$transaction(async (tx) => {
      await syncShipmentIncoming(tx, {
        poId: po.po_id,
        shipment: { id: shipment.id, slug: shipment.slug, reference: shipment.reference },
        items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: new Prisma.Decimal(qty) }],
        destination_warehouse_slug: destination,
        destination_overrides: [],
        sj_number: "SJ-001",
        sj_date: "2026-12-12",
        shipped_on_set: null,
        actor: { id: "shippable-actor", email: "shippable@test.local" },
        incomingId: crypto.randomUUID(),
        files: [{ kind: "SURAT_JALAN", name: "sj.pdf", size: 10, buffer: Buffer.from("%PDF-1.4"), sha256: "0".repeat(64), mime: "application/pdf", extension: "pdf", key: `qc-attachments/incoming/shippable/${crypto.randomUUID()}.pdf` }],
      });
    });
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

describe("lot-inspection BR27: a count surplus does not lower the shippable quantity", () => {
  /** Setup P without Laut: a PO item of 9.000 with Udara 1.800 received and counted as 1.860 (AC25). */
  const withSurplus = async (...others: number[]): Promise<TrackingPoFixture> => {
    const po = await seedCountPo(9000, ...others);
    const { incomingSlug } = await arriveShipmentOf(po, 1800, await seedCoverageWarehouse());
    await receivePhysical(po, incomingSlug, 1800);
    await countLot(incomingSlug, countedAs(1860, "Dua box lebih"));
    return po;
  };
  const laut = (po: TrackingPoFixture, quantity: number) => ({ items: [{ po_item_slug: po.po_item_slugs[0]!, quantity }] });

  test("AC30: 7.201 is refused with the limit 7.200, and 7.200 is saved with its Incoming", async () => {
    const po = await withSurplus();
    expect(await shippableOf(po)).toBe(7200);
    const listed = await trackingService.listShipments(po.po_slug, { page: 1, take: 10 }, WRITER);
    expect(listed.items[0]?.items[0]?.arrival_room_qty).toBe(7200);

    await expect(create(po, 7201)).rejects.toMatchObject(refusal("items.0.quantity", 7200));
    const saved = await create(po, 7200);

    expect(saved.shipment.items[0]?.quantity).toBe(7200);
    const incoming = await prisma.qCIncoming.findFirstOrThrow({ where: { tracking_shipment: { slug: saved.shipment.slug } }, select: { items: { select: { allocated_qty: true } } } });
    expect(incoming.items.map((item) => Number(item.allocated_qty))).toEqual([7200]);
    expect(await shippableOf(po)).toBe(0);
  });

  test("an edit of that shipment keeps the limit: 7.201 is refused, 7.100 and 7.200 are saved", async () => {
    const po = await withSurplus();
    const { shipment } = await create(po, 7200);

    await expect(patch(po, shipment.slug, 1, laut(po, 7201))).rejects.toMatchObject(refusal("items.0.quantity", 7200));
    await patch(po, shipment.slug, 1, laut(po, 7100));
    const raised = await patch(po, shipment.slug, 2, laut(po, 7200));

    expect(raised.shipment.items[0]?.quantity).toBe(7200);
  });

  test("the limit of the finished batches starts from the same room: 1.000 unfinished leaves 6.200", async () => {
    const po = await withSurplus();
    const start = day("2020-01-01");
    await prisma.purchaseTrackingProductionBatch.create({
      data: {
        slug: `pbt-${crypto.randomUUID()}`, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, batch_no: 1, quantity: 8000, stage: "READY_TO_SHIP",
        planned_start_date: start, actual_start_date: start, actual_finish_date: day("2020-01-10"), created_by: "shippable@test.local", updated_by: "shippable@test.local",
      },
    });

    const detail = await trackingService.detail(po.po_slug, WRITER);

    expect(detail.items[0]?.shippable_qty).toBe(6200);
  });

  test("A4: a surplus that takes Open to 0 leaves no shippable quantity; the shipment on the way can still be edited", async () => {
    // The second item keeps the PO open, so the shipment save reaches the quantity check.
    const po = await seedCountPo(1900, 50);
    const { incomingSlug } = await arriveShipmentOf(po, 1800, await seedCoverageWarehouse());
    await receivePhysical(po, incomingSlug, 1800);
    const { shipment } = await create(po, 100);
    await countLot(incomingSlug, countedAs(1920, "Empat box lebih", "Supplier mengirim lebih"));
    expect((await trackingService.detail(po.po_slug, WRITER)).items[0]).toMatchObject({ open_qty: 0, received_qty: 1920, shippable_qty: 0 });

    await expect(create(po, 1)).rejects.toMatchObject(refusal("items.0.quantity", 0));
    await expect(patch(po, shipment.slug, 1, laut(po, 101))).rejects.toMatchObject(refusal("items.0.quantity", 100));
    // A new SJ number syncs the Incoming, which keeps its quantity.
    const edited = await patch(po, shipment.slug, 1, { sj_number: "SJ-LAUT-2" });

    expect(edited.shipment).toMatchObject({ revision: 2, items: [{ quantity: 100 }] });
  });

  test("AC55: after a surplus completed the PO, the shipment on the way keeps its Incoming in step with an edit", async () => {
    const po = await seedCountPo(1900);
    const { incomingSlug } = await arriveShipmentOf(po, 1800, await seedCoverageWarehouse());
    await receivePhysical(po, incomingSlug, 1800);
    const { shipment } = await create(po, 100);
    await countLot(incomingSlug, countedAs(1920, "Empat box lebih", "Supplier mengirim lebih"));
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).status).toBe("RECEIVED");

    await patch(po, shipment.slug, 1, { sj_number: "SJ-LAUT-2", note: "Nomor SJ salah ketik" });
    const lowered = await patch(po, shipment.slug, 2, { ...laut(po, 90), note: "Supplier mengirim 90" });

    expect(lowered.shipment).toMatchObject({ revision: 3, items: [{ quantity: 90 }] });
    const incoming = await prisma.qCIncoming.findFirstOrThrow({ where: { tracking_shipment: { slug: shipment.slug } }, include: { items: true } });
    expect(incoming).toMatchObject({ status: "AWAITING_RECEIPT", sj_number: "SJ-LAUT-2" });
    expect(incoming.items.map((item) => Number(item.allocated_qty))).toEqual([90]);
    await expect(patch(po, shipment.slug, 3, { ...laut(po, 91), note: "Naik lagi" })).rejects.toMatchObject(refusal("items.0.quantity", 90));
  });
});

describe("BR32: the detail returns shippable_qty", () => {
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
