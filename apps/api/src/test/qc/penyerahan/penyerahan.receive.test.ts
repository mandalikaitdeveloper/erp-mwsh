import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCPenyerahanLotSchema, ResponseQCPenyerahanSchema, type ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { decide, finalRequestOf, finish, requestOf, seedSampledLot, THREE } from "../incoming/incoming.decision-lot.fixture.js";
import { seedWarehouse } from "../incoming/incoming.direct.fixture.js";
import { staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { cleanupPlanIncoming } from "../incoming/incoming.sampling-plan.fixture.js";
import { lotState } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { pairFg, receiveAll, receiveBody, RECEIVER, seedDocument, seedWaitingLot, sendOver, stockOf, type WaitingLot } from "./penyerahan.fixture.js";

// The receipt of a Penyerahan by its warehouse (final-decision BR37 to BR40, AC46 to AC50, AB13 to AB15), and the batch that
// its document shows (AC58). cleanupPlanIncoming is cleanupQcIncoming plus the units of the sampled lot of AC58.
const observer = await connectTestClient();
afterAll(async () => { await observer.end(); });
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

const P = PERMISSIONS.qc;
const refusal = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string; details?: unknown });
const receive = (document: ResponseQCPenyerahanDTO, body = receiveBody(document), actor = RECEIVER) => penyerahanService.receive(document.slug, body, actor);
const reversal = (document: { version: number }) => ({ expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "Salah gudang" });
const quantitiesOf = async (lot: WaitingLot) => {
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId } });
    return { good: Number(row.good_qty), reserved: Number(row.allocated_good_qty), handed: Number(row.handed_over_qty) };
};
const listed = async () => (await penyerahanService.listLots({ page: 1, take: 25 }, SYSTEM_ACTOR)).items.map((row) => [row.lot_code, row.available_qty, row.sent_qty]);
const sendTo = (path: string, payload: object, bearer?: string) => app.request(`/api/app/qc/penyerahan${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...(bearer && { Authorization: `Bearer ${bearer}` }) }, body: JSON.stringify(payload),
});
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "gudang@test.local" });

describe("the warehouse receives", () => {
    test("AC46: the whole quantity leaves Gudang QC only now, and the document names the receiver", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        const sent = await sendOver([{ lot, qty: 997 }]);
        expect([await stockOf(lot), await listed()]).toEqual([{ qc: 997, rm: 0, fg: 0 }, []]);
        const { penyerahan, replayed } = await receive(sent);
        expect(replayed).toBe(false);
        expect(ResponseQCPenyerahanSchema.parse(penyerahan)).toMatchObject({
            status: "RECEIVED", version: 2, received_by: "gudang@test.local", received_at: expect.any(Date), difference_reason: null, items: [{ qty: 997, received_qty: 997 }],
        });
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 997, fg: 0 });
        expect(await quantitiesOf(lot)).toEqual({ good: 0, reserved: 0, handed: 997 });
        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: sent.slug }, include: { audit_events: { orderBy: { created_at: "asc" } } } });
        expect(saved.audit_events.map((event) => [event.event_type, event.posting_group_id])).toEqual([["HANDOVER_SUBMITTED", null], ["HANDOVER_RECEIVED", saved.receive_posting_group_id]]);
        expect(await prisma.stockMovement.count({ where: { posting_group_id: saved.receive_posting_group_id! } })).toBe(2);
    });

    test("AC47: 970 of 997 arrive with a reason; the other 27 are free in Gudang QC and can be sent again", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        const sent = await sendOver([{ lot, qty: 997 }]);
        for (const reason of [undefined, "   "]) {
            expect(await refusal(receive(sent, receiveBody(sent, [970], reason)))).toMatchObject({ statusCode: 422, details: [{ path: ["reason"] }] });
        }
        const { penyerahan } = await receive(sent, receiveBody(sent, [970], " Kurang satu box "));
        expect(penyerahan).toMatchObject({ status: "RECEIVED", difference_reason: "Kurang satu box", items: [{ qty: 997, received_qty: 970 }] });
        expect(await stockOf(lot)).toEqual({ qc: 27, rm: 970, fg: 0 });
        expect(await quantitiesOf(lot)).toEqual({ good: 27, reserved: 0, handed: 970 });
        expect(await listed()).toEqual([[lot.code, 27, 0]]);
        await receiveAll((await sendOver([{ lot, qty: 27 }])).slug);
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 997, fg: 0 });
        // The reversal gives back what arrived, not what QC sent.
        await penyerahanService.reverse(sent.slug, reversal(penyerahan), SYSTEM_ACTOR);
        expect(await stockOf(lot)).toEqual({ qc: 970, rm: 27, fg: 0 });
    });

    test("AC48: nothing arrived: the document is REJECTED, no stock moves, and the lot can be sent again", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const { penyerahan } = await receive(sent, receiveBody(sent, [0], "Salah barang"));
        expect(penyerahan).toMatchObject({ status: "REJECTED", received_by: "gudang@test.local", difference_reason: "Salah barang", items: [{ received_qty: 0 }] });
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 0, fg: 0 });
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
        const body = receiveBody(sent, sent.items!.map((item) => (item.lot.slug === first.lotSlug ? 10 : 0)), "Lot kedua tidak ada");
        expect((await receive(sent, body)).penyerahan.status).toBe("RECEIVED");
        expect([await stockOf(first), await stockOf(second)]).toEqual([{ qc: 0, rm: 10, fg: 0 }, { qc: 20, rm: 0, fg: 0 }]);
        await penyerahanService.reverse(sent.slug, reversal({ version: 2 }), SYSTEM_ACTOR);
        expect([await stockOf(first), await stockOf(second)]).toEqual([{ qc: 10, rm: 0, fg: 0 }, { qc: 20, rm: 0, fg: 0 }]);
    });

    test("AC17: an FG warehouse receives the pair of now as whole pieces, and a deleted FG refuses the receipt", async () => {
        const lot = await seedWaitingLot({ qty: 500, good: 500, fg: true });
        const sent = await sendOver([{ lot, qty: 500 }]);
        expect(await refusal(receive(sent, receiveBody(sent, [10.5], "Kurang")))).toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        await prisma.rawMaterial.update({ where: { id: lot.rmId }, data: { paired_fg_id: null } });
        expect(await refusal(receive(sent))).toMatchObject({ statusCode: 409, code: "FG_PAIR_INVALID" });
        const next = await pairFg(lot.rmId);
        const deleting = await holdLock(async (tx) => { await tx.finishGood.update({ where: { id: next.id }, data: { deleted_at: new Date() } }); });
        const running = refusal(receive(sent));
        await waitForLockWaiters(1);
        await deleting.release();
        expect(await running).toMatchObject({ statusCode: 409, code: "FG_PAIR_INVALID" });
        expect(await stockOf(lot)).toEqual({ qc: 500, rm: 0, fg: 0 });
        await prisma.finishGood.update({ where: { id: next.id }, data: { deleted_at: null } });
        expect((await receive(sent)).penyerahan.items).toMatchObject([{ fg: { code: next.code } }]);
        expect(await stockOf({ ...lot, fg: next })).toEqual({ qc: 0, rm: 0, fg: 500 });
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
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 0, fg: 0 });
        expect((await penyerahanService.detail(sent.slug, SYSTEM_ACTOR)).status).toBe("SENT");
    });

    test("AB13: the sender and the person who released the lot cannot receive it, also with a system account", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        expect(await refusal(receive(sent, receiveBody(sent), SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "QC_RECEIVER_INVALID" });
        await prisma.qCDecision.updateMany({ where: { lot_id: lot.lotId }, data: { created_by_id: RECEIVER.id } });
        expect(await refusal(receive(sent))).toMatchObject({ statusCode: 409, code: "QC_RECEIVER_INVALID" });
        expect((await penyerahanService.detail(sent.slug, RECEIVER)).can_receive).toBe(false);
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 0, fg: 0 });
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
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 0, fg: 0 });
        expect(await refusal(receive(sent, { ...receiveBody(sent), expected_version: 2 }))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await refusal(penyerahanService.reverse(sent.slug, reversal(penyerahan), SYSTEM_ACTOR))).toMatchObject({ message: "Penyerahan sudah dibatalkan" });
    });

    test("AC50: a lot that waits for its warehouse refuses the correction of its decision with the number", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const correct = async () => incomingService.correct(lot.incoming.slug, {
            expected_version: (await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR)).version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION",
            source_event_slug: (await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lot.lotId } })).slug, reason: "Salah",
        }, SYSTEM_ACTOR);
        expect(await refusal(correct())).toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS", message: expect.stringContaining(sent.handover_number) });
        await penyerahanService.reverse(sent.slug, reversal(sent), SYSTEM_ACTOR);
        await correct();
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 0, hold: 10 });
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
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 10, fg: 0 });
        const second = await sendOver([{ lot, qty: 10 }]);
        const results = await race(second.slug, [() => receive(second), () => penyerahanService.reverse(second.slug, reversal(second), SYSTEM_ACTOR)]);
        expect(results).toContain("saved");
        const { good, reserved, handed } = await quantitiesOf(lot);
        const stock = await stockOf(lot);
        expect([reserved, good + handed, stock.qc + stock.rm, stock.qc]).toEqual([0, 20, 20, good]);
        expect(results).toHaveLength(2);
    });

    test("AB15: the same request twice gives one receipt; another body with its key is a conflict", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const sent = await sendOver([{ lot, qty: 10 }]);
        const body = receiveBody(sent);
        expect(await race(sent.slug, [() => receive(sent, body), () => receive(sent, body)])).toEqual(["saved", "saved"]);
        expect(await receive(sent, body)).toMatchObject({ replayed: true, penyerahan: { status: "RECEIVED" } });
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 10, fg: 0 });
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
        const others = await token([P.penyerahanRead, P.penyerahanSubmit, P.penyerahanReverse, PERMISSIONS.purchase.localRead, PERMISSIONS.warehouse.read]);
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

describe("the batch of the Penyerahan (final-decision BR44, AC58)", () => {
    test("AC58: a lot in Gudang QC with a destination changes from B-2411 to B-2412 before its final decision, and its Penyerahan gives B-2412", async () => {
        const lot = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
        const gudang = await seedWarehouse("Gudang RM", ["RAW_MATERIAL"]);
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id, destination_kind: "RM" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id, supplier_batch: "B-2411" } });
        await decide(lot, await requestOf(lot, { defects: THREE }));

        await changeSupplierBatches(lot.slug, {
            idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[0]!, expected_supplier_batch: "B-2411", supplier_batch: "B-2412" }],
        }, SYSTEM_ACTOR);
        await finish(lot, await finalRequestOf(lot));

        const handover = await prisma.qCHandover.findFirstOrThrow({ where: { items: { some: { lot_id: lot.lot_ids[0]! } } } });
        const document = ResponseQCPenyerahanSchema.parse(await penyerahanService.detail(handover.slug, SYSTEM_ACTOR));
        expect(document.items!.map((item) => [item.lot.lot_code, item.lot.supplier_batch, item.qty])).toEqual([[expect.any(String), "B-2412", 997]]);
        expect(document.destination_warehouse.slug).toBe(gudang.slug);
    });

    test("BR60: the detail marks the lot with the internal batch number and gives false for an old lot; the lot list keeps its fields", async () => {
        const NUMBER = "SJ-2612-IMP-001";
        const lot = await seedSampledLot(observer, { place: "QC_WAREHOUSE", lots: 2 });
        const gudang = await seedWarehouse("Gudang RM", ["RAW_MATERIAL"]);
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id, destination_kind: "RM" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id } });
        // What the receive of AC78 stores on an open lot (flow.md → Internal batch number, step 3); the triggers of I19 and I20
        // guard both writes. The second lot keeps its supplier batch, as a lot from before the change does.
        await prisma.qCIncoming.update({ where: { id: lot.id }, data: { internal_batch_number: NUMBER } });
        await prisma.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { supplier_batch: NUMBER, supplier_batch_internal: true } });
        const { supplier_batch: oldBatch } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[1]! }, select: { supplier_batch: true } });
        for (const index of [0, 1]) await decide(lot, await requestOf(lot, { defects: THREE }, index));

        const listedRows = (await penyerahanService.listLots({ page: 1, take: 25 }, SYSTEM_ACTOR)).items;
        for (const index of [0, 1]) await finish(lot, await finalRequestOf(lot, {}, index));
        const handovers = await prisma.qCHandover.findMany({ where: { items: { some: { lot_id: { in: lot.lot_ids } } } }, select: { slug: true } });
        const details = await Promise.all(handovers.map((handover) => penyerahanService.detail(handover.slug, SYSTEM_ACTOR)));
        const shown = details.flatMap((detail) => ResponseQCPenyerahanSchema.parse(detail).items!)
            .map((item) => [item.lot.slug, item.lot.supplier_batch, item.lot.supplier_batch_internal]);

        expect(shown.sort(([a], [b]) => String(a).localeCompare(String(b)))).toEqual([
            [lot.lot_slugs[0]!, NUMBER, true],
            [lot.lot_slugs[1]!, oldBatch, false],
        ].sort(([a], [b]) => String(a).localeCompare(String(b))));
        // "Siap Diserahkan" shows no batch mark: GET /qc/penyerahan/lots gives the same keys as before (api.md, H06).
        expect(listedRows.map((row) => row.slug).sort()).toEqual([...lot.lot_slugs].sort());
        for (const row of listedRows) expect(Object.keys(row).sort()).toEqual(Object.keys(ResponseQCPenyerahanLotSchema.shape).sort());
    });
});
