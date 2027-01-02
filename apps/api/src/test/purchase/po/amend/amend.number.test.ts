import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { createDraft, detail, replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// po-number-format T8 (BR9–BR15): the change action of Ubah PO and its number step (flow.md → Change
// action). The PO date rule (BR2, BR3) and the change block (BR15) stay. The clock is fixed, so the
// current business month is December 2026 unless a test moves it (plan N5).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `an-${RUN}-`;
// S4-1 plan T11: the PO lines are items (BR18); the SKU starts with the suite prefix, so the fixture cleanup is scoped.
const fixture = poItemFixture(PREFIX);
const itemRef = (): PoItemRef => ({ id: "", sku: "", unitId: 0 });
let RM_OCT = itemRef();
let RM_OCT2 = itemRef();
let RM_NOV = itemRef();
let RM_MIX = itemRef();
const CODE = `AN${RUN}`.slice(0, 12);
const ACTOR = "number-fixture@test.local";
const EDITOR = "number-editor@test.local";
const SUBMITTER = "number-submitter@test.local";
const APPROVER = "number-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FIXED_NOW = new Date("2026-12-10T03:00:00Z");
const TAKEN = "Nomor PO sudah dipakai";

type Category = "LOCAL" | "IMPORT" | "FRAGRANCE";
const supplierIds = new Map<Category, number>();
let warehouseId = "";
let woOct = 0;
let woOct2 = 0;
let woNov = 0;
let woMixSep = 0;
let woMixOct = 0;
let woMixNov = 0;

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);
const setFragrancePrefix = (prefix: string): void => {
    (env as { PURCHASE_FRAGRANCE_PO_PREFIX: string }).PURCHASE_FRAGRANCE_PO_PREFIX = prefix;
};

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } })).map((po) => po.id);
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    // The registry rows go with their PO (cascade); the delete guard refuses a direct delete (L290).
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI", "FOM"] }, period_key: { startsWith: "202" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, EDITOR] } } });
}

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    setFragrancePrefix("FOM");
    await cleanup();
    const local = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `AN ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierIds.set("LOCAL", local.id);
    supplierIds.set("IMPORT", (await prisma.supplier.create({ data: { code: `${CODE}I`, slug: `${PREFIX}imp`, name: `AN I ${RUN}`, source: "IMPORT", currency: "IDR" } })).id);
    supplierIds.set("FRAGRANCE", (await prisma.supplier.create({ data: { code: `${CODE}F`, slug: `${PREFIX}frag`, name: `AN F ${RUN}`, source: "IMPORT", currency: "IDR", is_fragrance: true } })).id);
    RM_OCT = await fixture.createItem(`${PREFIX}oct`);
    RM_OCT2 = await fixture.createItem(`${PREFIX}oct2`);
    RM_NOV = await fixture.createItem(`${PREFIX}nov`);
    RM_MIX = await fixture.createItem(`${PREFIX}mix`);
    for (const item of [RM_OCT, RM_OCT2, RM_NOV, RM_MIX]) await fixture.linkSupplier(item.id, local.id, 1000);
    const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: `AN ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    const workOrder = async (item: PoItemRef, month: number, year: number): Promise<number> => (await fixture.createWorkOrder(item.id, month, year, 100)).id;
    woOct = await workOrder(RM_OCT, 10, 2026);
    woOct2 = await workOrder(RM_OCT2, 10, 2026);
    woNov = await workOrder(RM_NOV, 11, 2026);
    woMixSep = await workOrder(RM_MIX, 9, 2026);
    woMixOct = await workOrder(RM_MIX, 10, 2026);
    woMixNov = await workOrder(RM_MIX, 11, 2026);
});

afterEach(async () => {
    await cleanupUnitFixtures();
    await cleanup();
    setFragrancePrefix("");
    setSystemTime();
});
afterAll(() => {
    setFragrancePrefix("");
    setSystemTime();
});

const woLine = (item: PoItemRef, workOrder: number, qty = 60) => ({
    item_id: item.id, unit_id: item.unitId, ordered_qty: qty, manual_qty: 0, unit_price: 1000,
    allocations: [{ work_order_id: workOrder, allocated_qty: qty }],
});
/** One PO line draws from several Work Orders (one line per item, so the months live on the allocations). */
const mixLine = (item: PoItemRef, allocations: Array<[number, number]>) => ({
    item_id: item.id, unit_id: item.unitId, ordered_qty: allocations.reduce((sum, [, qty]) => sum + qty, 0), manual_qty: 0, unit_price: 1000,
    allocations: allocations.map(([work_order_id, allocated_qty]) => ({ work_order_id, allocated_qty })),
});
const manualLine = (item: PoItemRef, qty = 5) => ({
    item_id: item.id, unit_id: item.unitId, ordered_qty: qty, manual_qty: qty, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [],
});
type DraftLine = ReturnType<typeof woLine> | ReturnType<typeof mixLine> | ReturnType<typeof manualLine>;
const draftBody = (poDate: Date, items: DraftLine[]) => ({ supplier_slug: `${PREFIX}sup`, po_date: poDate, items });

/** A local PO through draft, submit, and approve: it gets the automatic number of its PO date (T7). */
async function orderedPo(poDate: Date, items: DraftLine[]): Promise<{ id: string; slug: string; version: number; po_number: string | null }> {
    const draft = await createDraft(draftBody(poDate, items) as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
    const approved = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);
    const { id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
    return { id, slug: approved.slug, version: approved.version, po_number: approved.po_number };
}

let numberedCount = 0;
/** An ORDERED PO without lines written straight to the table: a free PO with `poNumber` as its current number. */
async function numberedPo(category: Category, poNumber: string | null, poDate: string): Promise<{ id: string; slug: string; version: number }> {
    numberedCount += 1;
    return prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${numberedCount}`, po_number: poNumber, supplier_id: supplierIds.get(category) ?? 0, source: "MANUAL",
            status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: isoDate(poDate),
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
        select: { id: true, slug: true, version: true },
    });
}

/** Retired registry rows of `poId` (BR5: each holds its series value). */
async function holdRetired(poId: string, numbers: readonly string[]): Promise<void> {
    const now = new Date();
    await prisma.purchaseOrderNumber.createMany({
        data: numbers.map((poNumber) => ({ po_number: poNumber, po_id: poId, current_po_id: null, assigned_at: now, assigned_by: ACTOR, retired_at: now, retired_by: ACTOR })),
    });
}

const setLastValue = (prefix: string, periodKey: string, lastValue: number) =>
    prisma.purchaseOrderNumberSequence.create({ data: { prefix, period_key: periodKey, last_value: lastValue } });
const lastValueOf = async (prefix: string, periodKey: string): Promise<number | null> =>
    (await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix, period_key: periodKey } }, select: { last_value: true } }))?.last_value ?? null;
const registryOf = async (poId: string) =>
    (await prisma.purchaseOrderNumber.findMany({ where: { po_id: poId }, orderBy: { po_number: "asc" }, select: { po_number: true, current_po_id: true } }))
        .map((row) => ({ po_number: row.po_number, current: row.current_po_id !== null }));
const storedOf = (slug: string) => prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_date: true, po_number: true, version: true } });

/**
 * Every amend of these tests sends a fresh idempotency key, as one sheet open does (BR17, N6). A change of the PO date or the
 * PO number is a request that waits for approval (PU3 BR20), so `amend` applies it the way the approve does (the fixture);
 * `amendRequest` is the endpoint service.
 */
const amend = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">, by: RequestUser = system) =>
    amendNowForTest(slug, { ...body, idempotency_key: randomUUID() }, by, EDITOR);
const amendRequest = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">, by: RequestUser = system) =>
    amendPurchaseOrder(slug, { ...body, idempotency_key: randomUUID() }, by, EDITOR);
type AmendError = { statusCode?: number; code?: string; message?: string; details?: unknown };
const amendError = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">): Promise<AmendError | null> =>
    amend(slug, body).then(() => null, (reason: unknown) => reason as AmendError);

describe("amendPurchaseOrder — PO date rule (BR2, BR3)", () => {
    test("BR9: a WO-locked PO moved inside its WO month gets the number of the new day", async () => {
        const po = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]);
        expect(po.po_number).toBe("POL20261031001");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tanggal PO salah", po_date: "2026-10-15" });

        expect(dayOf(data.po_date)).toBe("2026-10-15");
        expect(data.po_number).toBe("POL20261015001");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "POL20261015001", current: true },
            { po_number: "POL20261031001", current: false },
        ]);
    });

    test("AC18 (date rule): a free PO refuses a date in a month after the current business month", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Maju", po_date: "2027-01-02" });

        expect(error).toMatchObject({ statusCode: 422, message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" });
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-12-03", "POL20261203001", po.version]);
    });

    test("CODE be r1 F3: a number-only change on a legacy PO dated after the current month is refused on po_date", async () => {
        const po = await numberedPo("LOCAL", "PO-202701-000009", "2027-01-15");

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } });

        expect(error).toMatchObject({ statusCode: 422, message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" });
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2027-01-15", "PO-202701-000009", po.version]);
        expect(await lastValueOf("POL", "20270115")).toBeNull();
    });

    test("po-date-lock BR4: a number-only change on a PO dated outside its WO month succeeds", async () => {
        const po = await orderedPo(isoDate("2026-10-31"), [woLine(RM_OCT, woOct)]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { po_date: isoDate("2026-11-05") } });

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "007" } });

        expect(dayOf(data.po_date)).toBe("2026-11-05");
        expect(data.po_number).toContain("007");
    });

    test("po-date-lock AC8, BR3, BR4: Ubah PO moves a December-WO PO dated 2027-01-05 to 2026-12-20 and stores the history", async () => {
        setSystemTime(new Date("2027-01-05T03:00:00Z"));
        const december = (await fixture.createWorkOrder(RM_NOV.id, 12, 2026, 100)).id;
        const po = await orderedPo(isoDate("2027-01-05"), [woLine(RM_NOV, december)]);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tanggal PO salah", po_date: "2026-12-20" });

        expect(dayOf(data.po_date)).toBe("2026-12-20");
        const amended = (await detail(po.slug, system)).timeline?.find((row) => row.type === "AMENDED");
        if (!amended || amended.type !== "AMENDED") throw new Error("Expected an AMENDED timeline entry");
        expect(amended.reason).toBe("Tanggal PO salah");
        expect([dayOf(amended.before.po_date), dayOf(amended.after.po_date)]).toEqual(["2027-01-05", "2026-12-20"]);
    });

    test("po-date-lock AC9, BR5: Ubah PO refuses a PO date in a month after the current business month", async () => {
        setSystemTime(new Date("2027-01-05T03:00:00Z"));
        const december = (await fixture.createWorkOrder(RM_NOV.id, 12, 2026, 100)).id;
        const po = await orderedPo(isoDate("2027-01-05"), [woLine(RM_NOV, december)]);

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Maju", po_date: "2027-02-03" });

        expect(error).toMatchObject({ statusCode: 422, message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" });
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO tidak boleh di bulan setelah bulan berjalan" }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.version]).toEqual(["2027-01-05", po.version]);
    });

    test("AC26 (date rule): a free PO moved to a month where another PO holds the RM is refused on po_date", async () => {
        // PO B is WO-locked to October and holds RM_MIX there.
        const otherPo = await orderedPo(isoDate("2026-10-31"), [woLine(RM_MIX, woMixOct)]);
        // PO A is a free PO: its RM_MIX Work Orders come from two months, so it may sit in November.
        const po = await orderedPo(isoDate("2026-11-03"), [mixLine(RM_MIX, [[woMixSep, 20], [woMixNov, 20]])]);

        const error = await amendError(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });

        expect(error?.statusCode).toBe(422);
        // AC11: the message names the active PO by its number (the slug of a PO without one).
        expect(error?.message).toContain(otherPo.po_number ?? otherPo.slug);
        expect(error?.details).toEqual([{ path: ["po_date"], message: error?.message }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.po_number]).toEqual(["2026-11-03", po.po_number]);
    });
});

describe("amendPurchaseOrder — blocked and no-op (BR11, BR15)", () => {
    test("AC15 (block): a PARTIALLY_RECEIVED PO refuses a date change and stays as it was", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PARTIALLY_RECEIVED" } });

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-12-01" });

        expect(error).toMatchObject({ statusCode: 422, message: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered." });
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered." }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-12-03", "POL20261203001", po.version]);
    });

    test("AC16 (block): an ORDERED PO with a QC incoming refuses a date change and stays as it was", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        await prisma.qCIncoming.create({ data: {
            slug: `${PREFIX}incoming`, incoming_number: `${PREFIX}INC-1`, po_id: po.id, qc_warehouse_id: warehouseId,
            delivery_note_number: `${PREFIX}SJ-1`, delivery_note_date: isoDate("2026-12-05"), created_by: ACTOR, created_by_id: ACTOR,
        } });

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-12-01" });

        expect(error).toMatchObject({ statusCode: 422, message: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming." });
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming." }]);
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.po_number, stored.version]).toEqual(["2026-12-03", "POL20261203001", po.version]);
    });

    test("AC43, BR11: the stored date and a manual value that builds the stored number give 422 Tidak ada perubahan", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Tidak berubah", po_date: "2026-12-03", po_number_change: { mode: "MANUAL", sequence: "001" } });

        expect(error).toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
        expect(await lastValueOf("POI", "20261203")).toBeNull();
    });

    test("AC22, BR11: an amend of only the expected delivery date keeps the number and writes no sequence row", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const sequencesBefore = await prisma.purchaseOrderNumberSequence.count();

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-12-20" });

        expect(data.po_number).toBe("POL20261203001");
        expect(await prisma.purchaseOrderNumberSequence.count()).toBe(sequencesBefore);
        expect(await registryOf(po.id)).toEqual([{ po_number: "POL20261203001", current: true }]);
    });

    test("AC43, BR11: a manual value that builds the stored number with a new delivery date saves the date only", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-12-20", po_number_change: { mode: "MANUAL", sequence: "001" } });

        expect(data.po_number).toBe("POI20261203001");
        expect(dayOf(data.expected_delivery_date)).toBe("2026-12-20");
        expect(await registryOf(po.id)).toEqual([{ po_number: "POI20261203001", current: true }]);
    });
});

describe("amendPurchaseOrder — number step (BR9, BR10, BR12–BR14)", () => {
    test("AC17, BR9: a local PO moved to 2026-12-01 gets POL20261201001 and POL20261203001 is retired", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" });

        expect(data.po_number).toBe("POL20261201001");
        expect(dayOf(data.po_date)).toBe("2026-12-01");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "POL20261201001", current: true },
            { po_number: "POL20261203001", current: false },
        ]);
        expect(await lastValueOf("POL", "20261201")).toBe(1);
    });

    test("AC19, BR9: an old-format number moved to 2026-11-20 gets POL20261120001 and PO-202611-000124 is retired", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000124", "2026-11-26");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-11-20" });

        expect(data.po_number).toBe("POL20261120001");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "PO-202611-000124", current: false },
            { po_number: "POL20261120001", current: true },
        ]);
    });

    test("AC20, BR10: a fragrance PO moved inside the year keeps 026 with the new date; last_value stays", async () => {
        await setLastValue("FOM", "2026", 26);
        const po = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-09-20" });

        expect(data.po_number).toBe("FOM20092026-026");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "FOM20092026-026", current: true },
            { po_number: "FOM22092026-026", current: false },
        ]);
        expect(await lastValueOf("FOM", "2026")).toBe(26);
    });

    test("AC21, BR10: a fragrance PO moved to another year gets the next automatic value of that year", async () => {
        setSystemTime(new Date("2027-01-10T03:00:00Z"));
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "FOM05012027-002", "2027-01-05");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tahun lalu", po_date: "2026-12-28" });

        expect(data.po_number).toBe("FOM28122026-028");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "FOM05012027-002", current: false },
            { po_number: "FOM28122026-028", current: true },
        ]);
        expect(await lastValueOf("FOM", "2026")).toBe(28);
    });

    test("AC24, BR12: AUTOMATIC on an old fragrance number gives FOM26112026-028", async () => {
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "PO-202611-000125", "2026-11-26");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } });

        expect(data.po_number).toBe("FOM26112026-028");
        expect(dayOf(data.po_date)).toBe("2026-11-26");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "FOM26112026-028", current: true },
            { po_number: "PO-202611-000125", current: false },
        ]);
    });

    test("AC25, BR12: AUTOMATIC on a number whose date part differs from the PO date gives POL20261126001", async () => {
        const po = await numberedPo("LOCAL", "POL20261125001", "2026-11-26");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } });

        expect(data.po_number).toBe("POL20261126001");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "POL20261125001", current: false },
            { po_number: "POL20261126001", current: true },
        ]);
    });

    test("AC27, BR13: a manual value 050 gives POI20261203050 and does not move the automatic sequence", async () => {
        await setLastValue("POI", "20261203", 1);
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "050" } });

        expect(data.po_number).toBe("POI20261203050");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "POI20261203001", current: false },
            { po_number: "POI20261203050", current: true },
        ]);
        expect(await lastValueOf("POI", "20261203")).toBe(1);
    });

    test("AC28, BR13: a manual value 040 on a fragrance PO gives FOM03122026-040", async () => {
        const po = await numberedPo("FRAGRANCE", "FOM03122026-027", "2026-12-03");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "040" } });

        expect(data.po_number).toBe("FOM03122026-040");
    });

    test("BR13: a manual value with a new PO date builds the number of the new date", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_date: "2026-12-04", po_number_change: { mode: "MANUAL", sequence: "015" } });

        expect([dayOf(data.po_date), data.po_number]).toEqual(["2026-12-04", "POL20261204015"]);
        expect(await lastValueOf("POL", "20261204")).toBe(0);
    });

    test("AC39, BR10: when a legacy number of another PO holds 026 in 2026, the move takes the next automatic value", async () => {
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");
        const other = await numberedPo("FRAGRANCE", null, "2026-10-01");
        // Legacy pair from before the guard (data.md → Invariants): the guard trigger is off for this insert
        // only, and the fixture sets the series itself, as the backfill did.
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`ALTER TABLE "purchase_order_numbers" DISABLE TRIGGER "purchase_order_numbers_series_guard"`;
            await tx.purchaseOrderNumber.create({ data: {
                po_number: "FOM01102026-026", po_id: other.id, current_po_id: null, assigned_at: new Date(), assigned_by: ACTOR,
                retired_at: new Date(), retired_by: ACTOR, series_key: "FOM:2026", series_value: 26,
            } });
            await tx.$executeRaw`ALTER TABLE "purchase_order_numbers" ENABLE TRIGGER "purchase_order_numbers_series_guard"`;
        });
        expect(await prisma.purchaseOrderNumber.findMany({ where: { series_key: "FOM:2026", series_value: 26 }, orderBy: { po_number: "asc" }, select: { po_number: true } }))
            .toEqual([{ po_number: "FOM01102026-026" }, { po_number: "FOM22092026-026" }]);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-09-20" });

        expect(data.po_number).toBe("FOM20092026-028");
        expect(await lastValueOf("FOM", "2026")).toBe(28);
    });

    test("AC40, BR10: a move back to the date of an own retired number takes the next automatic value", async () => {
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { po_number: "FOM20092026-026", po_date: isoDate("2026-09-20") } });

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Kembali", po_date: "2026-09-22" });

        expect(data.po_number).toBe("FOM22092026-028");
        expect(await registryOf(po.id)).toEqual([
            { po_number: "FOM20092026-026", current: false },
            { po_number: "FOM22092026-026", current: false },
            { po_number: "FOM22092026-028", current: true },
        ]);
    });

    // CODE be r1 BC-3 (AB8 positive boundary): a value of a retired number of this PO stays valid on another
    // date when the text is new.
    test("BC-3, AB8: a manual value of an own retired number saves on another date with a new text", async () => {
        const po = await numberedPo("FRAGRANCE", "FOM20092026-026", "2026-09-20");
        await holdRetired(po.id, ["FOM22092026-026"]);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_date: "2026-09-21", po_number_change: { mode: "MANUAL", sequence: "026" } });

        expect([dayOf(data.po_date), data.po_number]).toEqual(["2026-09-21", "FOM21092026-026"]);
        expect(await registryOf(po.id)).toEqual([
            { po_number: "FOM20092026-026", current: false },
            { po_number: "FOM21092026-026", current: true },
            { po_number: "FOM22092026-026", current: false },
        ]);
    });

    // CODE be r1 BB-1: the kept text may equal the current number of the PO (a legacy date mismatch, AC25).
    // It is not a retired number of this PO, so BR10 keeps it.
    test("BB-1, BR10: a fragrance move onto the date part of the stored number keeps it, retires nothing, and keeps last_value", async () => {
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "FOM20092026-026", "2026-09-22");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Samakan tanggal", po_date: "2026-09-20" });

        expect([dayOf(data.po_date), data.po_number]).toEqual(["2026-09-20", "FOM20092026-026"]);
        expect(await registryOf(po.id)).toEqual([{ po_number: "FOM20092026-026", current: true }]);
        expect(await lastValueOf("FOM", "2026")).toBe(27);
    });

    test("BR10: a fragrance number in the old format moved inside the year takes the next automatic value", async () => {
        await setLastValue("FOM", "2026", 27);
        const po = await numberedPo("FRAGRANCE", "PO-202609-000026", "2026-09-22");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-09-20" });

        expect(data.po_number).toBe("FOM20092026-028");
    });

    test("BR14: a manual value held by another PO is 409 on po_number_change.sequence and writes nothing", async () => {
        await numberedPo("IMPORT", "POI20261203002", "2026-12-03");
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Pinjam nomor", po_number_change: { mode: "MANUAL", sequence: "002" } });

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_TAKEN", message: TAKEN });
        expect(error?.details).toEqual([{ path: ["po_number_change", "sequence"], message: TAKEN }]);
        const stored = await storedOf(po.slug);
        expect([stored.po_number, stored.version]).toEqual(["POI20261203001", po.version]);
    });

    test("the AMENDED row carries the old and new date and number, the reason, and the actor", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const { activity } = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" });

        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change).toMatchObject({
            reason: "Salah tanggal",
            created_by: EDITOR,
            before: { version: po.version, po_date: "2026-12-03T00:00:00.000Z", po_number: "POL20261203001" },
            after: { version: po.version + 1, po_date: "2026-12-01T00:00:00.000Z", po_number: "POL20261201001" },
        });
        expect(activity).toContain(`Purchase Order di-amend ${po.slug}`);
        expect(activity).toContain("nomor POL20261203001→POL20261201001");
    });
});

// CODE be r1 BC-1: `zDate` accepts a timestamp, and `@db.Date` stores the UTC day. A timestamp on the stored
// UTC day is the same date: no renumber (BR9, BR10, BR11), AUTOMATIC stays allowed (BR12), no change block (BR15).
describe("amendPurchaseOrder — a timestamp on the stored UTC day is the same date (BC-1)", () => {
    test("BC-1, BR9, BR11: a local PO keeps its number for a same-day timestamp in UTC or with an offset", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const first = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", po_date: "2026-12-03T10:30:00.000Z", expected_delivery_date: "2026-12-20" });
        const second = await amend(po.slug, { expected_version: first.data.version, reason: "Jadwal kirim", po_date: "2026-12-03T14:00:00+07:00", expected_delivery_date: "2026-12-21" });

        expect([dayOf(second.data.po_date), second.data.po_number]).toEqual(["2026-12-03", "POL20261203001"]);
        expect(await registryOf(po.id)).toEqual([{ po_number: "POL20261203001", current: true }]);
        expect(await lastValueOf("POL", "20261203")).toBeNull();
        const changes = await prisma.purchaseOrderChange.findMany({ where: { po_id: po.id, type: "AMENDED" }, select: { before: true, after: true } });
        expect(changes).toHaveLength(2);
        for (const change of changes) {
            expect(change.before).not.toHaveProperty("po_date");
            expect(change.after).not.toHaveProperty("po_date");
        }
    });

    test("BC-1, BR10: a fragrance PO keeps its number and records no date change for a same-day timestamp", async () => {
        const po = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", po_date: "2026-09-22T10:30:00.000Z", expected_delivery_date: "2026-12-20" });

        expect(data.po_number).toBe("FOM22092026-026");
        expect(await registryOf(po.id)).toEqual([{ po_number: "FOM22092026-026", current: true }]);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "AMENDED" }, select: { after: true } });
        expect(change.after).not.toHaveProperty("po_date");
        expect(change.after).toMatchObject({ expected_delivery_date: "2026-12-20T00:00:00.000Z" });
    });

    test("BC-1, BR12: AUTOMATIC with a timestamp on the stored day is allowed", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000124", "2026-11-26");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Format baru", po_date: "2026-11-26T10:30:00.000Z", po_number_change: { mode: "AUTOMATIC" } });

        expect([dayOf(data.po_date), data.po_number]).toEqual(["2026-11-26", "POL20261126001"]);
    });

    test("BC-1, BR15: a PARTIALLY_RECEIVED PO saves a delivery date with a same-day timestamp; no change block", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PARTIALLY_RECEIVED" } });

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", po_date: "2026-12-03T10:30:00.000Z", expected_delivery_date: "2026-12-20" });

        expect([dayOf(data.expected_delivery_date), data.po_number]).toEqual(["2026-12-20", "POL20261203001"]);
    });

    // CODE be r2 R2B-1: `0100-01-01T00:00:00+01:00` passes the wire check of its local day, but its UTC day is 0099-12-31.
    // `Date.UTC` read that day as 1999-12-31 (the RED of this fix); the shared wire date cannot hold the year 99, so the
    // amend refuses the day on its field and changes nothing.
    const unchanged = async (poId: string) => ({
        po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { po_number: true, po_date: true, expected_delivery_date: true, version: true } }),
        registry: await registryOf(poId),
        amended: await prisma.purchaseOrderChange.count({ where: { po_id: poId, type: "AMENDED" } }),
    });

    test("R2B-1: a delivery date timestamp whose UTC day is in the year 99 is 422 on expected_delivery_date and changes nothing", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const before = await unchanged(po.id);

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "0100-01-01T00:00:00+01:00" });

        expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", message: "Tanggal tidak valid" });
        expect(error?.details).toEqual([{ path: ["expected_delivery_date"], message: "Tanggal tidak valid" }]);
        expect(await unchanged(po.id)).toEqual(before);
        expect(before.amended).toBe(0);
    });

    test("R2B-1, BR9: a PO date timestamp whose UTC day is in the year 99 is 422 on po_date; no number, no retired number", async () => {
        await setLastValue("POL", "20261203", 1);
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const before = await unchanged(po.id);
        try {
            const error = await amendError(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "0100-01-01T00:00:00+01:00" });

            expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", message: "Tanggal tidak valid" });
            expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal tidak valid" }]);
            expect(await unchanged(po.id)).toEqual(before);
            expect(before.registry).toEqual([{ po_number: "POL20261203001", current: true }]);
            expect(await lastValueOf("POL", "20261203")).toBe(1);
            expect(await prisma.purchaseOrderNumberSequence.count({ where: { prefix: "POL", period_key: { in: ["00991231", "19991231"] } } })).toBe(0);
        } finally {
            // The suite cleanup removes the 202x periods only.
            await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: { in: ["00991231", "19991231"] } } });
        }
    });

    test("BC-1: a delivery date timestamp on the stored UTC day is no change", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { expected_delivery_date: isoDate("2026-12-20") } });

        const error = await amendError(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-12-20T10:30:00.000Z" });

        expect(error).toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
    });
});

// T16: the route schema refuses a root po_number (amend.number.routes.test.ts, AC29); the service has no check.
describe("amendPurchaseOrder — request and audit (BR17)", () => {
    test("BR17: the service writes the activity log in the amend transaction and reports it", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const result = await amend(po.slug, { expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" });

        expect(result).toMatchObject({ replayed: false, auditLogged: true });
        // The log names the audit identity of the token (auditIdentityOf), as the controller did before.
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR, description: result.activity }, select: { activity: true } });
        expect(logs).toEqual([{ activity: "UPDATE" }]);
    });
});

describe("amendPurchaseOrder — abuse cases and races (AB1, BR5, BR14)", () => {
    test("AB1: a manual value 999 is saved, the automatic sequence does not move, and the history names actor and reason", async () => {
        await setLastValue("POL", "20261205", 2);
        const po = await numberedPo("LOCAL", "POL20261205001", "2026-12-05");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Squatting", po_number_change: { mode: "MANUAL", sequence: "999" } });

        expect(data.po_number).toBe("POL20261205999");
        expect(await lastValueOf("POL", "20261205")).toBe(2);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "AMENDED" } });
        expect(change).toMatchObject({ reason: "Squatting", created_by: EDITOR, after: { po_number: "POL20261205999" } });
    });

    test("BR5: two POs moved to the same day in parallel take two different numbers", async () => {
        const first = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const second = await numberedPo("LOCAL", "POL20261203002", "2026-12-03");

        const results = await Promise.all([
            amend(first.slug, { expected_version: first.version, reason: "Salah tanggal", po_date: "2026-12-01" }),
            amend(second.slug, { expected_version: second.version, reason: "Salah tanggal", po_date: "2026-12-01" }),
        ]);

        expect(results.map((result) => result.data.po_number).sort()).toEqual(["POL20261201001", "POL20261201002"]);
        expect(await lastValueOf("POL", "20261201")).toBe(2);
    });

    test("BR14: two POs claim the same manual value in parallel and the second gets 409", async () => {
        const first = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const second = await numberedPo("LOCAL", "POL20261203002", "2026-12-03");

        const results = await Promise.allSettled([
            amend(first.slug, { expected_version: first.version, reason: "Nomor sama", po_number_change: { mode: "MANUAL", sequence: "077" } }),
            amend(second.slug, { expected_version: second.version, reason: "Nomor sama", po_number_change: { mode: "MANUAL", sequence: "077" } }),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : null).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_TAKEN" });
        expect(await prisma.purchaseOrderNumber.count({ where: { series_key: "POL:20261203", series_value: 77 } })).toBe(1);
    });

    test("AB5 (po-number-edit): a po_number in the draft replace body is ignored", async () => {
        const draft = await createDraft(draftBody(isoDate("2026-11-03"), [manualLine(RM_NOV)]) as never, system, undefined, ACTOR);

        const replaced = await replaceDraft(draft.slug, {
            supplier_slug: `${PREFIX}sup`, po_date: isoDate("2026-11-04"), items: [manualLine(RM_NOV)], expected_version: 1,
            po_number: "POL20261104099",
        } as never, system, undefined, ACTOR);

        expect(replaced.po_number).toBeNull();
        expect(dayOf(replaced.po_date)).toBe("2026-11-04");
        expect(await prisma.purchaseOrderNumber.findUnique({ where: { po_number: "POL20261104099" } })).toBeNull();
    });
});

// D14 (CODE whole r1 F1): the BR11 lock of the item rows must follow one order, so two amends with
// overlapping item sets cannot deadlock. The ids sort A < B; the PO lists B first, so a plain scan meets B first.
describe("amendPurchaseOrder — item lock order (D14)", () => {
    const withTimeout = <T>(promise: Promise<T>, milliseconds = 5_000): Promise<T> =>
        Promise.race([
            promise,
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("test timeout")), milliseconds)),
        ]);

    /** Wait until a backend waits on the holder's lock; an observer outside the holder transaction sees a fresh view. */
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

    test("the amend waits on the lowest item id first, so a second holder takes the other item at once", async () => {
        const seedItem = async (sku: string, month: number): Promise<{ item: PoItemRef; workOrder: number }> => {
            const item = await fixture.createItem(sku);
            await fixture.linkSupplier(item.id, supplierIds.get("LOCAL") ?? 0, 1000);
            return { item, workOrder: (await fixture.createWorkOrder(item.id, month, 2026, 100)).id };
        };
        // Two WO months keep the PO date free (BR3) and the source off MANUAL, so a move to October reaches BR11.
        // The ids are UUIDs, so the order of the two ids is read after the insert.
        const first = await seedItem(`${PREFIX}lock-1`, 11);
        const second = await seedItem(`${PREFIX}lock-2`, 10);
        const [low, high] = first.item.id < second.item.id ? [first, second] : [second, first];
        const rmA = low.item.id;
        const rmB = high.item.id;
        const po = await orderedPo(isoDate("2026-11-03"), [woLine(high.item, high.workOrder), woLine(low.item, low.workOrder)]);
        expect(rmA < rmB).toBe(true);

        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await observer.connect();
        await holder.connect();
        let held = true;
        let pending: Promise<{ data: { po_date: Date | null; po_number: string | null } }> | null = null;
        try {
            await holder.query("BEGIN");
            await holder.query('SELECT id FROM "items" WHERE id = $1 FOR UPDATE', [rmA]);
            const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            pending = amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });
            await waitForLockWaiter(observer, holderPid);

            // The amend holds nothing on B: it waits on A first and only then asks for B.
            await holder.query("SET LOCAL lock_timeout = '2s'");
            await withTimeout(holder.query('SELECT id FROM "items" WHERE id = $1 FOR UPDATE', [rmB]));
            await holder.query("COMMIT");
            held = false;

            const result = await pending;
            expect(dayOf(result.data.po_date)).toBe("2026-10-15");
            expect(result.data.po_number).toBe("POL20261015001");
        } finally {
            if (held) await holder.query("ROLLBACK").catch(() => undefined);
            await holder.end().catch(() => undefined);
            await observer.end().catch(() => undefined);
            await pending?.catch(() => undefined);
        }
    }, 15_000);
});
