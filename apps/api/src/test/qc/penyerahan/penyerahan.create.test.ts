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
import { cleanupQcIncoming, jakartaDate, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { lotState } from "../qc-flow.fixture.js";
import { handOver, handOverBody, issueFrom, seedHeldLot, seedWaitingLot, stockOf, type WaitingLot } from "./penyerahan.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

/** The lot of S3 AC11: GOOD 997 and REJECT 3, with the samples 5 and 10, so 982 is left. */
const seedLotOfAc11 = async (): Promise<WaitingLot> => {
    const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
    await issueFrom(lot, 5);
    await issueFrom(lot, 10, { purpose: "PRODEV" });
    return lot;
};
const refusal = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; details?: unknown });
const nothingSaved = async (lot: WaitingLot, before: unknown) => {
    expect(await prisma.qCHandover.count()).toBe(0);
    expect({ lot: await lotState(lot.lotSlug), stock: await stockOf(lot) }).toEqual(before as never);
};
const stateOf = async (lot: WaitingLot) => ({ lot: await lotState(lot.lotSlug), stock: await stockOf(lot) });

describe("a Penyerahan to an RM warehouse", () => {
    test("AC16: 982 leave Gudang QC and arrive in the RM warehouse at once; REJECT 3 stays", async () => {
        const lot = await seedLotOfAc11();
        const document = await handOver([{ lot, qty: 982 }]);
        expect(document).toMatchObject({
            status: "RECEIVED", version: 1, lot_count: 1, occurred_on: jakartaDate(), source_warehouse: { slug: lot.ctx.qcWarehouse.slug },
            destination_warehouse: { slug: lot.destination.slug, kind: "RM" }, items: [{ lot: { slug: lot.lotSlug }, qty: 982, fg: null }],
        });
        expect(document.handover_number).toMatch(/^QCH-\d{6}-00001$/);
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 982, fg: 0 });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 0, reject: 3, issued: 15 });
        const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId } });
        expect({ handed: Number(row.handed_over_qty), status: row.quality_status }).toEqual({ handed: 982, status: "RELEASE" });

        const saved = await prisma.qCHandover.findUniqueOrThrow({ where: { slug: document.slug }, include: { audit_events: true } });
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: saved.receive_posting_group_id } });
        expect(movements).toHaveLength(2);
        expect(saved.audit_events).toMatchObject([{ event_type: "HANDOVER_RECEIVED", posting_group_id: saved.receive_posting_group_id }]);
    });

    test("AC11, AC14: a loan lowers the limit until its return; 400 leaves 582, and 583 is refused with the line and the limit", async () => {
        const lot = await seedLotOfAc11();
        const loan = await issueFrom(lot, 10, { loan: true });
        expect(await refusal(handOver([{ lot, qty: 973 }]))).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await issueService.recordReturns(loan.slug, {
            expected_version: loan.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 10, expected_lot_version: (await lotState(lot.lotSlug)).version }],
        }, SYSTEM_ACTOR);

        await handOver([{ lot, qty: 400 }]);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 582 });
        const before = await stateOf(lot);
        expect(await refusal(handOver([{ lot, qty: 583 }]))).toMatchObject({
            statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "qty"], message: "Paling banyak 582 KG" }],
        });
        expect(await stateOf(lot)).toEqual(before);
        expect((await handOver([{ lot, qty: 582 }])).handover_number).toMatch(/-00002$/);
        expect(await stockOf(lot)).toMatchObject({ qc: 0, rm: 982 });
    });

    test("AB1: one line above its limit refuses the whole document, and the error names that line", async () => {
        const first = await seedWaitingLot({ qty: 100, good: 100 });
        const second = await seedWaitingLot({ qty: 50, good: 50, beside: first });
        const before = await stateOf(first);
        expect(await refusal(handOver([{ lot: first, qty: 100 }, { lot: second, qty: 50.01 }]))).toMatchObject({ statusCode: 422, details: [{ path: ["items", 1, "qty"] }] });
        await nothingSaved(first, before);
        const document = await handOver([{ lot: first, qty: 99.5 }, { lot: second, qty: 50 }]);
        expect(document.items!.map((item) => item.qty).sort()).toEqual([50, 99.5]);
        expect([await stockOf(first), await stockOf(second)]).toEqual([{ qc: 0.5, rm: 99.5, fg: 0 }, { qc: 0, rm: 50, fg: 0 }]);
    });
});

describe("a Penyerahan to an FG warehouse", () => {
    test("AC17: 500 of the RM leave Gudang QC, and 500 of the paired FG arrive; the line stores that FG", async () => {
        const lot = await seedWaitingLot({ qty: 500, good: 500, fg: true });
        expect(await refusal(handOver([{ lot, qty: 10.5 }]))).toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE", details: [{ path: ["items", 0, "qty"] }] });
        const document = await handOver([{ lot, qty: 500 }]);
        expect(document).toMatchObject({ destination_warehouse: { kind: "FG" }, items: [{ qty: 500, fg: { code: lot.fg!.code } }] });
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 0, fg: 500 });
        expect(await prisma.qCHandoverItem.findFirstOrThrow({ where: { lot_id: lot.lotId } })).toMatchObject({ fg_id: lot.fg!.id });
    });

    test("a Kertas Tester without its paired FG is refused", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10, fg: true });
        await prisma.rawMaterial.update({ where: { id: lot.rmId }, data: { paired_fg_id: null } });
        const before = await stateOf(lot);
        expect(await refusal(handOver([{ lot, qty: 10 }]))).toMatchObject({ statusCode: 409, code: "FG_PAIR_INVALID" });
        await nothingSaved(lot, before);
    });
});

describe("a refused Penyerahan", () => {
    test("AC13, AC22, AB7: a lot on HOLD, without a decision, wholly REJECT, or of the direct flow is refused", async () => {
        const direct = await seedWaitingLot({ qty: 10, good: 10 });
        await prisma.qCLot.update({ where: { id: direct.lotId }, data: { stock_place: "DESTINATION" } });
        const lots = [await seedHeldLot({ qty: 10 }), await seedWaitingLot({ qty: 10 }), await seedWaitingLot({ qty: 10, reject: 10 }), direct];
        for (const lot of lots) {
            const before = await stateOf(lot);
            expect(await refusal(handOver([{ lot, qty: 3 }]))).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
            await nothingSaved(lot, before);
        }
    });

    test("AB10: GOOD that a draft of the old handover still reserves is refused, not a database error", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        await prisma.qCLot.update({ where: { id: lot.lotId }, data: { allocated_good_qty: 4 } });
        const before = await stateOf(lot);
        expect(await refusal(handOver([{ lot, qty: 7 }]))).toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "qty"], message: "Paling banyak 6 KG" }] });
        await nothingSaved(lot, before);
        await handOver([{ lot, qty: 6 }]);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 4 });
    });

    test("AC22: the REJECT part of a lot is never handed over", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        await handOver([{ lot, qty: 997 }]);
        expect(await refusal(handOver([{ lot, qty: 3 }]))).toMatchObject({ statusCode: 422, details: [{ message: expect.stringContaining("Tidak ada sisa") }] });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 0, reject: 3 });
    });

    test("AC15: lots of two warehouses, of two Gudang QC, or without a warehouse are refused", async () => {
        const rm = await seedWaitingLot({ qty: 10, good: 10 });
        const before = await stateOf(rm);
        const fg = await seedWaitingLot({ qty: 10, good: 10, fg: true });
        const otherQc = await seedWaitingLot({ qty: 10, good: 10 });
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: otherQc.incoming.slug } }, data: { destination_warehouse_id: rm.destination.id } });
        for (const other of [fg, otherQc]) {
            expect(await refusal(handOver([{ lot: rm, qty: 10 }, { lot: other, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" });
        }
        await nothingSaved(rm, before);
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: rm.incoming.slug } }, data: { destination_warehouse_id: null, destination_kind: null } });
        expect(await refusal(handOver([{ lot: rm, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" });
        await nothingSaved(rm, before);
    });

    test("a warehouse that is archived or that has another role now gets no stock", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const before = await stateOf(lot);
        const change = (data: Parameters<typeof prisma.warehouse.update>[0]["data"]) => prisma.warehouse.update({ where: { id: lot.destination.id }, data });
        await change({ deleted_at: new Date() });
        expect(await refusal(handOver([{ lot, qty: 10 }]))).toMatchObject({ statusCode: 409, code: "WAREHOUSE_ARCHIVED" });
        await change({ deleted_at: null, stock_role: "QC_INCOMING" });
        expect(await refusal(handOver([{ lot, qty: 10 }]))).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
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
        const actor = staffActor([PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.purchase.localRead]);
        const before = await stateOf(local);
        expect(await refusal(penyerahanService.create(await handOverBody([{ lot: local, qty: 1 }, { lot: imported, qty: 1 }]), actor))).toMatchObject({ statusCode: 403 });
        await nothingSaved(local, before);
    });
});

describe("parallel and repeated requests", () => {
    /** Both calls wait for the lock of the lot, so the second one reads the balance that the first one left. */
    const race = async (lot: WaitingLot, calls: Array<() => Promise<unknown>>) => {
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.incoming.slug} FOR UPDATE`; });
        const running = calls.map((call) => call().then(() => "saved", (error: { code: string }) => error.code));
        await waitForLockWaiters(calls.length);
        await held.release();
        return (await Promise.all(running)).sort();
    };

    test("AB2: of two documents of 982 for one lot, one is saved", async () => {
        const lot = await seedLotOfAc11();
        const bodies = [await handOverBody([{ lot, qty: 982 }]), await handOverBody([{ lot, qty: 982 }])];
        expect(await race(lot, bodies.map((body) => () => penyerahanService.create(body, SYSTEM_ACTOR)))).toEqual(["STALE_VERSION", "saved"]);
        expect(await prisma.qCHandover.count()).toBe(1);
        expect(await stockOf(lot)).toEqual({ qc: 0, rm: 982, fg: 0 });
    });

    test("AB6: a Goods Issue and a Penyerahan of one lot never take more than its GOOD", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 8 }]);
        const issue = {
            type: "CONSUMPTION" as const, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ ...body.items[0]!, source_condition: "GOOD" as const, qty: 8 }],
        };
        expect(await race(lot, [() => penyerahanService.create(body, SYSTEM_ACTOR), () => issueService.create(issue, SYSTEM_ACTOR)])).toEqual(["STALE_VERSION", "saved"]);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 2 });
        expect((await stockOf(lot)).qc).toBe(2);
    });

    test("AB3: the same request twice, also in parallel, gives one document; another body with its key is a conflict", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        expect(await race(lot, [() => penyerahanService.create(body, SYSTEM_ACTOR), () => penyerahanService.create(body, SYSTEM_ACTOR)])).toEqual(["saved", "saved"]);
        const replay = await penyerahanService.create(body, SYSTEM_ACTOR);
        expect(replay).toMatchObject({ replayed: true, penyerahan: { items: [{ qty: 4 }] } });
        expect(await prisma.qCHandover.count()).toBe(1);
        expect(await stockOf(lot)).toMatchObject({ qc: 6, rm: 4 });
        expect(await refusal(penyerahanService.create({ ...body, items: [{ ...body.items[0]!, qty: 5 }] }, SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("an FG that is deleted while the document is saved refuses it", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10, fg: true });
        const body = await handOverBody([{ lot, qty: 4 }]);
        const deleting = await holdLock(async (tx) => { await tx.finishGood.update({ where: { id: lot.fg!.id }, data: { deleted_at: new Date() } }); });
        const running = refusal(penyerahanService.create(body, SYSTEM_ACTOR));
        await waitForLockWaiters(1);
        await deleting.release();
        expect(await running).toMatchObject({ statusCode: 409, code: "FG_PAIR_INVALID" });
        expect(await stockOf(lot)).toEqual({ qc: 10, rm: 0, fg: 0 });
    });

    test("AB4: a replay needs the category key too", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const body = await handOverBody([{ lot, qty: 4 }]);
        const keys = [PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanSubmit];
        await penyerahanService.create(body, staffActor([...keys, PERMISSIONS.purchase.localRead]));
        expect(await refusal(penyerahanService.create(body, staffActor(keys)))).toMatchObject({ statusCode: 403 });
    });
});

describe("POST /qc/penyerahan", () => {
    const tokens = { reader: "", submitter: "" };
    beforeAll(async () => {
        const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
        tokens.reader = await token([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.purchase.localRead]);
        tokens.submitter = await token([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.purchase.localRead]);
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
            { ...body, destination_warehouse_slug: "gudang-lain" }, { ...body, occurred_on: jakartaDate() }, { ...body, items: [] }, { ...body, items: [item, item] },
            { ...body, items: [{ ...item, available_qty: 10 }] }, { ...body, items: [{ ...item, condition: "REJECT" }] }, { ...body, items: [{ ...item, qty: 0 }] },
        ];
        for (const payload of bad) expect((await send(payload, tokens.submitter)).status).toBe(422);
        expect(await prisma.qCHandover.count()).toBe(0);
    });
});
