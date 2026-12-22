import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseNotificationListSchema, ResponseNotificationSchema, ResponseNotificationUnreadCountSchema } from "@erp/shared/me/notification/notification.schema";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs, dataOf, codeOf, getJson, postJson } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { cleanupQcCoverageWarehouses, cleanupQcRows, seedCountCorrection, seedCountNotification } from "../../qc/qc.fixture.js";
import { cleanupReceiptFixtures, seedLegacyReceipt, seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import { seedItemCountCorrection, seedItemReceipt } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupTracking, seedItemTrackingPo, seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupPaymentFixtures, cleanupRecipientAccounts, seedPaymentPo, seedRecipientAccount, type PaymentPoFixture } from "../../purchase/po/payment/payment.fixture.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { RequestUser } from "../../../types/index.js";
import { unlinkFromShipment } from "../../qc/qc-item.fixture.js";
import { cleanupCoverage, incomingOf, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { cleanupQcIncoming, jakartaDate, saveShipmentDocuments } from "../../qc/incoming/incoming.fixture.js";
import { day } from "../../purchase/tracking/tracking.fixture.js";

// BR31, BR32: the bell routes. Self-service under `me/` (S01 exception): own-row scope instead of 403.
const IMPORT_PREFIX = "ntf-rt-imp";
const LOCAL_PREFIX = "ntf-rt-loc";
const BASE = "/api/app/me/notifications";
const IMPORT_READ = "purchase:po:import:read";
const LOCAL_READ = "purchase:po:local:read";
const MESSAGE = "Pembayaran tercatat, cek PO Tracking produksi";

type Account = { id: string; email: string };
let importPo: PaymentPoFixture;
let localPo: PaymentPoFixture;
let reader: Account;
let other: Account;
const slugs = {} as Record<"ra" | "rb" | "rc" | "rl" | "oa", string>;

const tokenFor = (account: Account, perms: string[], isSystem = false) =>
    encryptAccess({ sub: account.id, role: "staff", perms, is_system: isSystem, email: account.email });

async function addPayment(poId: string, slug: string): Promise<string> {
    const row = await prisma.purchaseOrderPayment.create({
        data: { slug, po_id: poId, amount: 100, amount_idr: 100, paid_on: new Date("2026-01-06T00:00:00.000Z"), source: "MANUAL", idempotency_key: randomUUID(), request_hash: "0".repeat(64), created_by: "ntf-rt@test.local" },
        select: { id: true },
    });
    return row.id;
}

async function addNotification(account: Account, po: PaymentPoFixture, category: string, paymentId: string, createdAt: Date): Promise<string> {
    const row = await prisma.notification.create({
        data: { slug: `ntf-rt-${randomUUID()}`, account_id: account.id, type: "PO_PAYMENT_RECORDED", po_id: po.id, payment_id: paymentId, category, created_at: createdAt },
        select: { slug: true },
    });
    return row.slug;
}

beforeAll(async () => {
    await cleanupRecipientAccounts("ntf-rt");
    importPo = await seedPaymentPo(IMPORT_PREFIX, { source: "IMPORT" });
    localPo = await seedPaymentPo(LOCAL_PREFIX, { source: "LOCAL" });
    reader = await seedRecipientAccount("ntf-rt", "reader", [IMPORT_READ, LOCAL_READ], { user: "active" });
    other = await seedRecipientAccount("ntf-rt", "other", [IMPORT_READ], { user: "active" });
    const pa = await addPayment(importPo.id, "ntf-rt-pay-a");
    const pb = await addPayment(importPo.id, "ntf-rt-pay-b");
    const pc = await addPayment(importPo.id, "ntf-rt-pay-c");
    const pl = await addPayment(localPo.id, "ntf-rt-pay-l");
    const t = (minute: number) => new Date(`2026-06-01T10:0${minute}:00.000Z`);
    slugs.ra = await addNotification(reader, importPo, "IMPORT", pa, t(0));
    // rb and rc share one created_at: the id breaks the tie (order created_at DESC, id DESC).
    slugs.rb = await addNotification(reader, importPo, "IMPORT", pb, t(1));
    slugs.rc = await addNotification(reader, importPo, "IMPORT", pc, t(1));
    slugs.rl = await addNotification(reader, localPo, "LOCAL", pl, t(2));
    slugs.oa = await addNotification(other, importPo, "IMPORT", pa, t(0));
});
beforeEach(async () => {
    // Only the rows of this file (slug prefix of `addNotification`).
    await prisma.notification.updateMany({ where: { slug: { startsWith: "ntf-rt-" } }, data: { read_at: null } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "ntf-rt-" } } });
});
afterAll(async () => {
    await cleanupPaymentFixtures(IMPORT_PREFIX);
    await cleanupPaymentFixtures(LOCAL_PREFIX);
    await cleanupRecipientAccounts("ntf-rt");
    await cleanupActAsPair();
});

const readAtOf = async (slug: string): Promise<Date | null> => (await prisma.notification.findUniqueOrThrow({ where: { slug }, select: { read_at: true } })).read_at;
const idOf = async (slug: string): Promise<string> => (await prisma.notification.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;

describe("401: every route needs a token", () => {
    test("GET /", async () => { expect((await getJson(BASE)).status).toBe(401); });
    test("GET /unread-count", async () => { expect((await getJson(`${BASE}/unread-count`)).status).toBe(401); });
    test("POST /:slug/read", async () => { expect((await postJson(`${BASE}/${slugs.ra}/read`, {})).status).toBe(401); });
});

describe("GET /api/app/me/notifications", () => {
    test("lists own rows newest first: created_at DESC, then id DESC; take defaults to 50", async () => {
        const res = await getJson(BASE, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]));
        const body = ResponseNotificationListSchema.parse(await dataOf(res));

        expect(res.status).toBe(200);
        const [idB, idC] = [await idOf(slugs.rb), await idOf(slugs.rc)];
        const tied = idB > idC ? [slugs.rb, slugs.rc] : [slugs.rc, slugs.rb];
        expect(body.items.map((item) => item.slug)).toEqual([slugs.rl, ...tied, slugs.ra]);
        expect(body).toMatchObject({ total: 4, page: 1, take: 50 });
    });

    test("the row carries the fixed message, the PO, and the payment amount and currency", async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]))));

        const row = body.items.find((item) => item.slug === slugs.rl);
        expect(row).toMatchObject({ type: "PO_PAYMENT_RECORDED", message: MESSAGE, read_at: null, po: { slug: localPo.slug }, payment: { amount: 100 } });
        expect(typeof row?.payment?.currency).toBe("string");
        expect(row?.count_difference ?? null).toBeNull();
    });

    test("page and take page through the rows in the same order", async () => {
        const token = await tokenFor(reader, [IMPORT_READ, LOCAL_READ]);

        const page1 = ResponseNotificationListSchema.parse(await dataOf(await getJson(`${BASE}?page=1&take=2`, token)));
        const page2 = ResponseNotificationListSchema.parse(await dataOf(await getJson(`${BASE}?page=2&take=2`, token)));

        expect(page1.items).toHaveLength(2);
        expect(page2.items).toHaveLength(2);
        expect(page1.items[0]!.slug).toBe(slugs.rl);
        expect(page2.items[1]!.slug).toBe(slugs.ra);
        expect(new Set([...page1.items, ...page2.items].map((item) => item.slug)).size).toBe(4);
    });

    test("S01 exception: a token with no permission gets 200 and an empty list, not 403", async () => {
        const res = await getJson(BASE, await tokenFor(reader, []));

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ items: [], total: 0 });
    });

    test("S05: another account's rows are not listed", async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(other, [IMPORT_READ]))));

        expect(body.items.map((item) => item.slug)).toEqual([slugs.oa]);
    });

    test("AC39, AB4: a token that lost the import read does not list the import rows", async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(reader, [LOCAL_READ]))));

        expect(body.items.map((item) => item.slug)).toEqual([slugs.rl]);
        expect(body.total).toBe(1);
    });

    test("a system position reads every category of its own rows", async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(reader, [], true))));

        expect(body.total).toBe(4);
    });

    test("422 for a bad take and for an unknown query field", async () => {
        const token = await tokenFor(reader, [IMPORT_READ]);

        expect((await getJson(`${BASE}?take=0`, token)).status).toBe(422);
        expect((await getJson(`${BASE}?account_id=${other.id}`, token)).status).toBe(422);
    });
});

describe("GET /api/app/me/notifications/unread-count", () => {
    test("counts own unread rows in the readable categories", async () => {
        const res = await getJson(`${BASE}/unread-count`, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]));

        expect(res.status).toBe(200);
        expect(ResponseNotificationUnreadCountSchema.parse(await dataOf(res))).toEqual({ unread_count: 4 });
    });

    test("a read row leaves the count", async () => {
        await prisma.notification.update({ where: { slug: slugs.ra }, data: { read_at: new Date() } });

        const body = ResponseNotificationUnreadCountSchema.parse(await dataOf(await getJson(`${BASE}/unread-count`, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]))));

        expect(body.unread_count).toBe(3);
    });

    test("AC39, AB4: a lost category read lowers the count", async () => {
        const body = ResponseNotificationUnreadCountSchema.parse(await dataOf(await getJson(`${BASE}/unread-count`, await tokenFor(reader, [LOCAL_READ]))));

        expect(body.unread_count).toBe(1);
    });

    test("a token with no permission gets 200 and 0", async () => {
        const res = await getJson(`${BASE}/unread-count`, await tokenFor(reader, []));

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toEqual({ unread_count: 0 });
    });
});

describe("QC_COUNT_DIFFERENCE rows (lot-inspection BR34, AC39, AB7)", () => {
    let buyer: Account;
    let po: Awaited<ReturnType<typeof seedItemTrackingPo>>;

    beforeAll(async () => {
        buyer = await seedRecipientAccount("ntf-rt", "buyer", [LOCAL_READ], { user: "active" });
        po = await seedItemTrackingPo({ quantities: [200, 50], category: "LOCAL", units: ["PCS", "KG"] });
        const shipment = await seedShipment(po, { transport_method: "Udara", reference: "AWB-1", items: [{ index: 0, qty: 100 }] });
        const seedRow = async (index: 0 | 1, received: number, actual: number, minute: number) => {
            const receipt = await seedItemReceipt(po, { item_index: index, qty: received });
            const seeded = await seedItemCountCorrection(po, receipt, actual);
            await seedCountNotification({ count_id: seeded.count_id, po_id: po.po_id, account_id: buyer.id, created_at: new Date(`2026-06-02T10:0${minute}:00.000Z`) });
            return seeded;
        };
        const shipped = await seedRow(0, 100, 160, 1);
        await seedRow(1, 50, 49.4, 0);
        await prisma.qCIncoming.update({ where: { id: shipped.incoming_id }, data: { tracking_shipment_id: shipment.id } });
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: shipped.incoming_id }, data: { uom_snapshot: "PCS" } });
    });
    afterAll(async () => {
        await cleanupQcRows();
        await cleanupReceiptFixtures();
        await cleanupTracking();
        await cleanupQcCoverageWarehouses();
    });

    test("AC39: a row names the transport, the shipment, the item, the unit, and the signed difference, and has no payment", async () => {
        const res = await getJson(BASE, await tokenFor(buyer, [LOCAL_READ]));
        const body = ResponseNotificationListSchema.parse(await dataOf(res));
        const items = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.po_id }, select: { id: true, item: { select: { name: true, unit: { select: { name: true } } } } } });
        const item = (index: 0 | 1) => items.find((row) => row.id === po.po_item_ids[index])!;

        expect(res.status).toBe(200);
        expect(body.items).toHaveLength(2);
        expect(body.items[0]).toMatchObject({
            type: "QC_COUNT_DIFFERENCE", message: "Selisih hitung QC", payment: null, read_at: null, po: { slug: po.po_slug },
            count_difference: { transport_method: "Udara", shipment_reference: "AWB-1", item_name: item(0).item!.name, unit: "PCS", difference_qty: 60 },
        });
        // An Incoming without a shipment has no transport. Without a unit snapshot the unit is the unit of the item.
        expect(body.items[1]).toMatchObject({
            payment: null, count_difference: { transport_method: null, shipment_reference: null, unit: item(1).item!.unit?.name ?? null, difference_qty: -0.6 },
        });
    });

    test("AC39: a click marks the row read and answers the same difference", async () => {
        const token = await tokenFor(buyer, [LOCAL_READ]);
        const [first] = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, token))).items;

        const res = await postJson(`${BASE}/${first!.slug}/read`, {}, token);
        const row = ResponseNotificationSchema.parse(await dataOf(res));

        expect(res.status).toBe(200);
        expect(row.read_at).not.toBeNull();
        expect(row.count_difference).toEqual(first!.count_difference);
        const unread = ResponseNotificationUnreadCountSchema.parse(await dataOf(await getJson(`${BASE}/unread-count`, token)));
        expect(unread.unread_count).toBe(1);
    });

    test("BE-SEC-03: a count row of a lot without its item is skipped; the total is the same on every page", async () => {
        const token = await tokenFor(buyer, [LOCAL_READ]);
        // A real old RM lot (rm_id, no item_id) is the lot without its item. Its notification is the newest row, so it sits on page 1.
        const oldPo = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        const seededReceipt = await seedLegacyReceipt(oldPo, [{ item_index: 0, qty: 100 }]);
        const receiptItem = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: seededReceipt.receipt_slug } } });
        const oldCount = await seedCountCorrection({
            po_id: oldPo.po_id, po_item_id: oldPo.po_item_ids[0]!, rm_id: oldPo.rm_ids[0]!, destination_warehouse_id: oldPo.warehouse_id,
            receipt_id: receiptItem.receipt_id, receipt_item_id: receiptItem.id, received_qty: 100,
        }, 98);
        await seedCountNotification({ count_id: oldCount.count_id, po_id: oldPo.po_id, account_id: buyer.id, created_at: new Date("2026-06-02T10:09:00.000Z") });

        const page1 = await getJson(`${BASE}?page=1&take=1`, token);
        const page2 = await getJson(`${BASE}?page=2&take=1`, token);
        const all = await getJson(BASE, token);

        expect([page1.status, page2.status, all.status]).toEqual([200, 200, 200]);
        const first = ResponseNotificationListSchema.parse(await dataOf(page1));
        const second = ResponseNotificationListSchema.parse(await dataOf(page2));
        const whole = ResponseNotificationListSchema.parse(await dataOf(all));
        expect(whole.items).toHaveLength(2);
        expect(first.total).toBe(2);
        expect(second.total).toBe(2);
        expect(first.items).toHaveLength(1);
        expect(second.items).toHaveLength(1);
        expect(first.items[0]!.slug).toBe(whole.items[0]!.slug);
        expect(second.items[0]!.slug).toBe(whole.items[1]!.slug);
    });

    test("AB7: a token without the read key of the PO category does not list the rows", async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(buyer, [IMPORT_READ]))));

        expect(body).toMatchObject({ items: [], total: 0 });
    });
});

describe("QC_RECEIVE_DIFFERENCE rows (receive-quantity-difference BR4, BR8, AB4)", () => {
    const W1_KEYS = ["qc:incoming:read", "qc:incoming:receive", "qc:category:local:read", LOCAL_READ, "purchase:po:local:receive", "purchase:tracking:read"];
    const REASON = "Supplier kirim lebih";
    let recipient: Account;
    let w1: RequestUser;
    type Target = { slug: string; po_id: string; po_item_slugs: string[]; po_item_ids: string[] };
    type Row = { index: number; qty: number; reason?: string; confirm?: boolean };

    beforeAll(async () => {
        recipient = await seedRecipientAccount("ntf-rt", "rcv", ["purchase:tracking:read", LOCAL_READ], { user: "active" });
        const writer = await seedRecipientAccount("ntf-rt", "rcv-w1", W1_KEYS, { user: "active" });
        w1 = { id: writer.id, role: "staff", perms: W1_KEYS, is_system: false, email: writer.email };
    });
    const cleanup = async () => {
        await cleanupCoverage();
        await cleanupQcIncoming();
    };
    beforeEach(cleanup);
    afterEach(cleanup);

    /** SH-01 (Darat): item A 100 kg and item B 50 kg, arrived and not received. */
    const arrivedSh01 = async (): Promise<Target & { shipment_slug: string }> => {
        const po = await seedCountPo(100, 50);
        const shipment = await seedShipment(po, { reference: "SH-01", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 100 }, { index: 1, qty: 50 }] });
        await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { transport_method: "LAND" } });
        const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: await seedCoverageWarehouse(), delivery_note_number: "SJ-01", delivery_note_date: jakartaDate() });
        return { slug: arrival.qc_incoming.slug, po_id: po.po_id, po_item_slugs: po.po_item_slugs, po_item_ids: po.po_item_ids, shipment_slug: shipment.slug };
    };
    /**
     * An Incoming without a shipment: item A SJ 150 and allocated 100 (the ordered rest), item B allocated 50. Back-merge T6: the
     * shipment save of 100 and 50 makes it, then the link is cut and item A gets the SJ 150 (the LEGACY create is gone on staging).
     */
    const allocatedOnly = async (): Promise<Target> => {
        const arrived = await arrivedSh01();
        await unlinkFromShipment(arrived.slug, [{ po_item_id: arrived.po_item_ids[0]!, qty: 150 }]);
        return { slug: arrived.slug, po_id: arrived.po_id, po_item_slugs: arrived.po_item_slugs, po_item_ids: arrived.po_item_ids };
    };
    const receive = async (target: Target, rows: Row[]) => {
        const current = await incomingOf(target.slug);
        await incomingService.receive(target.slug, {
            expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: rows.map((row) => ({
                po_item_slug: target.po_item_slugs[row.index]!, received_qty: row.qty,
                ...(row.reason !== undefined && { over_receipt_reason: row.reason }), ...(row.confirm !== undefined && { confirm_over_tolerance: row.confirm }),
            })),
        }, w1);
    };
    /** The item name and unit as the QC Incoming detail shows them. */
    const itemOf = async (target: Target, index: number) => {
        const item = await prisma.qCIncomingItem.findFirstOrThrow({
            where: { incoming: { slug: target.slug }, po_item_id: target.po_item_ids[index]! },
            select: { uom_snapshot: true, po_item: { select: { item: { select: { name: true, unit: { select: { name: true } } } } } } },
        });
        // Back-merge T6: the name and unit of the item of the PO line (BR29), as the detail shows them; there is no RM name snapshot.
        const named = item.po_item!.item!;
        return { item_name: named.name, unit: item.uom_snapshot ?? named.unit?.name ?? null };
    };
    const listOne = async () => {
        const body = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, await tokenFor(recipient, [LOCAL_READ]))));
        const rows = body.items.filter((item) => item.type === "QC_RECEIVE_DIFFERENCE");
        expect(rows).toHaveLength(1);
        return rows[0]!;
    };

    test("AC6: the row names the shipment and only item A with reference 100, received 125, and +25", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 0, qty: 125, reason: REASON, confirm: true }, { index: 1, qty: 50 }]);

        const row = await listOne();

        expect(row).toMatchObject({ message: "Selisih terima fisik QC", payment: null, count_difference: null, read_at: null });
        expect(row.receive_difference).toEqual({
            shipment_slug: target.shipment_slug, transport_method: "LAND", shipment_reference: "SH-01",
            items: [{ ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 125, difference_qty: 25, is_absent: false }],
        });
    });

    test("AC7: item A 80 gives Kurang 20", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]);

        expect((await listOne()).receive_difference?.items).toEqual([{ ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 80, difference_qty: -20, is_absent: false }]);
    });

    test("AC15: an absent item A has received 0, the full shipment short, and is_absent", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 1, qty: 50 }]);

        expect((await listOne()).receive_difference?.items).toEqual([{ ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 0, difference_qty: -100, is_absent: true }]);
    });

    test("two differing items keep the order of the QC Incoming detail, and batch rows of one item add up", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 1, qty: 40 }, { index: 0, qty: 70, reason: REASON, confirm: true }, { index: 0, qty: 60, reason: REASON, confirm: true }]);

        // The QC Incoming detail order: created_at, then id. One create writes both items with one created_at (L293).
        const order = await prisma.qCIncomingItem.findMany({ where: { incoming: { slug: target.slug } }, orderBy: [{ created_at: "asc" }, { id: "asc" }], select: { po_item_id: true } });
        const expected = {
            [target.po_item_ids[0]!]: { ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 130, difference_qty: 30, is_absent: false },
            [target.po_item_ids[1]!]: { ...(await itemOf(target, 1)), reference_qty: 50, received_qty: 40, difference_qty: -10, is_absent: false },
        };
        expect((await listOne()).receive_difference?.items).toEqual(order.map((item) => expected[item.po_item_id]!));
    });

    test("AC20: without a shipment the reference is the allocation (100, not the SJ 150), also after the receive set it to 0", async () => {
        const target = await allocatedOnly();
        await receive(target, [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]);

        const row = await listOne();

        expect((await prisma.qCIncomingItem.findMany({ where: { incoming: { slug: target.slug } }, select: { allocated_qty: true } })).map((item) => Number(item.allocated_qty))).toEqual([0, 0]);
        expect(row.receive_difference).toEqual({
            shipment_slug: null, transport_method: null, shipment_reference: null,
            items: [{ ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 80, difference_qty: -20, is_absent: false }],
        });
    });

    test("AC25: an absent item A without a shipment has reference 100 and is_absent", async () => {
        const target = await allocatedOnly();
        await receive(target, [{ index: 1, qty: 50 }]);

        expect((await listOne()).receive_difference?.items).toEqual([{ ...(await itemOf(target, 0)), reference_qty: 100, received_qty: 0, difference_qty: -100, is_absent: true }]);
    });

    test("AC23: two mark reads both answer the same receive_difference", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 0, qty: 125, reason: REASON, confirm: true }, { index: 1, qty: 50 }]);
        const listed = await listOne();
        const token = await tokenFor(recipient, [LOCAL_READ]);

        const first = await postJson(`${BASE}/${listed.slug}/read`, {}, token);
        const second = await postJson(`${BASE}/${listed.slug}/read`, {}, token);

        expect([first.status, second.status]).toEqual([200, 200]);
        expect(ResponseNotificationSchema.parse(await dataOf(first)).receive_difference).toEqual(listed.receive_difference);
        expect(ResponseNotificationSchema.parse(await dataOf(second)).receive_difference).toEqual(listed.receive_difference);
    });

    test("AB4: without the category read key the row is not listed, not counted, 404 on mark read, and stays unread", async () => {
        const target = await arrivedSh01();
        await receive(target, [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]);
        const listed = await listOne();
        const token = await tokenFor(recipient, [IMPORT_READ, "purchase:tracking:read"]);

        const list = ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, token)));
        const count = ResponseNotificationUnreadCountSchema.parse(await dataOf(await getJson(`${BASE}/unread-count`, token)));
        const read = await postJson(`${BASE}/${listed.slug}/read`, {}, token);

        expect(list.items.map((item) => item.slug)).not.toContain(listed.slug);
        expect(count.unread_count).toBe(0);
        expect(read.status).toBe(404);
        expect(await readAtOf(listed.slug)).toBeNull();
    });
});

describe("POST /api/app/me/notifications/:slug/read", () => {
    const activityCount = () => prisma.loggingActivity.count({ where: { email: reader.email, description: { contains: "Notifikasi dibaca" } } });

    test("marks the row read, answers the row, and logs one activity", async () => {
        const res = await postJson(`${BASE}/${slugs.ra}/read`, {}, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]));
        const row = ResponseNotificationSchema.parse(await dataOf(res));

        expect(res.status).toBe(200);
        expect(row.slug).toBe(slugs.ra);
        expect(row.read_at).not.toBeNull();
        expect(await readAtOf(slugs.ra)).not.toBeNull();
        expect(await activityCount()).toBe(1);
    });

    test("is idempotent: a repeat keeps the first read_at and logs no second activity", async () => {
        const token = await tokenFor(reader, [IMPORT_READ, LOCAL_READ]);
        await postJson(`${BASE}/${slugs.ra}/read`, {}, token);
        const first = await readAtOf(slugs.ra);

        const res = await postJson(`${BASE}/${slugs.ra}/read`, {}, token);

        expect(res.status).toBe(200);
        expect(ResponseNotificationSchema.parse(await dataOf(res)).read_at?.getTime()).toBe(first!.getTime());
        expect((await readAtOf(slugs.ra))!.getTime()).toBe(first!.getTime());
        expect(await activityCount()).toBe(1);
    });

    test("two parallel mark reads both answer 200 with one read_at and write one activity row", async () => {
        const token = await tokenFor(reader, [IMPORT_READ, LOCAL_READ]);

        const [first, second] = await Promise.all([
            postJson(`${BASE}/${slugs.rb}/read`, {}, token),
            postJson(`${BASE}/${slugs.rb}/read`, {}, token),
        ]);

        expect([first.status, second.status]).toEqual([200, 200]);
        const stored = await readAtOf(slugs.rb);
        expect(stored).not.toBeNull();
        expect(ResponseNotificationSchema.parse(await dataOf(first)).read_at?.getTime()).toBe(stored!.getTime());
        expect(ResponseNotificationSchema.parse(await dataOf(second)).read_at?.getTime()).toBe(stored!.getTime());
        expect(await activityCount()).toBe(1);
    });

    test("AB6: another account's slug is 404 and its read_at does not change", async () => {
        const res = await postJson(`${BASE}/${slugs.oa}/read`, {}, await tokenFor(reader, [IMPORT_READ, LOCAL_READ]));

        expect(res.status).toBe(404);
        expect(await readAtOf(slugs.oa)).toBeNull();
        expect(await activityCount()).toBe(0);
    });

    test("AB4: a row of a category the token cannot read is 404 and stays unread", async () => {
        const res = await postJson(`${BASE}/${slugs.ra}/read`, {}, await tokenFor(reader, [LOCAL_READ]));

        expect(res.status).toBe(404);
        expect(await readAtOf(slugs.ra)).toBeNull();
    });

    test("an unknown slug is 404", async () => {
        expect((await postJson(`${BASE}/ntf-rt-missing/read`, {}, await tokenFor(reader, [IMPORT_READ]))).status).toBe(404);
    });

    test("S01 exception: a token with no permission gets 404 for the own row, not 403", async () => {
        expect((await postJson(`${BASE}/${slugs.ra}/read`, {}, await tokenFor(reader, []))).status).toBe(404);
    });
});

describe("AC45: act-as reads the target's bell and never changes its read state", () => {
    const targetPerms = [IMPORT_READ, LOCAL_READ];
    let actAs: Awaited<ReturnType<typeof createActAsPair>>;
    let targetRows: { first: string };

    beforeAll(async () => {
        actAs = await createActAsPair(targetPerms);
        const payment = await addPayment(importPo.id, "ntf-rt-pay-aa");
        targetRows = { first: await addNotification({ id: actAs.target.accountId, email: actAs.target.email }, importPo, "IMPORT", payment, new Date("2026-06-01T10:05:00.000Z")) };
    });
    afterAll(async () => { await endActAs(actAs.actor); });

    test("GET / and GET /unread-count answer 200 with the target's rows", async () => {
        const token = await actAsTokenFor(actAs.actor, actAs.target, targetPerms);

        const list = await getJson(BASE, token);
        const count = await getJson(`${BASE}/unread-count`, token);

        expect(list.status).toBe(200);
        expect(ResponseNotificationListSchema.parse(await dataOf(list)).items.map((item) => item.slug)).toEqual([targetRows.first]);
        expect(count.status).toBe(200);
        expect(await dataOf(count)).toEqual({ unread_count: 1 });
    });

    test("POST /:slug/read answers 403 ACT_AS_BLOCKED and the target's row stays unread", async () => {
        const res = await postJson(`${BASE}/${targetRows.first}/read`, {}, await actAsTokenFor(actAs.actor, actAs.target, targetPerms));

        expect(res.status).toBe(403);
        expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
        expect(await readAtOf(targetRows.first)).toBeNull();
    });
});
