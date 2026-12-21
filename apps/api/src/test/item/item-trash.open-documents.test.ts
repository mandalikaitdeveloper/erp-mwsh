import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { cleanupItemQcPos, seedItemOrderedPo } from "../purchase/po/po-item-qc.fixture.js";
import { cleanupTracking } from "../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../purchase/tracking/tracking.shipping.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../qc/incoming/incoming.fixture.js";
import { recordSplit, splitBody } from "../qc/incoming/incoming.split-decision.fixture.js";
import { cleanupPenyerahan, receiveAll, seedWaitingLot, sendOver } from "../qc/penyerahan/penyerahan.fixture.js";
import { cleanupQcRows } from "../qc/qc.fixture.js";
import { cleanupQcItemFixture, countAllLots, receiveAtQc, seedItemQcContext, seedMainWarehouses, shipToQc, type MainWarehouses } from "../qc/qc-item.fixture.js";
import { TEST_STAFF_ID } from "../setup.js";

// S4-2b T18 (BR30, D11, D14): the item Trash move is refused with 409 ITEM_HAS_OPEN_PURCHASE while an open document names the item:
// (1) a PO line of a DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED PO, (2) a QC incoming item of an incoming in
// AWAITING_RECEIPT, QUANTITY_CHECK, or QUALITY_CHECK, (3) a LOAN goods issue in POSTED or PARTIALLY_RETURNED, (4) a line of a
// `Penyerahan` that is not RECEIVED, REJECTED, or CANCELLED (T8, N5). Every move goes through the route (L558). Restore and the permanent delete keep ITEM_HAS_PURCHASE. AC36, AC37,
// AC44, AC66, and the held-lock race of N10 (L381): a Trash move and a goods issue serialize on the item row.
// bun test --serial src/test/item/item-trash.open-documents.test.ts
const ACTOR = "item-trash-open-documents@test.local";

fakeS3Storage();

let token = "";
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const trash = (type: "rm" | "fg", id: string) => app.request(`/api/app/item/${type}/${id}`, { method: "DELETE", headers: headers() });
const restore = (id: string) => app.request(`/api/app/item/rm/${id}/restore`, { method: "PATCH", headers: headers() });
const permanent = (id: string) => app.request(`/api/app/item/rm/${id}/permanent`, { method: "DELETE", headers: headers() });
const deletedAt = async (id: string) => (await prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } })).deleted_at;

let warehouses: MainWarehouses;
const cleanupAll = async () => {
    // A REJECT decision (`rejectAllLots`) opens a reject follow-up and writes baris cacat, which restrict their decision; the issue lot cleanup of
    // `cleanupPenyerahan` knows neither, so the full QC row cleanup (it truncates the guarded tables) goes first.
    await cleanupQcRows();
    // The tracking shipments of `shipToQc` restrict their PO lines, and `cleanupPenyerahan` deletes the PO lines of the PIQC- fixtures: tracking goes first.
    await cleanupTracking();
    await cleanupShipping();
    await cleanupPenyerahan();
    await cleanupQcIncoming();
    await cleanupQcItemFixture();
    await cleanupItemQcPos();
    await ensureQcWarehouse();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
};
beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["item:rm:read", "item:rm:delete", "item:fg:read", "item:fg:delete"], is_system: false, email: ACTOR });
});
beforeEach(async () => {
    await cleanupAll();
    warehouses = await seedMainWarehouses();
});
afterEach(cleanupAll);
afterAll(cleanupAll);

const incomingStatus = async (slug: string) => (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { status: true } })).status;

/** Decides every counted lot REJECT in full: the incoming completes and no `Penyerahan` is open. */
const rejectAllLots = async (incomingSlug: string) => {
    // The endpoint takes no free split since final-decision: `recordSplit` decides one lot per call, on the current incoming version.
    const lots = (await incomingService.detail(incomingSlug, SYSTEM_ACTOR)).items!.flatMap((item) => item.lots);
    for (const lot of lots) {
        const current = await incomingService.detail(incomingSlug, SYSTEM_ACTOR);
        const fresh = current.items!.flatMap((item) => item.lots).find((row) => row.slug === lot.slug)!;
        await recordSplit(incomingSlug, splitBody(current, fresh, { good: 0, reject: fresh.hold_qty, reason: "Reject fixture" }), SYSTEM_ACTOR);
    }
};

const expectOpenPurchase = async (response: Response) => {
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "ITEM_HAS_OPEN_PURCHASE" });
};

describe("AC36: an open PO line keeps the item out of Trash (BR30 rule 1)", () => {
    test("ORDERED PO line → 409 and the item stays live; after RECEIVED and INSPECTION_COMPLETED the move passes", async () => {
        const ctx = await seedItemQcContext({ ordered: [3] });
        const id = ctx.po.item_ids[0]!;

        await expectOpenPurchase(await trash("rm", id));
        expect(await deletedAt(id)).toBeNull();

        const created = await shipToQc(ctx, 3);
        await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);
        await countAllLots(created.slug);
        await rejectAllLots(created.slug);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { status: true } })).toEqual({ status: "RECEIVED" });
        expect(await incomingStatus(created.slug)).toBe("INSPECTION_COMPLETED");

        const moved = await trash("rm", id);

        expect(moved.status).toBe(200);
        expect(await deletedAt(id)).not.toBeNull();
    });

    test.each(["DRAFT", "PENDING_APPROVAL", "PARTIALLY_RECEIVED"] as const)("a %s PO line keeps the item live", async (status) => {
        const po = await seedItemOrderedPo([3]);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status } });

        await expectOpenPurchase(await trash("rm", po.item_ids[0]!));
        expect(await deletedAt(po.item_ids[0]!)).toBeNull();
    });
});

describe("AC37: an open QC incoming item keeps the item out of Trash (BR30 rule 2)", () => {
    test("a RECEIVED PO with an incoming in AWAITING_RECEIPT, QUANTITY_CHECK, or QUALITY_CHECK → 409; INSPECTION_COMPLETED passes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const id = ctx.po.item_ids[0]!;
        const created = await shipToQc(ctx, 100);
        // The PO line rule (1) stays out of this test: the PO is RECEIVED, only the incoming (rule 2) is open.
        await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { status: "RECEIVED" } });
        expect(await incomingStatus(created.slug)).toBe("AWAITING_RECEIPT");
        await expectOpenPurchase(await trash("rm", id));
        // The receive needs an open PO; the receipt then makes it RECEIVED again.
        await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { status: "ORDERED" } });

        await receiveAtQc(ctx, created.slug, [{ qty: 100 }]);
        expect(await incomingStatus(created.slug)).toBe("QUANTITY_CHECK");
        await expectOpenPurchase(await trash("rm", id));

        await countAllLots(created.slug);
        expect(await incomingStatus(created.slug)).toBe("QUALITY_CHECK");
        await expectOpenPurchase(await trash("rm", id));
        expect(await deletedAt(id)).toBeNull();

        await rejectAllLots(created.slug);
        expect(await incomingStatus(created.slug)).toBe("INSPECTION_COMPLETED");

        expect((await trash("rm", id)).status).toBe(200);
    });

    test("a CANCELLED PO without an open incoming does not block", async () => {
        const po = await seedItemOrderedPo([100]);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        expect((await trash("rm", po.item_ids[0]!)).status).toBe(200);
    });
});

/** A received, counted, and fully GOOD decided lot of `SHR-10` (RM, 3 ROLL). A full LOAN of it leaves no open Penyerahan. */
const loanBody = (lot: { slug: string; version: number }, qty: number) => ({
    type: "LOAN" as const, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC",
    custodian_location: "Lab R&D", due_date: jakartaDate(7), idempotency_key: crypto.randomUUID(),
    items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "GOOD" as const, qty }],
});

/** A counted lot of `SHR-10` (RM, 3 PCS) in Gudang QC with GOOD 3 (decision written at lot and ledger level, as the Penyerahan suites do). */
const seedGoodLot = async () => {
    const lot = await seedWaitingLot({ qty: 3, good: 3 });
    return { lot, itemId: lot.item_id, lotSlug: lot.lot_slug };
};

describe("AC44: an open LOAN goods issue keeps the item out of Trash (BR30 rule 3)", () => {
    test("LOAN PARTIALLY_RETURNED → 409 and nothing changes; after the settlement the move passes", async () => {
        const counted = await seedGoodLot();
        const itemId = counted.itemId;
        const lot = () => prisma.qCLot.findUniqueOrThrow({ where: { slug: counted.lotSlug } });
        const created = await issueService.create(loanBody(await lot(), 3), SYSTEM_ACTOR);
        const returned = await issueService.recordReturns(created.issue.slug, {
            expected_version: created.issue.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: created.issue.items![0]!.slug, qty: 1, expected_lot_version: (await lot()).version }],
        }, SYSTEM_ACTOR);
        expect(returned.issue.status).toBe("PARTIALLY_RETURNED");
        // The return puts the goods back for a quality check, which reopens the incoming (rule 2). Complete it, so that only rule 3 is under test.
        await prisma.qCIncoming.updateMany({ where: { lots: { some: { slug: counted.lotSlug } } }, data: { status: "INSPECTION_COMPLETED" } });

        await expectOpenPurchase(await trash("rm", itemId));
        expect(await deletedAt(itemId)).toBeNull();

        const settled = await issueService.recordSettlements(created.issue.slug, {
            expected_version: returned.issue.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai",
            event_items: [{ issue_item_slug: created.issue.items![0]!.slug, qty: 2, expected_lot_version: (await lot()).version }],
        }, SYSTEM_ACTOR);
        expect(settled.issue.status).toBe("SETTLED");
        await prisma.qCIncoming.updateMany({ where: { lots: { some: { slug: counted.lotSlug } } }, data: { status: "INSPECTION_COMPLETED" } });

        expect((await trash("rm", itemId)).status).toBe(200);
        expect(await deletedAt(itemId)).not.toBeNull();
    });
});


describe("AC66: an open Penyerahan item keeps the item out of Trash (BR30 rule 4)", () => {
    test("SENT item of the lot → 409 and the item stays live; after the warehouse receives it the move passes", async () => {
        const { lot, itemId } = await seedGoodLot();
        const sent = await sendOver([{ lot, qty: 3 }]);
        expect(await prisma.qCHandoverItem.count({ where: { lot: { item_id: itemId }, handover: { status: "SENT" } } })).toBe(1);

        await expectOpenPurchase(await trash("rm", itemId));
        expect(await deletedAt(itemId)).toBeNull();

        await receiveAll(sent.slug);
        expect(await prisma.qCHandoverItem.count({ where: { lot: { item_id: itemId }, handover: { status: "SENT" } } })).toBe(0);

        expect((await trash("rm", itemId)).status).toBe(200);
        expect(await deletedAt(itemId)).not.toBeNull();
    });
});

describe("BR30: restore and the permanent delete do not change", () => {
    test("a Trash item with an open PO line restores; its permanent delete keeps 409 ITEM_HAS_PURCHASE", async () => {
        const po = await seedItemOrderedPo([3]);
        const id = po.item_ids[0]!;
        await prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });

        const permanentResponse = await permanent(id);

        expect(permanentResponse.status).toBe(409);
        expect(await permanentResponse.json()).toMatchObject({ code: "ITEM_HAS_PURCHASE" });
        expect((await restore(id)).status).toBe(200);
        expect(await deletedAt(id)).toBeNull();
    });
});

describe("N10 (L381): a Trash move and a goods issue serialize on the item row", () => {
    const holdItemRow = (itemId: string) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`; });
    const lotOf = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug } });

    test("the issue queues first: the LOAN commits, then the Trash move sees it and answers 409", async () => {
        const counted = await seedGoodLot();
        const itemId = counted.itemId;
        const held = await holdItemRow(itemId);

        const issue = issueService.create(loanBody(await lotOf(counted.lotSlug), 3), SYSTEM_ACTOR).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitForLockWaiters(1);
        const moved = trash("rm", itemId);
        try {
            await waitForLockWaiters(2);
        } finally {
            await held.release();
        }
        const issued = await issue;
        const response = await moved;

        expect(issued.ok).toBe(true);
        await expectOpenPurchase(response);
        expect(await deletedAt(itemId)).toBeNull();
        expect(await prisma.qCIssue.count({ where: { type: "LOAN", status: "POSTED", items: { some: { lot: { item_id: itemId } } } } })).toBe(1);
    });

    test("the Trash move queues first: it commits, then the issue is refused and nothing posts", async () => {
        const counted = await seedGoodLot();
        const itemId = counted.itemId;
        const held = await holdItemRow(itemId);

        const moved = trash("rm", itemId);
        await waitForLockWaiters(1);
        const issue = issueService.create(loanBody(await lotOf(counted.lotSlug), 3), SYSTEM_ACTOR).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        try {
            await waitForLockWaiters(2);
        } finally {
            await held.release();
        }
        const response = await moved;
        const issued = await issue;

        expect(response.status).toBe(200);
        expect(issued.ok).toBe(false);
        expect(await deletedAt(itemId)).not.toBeNull();
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot: { item_id: itemId } } } } })).toBe(0);
    });
});
