import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { issueInput, jakartaToday, lotState } from "../issue/issue.item.fixture.js";
import { cleanupPenyerahan, handOverBody, issueFrom, seedHeldLot, seedWaitingLot, sendOver, staffActor, stockOf, SYSTEM_ACTOR, type WaitingLot } from "./penyerahan.fixture.js";

// Sending a Penyerahan on items (back-merge BR1, BR2, BR13, BR15; AC1). SENT reserves GOOD through `allocated_good_qty` and moves no stock.
beforeEach(cleanupPenyerahan);
afterEach(cleanupPenyerahan);

/** The lot of S3 AC11: GOOD 997 and REJECT 3, with the samples 5 and 10, so 982 is left. */
const seedLotOfAc11 = async (): Promise<WaitingLot> => {
    const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
    await issueFrom(lot, 5);
    await issueFrom(lot, 10);
    return lot;
};
const refusal = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; details?: unknown });
const documentsOf = (lot: Pick<WaitingLot, "lot_id">) => prisma.qCHandover.count({ where: { items: { some: { lot_id: lot.lot_id } } } });
const stateOf = async (lot: WaitingLot) => ({ lot: await lotState(lot.lot_slug), stock: await stockOf(lot), documents: await documentsOf(lot) });
const nothingSaved = async (lot: WaitingLot, before: unknown) => expect(await stateOf(lot)).toEqual(before as never);

describe("a Penyerahan to a warehouse", () => {
    test("AC1, AC16: 982 wait for the warehouse: they stay in Gudang QC and are reserved; REJECT 3 stays; a Goods Issue is refused", async () => {
        const lot = await seedLotOfAc11();
        const document = await sendOver([{ lot, qty: 982 }]);
        const qcWarehouse = await prisma.warehouse.findUniqueOrThrow({ where: { id: lot.qc_warehouse_id }, select: { slug: true } });
        expect(document).toMatchObject({
            status: "SENT", version: 1, received_by: null, received_at: null, lot_count: 1, occurred_on: jakartaToday(), source_warehouse: { slug: qcWarehouse.slug },
            destination_warehouse: { slug: lot.destination.slug, kind: "RM" },
            items: [{ lot: { slug: lot.lot_slug }, item: { id: lot.item_id }, qty: 982, item_unit_qty: 982, received_qty: null }],
        });
        expect(document.items![0]).not.toHaveProperty("fg");
        expect(document.items![0]).not.toHaveProperty("rm");
        expect(document.handover_number).toMatch(/^QCH-\d{6}-\d{5}$/);
        expect(await stockOf(lot)).toEqual({ qc: 982, destination: 0 });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 982, reject: 3, issued: 15 });
        const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } });
        expect({ handed: Number(row.handed_over_qty), reserved: Number(row.allocated_good_qty), status: row.quality_status }).toEqual({ handed: 0, reserved: 982, status: "RELEASE" });

        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: document.slug }, include: { audit_events: true, items: true } });
        expect(saved.receive_posting_group_id).toBeNull();
        expect(saved.audit_events).toMatchObject([{ event_type: "HANDOVER_SUBMITTED", posting_group_id: null }]);
        // BR13: no FG pair on a line.
        expect(saved.items.map((item) => item.fg_id)).toEqual([null]);
        // A Goods Issue cannot take the reserved goods.
        expect(await refusal(issueFrom(lot, 1))).toMatchObject({ statusCode: 400 });
    });

    test("AC11, AC14: a loan lowers the limit until its return; 400 leaves 572, and 573 is refused with the line and the limit", async () => {
        const lot = await seedLotOfAc11();
        const loan = await issueFrom(lot, 10, { loan: true });
        expect(await refusal(sendOver([{ lot, qty: 973 }]))).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await issueService.recordReturns(loan.slug, {
            expected_version: loan.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 10, expected_lot_version: (await lotState(lot.lot_slug)).version }],
        }, SYSTEM_ACTOR);

        await sendOver([{ lot, qty: 400 }]);
        // The loan of a COUNT lot returns as HOLD (spec A6): 972 stay GOOD, 10 wait for a decision.
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 972, hold: 10 });
        const before = await stateOf(lot);
        expect(await refusal(sendOver([{ lot, qty: 573 }]))).toMatchObject({
            statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "qty"], message: expect.stringContaining("Paling banyak 572") }],
        });
        expect(await stateOf(lot)).toEqual(before);
        expect((await sendOver([{ lot, qty: 572 }])).handover_number).toMatch(/^QCH-/);
        expect(await stockOf(lot)).toMatchObject({ qc: 972, destination: 0 });
    });

    test("AB1: one line above its limit refuses the whole document, and the error names that line", async () => {
        const first = await seedWaitingLot({ qty: 100, good: 100 });
        const second = await seedWaitingLot({ qty: 50, good: 50, beside: first });
        const before = await stateOf(first);
        expect(await refusal(sendOver([{ lot: first, qty: 100 }, { lot: second, qty: 50.01 }]))).toMatchObject({ statusCode: 422, details: [{ path: ["items", 1, "qty"] }] });
        await nothingSaved(first, before);
        const document = await sendOver([{ lot: first, qty: 99.5 }, { lot: second, qty: 50 }]);
        expect(document.items!.map((item) => item.qty).sort()).toEqual([50, 99.5]);
        expect([await stockOf(first), await stockOf(second)]).toEqual([before.stock, { qc: 50, destination: 0 }]);
    });

    test("BR15: the line shows its quantity in the item unit by the frozen factor", async () => {
        const lot = await seedWaitingLot({ qty: 4, good: 4, ratio: 500 });
        const document = await sendOver([{ lot, qty: 3 }]);
        expect(document.items).toMatchObject([{ qty: 3, item_unit_qty: 1500, item_unit_ratio: { n: "500", d: "1" } }]);
        // SENT moves no stock: 4 line units of factor 500 are 2000 in the item unit.
        expect(await stockOf(lot)).toEqual({ qc: 2000, destination: 0 });
    });
});

describe("a refused Penyerahan", () => {
    test("AC13, AC22, AB7: a lot on HOLD, without a decision, wholly REJECT, or of the direct flow is refused", async () => {
        const direct = await seedWaitingLot({ qty: 10, good: 10 });
        await prisma.qCLot.update({ where: { id: direct.lot_id }, data: { stock_place: "DESTINATION" } });
        const lots = [await seedHeldLot({ qty: 10 }), await seedWaitingLot({ qty: 10 }), await seedWaitingLot({ qty: 10, reject: 10 }), direct];
        for (const lot of lots) {
            const before = await stateOf(lot);
            expect(await refusal(sendOver([{ lot, qty: 3 }]))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
            await nothingSaved(lot, before);
        }
    });

    test("AB10: GOOD that another document reserves is refused, not a database error", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { allocated_good_qty: 4 } });
        const before = await stateOf(lot);
        expect(await refusal(sendOver([{ lot, qty: 7 }]))).toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "qty"], message: expect.stringContaining("Paling banyak 6") }] });
        await nothingSaved(lot, before);
        await sendOver([{ lot, qty: 6 }]);
        expect(Number((await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } })).allocated_good_qty)).toBe(10);
    });

    test("AC22: the REJECT part of a lot is never handed over", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        await sendOver([{ lot, qty: 997 }]);
        expect(await refusal(sendOver([{ lot, qty: 3 }]))).toMatchObject({ statusCode: 422, details: [{ message: expect.stringContaining("Tidak ada sisa") }] });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 997, reject: 3 });
    });

    test("AC15: lots of two warehouses, or without a warehouse, are refused", async () => {
        const first = await seedWaitingLot({ qty: 10, good: 10 });
        const before = await stateOf(first);
        const other = await seedWaitingLot({ qty: 10, good: 10 });
        expect(await refusal(sendOver([{ lot: first, qty: 10 }, { lot: other, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" });
        await nothingSaved(first, before);
        await prisma.qCIncoming.update({ where: { id: first.incoming_id }, data: { destination_warehouse_id: null, destination_kind: null } });
        expect(await refusal(sendOver([{ lot: first, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" });
        await nothingSaved(first, before);
    });

    test("a warehouse that is archived or that has another role now gets no stock", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const before = await stateOf(lot);
        const change = (data: Parameters<typeof prisma.warehouse.update>[0]["data"]) => prisma.warehouse.update({ where: { id: lot.destination.id }, data });
        await change({ deleted_at: new Date() });
        expect(await refusal(sendOver([{ lot, qty: 10 }]))).toMatchObject({ statusCode: 409, code: "WAREHOUSE_ARCHIVED" });
        await change({ deleted_at: null, type: ["FINISH_GOODS"] });
        expect(await refusal(sendOver([{ lot, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        await nothingSaved(lot, before);
    });

    test("an old version and an unknown lot are refused", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 5 }]);
        const [item] = body.items;
        expect(await refusal(penyerahanService.create({ ...body, items: [{ ...item!, expected_lot_version: item!.expected_lot_version - 1 }] }, SYSTEM_ACTOR)))
            .toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await refusal(penyerahanService.create({ ...body, items: [item!, { ...item!, lot_slug: "qcl-unknown" }] }, SYSTEM_ACTOR))).toMatchObject({ statusCode: 404 });
    });

    test("AB4: one lot of a category without its read key refuses the document", async () => {
        const local = await seedWaitingLot({ qty: 10, good: 10 });
        const imported = await seedWaitingLot({ qty: 10, good: 10, category: "IMPORT", beside: local });
        const actor = staffActor([PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.qc.categoryLocalRead]);
        const before = await stateOf(local);
        expect(await refusal(penyerahanService.create(await handOverBody([{ lot: local, qty: 1 }, { lot: imported, qty: 1 }]), actor))).toMatchObject({ statusCode: 403 });
        await nothingSaved(local, before);
    });
});

describe("parallel and repeated requests", () => {
    /** Both calls wait for the lock of the lot, so the second one reads the balance that the first one left. */
    const race = async (lot: WaitingLot, calls: Array<() => Promise<unknown>>) => {
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.incoming_slug} FOR UPDATE`; });
        const running = calls.map((call) => call().then(() => "saved", (error: { code: string }) => error.code));
        await waitForLockWaiters(calls.length);
        await held.release();
        return (await Promise.all(running)).sort();
    };

    test("AB2: of two documents of 982 for one lot, one is saved", async () => {
        const lot = await seedLotOfAc11();
        const bodies = [await handOverBody([{ lot, qty: 982 }]), await handOverBody([{ lot, qty: 982 }])];
        expect(await race(lot, bodies.map((body) => () => penyerahanService.create(body, SYSTEM_ACTOR)))).toEqual(["STALE_VERSION", "saved"]);
        expect(await documentsOf(lot)).toBe(1);
        expect(await stockOf(lot)).toEqual({ qc: 982, destination: 0 });
    });

    test("AB6: a Goods Issue and a Penyerahan of one lot never take more than its GOOD", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 8 }]);
        const issue = await issueInput(lot, { type: "CONSUMPTION", qty: 8, condition: "GOOD" });
        expect(await race(lot, [() => penyerahanService.create(body, SYSTEM_ACTOR), () => issueService.create(issue, SYSTEM_ACTOR)])).toEqual(["STALE_VERSION", "saved"]);
        const { good_qty, allocated_good_qty } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } });
        // Either 8 left with the Goods Issue, or 8 of the 10 wait for the warehouse.
        expect([[2, 0], [10, 8]]).toContainEqual([Number(good_qty), Number(allocated_good_qty)]);
    });

    test("AB3: the same request twice, also in parallel, gives one document; another body with its key is a conflict", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        expect(await race(lot, [() => penyerahanService.create(body, SYSTEM_ACTOR), () => penyerahanService.create(body, SYSTEM_ACTOR)])).toEqual(["saved", "saved"]);
        const replay = await penyerahanService.create(body, SYSTEM_ACTOR);
        expect(replay).toMatchObject({ replayed: true, penyerahan: { items: [{ qty: 4 }] } });
        expect(await documentsOf(lot)).toBe(1);
        expect(await stockOf(lot)).toMatchObject({ qc: 10, destination: 0 });
        expect(await refusal(penyerahanService.create({ ...body, items: [{ ...body.items[0]!, qty: 5 }] }, SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("AB4: a replay needs the category key too", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        const keys = [PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanSubmit];
        await penyerahanService.create(body, staffActor([...keys, PERMISSIONS.qc.categoryLocalRead]));
        expect(await refusal(penyerahanService.create(body, staffActor(keys)))).toMatchObject({ statusCode: 403 });
    });
});

describe("POST /qc/penyerahan", () => {
    const tokens = { reader: "", submitter: "" };
    beforeAll(async () => {
        const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
        tokens.reader = await token([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.categoryLocalRead]);
        tokens.submitter = await token([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.qc.categoryLocalRead]);
    });
    const send = (payload: object, bearer?: string) => app.request("/api/app/qc/penyerahan", {
        method: "POST", headers: { "content-type": "application/json", ...(bearer && { Authorization: `Bearer ${bearer}` }) }, body: JSON.stringify(payload),
    });

    test("401, 403 without qc:penyerahan:submit, then 201 with one activity log, and 200 on a replay", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        expect((await send(body)).status).toBe(401);
        expect((await send(body, tokens.reader)).status).toBe(403);
        const first = await send(body, tokens.submitter);
        expect(first.status).toBe(201);
        const { data } = await first.json() as { data: unknown };
        const document = ResponseQCPenyerahanSchema.parse(data);
        expect(document).toMatchObject({ replayed: false, handed_over_by: "staff@test.local" });
        const second = await send(body, tokens.submitter);
        expect(second.status).toBe(200);
        expect(await second.json()).toMatchObject({ data: { slug: document.slug, replayed: true } });
        expect(await prisma.loggingActivity.count({ where: { description: { contains: document.slug } } })).toBe(1);
    });

    test("AB5: a warehouse, a date, a net quantity, a condition, no quantity, and a double lot answer 422", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        const [item] = body.items;
        const bad = [
            { ...body, destination_warehouse_slug: "gudang-lain" }, { ...body, occurred_on: jakartaToday() }, { ...body, items: [] }, { ...body, items: [item, item] },
            { ...body, items: [{ ...item, available_qty: 10 }] }, { ...body, items: [{ ...item, condition: "REJECT" }] }, { ...body, items: [{ ...item, qty: 0 }] },
        ];
        for (const payload of bad) expect((await send(payload, tokens.submitter)).status).toBe(422);
        expect(await documentsOf(lot)).toBe(0);
    });
});
