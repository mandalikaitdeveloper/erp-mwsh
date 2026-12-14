import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import { approvePurchaseOrderData as approvePurchaseOrder, completeDraftForGate, submitPurchaseOrderData as submitPurchaseOrder } from "./po-gate.fixture.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T6 rest: held-lock races of submit and approve (AC15 submit and approve rows, AC44), the
// closed-month rule at approve (AC38), and the FG destination check at approve (AC42).

const RUN = Date.now().toString(36).slice(-6);
const RM_ID = `rm-pra-${RUN}`;
const FG_SLUG = `fg-pra-${RUN}`;
const ACTOR = "publish-races@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
// The closed month and the earlier PO sit one month back, whatever the fixed day is.
const PREVIOUS_MONTH_DATE = new Date(`${addPeriodMonths(BUSINESS_PERIOD, -1)}-15T00:00:00.000Z`);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
let workOrderId = 0;
let fgId = "";

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: `PRA${RUN}` } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    await prisma.finishGood.deleteMany({ where: { slug: FG_SLUG } });
    await prisma.supplier.deleteMany({ where: { code: `PRA${RUN}` } });
    await prisma.warehouse.deleteMany({ where: { slug: { in: [`pra-rm-${RUN}`, `pra-fg-${RUN}`] } } });
    // po-number-format BR3: the boundary test starts at the first POL value of 2026-12-01.
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: "20261201" } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: `PRA${RUN}`, slug: `pra-${RUN}`, name: `PRA ${RUN}`, source: "LOCAL", currency: "IDR" } });
    const fg = await prisma.finishGood.create({ data: { code: FG_SLUG.toUpperCase(), slug: FG_SLUG, name: `PRA FG ${RUN}`, status: "ACTIVE", updated_by: ACTOR } });
    fgId = fg.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: RM_ID, is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    workOrderId = (await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: BUSINESS_MONTH, year: BUSINESS_YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } })).id;
    await releaseUnitsOf([workOrderId]);
    await prisma.warehouse.create({ data: { slug: `pra-rm-${RUN}`, name: `PRA RM ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    await prisma.warehouse.create({ data: { slug: `pra-fg-${RUN}`, name: `PRA FG ${RUN}`, type: ["FINISH_GOODS"], updated_by: ACTOR } });
});
afterEach(cleanup);

const draftOf = (qty: number, warehouse: "rm" | "fg" = "rm") => createDraft({
    supplier_slug: `pra-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `pra-${warehouse}-${RUN}`,
    items: [{ rm_slug: RM_ID, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }] }],
}, system, undefined, ACTOR);
const submit = (slug: string, version: number) => submitPurchaseOrder(slug, { expected_version: version }, system, "submitter@test.local");
const approve = (slug: string, version: number) => approvePurchaseOrder(slug, { expected_version: version }, system, "approver@test.local");
const versionOf = async (slug: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;

/** A free PO (no WO) dated `poDate`, so a past month is allowed (BR3, T7). */
async function manualDraftOf(poDate: Date): Promise<string> {
    const draft = await createDraft({
        supplier_slug: `pra-${RUN}`, po_date: poDate, destination_warehouse_slug: `pra-rm-${RUN}`,
        items: [{ rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] }],
    }, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    return draft.slug;
}

/** A complete draft whose WO line has no reason, so the gate result depends on the open WO quantity. */
async function gateReadyDraft(qty: number, warehouse: "rm" | "fg" = "rm"): Promise<string> {
    const draft = await draftOf(qty, warehouse);
    await completeDraftForGate(draft.slug);
    await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: null } });
    return draft.slug;
}

/** Another PO that holds `qty` of the WO; it sits in an earlier month (one active line per RM per month). */
async function otherPoHolding(qty: number): Promise<string> {
    const other = await draftOf(qty);
    await prisma.purchaseOrder.update({ where: { slug: other.slug }, data: { po_date: PREVIOUS_MONTH_DATE } });
    const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item: { po: { slug: other.slug } } }, select: { id: true } });
    return allocation.id;
}

async function lockWaiters(holder: Client): Promise<number> {
    const rows = await holder.query<{ n: number }>(
        "SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
    return rows.rows[0]?.n ?? 0;
}

async function waitForWaiters(holder: Client, count: number): Promise<boolean> {
    for (let attempt = 0; attempt < 150; attempt += 1) {
        if (await lockWaiters(holder) >= count) return true;
        await Bun.sleep(20);
    }
    return false;
}

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(call: Promise<T>): Promise<Settled<T>> => call.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

/**
 * Run `hold` in an open transaction of a separate connection, start `calls`, prove that `waiters`
 * of them wait on a lock, then commit the holder and return each outcome.
 */
async function raceAgainstHeldTransaction(
    hold: (holder: Client) => Promise<void>,
    calls: ReadonlyArray<{ start: () => Promise<unknown>; waitersAfter: number }>,
): Promise<Settled<unknown>[]> {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    const settled: Promise<Settled<unknown>>[] = [];
    let barrierError: unknown = null;
    try {
        await holder.query("BEGIN");
        await hold(holder);
        for (const call of calls) {
            settled.push(settle(call.start()));
            expect(await waitForWaiters(holder, call.waitersAfter)).toBe(true);
        }
    } catch (error) {
        barrierError = error;
    }
    // CODE branch w5 F1 (T06, T07): release the holder and await every writer before the error leaves, so no writer
    // outlives the test and races the cleanup.
    try {
        await holder.query("COMMIT");
    } catch {
        // The holder may not have started a transaction when the setup failed.
    }
    await holder.end();
    const outcomes = await Promise.all(settled);
    if (barrierError !== null) throw barrierError;
    return outcomes;
}

const lockWorkOrder = (holder: Client) => holder.query("SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", [workOrderId]).then(() => undefined);

const missingOf = (outcome: Settled<unknown> | undefined): string[] => {
    expect(outcome?.ok).toBe(false);
    const error = (outcome as { error: { statusCode?: number; code?: string; details?: { missing?: string[] } } }).error;
    expect(error).toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE" });
    return error.details?.missing ?? [];
};

describe("AC15: submit and approve wait on the WO lock and read the reservation after that commit", () => {
    // Hotfix 2026-11-04 (user decision): manual_reason, override_reason, an unset warehouse, and the closed month are temporarily optional.
    test("submit waits; the other PO releases 10 while it holds the WO lock; the PO of 70 against open 80 is submitted", async () => {
        const otherAllocation = await otherPoHolding(30);
        const slug = await gateReadyDraft(70);
        const itemSlug = (await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { slug: true } })).slug;

        const [outcome] = await raceAgainstHeldTransaction(async (holder) => {
            await lockWorkOrder(holder);
            await holder.query("UPDATE po_work_order_allocations SET allocated_qty = 20 WHERE id = $1", [otherAllocation]);
        }, [{ start: () => submit(slug, 1), waitersAfter: 1 }]);

        expect(itemSlug).toBeDefined();
        expect(outcome?.ok).toBe(true);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("approve waits; the other PO releases 10 while it holds the WO lock; the PO is approved", async () => {
        const otherAllocation = await otherPoHolding(30);
        const slug = await gateReadyDraft(70);
        const submitted = await submit(slug, 1);
        const itemSlug = (await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { slug: true } })).slug;

        const [outcome] = await raceAgainstHeldTransaction(async (holder) => {
            await lockWorkOrder(holder);
            await holder.query("UPDATE po_work_order_allocations SET allocated_qty = 20 WHERE id = $1", [otherAllocation]);
        }, [{ start: () => approve(slug, submitted.version), waitersAfter: 1 }]);

        expect(itemSlug).toBeDefined();
        expect(outcome?.ok).toBe(true);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, include: { approvals: true } });
        expect(po.status).toBe("ORDERED");
        expect(po.approvals.map((row) => row.decision)).toEqual(["APPROVED"]);
    });
});

describe("AC38: the closed month at submit and approve", () => {
    // BR3 (T7): a free PO can sit in the closed month, so the closed-month rule is what these tests observe.
    const closedMonth = () => PREVIOUS_MONTH_DATE;

    test("a PO submitted in month M and still pending after M closes is approved", async () => {
        const slug = await manualDraftOf(closedMonth());
        const submitted = await submit(slug, 1);

        const ordered = await approve(slug, submitted.version);

        expect(ordered.status).toBe("ORDERED");
        expect(ordered.po_number).not.toBeNull();
    });

    // Hotfix 2026-11-04 (user decision): the closed-month rule is off at submit too.
    test("a DRAFT dated in a closed month is submitted", async () => {
        const slug = await manualDraftOf(closedMonth());

        const submitted = await submit(slug, 1);

        expect(submitted.status).not.toBe("DRAFT");
    });
});

describe("BR3 boundary (CODE be r2 F4): the business month is Asia/Jakarta", () => {
    // AC31 style: 2026-11-30T17:30Z is 2026-12-01 00:30 WIB, so the current business month is December 2026.
    const BOUNDARY_NOW = new Date("2026-11-30T17:30:00.000Z");
    const DECEMBER_1 = new Date("2026-12-01T00:00:00.000Z");

    test("a free draft dated 2026-12-01 and a WO of December 2026 publish at the boundary", async () => {
        setSystemTime(BOUNDARY_NOW);
        try {
            // AC31: the current month is the WIB month, so a free PO dated 1 December is not in the future.
            const free = await manualDraftOf(DECEMBER_1);
            const freeSubmitted = await submit(free, 1);
            const freeOrdered = await approve(free, freeSubmitted.version);
            expect(freeOrdered.status).toBe("ORDERED");
            // po-number-format BR3: the number carries the PO date, 2026-12-01.
            expect(freeOrdered.po_number).toBe("POL20261201001");

            // BR2: the WO of December keeps the December month, so the same boundary publishes it.
            const decemberWo = await prisma.rMWorkOrder.create({
                data: { rm_id: RM_ID, month: 12, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: BOUNDARY_NOW, created_by: ACTOR },
            });
            await releaseUnitsOf([decemberWo.id]);
            const draft = await createDraft({
                supplier_slug: `pra-${RUN}`, po_date: DECEMBER_1, destination_warehouse_slug: `pra-rm-${RUN}`,
                items: [{ rm_slug: RM_ID, ordered_qty: 10, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: decemberWo.id, allocated_qty: 10 }] }],
            }, system, undefined, ACTOR);
            await completeDraftForGate(draft.slug);
            const submitted = await submit(draft.slug, draft.version);

            const ordered = await approve(draft.slug, submitted.version);

            expect(ordered.status).toBe("ORDERED");
            expect(ordered.po_number).toBe("POL20261201002");
        } finally {
            setSystemTime(FIXED_NOW);
        }
    });
});

// BR7, BR8: the PO has no destination, so the FG destination check moved to the shipment and Terima Fisik.
describe("AC42 (BR7): approve no longer checks an FG destination", () => {
    test("a pending PO whose RM lost its FG pair is approved", async () => {
        const slug = await gateReadyDraft(100, "fg");
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { manual_reason: "FG" } });
        const submitted = await submit(slug, 1);
        await prisma.rawMaterial.update({ where: { id: RM_ID }, data: { paired_fg_id: null } });

        const approved = await approve(slug, submitted.version);

        expect(approved.status).toBe("ORDERED");
        expect(approved.destination_warehouse).toBeNull();
    });
});

describe("AC44 (BR7): FG soft delete against submit and approve", () => {
    const fgDeleted = async (): Promise<boolean> => (await prisma.finishGood.findUniqueOrThrow({ where: { id: fgId } })).deleted_at !== null;
    const completeFgDraft = async (): Promise<string> => {
        const slug = await gateReadyDraft(100, "fg");
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { manual_reason: "FG" } });
        return slug;
    };

    // Submit and approve no longer lock the paired FG row (BR7), so an FG soft delete never waits for them
    // and they never answer PO_FG_DESTINATION_ITEM.
    test("an FG soft delete before submit does not block submit or approve", async () => {
        const slug = await completeFgDraft();
        // Only the FG row: the service delete also trashes the paired RM, which the gate lists as items[].rm.
        await prisma.finishGood.update({ where: { id: fgId }, data: { deleted_at: new Date() } });

        const pending = await submit(slug, 1);
        const ordered = await approve(slug, pending.version);

        expect(await fgDeleted()).toBe(true);
        expect(pending.status).toBe("PENDING_APPROVAL");
        expect(ordered.status).toBe("ORDERED");
    });
});
