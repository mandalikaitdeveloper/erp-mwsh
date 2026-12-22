import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { holdAtQ, lotState } from "../issue/issue.item.fixture.js";
import {
    cleanupPenyerahan, handOver, handOverBody, issueFrom, movementsOf, seedDocument, seedWaitingLot, staffActor, stockOf, SYSTEM_ACTOR, type WaitingLot,
} from "./penyerahan.fixture.js";

// Reversing a Penyerahan on the item ledger (back-merge BR2, BR13; AC4): the reversal posts the opposite of the receipt, with no FG pair.
beforeEach(cleanupPenyerahan);
afterEach(cleanupPenyerahan);

const refusal = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string });
const reversal = (document: { version: number }) => ({ expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: " Salah gudang " });
const handedOver = async (lot: WaitingLot) => Number((await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } })).handed_over_qty);
const incomingOf = (lot: WaitingLot) => incomingService.detail(lot.incoming_slug, SYSTEM_ACTOR);
const correction = async (lot: WaitingLot) => {
    const view = await incomingOf(lot);
    const [decision] = await prisma.qCDecision.findMany({ where: { lot_id: lot.lot_id } });
    return { expected_version: view.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION" as const, source_event_slug: decision!.slug, reason: "Salah input" };
};
const correctDecision = async (lot: WaitingLot) => incomingService.correct(lot.incoming_slug, await correction(lot), SYSTEM_ACTOR);

describe("Batalkan Penyerahan", () => {
    test("AC4, AC19: the quantity is GOOD in Gudang QC again on the item ledger, and a second reversal is refused", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        await issueFrom(lot, 15);
        const document = await handOver([{ lot, qty: 982 }]);
        const { penyerahan } = await penyerahanService.reverse(document.slug, reversal(document), SYSTEM_ACTOR);
        expect(penyerahan).toMatchObject({ status: "REVERSED", version: 3, reversed_by: SYSTEM_ACTOR.email, reverse_reason: "Salah gudang", items: [{ qty: 982 }] });
        expect(await stockOf(lot)).toEqual({ qc: 982, destination: 0 });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 982, reject: 3, issued: 15 });
        expect(await handedOver(lot)).toBe(0);
        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: document.slug }, include: { audit_events: { orderBy: { created_at: "asc" } } } });
        expect(saved.audit_events.map((event) => [event.event_type, event.posting_group_id])).toEqual([
            ["HANDOVER_SUBMITTED", null], ["HANDOVER_RECEIVED", saved.receive_posting_group_id], ["HANDOVER_REVERSED", saved.reverse_posting_group_id],
        ]);
        // The reversal posts the opposite on the item ledger: the destination gives 982 back, and Gudang QC takes them.
        const byWarehouse = (rows: Array<[string | null, string, number]>) => rows.sort((left, right) => String(left[0]).localeCompare(String(right[0])));
        const back = await movementsOf(saved.reverse_posting_group_id!);
        expect(byWarehouse(back.map((movement) => [movement.warehouse_id, movement.stock_condition, Number(movement.qty_after.minus(movement.qty_before))]))).toEqual(
            byWarehouse([[lot.qc_warehouse_id, "GOOD", 982], [lot.destination.id, "GOOD", -982]]),
        );
        expect(await refusal(penyerahanService.reverse(document.slug, reversal(penyerahan), SYSTEM_ACTOR))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        // The lot can be handed over again.
        expect((await handOver([{ lot, qty: 982 }])).status).toBe("RECEIVED");
    });

    test("AC20: a warehouse that holds less refuses the reversal, and no stock moves for any line", async () => {
        const first = await seedWaitingLot({ qty: 982, good: 982 });
        const second = await seedWaitingLot({ qty: 50, good: 50, beside: first });
        const document = await handOver([{ lot: first, qty: 982 }, { lot: second, qty: 50 }]);
        // The warehouse lost 82 since the receipt (a posting of the item ledger, not a table write).
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: first.lot_id, warehouse_id: first.destination.id, stock_condition: "GOOD", delta: -82 },
        ], { actor: "fixture@test.local", reason: "Fixture: loss at the destination" }));
        const error = await refusal(penyerahanService.reverse(document.slug, reversal(document), SYSTEM_ACTOR));
        expect(error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(error!.message).toContain(first.destination.name);
        expect([await stockOf(first), await stockOf(second)]).toMatchObject([{ qc: 0, destination: 900 }, { qc: 0, destination: 50 }]);
        expect(await penyerahanService.detail(document.slug, SYSTEM_ACTOR)).toMatchObject({ status: "RECEIVED", version: 2 });
    });

    test("an old version, an unknown document, and a draft of the old handover are refused", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await handOver([{ lot, qty: 4 }]);
        const draft = await seedDocument([lot], { status: "DRAFT" });
        expect(await refusal(penyerahanService.reverse(document.slug, reversal({ version: 1 }), SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        for (const slug of ["qch-unknown", draft.slug]) expect(await refusal(penyerahanService.reverse(slug, reversal(document), SYSTEM_ACTOR))).toMatchObject({ statusCode: 404 });
    });

    test("AB3, AB4: a replay returns the first result, and both need the PO category key", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await handOver([{ lot, qty: 4 }]);
        const body = reversal(document);
        const actor = staffActor([PERMISSIONS.qc.penyerahanReverse, PERMISSIONS.qc.categoryLocalRead]);
        const blind = staffActor([PERMISSIONS.qc.penyerahanReverse]);
        expect(await refusal(penyerahanService.reverse(document.slug, body, blind))).toMatchObject({ statusCode: 403 });
        expect((await penyerahanService.reverse(document.slug, body, actor)).replayed).toBe(false);
        expect(await penyerahanService.reverse(document.slug, body, actor)).toMatchObject({ replayed: true, penyerahan: { status: "REVERSED" } });
        expect(await refusal(penyerahanService.reverse(document.slug, body, blind))).toMatchObject({ statusCode: 403 });
        expect(await stockOf(lot)).toMatchObject({ qc: 10, destination: 0 });
    });

    test("the same reversal twice at the same time posts once; another reason with its key is a conflict (T08)", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await handOver([{ lot, qty: 4 }]);
        const body = reversal(document);
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_handovers WHERE slug = ${document.slug} FOR UPDATE`; });
        const running = Promise.all([1, 2].map(() => penyerahanService.reverse(document.slug, body, SYSTEM_ACTOR)));
        await waitForLockWaiters(2);
        await held.release();
        expect((await running).map((result) => result.replayed).sort()).toEqual([false, true]);
        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: document.slug }, include: { audit_events: { where: { event_type: "HANDOVER_REVERSED" } } } });
        expect(saved.audit_events).toHaveLength(1);
        expect(await movementsOf(saved.reverse_posting_group_id!)).toHaveLength(2);
        expect(await stockOf(lot)).toMatchObject({ qc: 10, destination: 0 });
        expect(await refusal(penyerahanService.reverse(document.slug, { ...body, reason: "Lain" }, SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("one key of two officers is two requests, for the Penyerahan and for its reversal (T08)", async () => {
        const lots = [await seedWaitingLot({ qty: 10, good: 10 }), await seedWaitingLot({ qty: 10, good: 10 })];
        const officers = [SYSTEM_ACTOR, staffActor([PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.qc.penyerahanReverse, PERMISSIONS.qc.categoryLocalRead])];
        const key = { idempotency_key: crypto.randomUUID() };
        const bodies = await Promise.all(lots.map(async (lot) => ({ ...await handOverBody([{ lot, qty: 4 }]), ...key })));
        const create = () => Promise.all(bodies.map((body, index) => penyerahanService.create(body, officers[index]!)));
        const made = await create();
        expect(made.map((result) => result.replayed)).toEqual([false, false]);
        expect((await create()).map(({ replayed, penyerahan }) => [replayed, penyerahan.slug])).toEqual(made.map(({ penyerahan }) => [true, penyerahan.slug]));

        const back = () => Promise.all(made.map(({ penyerahan }, index) => penyerahanService.reverse(penyerahan.slug, { ...reversal(penyerahan), ...key }, officers[index]!)));
        expect((await back()).map((result) => result.replayed)).toEqual([false, false]);
        expect((await back()).map((result) => result.replayed)).toEqual([true, true]);
        for (const lot of lots) expect(await stockOf(lot)).toMatchObject({ qc: 10, destination: 0 });
    });

    test("two reversals at the same time: one is saved", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await handOver([{ lot, qty: 4 }]);
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_handovers WHERE slug = ${document.slug} FOR UPDATE`; });
        const running = [1, 2].map(() => refusal(penyerahanService.reverse(document.slug, reversal(document), SYSTEM_ACTOR)).then((error) => error?.code ?? "saved"));
        await waitForLockWaiters(2);
        await held.release();
        expect((await Promise.all(running)).sort()).toEqual(["QC_STATE_INVALID", "saved"]);
        expect(await stockOf(lot)).toMatchObject({ qc: 10, destination: 0 });
    });
});

describe("the correction of a decision with a Penyerahan (BR20)", () => {
    test("AC21: it is refused with the document number, then with the samples, and it works after both reversals", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        const sample = await issueFrom(lot, 15);
        const document = await handOver([{ lot, qty: 400 }]);
        const handed = await refusal(correctDecision(lot));
        expect(handed).toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS", message: `Lot sudah diserahkan dengan ${document.handover_number}. Batalkan penyerahan itu dulu.` });

        await penyerahanService.reverse(document.slug, reversal(document), SYSTEM_ACTOR);
        expect(await refusal(correctDecision(lot))).toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        await issueService.reverse(sample.slug, { expected_version: sample.version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR);
        await correctDecision(lot);
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 0, reject: 0, hold: 1000 });
        expect(await holdAtQ(lot)).toBe(1000);
    });

    test("a Penyerahan of the GOOD of another decision also refuses it", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        // The GOOD balance still covers the decision here, so only the handed over quantity can refuse it.
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { accepted_qty: 14, good_qty: 10, handed_over_qty: 4 } });
        const { number } = await seedDocument([lot], { qty: 4 });
        expect((await refusal(correctDecision(lot)))?.message).toContain(number);
    });

    test("AB8: a correction and a Penyerahan at the same time: one is refused, and the balance stays correct", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const [body, fix] = [await handOverBody([{ lot, qty: 10 }]), await correction(lot)];
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.incoming_slug} FOR UPDATE`; });
        const running = [penyerahanService.create(body, SYSTEM_ACTOR), incomingService.correct(lot.incoming_slug, fix, SYSTEM_ACTOR)].map((call) => refusal(call));
        await waitForLockWaiters(2);
        await held.release();
        const errors = (await Promise.all(running)).filter((error) => error !== null);
        expect(errors).toHaveLength(1);
        expect(["QC_DOWNSTREAM_EXISTS", "STALE_VERSION", "QC_STATE_INVALID"]).toContain(errors[0]!.code);
        const { good, hold } = await lotState(lot.lot_slug);
        const stock = await stockOf(lot);
        expect({ left: good + hold + await handedOver(lot), ledger: stock.qc + stock.destination + await holdAtQ(lot) }).toEqual({ left: 10, ledger: 10 });
    });
});

describe("POST /qc/penyerahan/:slug/reverse", () => {
    const tokens = { submitter: "", head: "" };
    beforeAll(async () => {
        const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
        const keys = [PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.categoryLocalRead];
        tokens.submitter = await token([...keys, PERMISSIONS.qc.penyerahanSubmit]);
        tokens.head = await token([...keys, PERMISSIONS.qc.penyerahanReverse]);
    });
    const send = (slug: string, payload: object, bearer?: string) => app.request(`/api/app/qc/penyerahan/${slug}/reverse`, {
        method: "POST", headers: { "content-type": "application/json", ...(bearer && { Authorization: `Bearer ${bearer}` }) }, body: JSON.stringify(payload),
    });

    test("401, 403 without qc:penyerahan:reverse, 422 without a reason, then 200 with one activity log", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await handOver([{ lot, qty: 4 }]);
        const body = reversal(document);
        expect((await send(document.slug, body)).status).toBe(401);
        expect((await send(document.slug, body, tokens.submitter)).status).toBe(403);
        for (const reason of ["", "   ", "x".repeat(501)]) expect((await send(document.slug, { ...body, reason }, tokens.head)).status).toBe(422);
        const response = await send(document.slug, body, tokens.head);
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ data: { status: "REVERSED", replayed: false } });
        expect(await (await send(document.slug, body, tokens.head)).json()).toMatchObject({ data: { replayed: true } });
        expect(await prisma.loggingActivity.count({ where: { description: { contains: document.slug } } })).toBe(1);
    });
});
