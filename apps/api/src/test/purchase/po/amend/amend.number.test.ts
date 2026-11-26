import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { createDraft, replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";

// T9 (BR6-BR14): the change action of Ubah PO moves the PO date and, with it, the PO number.
// The clock is fixed to the day of the module docs, so the month arithmetic is deterministic.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `an-${RUN}-`;
const RM_OCT = `${PREFIX}oct`;
const RM_OCT2 = `${PREFIX}oct2`;
const RM_NOV = `${PREFIX}nov`;
const RM_MIX = `${PREFIX}mix`;
const CODE = `AN${RUN}`.slice(0, 15);
const ACTOR = "number-fixture@test.local";
const EDITOR = "number-editor@test.local";
const SUBMITTER = "number-submitter@test.local";
const APPROVER = "number-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");

let supplierId = 0;
let warehouseId = "";
let woOct = 0;
let woOct2 = 0;
let woNov = 0;
let woMixSep = 0;
let woMixOct = 0;
let woMixNov = 0;

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { document_type: "PO", period_key: { in: ["202609", "202610", "202611", "202612"] } } });
}

beforeEach(async () => {
    setSystemTime(NOVEMBER_25);
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `AN ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    for (const id of [RM_OCT, RM_OCT2, RM_NOV, RM_MIX]) {
        await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id, name: `RM ${id}`, is_others: false } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: "IDR", raw_material_id: id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    }
    const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: `AN ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    const workOrder = async (rmId: string, month: number, year: number): Promise<number> => (await prisma.rMWorkOrder.create({
        data: { rm_id: rmId, month, year, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    })).id;
    woOct = await workOrder(RM_OCT, 10, 2026);
    woOct2 = await workOrder(RM_OCT2, 10, 2026);
    woNov = await workOrder(RM_NOV, 11, 2026);
    woMixSep = await workOrder(RM_MIX, 9, 2026);
    woMixOct = await workOrder(RM_MIX, 10, 2026);
    woMixNov = await workOrder(RM_MIX, 11, 2026);
    await releaseUnitsOf([woOct, woOct2, woNov, woMixSep, woMixOct, woMixNov]);
});

afterEach(async () => {
    await cleanupUnitFixtures();
    await cleanup();
    setSystemTime();
});
afterAll(() => { setSystemTime(); });

const woLine = (rm: string, workOrder: number, qty = 60) => ({
    rm_slug: rm, ordered_qty: qty, manual_qty: 0, unit_price: 1000,
    allocations: [{ work_order_id: workOrder, allocated_qty: qty }],
});
/** One PO line draws from several Work Orders (one item per RM, so the months live on the allocations). */
const mixLine = (rm: string, allocations: Array<[number, number]>) => ({
    rm_slug: rm, ordered_qty: allocations.reduce((sum, [, qty]) => sum + qty, 0), manual_qty: 0, unit_price: 1000,
    allocations: allocations.map(([work_order_id, allocated_qty]) => ({ work_order_id, allocated_qty })),
});
const manualLine = (rm: string, qty = 5) => ({
    rm_slug: rm, ordered_qty: qty, manual_qty: qty, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [],
});
type DraftLine = ReturnType<typeof woLine> | ReturnType<typeof mixLine> | ReturnType<typeof manualLine>;
const draftBody = (poDate: Date, items: DraftLine[]) => ({ supplier_slug: `${PREFIX}sup`, po_date: poDate, items });

async function orderedPo(poDate: Date, items: DraftLine[]): Promise<{ id: string; slug: string; version: number; po_number: string | null }> {
    const draft = await createDraft(draftBody(poDate, items) as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
    const approved = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);
    const { id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
    return { id, slug: approved.slug, version: approved.version, po_number: approved.po_number };
}

const amend = (slug: string, body: Parameters<typeof amendPurchaseOrder>[1]) => amendPurchaseOrder(slug, body, system, EDITOR);

const seedSequence = (periodKey: string, nextValue: number) => prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: periodKey, next_value: nextValue } });
const sequenceOf = async (periodKey: string): Promise<number | undefined> =>
    (await prisma.purchaseDocumentSequence.findUnique({ where: { document_type_period_key: { document_type: "PO", period_key: periodKey } } }))?.next_value;

/** Wait until `expected` backends wait on a lock and the first waits on `blockingPid` (integrity.md, L036/L042). */
async function waitForLockQueue(observer: Client, blockingPid: number, expected: number): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        const result = await observer.query<{ waiting: number; on_holder: number }>(
            `SELECT COUNT(*)::int AS waiting,
                    COUNT(*) FILTER (WHERE $1::int = ANY(pg_blocking_pids(pid)))::int AS on_holder
             FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
            [blockingPid],
        );
        const row = result.rows[0];
        if (row !== undefined && row.waiting >= expected && row.on_holder >= 1) return;
        await Bun.sleep(20);
    }
    throw new Error(`the amends never queued on the lock held by backend ${blockingPid}`);
}

describe("amendPurchaseOrder — PO date rule (BR2, BR3)", () => {
    test("AC3: a WO-locked ORDERED PO keeps its number when the date moves inside the WO month", async () => {
        const po = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]);
        expect(po.po_number).toBe("PO-202610-000001");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tanggal PO salah", po_date: "2026-10-15" });

        expect(dayOf(data.po_date)).toBe("2026-10-15");
        expect(data.po_number).toBe("PO-202610-000001");
        expect(await sequenceOf("202610")).toBe(2);
    });

    test("six-digit AC3: an amend to another month without a manual number takes the six-digit number of that month", async () => {
        await seedSequence("202611", 123);
        const po = await orderedPo(isoDate("2026-11-10"), [manualLine(RM_NOV)]);
        expect(po.po_number).toBe("PO-202611-000123");
        await seedSequence("202610", 51);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-31" });

        expect(data.po_number).toBe("PO-202610-000051");
        expect(await sequenceOf("202610")).toBe(52);
    });

    test("AC18: a free PO refuses a date in a month after the current business month", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const error = await amend(po.slug, { expected_version: po.version, reason: "Maju", po_date: "2026-12-02" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO tidak boleh di bulan setelah bulan berjalan");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true } });
        expect(dayOf(stored.po_date)).toBe("2026-11-03");
        expect(stored.po_number).toBe(po.po_number);
        expect(stored.version).toBe(po.version);
    });

    test("CODE be r1 F3: a number-only change on a legacy PO dated after the current month is refused on po_date", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        // Legacy data: a free PO stored in a month the date rule no longer allows (BR3).
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { po_date: isoDate("2026-12-15") } });

        const error = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number: "PO-202612-000009" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO tidak boleh di bulan setelah bulan berjalan");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true } });
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-12-15", po.po_number, po.version]);
        expect(await sequenceOf("202612")).toBeUndefined();
    });

    test("CODE be r2 F5: a legacy WO-locked PO refuses a number-only change on po_date", async () => {
        const po = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]);
        // Legacy data: the stored date is not in the WO month, and the request sends no po_date.
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { po_date: isoDate("2026-11-05") } });

        const error = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number: "PO-202611-000007" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO harus di bulan WO (Oktober 2026)");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO harus di bulan WO (Oktober 2026)" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true } });
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-11-05", "PO-202610-000001", po.version]);
        expect(await sequenceOf("202611")).toBeUndefined();
        expect(await sequenceOf("202610")).toBe(2);
    });

    test("AC26: a free PO moved to a month where another PO holds the RM is refused on po_date", async () => {
        // PO B is WO-locked to October and holds RM_MIX there.
        const otherPo = await orderedPo(isoDate("2026-10-31"), [woLine(RM_MIX, woMixOct)]);
        // PO A is a free PO: its RM_MIX Work Orders come from two months, so it may sit in November.
        const po = await orderedPo(isoDate("2026-11-03"), [mixLine(RM_MIX, [[woMixSep, 20], [woMixNov, 20]])]);
        expect(po.po_number).not.toBe(otherPo.po_number);

        const error = await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toContain(otherPo.slug);
        expect(error?.details).toEqual([{ path: ["po_date"], message: error?.message }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true } });
        expect(dayOf(stored.po_date)).toBe("2026-11-03");
        expect(stored.po_number).toBe(po.po_number);
    });
});

describe("amendPurchaseOrder — blocked and no-op (BR6, BR14)", () => {
    test("AC15: a PARTIALLY_RECEIVED PO refuses the change and stays as it was", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PARTIALLY_RECEIVED" } });

        const error = await amend(po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-15" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal dan nomor PO hanya bisa diubah saat status Ordered.");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered." }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true, status: true } });
        expect(dayOf(stored.po_date)).toBe("2026-11-03");
        expect(stored.po_number).toBe(po.po_number);
        expect(stored.version).toBe(po.version);
        expect(stored.status).toBe("PARTIALLY_RECEIVED");
    });

    test("AC16: an ORDERED PO with a QC incoming refuses the change and stays as it was", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        await prisma.qCIncoming.create({ data: {
            slug: `${PREFIX}incoming`, incoming_number: `${PREFIX}INC-1`, po_id: po.id, qc_warehouse_id: warehouseId,
            sj_number: `${PREFIX}SJ-1`, sj_date: isoDate("2026-11-10"), created_by: ACTOR, created_by_id: ACTOR,
        } });

        const error = await amend(po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-15" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming.");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming." }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true } });
        expect(dayOf(stored.po_date)).toBe("2026-11-03");
        expect(stored.po_number).toBe(po.po_number);
        expect(stored.version).toBe(po.version);
    });

    test("AC28: the stored date and number as the request gives 422 Tidak ada perubahan", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const error = await amend(po.slug, { expected_version: po.version, reason: "Tidak berubah", po_date: "2026-11-03", po_number: po.po_number as string })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tidak ada perubahan pada PO");
    });
});

describe("amendPurchaseOrder — number allocation (BR8-BR11)", () => {
    test("AC14: a manual PO moved to another month takes the next number of that month", async () => {
        await seedSequence("202611", 7);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        expect(po.po_number).toBe("PO-202611-000007");
        await seedSequence("202610", 13);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });

        expect(data.po_number).toBe("PO-202610-000013");
        expect(dayOf(data.po_date)).toBe("2026-10-15");
        expect(await sequenceOf("202610")).toBe(14);
        expect(await sequenceOf("202611")).toBe(8);
        const registry = await prisma.purchaseOrderNumber.findMany({ where: { po_id: po.id }, orderBy: { po_number: "asc" } });
        expect(registry.map((row) => ({ po_number: row.po_number, current: row.current_po_id !== null }))).toEqual([
            { po_number: "PO-202610-000013", current: true },
            { po_number: "PO-202611-000007", current: false },
        ]);
    });

    test("AC19: a date change inside the same month keeps the number and touches no sequence", async () => {
        await seedSequence("202611", 7);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        expect(po.po_number).toBe("PO-202611-000007");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Hari kirim", po_date: "2026-11-20" });

        expect(data.po_number).toBe("PO-202611-000007");
        expect(dayOf(data.po_date)).toBe("2026-11-20");
        expect(await sequenceOf("202611")).toBe(8);
    });

    test("AC20: a manual number is saved and the month sequence moves above it", async () => {
        await seedSequence("202610", 13);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor dari kantor", po_date: "2026-10-15", po_number: "PO-202610-000050" });

        expect(data.po_number).toBe("PO-202610-000050");
        expect(await sequenceOf("202610")).toBe(51);
        const next = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]);
        expect(next.po_number).toBe("PO-202610-000051");
    });

    test("AC21: a manual number of another month is refused on po_number", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const error = await amend(po.slug, { expected_version: po.version, reason: "Salah bulan", po_date: "2026-10-15", po_number: "PO-202611-000050" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Bulan nomor PO harus sama dengan bulan Tanggal PO");
        expect(error?.details).toEqual([{ path: ["po_number"], message: "Bulan nomor PO harus sama dengan bulan Tanggal PO" }]);
    });

    test("CODE be r1 F2: the stored number sent with a date of another month is refused on po_number", async () => {
        await seedSequence("202611", 7);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        expect(po.po_number).toBe("PO-202611-000007");

        // BR10: a supplied number must match the final PO date month, even when it equals the stored one.
        const error = await amend(po.slug, { expected_version: po.version, reason: "Salah bulan", po_date: "2026-10-15", po_number: "PO-202611-000007" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Bulan nomor PO harus sama dengan bulan Tanggal PO");
        expect(error?.details).toEqual([{ path: ["po_number"], message: "Bulan nomor PO harus sama dengan bulan Tanggal PO" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, po_number: true, version: true } });
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-11-03", "PO-202611-000007", po.version]);
        expect(await sequenceOf("202610")).toBeUndefined();
        expect(await sequenceOf("202611")).toBe(8);
    });

    test("six-digit BR6: a direct caller below the route gets the six-digit format message for a four-digit number", async () => {
        await seedSequence("202610", 13);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const error = await amend(po.slug, { expected_version: po.version, reason: "Format lama", po_date: "2026-10-15", po_number: "PO-202610-0050" } as never)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Format nomor PO: PO-YYYYMM-NNNNNN");
        expect(error?.details).toEqual([{ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_number: true, version: true } });
        expect([stored.po_number, stored.version]).toEqual([po.po_number, po.version]);
    });

    test("AC22: a number held by another PO is refused with 409", async () => {
        await seedSequence("202610", 5);
        const holder = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT2, woOct2)]);
        expect(holder.po_number).toBe("PO-202610-000005");
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        const error = await amend(po.slug, { expected_version: po.version, reason: "Pinjam nomor", po_date: "2026-10-15", po_number: "PO-202610-000005" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; code: string; message: string; details: unknown });

        expect(error?.statusCode).toBe(409);
        expect(error?.code).toBe("PURCHASE_ORDER_NUMBER_TAKEN");
        expect(error?.message).toBe("Nomor PO sudah dipakai");
        expect(error?.details).toEqual([{ path: ["po_number"], message: "Nomor PO sudah dipakai" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_number: true, po_date: true } });
        expect(stored.po_number).toBe(po.po_number);
        expect(dayOf(stored.po_date)).toBe("2026-11-03");
    });

    test("AC24, AB6: a retired number is refused with 409", async () => {
        await seedSequence("202611", 7);
        const first = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        expect(first.po_number).toBe("PO-202611-000007");
        await amend(first.slug, { expected_version: first.version, reason: "PO Open Oktober", po_date: "2026-10-15" });
        const second = await orderedPo(isoDate("2026-11-04"), [manualLine(RM_NOV)]);
        expect(second.po_number).toBe("PO-202611-000008");

        const error = await amend(second.slug, { expected_version: second.version, reason: "Nomor lama", po_number: "PO-202611-000007" })
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string });

        expect(error?.statusCode).toBe(409);
        expect(error?.message).toBe("Nomor PO sudah dipakai");
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: second.slug }, select: { po_number: true } });
        expect(stored.po_number).toBe("PO-202611-000008");
    });

    test("AC25: the AMENDED row carries the old and new date and number, the reason, and the actor", async () => {
        await seedSequence("202611", 7);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        await seedSequence("202610", 13);

        const { activity } = await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });

        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change).toMatchObject({
            reason: "PO Open Oktober",
            created_by: EDITOR,
            before: { version: po.version, po_date: "2026-11-03T00:00:00.000Z", po_number: "PO-202611-000007" },
            after: { version: po.version + 1, po_date: "2026-10-15T00:00:00.000Z", po_number: "PO-202610-000013" },
        });
        expect(change.created_at).toBeInstanceOf(Date);
        expect(activity).toContain(`Purchase Order di-amend ${po.slug}`);
        expect(activity).toContain("tanggal 2026-11-03→2026-10-15");
        expect(activity).toContain("nomor PO-202611-000007→PO-202610-000013");
    });
});

describe("amendPurchaseOrder — abuse cases (AB1, AB3, AB5)", () => {
    test("six-digit AB3: a far-ahead manual number pushes the sequence to the cap and the next approval gets 409", async () => {
        await seedSequence("202610", 13);
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);

        await amend(po.slug, { expected_version: po.version, reason: "Squatting", po_date: "2026-10-15", po_number: "PO-202610-999999" });

        expect(await sequenceOf("202610")).toBe(1_000_000);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change).toMatchObject({ reason: "Squatting", created_by: EDITOR, after: { po_number: "PO-202610-999999" } });

        const draft = await createDraft(draftBody(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]) as never, system, undefined, ACTOR);
        await completeDraftForGate(draft.slug);
        const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
        const error = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string });

        expect(error?.statusCode).toBe(409);
        expect(error?.message).toBe("Nomor dokumen bulan ini sudah melebihi batas (999999)");
        // BR3: no number above 999999 exists, and the failed approval leaves the sequence at the cap.
        expect(await sequenceOf("202610")).toBe(1_000_000);
        expect(await prisma.purchaseOrderNumber.count({ where: { po_number: "PO-202610-1000000" } })).toBe(0);
    });

    test("AB3: two POs moved to the same month in parallel take two different numbers", async () => {
        await seedSequence("202610", 20);
        const first = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        const second = await orderedPo(isoDate("2026-11-04"), [manualLine(RM_NOV)]);

        const results = await Promise.all([
            amend(first.slug, { expected_version: first.version, reason: "PO Open Oktober", po_date: "2026-10-15" }),
            amend(second.slug, { expected_version: second.version, reason: "PO Open Oktober", po_date: "2026-10-15" }),
        ]);

        const numbers = results.map((result) => result.data.po_number).sort();
        expect(numbers).toEqual(["PO-202610-000020", "PO-202610-000021"]);
        expect(await sequenceOf("202610")).toBe(22);
        const registry = await prisma.purchaseOrderNumber.findMany({
            where: { po_number: { in: ["PO-202610-000020", "PO-202610-000021"] }, current_po_id: { not: null } },
            select: { po_number: true },
        });
        expect(registry).toHaveLength(2);
    });

    test("six-digit AB1: two parallel amends of one sequence value in the two widths give one success and one 409", async () => {
        // PO A holds the legacy four-digit number of the value 123; its amend takes the six-digit form.
        const first = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        const second = await orderedPo(isoDate("2026-11-04"), [manualLine(RM_NOV)]);
        await prisma.purchaseOrder.update({ where: { id: first.id }, data: { po_number: "PO-202611-0123" } });
        expect(await sequenceOf("202611")).toBe(3);

        // L036/L042: the holder locks the 202611 sequence row, both amends wait on it, then it releases.
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await observer.connect();
        await holder.connect();
        try {
            await holder.query("BEGIN");
            await holder.query(`SELECT next_value FROM "purchase_document_sequences" WHERE document_type = 'PO' AND period_key = '202611' FOR UPDATE`);
            const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            const pending = Promise.allSettled([
                amend(first.slug, { expected_version: first.version, reason: "Nomor enam digit", po_number: "PO-202611-000123" }),
                amend(second.slug, { expected_version: second.version, reason: "Nomor sama", po_number: "PO-202611-000123" }),
            ]);
            await waitForLockQueue(observer, holderPid, 2);
            await holder.query("COMMIT");
            const results = await pending;

            const fulfilled = results.filter((result) => result.status === "fulfilled");
            const rejected = results.filter((result) => result.status === "rejected");
            expect(fulfilled).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, message: "Nomor PO sudah dipakai" });
            // BR8: one sequence value, one current number, in either width. Whichever amend loses,
            // the write never raises the sequence past the winner's value.
            expect(await sequenceOf("202611")).toBe(124);
            expect(await prisma.purchaseOrderNumber.count({
                where: { po_number: { in: ["PO-202611-0123", "PO-202611-000123"] }, current_po_id: { not: null } },
            })).toBe(1);
            expect(await prisma.purchaseOrder.count({ where: { po_number: { in: ["PO-202611-0123", "PO-202611-000123"] } } })).toBe(1);
        } finally {
            await holder.query("ROLLBACK").catch(() => undefined);
            await holder.end().catch(() => undefined);
            await observer.end().catch(() => undefined);
        }
    });

    test("BR10: two POs claim the same manual number in parallel and the second gets 409", async () => {
        const first = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_NOV)]);
        const second = await orderedPo(isoDate("2026-11-04"), [manualLine(RM_NOV)]);

        const results = await Promise.allSettled([
            amend(first.slug, { expected_version: first.version, reason: "Nomor sama", po_date: "2026-10-15", po_number: "PO-202610-000077" }),
            amend(second.slug, { expected_version: second.version, reason: "Nomor sama", po_date: "2026-10-15", po_number: "PO-202610-000077" }),
        ]);

        const fulfilled = results.filter((result) => result.status === "fulfilled");
        const rejected = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, message: "Nomor PO sudah dipakai" });
        expect(await prisma.purchaseOrderNumber.count({ where: { po_number: "PO-202610-000077" } })).toBe(1);
        const holders = await prisma.purchaseOrder.count({ where: { po_number: "PO-202610-000077" } });
        expect(holders).toBe(1);
    });

    test("AB5: a po_number in the draft replace body is ignored", async () => {
        const draft = await createDraft(draftBody(isoDate("2026-11-03"), [manualLine(RM_NOV)]) as never, system, undefined, ACTOR);

        const replaced = await replaceDraft(draft.slug, {
            supplier_slug: `${PREFIX}sup`, po_date: isoDate("2026-11-04"), items: [manualLine(RM_NOV)], expected_version: 1,
            po_number: "PO-202611-000099",
        } as never, system, undefined, ACTOR);

        expect(replaced.po_number).toBeNull();
        expect(dayOf(replaced.po_date)).toBe("2026-11-04");
        expect(await prisma.purchaseOrderNumber.findUnique({ where: { po_number: "PO-202611-000099" } })).toBeNull();
    });
});

// D14 (CODE whole r1 F1): the BR13 lock of the raw material rows must follow one order, so two amends with
// overlapping RM sets cannot deadlock. The ids sort A < B; B is inserted first, so a plain scan meets B first.
describe("amendPurchaseOrder — raw material lock order (D14)", () => {
    const withTimeout = <T>(promise: Promise<T>, milliseconds = 5_000): Promise<T> =>
        Promise.race([
            promise,
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("test timeout")), milliseconds)),
        ]);

    /** Wait until a backend waits on the holder's lock: the amend has reached the raw material rows. */
    const waitForLockWaiter = async (observer: Client, blockingPid: number): Promise<void> => {
        for (let attempt = 0; attempt < 100; attempt += 1) {
            const result = await observer.query<{ waiting: boolean }>(
                `SELECT EXISTS (
                    SELECT 1 FROM pg_stat_activity
                    WHERE pid <> pg_backend_pid()
                      AND $1 = ANY(pg_blocking_pids(pid))
                ) AS waiting`,
                [blockingPid],
            );
            if (result.rows[0]?.waiting) return;
            await Bun.sleep(20);
        }
        throw new Error(`the amend never waited on the lock held by backend ${blockingPid}`);
    };

    test("the amend waits on the lowest RM id first, so a second holder takes the other RM at once", async () => {
        const rmB = `${PREFIX}z-lock-b`;
        const rmA = `${PREFIX}a-lock-a`;
        const seedRm = async (id: string, month: number): Promise<number> => {
            await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id, name: `RM ${id}`, is_others: false } });
            await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: "IDR", raw_material_id: id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
            return (await prisma.rMWorkOrder.create({
                data: { rm_id: id, month, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
            })).id;
        };
        // Two WO months keep the PO date free (BR3) and the source off MANUAL, so a move to October reaches BR13.
        const woB = await seedRm(rmB, 11);
        const woA = await seedRm(rmA, 10);
        await releaseUnitsOf([woB, woA]);
        const po = await orderedPo(isoDate("2026-11-03"), [woLine(rmB, woB), woLine(rmA, woA)]);
        expect(rmA < rmB).toBe(true);

        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        let held = true;
        let pending: Promise<{ data: { po_date: Date | null; po_number: string | null } }> | null = null;
        try {
            await holder.query("BEGIN");
            await holder.query('SELECT id FROM "raw_materials" WHERE id = $1 FOR UPDATE', [rmA]);
            const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            pending = amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });
            await waitForLockWaiter(holder, holderPid);

            // The amend holds nothing on B: it waits on A first and only then asks for B.
            await holder.query("SET LOCAL lock_timeout = '2s'");
            await withTimeout(holder.query('SELECT id FROM "raw_materials" WHERE id = $1 FOR UPDATE', [rmB]));
            await holder.query("COMMIT");
            held = false;

            const result = await pending;
            expect(dayOf(result.data.po_date)).toBe("2026-10-15");
            expect(result.data.po_number).toMatch(/^PO-202610-\d{6}$/);
        } finally {
            if (held) await holder.query("ROLLBACK").catch(() => undefined);
            await holder.end().catch(() => undefined);
            await pending?.catch(() => undefined);
        }
    }, 15_000);
});
