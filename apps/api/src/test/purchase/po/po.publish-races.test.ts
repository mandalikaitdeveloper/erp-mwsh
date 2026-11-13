import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { softDelete as softDeleteFinishGood } from "../../../modules/application/inventory/fg/fg.service.js";
import type { RequestUser } from "../../../types/index.js";
import { approvePurchaseOrderData as approvePurchaseOrder, completeDraftForGate, submitPurchaseOrderData as submitPurchaseOrder } from "./po-gate.fixture.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// T6 rest: held-lock races of submit and approve (AC15 submit and approve rows, AC44), the
// closed-month rule at approve (AC38), and the FG destination check at approve (AC42).

const RUN = Date.now().toString(36).slice(-6);
const RM_ID = `rm-pra-${RUN}`;
const FG_SLUG = `fg-pra-${RUN}`;
const ACTOR = "publish-races@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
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
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: `PRA${RUN}`, slug: `pra-${RUN}`, name: `PRA ${RUN}`, source: "LOCAL", currency: "IDR" } });
    const fg = await prisma.finishGood.create({ data: { code: FG_SLUG.toUpperCase(), slug: FG_SLUG, name: `PRA FG ${RUN}`, status: "ACTIVE", updated_by: ACTOR } });
    fgId = fg.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: RM_ID, is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    workOrderId = (await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: 8, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } })).id;
    await prisma.warehouse.create({ data: { slug: `pra-rm-${RUN}`, name: `PRA RM ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    await prisma.warehouse.create({ data: { slug: `pra-fg-${RUN}`, name: `PRA FG ${RUN}`, type: ["FINISH_GOODS"], updated_by: ACTOR } });
});
afterEach(cleanup);

const draftOf = (qty: number, warehouse: "rm" | "fg" = "rm") => createDraft({
    supplier_slug: `pra-${RUN}`, po_date: new Date(), destination_warehouse_slug: `pra-${warehouse}-${RUN}`,
    items: [{ rm_slug: RM_ID, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }] }],
}, system, undefined, ACTOR);
const submit = (slug: string, version: number) => submitPurchaseOrder(slug, { expected_version: version }, system, "submitter@test.local");
const approve = (slug: string, version: number) => approvePurchaseOrder(slug, { expected_version: version }, system, "approver@test.local");
const versionOf = async (slug: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;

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
    await prisma.purchaseOrder.update({ where: { slug: other.slug }, data: { po_date: new Date(Date.now() - 40 * 86_400_000) } });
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
    test("a PO submitted in month M and still pending after M closes is approved", async () => {
        const slug = await gateReadyDraft(100);
        const submitted = await submit(slug, 1);
        await prisma.purchaseOrder.update({ where: { slug }, data: { po_date: new Date(Date.now() - 40 * 86_400_000) } });

        const ordered = await approve(slug, submitted.version);

        expect(ordered.status).toBe("ORDERED");
        expect(ordered.po_number).not.toBeNull();
    });

    // Hotfix 2026-11-04 (user decision): the closed-month rule is off at submit too.
    test("a DRAFT dated in a closed month is submitted", async () => {
        const slug = await gateReadyDraft(100);
        await prisma.purchaseOrder.update({ where: { slug }, data: { po_date: new Date(Date.now() - 40 * 86_400_000) } });

        const submitted = await submit(slug, 1);

        expect(submitted.status).not.toBe("DRAFT");
    });
});

describe("AC42: approve checks the FG destination", () => {
    test("a pending PO to an FG warehouse whose RM lost its FG pair stays pending with 422 PO_FG_DESTINATION_ITEM", async () => {
        const slug = await gateReadyDraft(100, "fg");
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { manual_reason: "FG" } });
        const submitted = await submit(slug, 1);
        await prisma.rawMaterial.update({ where: { id: RM_ID }, data: { paired_fg_id: null } });

        await expect(approve(slug, submitted.version)).rejects.toMatchObject({ statusCode: 422, code: "PO_FG_DESTINATION_ITEM" });

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, include: { approvals: true } });
        expect(po.status).toBe("PENDING_APPROVAL");
        expect(po.po_number).toBeNull();
        expect(po.approvals.map((row) => row.decision)).toEqual(["PENDING"]);
    });
});

describe("AC44: FG soft delete against submit and approve of a PO to an FG warehouse", () => {
    const fgDeleted = async (): Promise<boolean> => (await prisma.finishGood.findUniqueOrThrow({ where: { id: fgId } })).deleted_at !== null;
    const completeFgDraft = async (): Promise<string> => {
        const slug = await gateReadyDraft(100, "fg");
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { manual_reason: "FG" } });
        return slug;
    };
    const deleteFirst = (holder: Client) => holder.query("UPDATE finish_goods SET deleted_at = NOW() WHERE id = $1", [fgId]).then(() => undefined);

    test("delete commits first: submit waits, then 422 PO_FG_DESTINATION_ITEM", async () => {
        const slug = await completeFgDraft();

        const [outcome] = await raceAgainstHeldTransaction(deleteFirst, [{ start: () => submit(slug, 1), waitersAfter: 1 }]);

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 422, code: "PO_FG_DESTINATION_ITEM" } });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");
    });

    test("submit holds the FG row first: the delete waits and succeeds after the PO is pending", async () => {
        const slug = await completeFgDraft();

        // The held WO lock parks submit after its FG FOR SHARE lock; the delete then waits on submit.
        const [submitted, deleted] = await raceAgainstHeldTransaction(lockWorkOrder, [
            { start: () => submit(slug, 1), waitersAfter: 1 },
            { start: () => softDeleteFinishGood(FG_SLUG, ACTOR), waitersAfter: 2 },
        ]);

        expect(submitted).toMatchObject({ ok: true, value: { status: "PENDING_APPROVAL" } });
        expect(deleted?.ok).toBe(true);
        expect(await fgDeleted()).toBe(true);
    });

    test("delete commits first: approve waits, then 422 and the PO stays pending", async () => {
        const slug = await completeFgDraft();
        const pending = await submit(slug, 1);

        const [outcome] = await raceAgainstHeldTransaction(deleteFirst, [{ start: () => approve(slug, pending.version), waitersAfter: 1 }]);

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 422, code: "PO_FG_DESTINATION_ITEM" } });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("approve holds the FG row first: the PO is ORDERED and the delete succeeds after", async () => {
        const slug = await completeFgDraft();
        const pending = await submit(slug, 1);

        const [ordered, deleted] = await raceAgainstHeldTransaction(lockWorkOrder, [
            { start: () => approve(slug, pending.version), waitersAfter: 1 },
            { start: () => softDeleteFinishGood(FG_SLUG, ACTOR), waitersAfter: 2 },
        ]);

        expect(ordered).toMatchObject({ ok: true, value: { status: "ORDERED" } });
        expect(deleted?.ok).toBe(true);
        expect(await fgDeleted()).toBe(true);
        expect(await versionOf(slug)).toBe(pending.version + 1);
    });
});
