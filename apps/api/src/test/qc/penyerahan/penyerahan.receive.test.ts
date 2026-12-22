import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCPenyerahanLotSchema, ResponseQCPenyerahanSchema, type ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { decideLot, lotState } from "../issue/issue.item.fixture.js";
import {
    cleanupPenyerahan, movementsOf, receiveAll, receiveBody, RECEIVER, seedDocument, seedWaitingLot, sendOver, staffActor, stockOf, SYSTEM_ACTOR, type WaitingLot,
} from "./penyerahan.fixture.js";

// The receipt of a Penyerahan by its warehouse (final-decision BR37 to BR40, AC46 to AC50, AB13 to AB15) on the item ledger (back-merge
// BR2, BR13, BR15; AC1 to AC4). The stock is the GOOD of the item in Gudang QC and at the destination Warehouse; there is no FG pair.
beforeEach(cleanupPenyerahan);
afterEach(cleanupPenyerahan);

const P = PERMISSIONS.qc;
const refusal = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string; details?: unknown });
const receive = (document: ResponseQCPenyerahanDTO, body = receiveBody(document), actor = RECEIVER) => penyerahanService.receive(document.slug, body, actor);
const reversal = (document: { version: number }) => ({ expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "Salah gudang" });
const quantitiesOf = async (lot: WaitingLot) => {
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } });
    return { good: Number(row.good_qty), reserved: Number(row.allocated_good_qty), handed: Number(row.handed_over_qty) };
};
const listed = async () => (await penyerahanService.listLots({ page: 1, take: 25 }, SYSTEM_ACTOR)).items.map((row) => [row.lot_code, row.available_qty, row.sent_qty]);
const sendTo = (path: string, payload: object, bearer?: string) => app.request(`/api/app/qc/penyerahan${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...(bearer && { Authorization: `Bearer ${bearer}` }) }, body: JSON.stringify(payload),
});
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "gudang@test.local" });

describe("the warehouse receives", () => {
    test("AC1, AC46: SENT reserves and moves no stock; the whole quantity leaves Gudang QC only at the receipt, with no FG pair", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        const sent = await sendOver([{ lot, qty: 997 }]);
        expect([await stockOf(lot), await listed()]).toEqual([{ qc: 997, destination: 0 }, []]);
        expect(await quantitiesOf(lot)).toEqual({ good: 997, reserved: 997, handed: 0 });
        const { penyerahan, replayed } = await receive(sent);
        expect(replayed).toBe(false);
        expect(ResponseQCPenyerahanSchema.parse(penyerahan)).toMatchObject({
            status: "RECEIVED", version: 2, received_by: "gudang@test.local", received_at: expect.any(Date), difference_reason: null, items: [{ qty: 997, received_qty: 997 }],
        });
        expect(await stockOf(lot)).toEqual({ qc: 0, destination: 997 });
        expect(await quantitiesOf(lot)).toEqual({ good: 0, reserved: 0, handed: 997 });
        const saved = await prisma.qCHandover.findUniqueOrThrow({
            where: { slug: sent.slug }, include: { audit_events: { orderBy: { created_at: "asc" } }, items: { select: { fg_id: true } } },
        });
        expect(saved.audit_events.map((event) => [event.event_type, event.posting_group_id])).toEqual([["HANDOVER_SUBMITTED", null], ["HANDOVER_RECEIVED", saved.receive_posting_group_id]]);
        // BR13: one movement of the same item leaves Gudang QC and one arrives at the destination; the line keeps no FG.
        const movements = await movementsOf(saved.receive_posting_group_id!);
        expect(movements.map((movement) => [movement.item_id, movement.warehouse_id, movement.stock_condition, Number(movement.qty_after.minus(movement.qty_before))])).toEqual([
            [lot.item_id, lot.qc_warehouse_id, "GOOD", -997], [lot.item_id, lot.destination.id, "GOOD", 997],
        ]);
        expect(saved.items.map((item) => item.fg_id)).toEqual([null]);
    });

    test("AC2, AC47: 970 of 997 arrive with a reason; the other 27 are free in Gudang QC and can be sent again", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        const sent = await sendOver([{ lot, qty: 997 }]);
        for (const reason of [undefined, "   "]) {
            expect(await refusal(receive(sent, receiveBody(sent, [970], reason)))).toMatchObject({ statusCode: 422, details: [{ path: ["reason"] }] });
        }
        const { penyerahan } = await receive(sent, receiveBody(sent, [970], " Kurang satu box "));
        expect(penyerahan).toMatchObject({ status: "RECEIVED", difference_reason: "Kurang satu box", items: [{ qty: 997, received_qty: 970 }] });
        expect(await stockOf(lot)).toEqual({ qc: 27, destination: 970 });
        expect(await quantitiesOf(lot)).toEqual({ good: 27, reserved: 0, handed: 970 });
        expect(await listed()).toEqual([[lot.code, 27, 0]]);
        await receiveAll((await sendOver([{ lot, qty: 27 }])).slug);
        expect(await stockOf(lot)).toEqual({ qc: 0, destination: 997 });
        // The reversal gives back what arrived, not what QC sent.
        await penyerahanService.reverse(sent.slug, reversal(penyerahan), SYSTEM_ACTOR);
        expect(await stockOf(lot)).toEqual({ qc: 970, destination: 27 });
    });

    test("AC2: 8 of 10 arrive with a reason: the destination gets +8, Gudang QC −8, and 2 stay free GOOD", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const { penyerahan } = await receive(sent, receiveBody(sent, [8], "Dua rusak di jalan"));
        expect(penyerahan).toMatchObject({ status: "RECEIVED", items: [{ qty: 10, received_qty: 8 }] });
        expect(await stockOf(lot)).toEqual({ qc: 2, destination: 8 });
        expect(await quantitiesOf(lot)).toEqual({ good: 2, reserved: 0, handed: 8 });
        expect(await listed()).toEqual([[lot.code, 2, 0]]);
    });

    test("BR15: the ledger gets the received quantity in the item unit (3 ROLL of factor 500 arrive as 1500)", async () => {
        const roll = await seedWaitingLot({ qty: 4, good: 4, ratio: 500 });
        expect(await stockOf(roll)).toEqual({ qc: 2000, destination: 0 });
        const sent = await sendOver([{ lot: roll, qty: 4 }]);
        expect(sent.items).toMatchObject([{ qty: 4, item_unit_qty: 2000 }]);
        await receive(sent, receiveBody(sent, [3], "Satu roll kurang"));
        expect(await stockOf(roll)).toEqual({ qc: 500, destination: 1500 });
    });

    test("AC48: nothing arrived: the document is REJECTED, no stock moves, and the lot can be sent again", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const { penyerahan } = await receive(sent, receiveBody(sent, [0], "Salah barang"));
        expect(penyerahan).toMatchObject({ status: "REJECTED", received_by: "gudang@test.local", difference_reason: "Salah barang", items: [{ received_qty: 0 }] });
        expect(await stockOf(lot)).toEqual({ qc: 10, destination: 0 });
        expect(await quantitiesOf(lot)).toEqual({ good: 10, reserved: 0, handed: 0 });
        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: sent.slug }, include: { audit_events: { where: { event_type: "HANDOVER_REJECTED" } } } });
        expect([saved.receive_posting_group_id, saved.audit_events.length]).toEqual([null, 1]);
        expect(await refusal(penyerahanService.reverse(sent.slug, reversal(penyerahan), SYSTEM_ACTOR))).toMatchObject({ code: "QC_STATE_INVALID", message: "Penyerahan sudah ditolak gudang" });
        expect((await sendOver([{ lot, qty: 10 }])).status).toBe("SENT");
    });

    test("two lots: one arrives in full and one not at all", async () => {
        const first = await seedWaitingLot({ qty: 10, good: 10 });
        const second = await seedWaitingLot({ qty: 20, good: 20, beside: first });
        const sent = await sendOver([{ lot: first, qty: 10 }, { lot: second, qty: 20 }]);
        const body = receiveBody(sent, sent.items!.map((item) => (item.lot.slug === first.lot_slug ? 10 : 0)), "Lot kedua tidak ada");
        expect((await receive(sent, body)).penyerahan.status).toBe("RECEIVED");
        expect([await stockOf(first), await stockOf(second)]).toEqual([{ qc: 0, destination: 10 }, { qc: 20, destination: 0 }]);
        await penyerahanService.reverse(sent.slug, reversal({ version: 2 }), SYSTEM_ACTOR);
        expect([await stockOf(first), await stockOf(second)]).toEqual([{ qc: 10, destination: 0 }, { qc: 20, destination: 0 }]);
    });

    test("AC12 (qc category-scope): a receiver of its own warehouse without QC or PO category keys lists, opens, and receives the document", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        // The actor holds exactly these keys: no qc:category:* and no purchase:po:* key.
        const own = staffActor([P.penyerahanRead, P.penyerahanReceive, buildWarehouseReadKey(lot.destination.slug)], "gudang-staff", "gudang-staff@test.local");
        expect((await penyerahanService.list({ page: 1, take: 25, status: "SENT" }, own)).items.map((row) => row.slug)).toEqual([sent.slug]);
        expect((await penyerahanService.detail(sent.slug, own)).can_receive).toBe(true);
        expect((await receive(sent, receiveBody(sent), own)).penyerahan.status).toBe("RECEIVED");
    });
});

describe("refusals move no stock", () => {
    test("more than QC sent, a missing, unknown, or foreign line, and an old version", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 8 }]);
        const body = receiveBody(sent);
        expect(await refusal(receive(sent, receiveBody(sent, [8.01])))).toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "received_qty"], message: "Paling banyak 8" }] });
        const other = { item_slug: "qchi-unknown", received_qty: 8 };
        for (const items of [[other], [...body.items, other]]) expect(await refusal(receive(sent, { ...body, items }))).toMatchObject({ statusCode: 422, details: [{ path: ["items"] }] });
        expect(await refusal(receive(sent, { ...body, expected_version: 2 }))).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await stockOf(lot)).toEqual({ qc: 10, destination: 0 });
        expect((await penyerahanService.detail(sent.slug, SYSTEM_ACTOR)).status).toBe("SENT");
    });

    test("AC3, AB13: the sender and the person who released the lot cannot receive it, also with a system account", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        expect(await refusal(receive(sent, receiveBody(sent), SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "QC_RECEIVER_INVALID" });
        await prisma.qCDecision.updateMany({ where: { lot_id: lot.lot_id }, data: { created_by_id: RECEIVER.id } });
        expect(await refusal(receive(sent))).toMatchObject({ statusCode: 409, code: "QC_RECEIVER_INVALID" });
        expect((await penyerahanService.detail(sent.slug, RECEIVER)).can_receive).toBe(false);
        expect(await stockOf(lot)).toEqual({ qc: 10, destination: 0 });
    });

    test("AB14: the staff of another warehouse do not see the document and cannot receive it", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const elsewhere = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const staff = (slug: string) => staffActor([P.penyerahanRead, P.penyerahanReceive, buildWarehouseReadKey(slug)], "gudang-staff", "gudang-staff@test.local");
        const [own, other, none] = [staff(lot.destination.slug), staff(elsewhere.destination.slug), staffActor([P.penyerahanRead, P.penyerahanReceive], "gudang-staff")];
        for (const actor of [other, none]) {
            expect(await refusal(receive(sent, receiveBody(sent), actor))).toMatchObject({ statusCode: 404 });
            expect(await refusal(penyerahanService.detail(sent.slug, actor))).toMatchObject({ statusCode: 403 });
            expect((await penyerahanService.list({ page: 1, take: 25 }, actor)).total).toBe(0);
        }
        // No PO category key is needed for the own warehouse.
        expect((await penyerahanService.list({ page: 1, take: 25, status: "SENT" }, own)).items.map((row) => row.slug)).toEqual([sent.slug]);
        expect((await penyerahanService.detail(sent.slug, own)).can_receive).toBe(true);
        const received = await receive(sent, receiveBody(sent), own);
        expect(received.penyerahan.status).toBe("RECEIVED");
        expect((await penyerahanService.detail(sent.slug, own)).can_receive).toBe(false);
    });

    test("an archived destination refuses the receipt, and a document that does not wait is refused", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        await prisma.warehouse.update({ where: { id: lot.destination.id }, data: { deleted_at: new Date() } });
        expect(await refusal(receive(sent))).toMatchObject({ statusCode: 409, code: "WAREHOUSE_ARCHIVED" });
        await prisma.warehouse.update({ where: { id: lot.destination.id }, data: { deleted_at: null } });
        const received = (await receive(sent)).penyerahan;
        expect(await refusal(receive(received, receiveBody(received)))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        const draft = await seedDocument([lot], { status: "DRAFT" });
        for (const slug of [draft.slug, "qch-unknown"]) expect(await refusal(penyerahanService.receive(slug, receiveBody(sent), RECEIVER))).toMatchObject({ statusCode: 404 });
    });
});

describe("QC takes a sent document back (BR40)", () => {
    test("AC49: the goods are free again, no stock moves, and the warehouse cannot receive it any more", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const { penyerahan } = await penyerahanService.reverse(sent.slug, reversal(sent), SYSTEM_ACTOR);
        expect(penyerahan).toMatchObject({ status: "CANCELLED", version: 2, received_by: null, reversed_by: SYSTEM_ACTOR.email, reversed_at: expect.any(Date), reverse_reason: "Salah gudang", items: [{ received_qty: null }] });
        expect(await quantitiesOf(lot)).toEqual({ good: 10, reserved: 0, handed: 0 });
        expect(await stockOf(lot)).toEqual({ qc: 10, destination: 0 });
        expect(await refusal(receive(sent, { ...receiveBody(sent), expected_version: 2 }))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await refusal(penyerahanService.reverse(sent.slug, reversal(penyerahan), SYSTEM_ACTOR))).toMatchObject({ message: "Penyerahan sudah dibatalkan" });
    });

    test("AC50: a lot that waits for its warehouse refuses the correction of its decision with the number", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const correct = async () => incomingService.correct(lot.incoming_slug, {
            expected_version: (await incomingService.detail(lot.incoming_slug, SYSTEM_ACTOR)).version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION",
            source_event_slug: (await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lot.lot_id } })).slug, reason: "Salah",
        }, SYSTEM_ACTOR);
        expect(await refusal(correct())).toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS", message: expect.stringContaining(sent.handover_number) });
        await penyerahanService.reverse(sent.slug, reversal(sent), SYSTEM_ACTOR);
        await correct();
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 0, hold: 10 });
    });
});

describe("parallel and repeated requests", () => {
    const race = async (slug: string, calls: Array<() => Promise<unknown>>) => {
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_handovers WHERE slug = ${slug} FOR UPDATE`; });
        const running = calls.map((call) => refusal(call()).then((error) => error?.code ?? "saved"));
        await waitForLockWaiters(calls.length);
        await held.release();
        return (await Promise.all(running)).sort();
    };

    test("AB15: two receipts, or a receipt and a cancel, at the same time post once", async () => {
        const lot = await seedWaitingLot({ qty: 20, good: 20 });
        const first = await sendOver([{ lot, qty: 10 }]);
        expect(await race(first.slug, [() => receive(first), () => receive(first)])).toEqual(["QC_STATE_INVALID", "saved"]);
        expect(await stockOf(lot)).toEqual({ qc: 10, destination: 10 });
        const second = await sendOver([{ lot, qty: 10 }]);
        const results = await race(second.slug, [() => receive(second), () => penyerahanService.reverse(second.slug, reversal(second), SYSTEM_ACTOR)]);
        expect(results).toContain("saved");
        const { good, reserved, handed } = await quantitiesOf(lot);
        const stock = await stockOf(lot);
        expect([reserved, good + handed, stock.qc + stock.destination, stock.qc]).toEqual([0, 20, 20, good]);
        expect(results).toHaveLength(2);
    });

    test("AB15: the same request twice gives one receipt; another body with its key is a conflict", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const body = receiveBody(sent);
        expect(await race(sent.slug, [() => receive(sent, body), () => receive(sent, body)])).toEqual(["saved", "saved"]);
        expect(await receive(sent, body)).toMatchObject({ replayed: true, penyerahan: { status: "RECEIVED" } });
        expect(await stockOf(lot)).toEqual({ qc: 0, destination: 10 });
        expect(await refusal(receive(sent, { ...body, reason: "Lain" }))).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});

describe("POST /qc/penyerahan/:slug/receive", () => {
    test("401, 403 without qc:penyerahan:receive, 422 for a wrong body, then 200 with one activity log", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const body = receiveBody(sent);
        const path = `/${sent.slug}/receive`;
        expect((await sendTo(path, body)).status).toBe(401);
        const others = await token([P.penyerahanRead, P.penyerahanSubmit, P.penyerahanReverse, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.warehouse.read]);
        expect((await sendTo(path, body, others)).status).toBe(403);
        const warehouse = await token([P.penyerahanRead, P.penyerahanReceive, buildWarehouseReadKey(lot.destination.slug)]);
        const [item] = body.items;
        for (const bad of [{ ...body, items: [] }, { ...body, items: [item, item] }, { ...body, items: [{ ...item, received_qty: -1 }] }, { ...body, received_by: "x" }, { ...body, reason: "x".repeat(501) }]) {
            expect((await sendTo(path, bad, warehouse)).status).toBe(422);
        }
        const first = await sendTo(path, body, warehouse);
        expect(first.status).toBe(200);
        expect(await first.json()).toMatchObject({ data: { status: "RECEIVED", replayed: false } });
        expect(await (await sendTo(path, body, warehouse)).json()).toMatchObject({ data: { replayed: true } });
        expect(await prisma.loggingActivity.count({ where: { description: { contains: sent.slug } } })).toBe(1);
    });
});

// Main's AC58 case of this block stays out: staging dropped it with the old-row final decision flow (T7b). BR60 runs on the item lots.
describe("the batch of the Penyerahan (final-decision BR60)", () => {
    test("BR60: the detail marks the lot with the internal batch number and gives false for an old lot; the lot list keeps its fields", async () => {
        const NUMBER = "SJ-2612-IMP-001";
        // Back-merge T6: the marked lot is decided after the batch write, as in main: I15 refuses a batch change on a closed lot.
        const marked = await seedWaitingLot({ qty: 10 });
        const old = await seedWaitingLot({ qty: 10, good: 10, beside: marked });
        // What the receive of AC78 stores on an open lot (flow.md → Internal batch number, step 3); the triggers of I19 and I20
        // guard both writes. The second lot keeps its supplier batch, as a lot from before the change does.
        await prisma.qCIncoming.update({ where: { id: marked.incoming_id }, data: { internal_batch_number: NUMBER } });
        await prisma.qCLot.update({ where: { id: marked.lot_id }, data: { supplier_batch: NUMBER, supplier_batch_internal: true } });
        await decideLot(marked, { good: 10, reject: 0 });
        const { supplier_batch: oldBatch } = await prisma.qCLot.findUniqueOrThrow({ where: { id: old.lot_id }, select: { supplier_batch: true } });

        const listedRows = (await penyerahanService.listLots({ page: 1, take: 25 }, SYSTEM_ACTOR)).items;
        const sent = await sendOver([{ lot: marked, qty: 10 }, { lot: old, qty: 10 }]);
        const shown = ResponseQCPenyerahanSchema.parse(await penyerahanService.detail(sent.slug, SYSTEM_ACTOR)).items!
            .map((item) => [item.lot.slug, item.lot.supplier_batch, item.lot.supplier_batch_internal]);

        expect(shown.sort(([a], [b]) => String(a).localeCompare(String(b)))).toEqual([
            [marked.lot_slug, NUMBER, true],
            [old.lot_slug, oldBatch, false],
        ].sort(([a], [b]) => String(a).localeCompare(String(b))));
        // "Siap Diserahkan" shows no batch mark: GET /qc/penyerahan/lots gives the same keys as before (api.md, H06).
        expect(listedRows.map((row) => row.slug).sort()).toEqual([marked.lot_slug, old.lot_slug].sort());
        for (const row of listedRows) expect(Object.keys(row).sort()).toEqual(Object.keys(ResponseQCPenyerahanLotSchema.shape).sort());
    });
});
