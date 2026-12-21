import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    checkArrivalFiles,
    type StoredArrivalFile,
} from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import {
    lockArrivalShipment,
    lockPurchaseOrder,
    syncShipmentIncoming,
    type ArrivalIncomingInput,
} from "../../../modules/application/qc/incoming/internal/incoming-arrival.shared.js";
import { day, seedShipment, type ItemTrackingPoFixture as TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { arriveShipmentOf, cleanupCoverage, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.shipment-sync.test.ts
// shipment-arrival BR2, BR5, BR13 and AC2, AC7, AC26, AC27 at the service level: the sync of a shipment incoming runs
// inside the caller's transaction under the lock order PO → shipment → incoming (flow.md → Lock order).
// S4-2b T11: the PO is an ITEM PO and the destination is the main RM Warehouse (BR13, S4-2a). The destination sync case moves the
// main mark and saves with the new holder; a destination that is no holder answers 422 QC_DESTINATION_NOT_ALLOWED (it was
// WAREHOUSE_STOCK_ROLE_INVALID for a role check of the old path).
const ACTOR = { id: "sync-actor", email: "sync-actor@test.local" };

beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const storedFile = (kind: StoredArrivalFile["kind"] = "DELIVERY_NOTE", name = "sj.pdf"): StoredArrivalFile => ({
    kind,
    name,
    size: 1024,
    buffer: Buffer.from("%PDF-1.4"),
    sha256: crypto.randomUUID().replaceAll("-", "").padEnd(64, "0"),
    mime: "application/pdf",
    extension: "pdf",
    key: `qc-attachments/incoming/sync-test/${crypto.randomUUID()}.pdf`,
});

type Save = Partial<Pick<ArrivalIncomingInput, "delivery_note_number" | "delivery_note_date" | "destination_warehouse_slug" | "destination_overrides" | "notes">> & {
    qty?: number;
    files?: StoredArrivalFile[];
};

/** One shipment save as T8 runs it: PO lock, shipment lock, then the sync, all in one transaction. */
const save = (po: TrackingPoFixture, shipment: { id: string; slug: string; reference: string | null }, destination: string, over: Save = {}) =>
    prisma.$transaction(async (tx) => {
        await lockPurchaseOrder(tx, po.po_id);
        const locked = await lockArrivalShipment(tx, shipment.id);
        return syncShipmentIncoming(tx, {
            poId: po.po_id,
            shipment: { id: locked.id, slug: locked.slug, reference: locked.reference },
            items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: new Prisma.Decimal(over.qty ?? 60) }],
            destination_warehouse_slug: over.destination_warehouse_slug ?? destination,
            destination_overrides: over.destination_overrides ?? [],
            delivery_note_number: over.delivery_note_number ?? "SJ-001",
            delivery_note_date: over.delivery_note_date ?? "2026-12-12",
            ...(over.notes !== undefined && { notes: over.notes }),
            shipped_on_set: null,
            actor: ACTOR,
            incomingId: crypto.randomUUID(),
            files: over.files ?? [],
        });
    }, { timeout: 30_000 });

const seedOpenShipment = async (qty = 60) => {
    const po = await seedCountPo(100);
    const destination = await seedCoverageWarehouse();
    const shipment = await seedShipment(po, { reference: "SH-01", shipped_on: day("2026-12-12"), items: [{ index: 0, qty }] });
    return { po, destination, shipment };
};

const incomingOf = (shipmentId: string) =>
    prisma.qCIncoming.findUniqueOrThrow({
        where: { tracking_shipment_id: shipmentId },
        include: { items: true, attachments: { where: { deleted_at: null } } },
    });

describe("AC2 BR2: the first save with a document creates the incoming", () => {
  test("creates one AWAITING_RECEIPT DIRECT incoming with the shipment items, destination, SJ fields and the file", async () => {
    const { po, destination, shipment } = await seedOpenShipment();

    const result = await save(po, shipment, destination, { files: [storedFile("PACKING_LIST", "pl.pdf")] });

    expect(result.created).toBe(true);
    const incoming = await incomingOf(shipment.id);
    expect(incoming.status).toBe("AWAITING_RECEIPT");
    expect(incoming.coverage_rule).toBe("DIRECT");
    expect(incoming.version).toBe(1);
    expect(incoming.delivery_note_number).toBe("SJ-001");
    expect(incoming.items).toHaveLength(1);
    expect(Number(incoming.items[0]!.delivery_note_qty)).toBe(60);
    expect(Number(incoming.items[0]!.allocated_qty)).toBe(60);
    expect(incoming.items[0]!.destination_kind).toBe("RM");
    expect(incoming.attachments.map((row) => row.document_type)).toEqual(["PACKING_LIST"]);
  });

  test("a first save without a file creates no incoming and answers QC_ARRIVAL_DOCUMENT_REQUIRED", async () => {
    const { po, destination, shipment } = await seedOpenShipment();

    await expect(save(po, shipment, destination)).rejects.toMatchObject({ code: "QC_ARRIVAL_DOCUMENT_REQUIRED" });

    expect(await prisma.qCIncoming.count({ where: { tracking_shipment_id: shipment.id } })).toBe(0);
  });
});

describe("AC7 BR5: a later save syncs the incoming in the same transaction", () => {
  test("changes the quantity from 60 to 50, replaces the items, adds the new file, and increments the version", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });
    const before = await incomingOf(shipment.id);

    const result = await save(po, shipment, destination, { qty: 50, delivery_note_number: "SJ-002", delivery_note_date: "2026-12-13", files: [storedFile("PACKING_LIST", "pl.pdf")] });

    expect(result.created).toBe(false);
    expect(result.incoming.id).toBe(before.id);
    const after = await incomingOf(shipment.id);
    expect(after.status).toBe("AWAITING_RECEIPT");
    expect(after.version).toBe(before.version + 1);
    expect(after.delivery_note_number).toBe("SJ-002");
    expect(after.delivery_note_date?.toISOString().slice(0, 10)).toBe("2026-12-13");
    expect(after.items).toHaveLength(1);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(50);
    expect(Number(after.items[0]!.allocated_qty)).toBe(50);
    expect(after.attachments).toHaveLength(2);
  });

  test("a save without a new file keeps the stored files", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });

    await save(po, shipment, destination, { qty: 40 });

    const after = await incomingOf(shipment.id);
    expect(after.attachments).toHaveLength(1);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(40);
  });

  test("the destination warehouse is synced", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });
    // The main RM mark moves to a new holder; the save that names the new holder syncs the destination (BR13, BR44).
    const other = await seedCoverageWarehouse();

    await save(po, shipment, destination, { destination_warehouse_slug: other });

    const after = await incomingOf(shipment.id);
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: other }, select: { id: true } });
    expect(after.items[0]!.destination_warehouse_id).toBe(warehouse.id);
  });

  test("the incoming own quantity is not counted against its room: 60 can rise to 100, 101 is refused and nothing changes", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });

    await save(po, shipment, destination, { qty: 100 });
    await expect(save(po, shipment, destination, { qty: 101 })).rejects.toMatchObject({ statusCode: 422, code: "ARRIVAL_ROOM_EXCEEDED" });

    const after = await incomingOf(shipment.id);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(100);
    expect(after.version).toBe(2);
  });

  test("a refused destination rolls the whole save back", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });

    await expect(save(po, shipment, destination, { qty: 30, destination_warehouse_slug: "no-such-warehouse" })).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

    const after = await incomingOf(shipment.id);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(60);
    expect(after.version).toBe(1);
  });
});

describe("a posted incoming is not synced", () => {
  test("an incoming outside AWAITING_RECEIPT answers QC_STATE_INVALID and keeps its data", async () => {
    const { po, destination, shipment } = await seedOpenShipment();
    await save(po, shipment, destination, { files: [storedFile()] });
    await prisma.qCIncoming.update({ where: { tracking_shipment_id: shipment.id }, data: { status: "CANCELLED", cancel_reason: "Test", cancelled_by: "sync@test.local", cancelled_at: new Date() } });

    await expect(save(po, shipment, destination, { qty: 50 })).rejects.toMatchObject({ code: "QC_STATE_INVALID" });

    const after = await incomingOf(shipment.id);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(60);
    expect(after.version).toBe(1);
  });
});

describe("AC26: an incoming made by the old Tandai Tiba follows its shipment", () => {
  test("a quantity change of the shipment changes that AWAITING_RECEIPT incoming", async () => {
    const po = await seedCountPo(100);
    const destination = await seedCoverageWarehouse();
    const { shipment, incomingSlug } = await arriveShipmentOf(po, 60, destination);
    // The release migration clears arrived_on of an incoming that has no receipt (data.md → Data migration step 3).
    await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { arrived_on: null } });
    const before = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { version: true } });

    await save(po, shipment, destination, { qty: 45 });

    const after = await incomingOf(shipment.id);
    expect(after.slug).toBe(incomingSlug);
    expect(Number(after.items[0]!.delivery_note_qty)).toBe(45);
    expect(after.version).toBe(before.version + 1);
  });
});

describe("AC27: two parallel saves of one shipment make exactly one incoming", () => {
  test("each adds one file: one incoming, both files, version 2", async () => {
    const { po, destination, shipment } = await seedOpenShipment();

    const results = await Promise.all([
      save(po, shipment, destination, { files: [storedFile("DELIVERY_NOTE", "a.pdf")] }),
      save(po, shipment, destination, { files: [storedFile("PACKING_LIST", "b.pdf")] }),
    ]);

    expect(results.filter((row) => row.created)).toHaveLength(1);
    expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(1);
    const incoming = await incomingOf(shipment.id);
    expect(incoming.attachments).toHaveLength(2);
    expect(incoming.version).toBe(2);
  });
});

describe("checkArrivalFiles: a shipment edit may add no file", () => {
  test("allowEmpty accepts zero files; the default still refuses them", () => {
    expect(() => checkArrivalFiles({ sj_files: [] })).toThrow();
    expect(checkArrivalFiles({ sj_files: [] }, { allowEmpty: true })).toEqual([]);
  });
});
