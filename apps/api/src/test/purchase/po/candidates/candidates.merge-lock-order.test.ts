import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { addToDraft } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { cancelPurchaseOrder, createDraft, replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderData, submitCompleteDraft } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";

// CODE be-s2 r1 F1 (D14, BR12): a candidate add-to-draft that merges into an existing draft locked
// its chosen WO in the candidate hook before the id-ordered WO lock of replace. With two WOs, a
// merge that holds the higher id and a cancel that holds the lower id waited on each other.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `rm-mlo-${RUN}-`;
const ACTOR = "merge-lock-order@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const RM_LOW = `${PREFIX}a`;
const RM_HIGH = `${PREFIX}b`;
/** Keeps the merge draft a free PO: its WOs come from two months, so no month pins its date (BR2). */
const RM_OTHER = `${PREFIX}c`;
const WAREHOUSE = `${PREFIX}wh`;
let woLow = 0;
let woHigh = 0;
let woOther = 0;
// CODE be r2 F4 (plan N5): every WO month and PO date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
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
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: WAREHOUSE } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplierA = await prisma.supplier.create({ data: { code: `MLA${RUN}`, slug: `${PREFIX}sup-a`, name: "MLO A", source: "LOCAL", currency: "IDR" } });
    const supplierB = await prisma.supplier.create({ data: { code: `MLB${RUN}`, slug: `${PREFIX}sup-b`, name: "MLO B", source: "LOCAL", currency: "IDR" } });
    await prisma.warehouse.create({ data: { slug: WAREHOUSE, name: WAREHOUSE, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    const now = FIXED_NOW;
    for (const rmId of [RM_LOW, RM_HIGH, RM_OTHER]) {
        await prisma.rawMaterial.create({ data: { id: rmId, slug: rmId, barcode: rmId, name: rmId, is_others: false } });
        // Supplier A is the preferred supplier (the LOCAL candidate bucket); B also sells both RMs.
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierA.id, currency: supplierA.currency, raw_material_id: rmId, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierB.id, currency: supplierB.currency, raw_material_id: rmId, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
    }
    // BR2 (T7): a Work Order-backed PO keeps the WO month, so two WOs in two months make a free PO.
    // The lower WO sits in the previous month and the higher one in the current month.
    // CODE be r1 F4: the WO month follows the Asia/Jakarta business month, not the UTC month (T06, plan N5).
    const make = (rmId: string, monthOffset: number) => {
        const period = addPeriodMonths(currentPeriodMonth(now), monthOffset);
        return prisma.rMWorkOrder.create({
            data: { rm_id: rmId, month: Number(period.slice(5, 7)), year: Number(period.slice(0, 4)), quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: now, created_by: ACTOR },
        });
    };
    woLow = (await make(RM_LOW, -1)).id;
    woHigh = (await make(RM_HIGH, 0)).id;
    woOther = (await make(RM_OTHER, 0)).id;
    await releaseUnitsOf([woLow, woHigh, woOther]);
    expect(woLow).toBeLessThan(woHigh);
});
afterEach(cleanup);
afterAll(async () => { setSystemTime(); await cleanup(); });

const line = (rmId: string, workOrderId: number, qty: number) => ({
    rm_slug: rmId, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }],
});
const draftBody = (supplier: string, lines: ReturnType<typeof line>[], poDate: Date) => ({
    supplier_slug: `${PREFIX}${supplier}`, destination_warehouse_slug: WAREHOUSE, po_date: poDate, items: lines,
});
const isDeadlock = (outcome: PromiseSettledResult<unknown>): boolean =>
    outcome.status === "rejected" && /deadlock|40P01/i.test(String((outcome.reason as { message?: string })?.message ?? outcome.reason));

/** A connection that holds row locks in its own transaction until `release`. */
async function rowLockHolder(statements: Array<{ sql: string; values: unknown[] }>): Promise<{ pid: number; release: () => Promise<void> }> {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await client.query("BEGIN");
    for (const statement of statements) await client.query(statement.sql, statement.values);
    const pid = (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
    let released = false;
    return {
        pid,
        release: async () => {
            if (released) return;
            released = true;
            await client.query("COMMIT");
            await client.end();
        },
    };
}

/**
 * Barrier (CODE be r2 F3, be r3 F1): wait until `count` backends wait on `blockerPid`. Each writer is started and seen
 * waiting before the next one starts, so the queue order on the held row is fixed, not left to the scheduler.
 */
async function waitForWaitersOn(observer: Client, blockerPid: number, count: number): Promise<void> {
    await waitForBlocked(observer, "WHERE $1 = ANY(pg_blocking_pids(pid))", [blockerPid], count);
}

/** Wait until `count` backends of this database (other than the observer) wait on any lock. */
async function waitForAnyBlocked(observer: Client, count: number): Promise<void> {
    await waitForBlocked(observer, "WHERE datname = current_database() AND pid <> pg_backend_pid() AND cardinality(pg_blocking_pids(pid)) > 0", [], count);
}

async function waitForBlocked(observer: Client, where: string, values: unknown[], count: number): Promise<void> {
    let waiting = 0;
    for (let attempt = 0; attempt < 250 && waiting < count; attempt += 1) {
        const rows = await observer.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM pg_stat_activity ${where}`, values);
        waiting = rows.rows[0]?.n ?? 0;
        if (waiting < count) await Bun.sleep(20);
    }
    expect(waiting).toBeGreaterThanOrEqual(count);
}

/**
 * Run `steps` in order: each step starts a writer, then waits for the barrier it names. The holders are always
 * released and every writer is always awaited, also when a barrier fails (CODE be r3 F3), so no writer outlives the
 * test and races the cleanup.
 */
async function runOrdered(
    holders: Array<{ release: () => Promise<void> }>,
    steps: Array<() => Promise<void>>,
    writers: Promise<unknown>[],
    afterSteps: () => Promise<void>,
): Promise<PromiseSettledResult<unknown>[]> {
    let failure: unknown = null;
    try {
        for (const step of steps) await step();
        await afterSteps();
    } catch (error) {
        failure = error;
    } finally {
        for (const holder of holders) await holder.release();
    }
    const outcomes = await Promise.allSettled(writers);
    if (failure !== null) throw failure;
    return outcomes;
}

describe("CODE be-s2 F1: candidate merge and cancel on two WOs, no deadlock", () => {
    test("a merge that adds the higher WO and a cancel of a PO that holds both WOs both finish", async () => {
        const now = FIXED_NOW;
        // Two months back: past, so a free PO may take it (BR3), and no month of the other PO collides.
        const twoMonthsBack = new Date(`${addPeriodMonths(BUSINESS_PERIOD, -2)}-15T00:00:00.000Z`);
        // Draft A of supplier A holds the lower WO plus a WO of this month, so it is a free PO dated this month
        // (BR2). It is the merge target of the higher WO (BR5: same month as the date BR4 gives).
        const draftA = await createDraft(draftBody("sup-a", [line(RM_LOW, woLow, 10), line(RM_OTHER, woOther, 10)], now) as never, system, undefined, ACTOR);
        // PO B of supplier B holds both WOs of the deadlock; its two WO months make it free, so it sits in an
        // earlier month and the one-active-PO-per-month rule leaves the higher RM to draft A.
        const draftB = await createDraft(draftBody("sup-b", [line(RM_LOW, woLow, 10), line(RM_HIGH, woHigh, 10)], twoMonthsBack) as never, system, undefined, ACTOR);
        const pending = await submitCompleteDraft(draftB.slug, { expected_version: draftB.version, idempotency_key: randomUUID() }, system, "submitter@test.local");
        const ordered = await approvePurchaseOrderData(draftB.slug, { expected_version: pending.version, idempotency_key: randomUUID() }, system, "approver@test.local");
        const items = ordered.items ?? [];
        const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woHigh } });

        // Fixed order (CODE be r3 F1): hold WO_LOW; start cancel B and see it wait on WO_LOW (it holds nothing of the WOs
        // yet); then start the merge. With the old order the merge holds WO_HIGH (hook) and queues on WO_LOW behind
        // cancel; cancel gets WO_LOW first and then waits for WO_HIGH held by the merge: a cycle. With the fix the merge
        // queues on WO_LOW before it takes WO_HIGH, so cancel runs to the end first.
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        await observer.connect();
        const holder = await rowLockHolder([{ sql: "SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", values: [woLow] }]);
        const writers: Promise<unknown>[] = [];
        let outcomes: PromiseSettledResult<unknown>[];
        try {
            outcomes = await runOrdered([holder], [
                async () => {
                    writers.push(cancelPurchaseOrder(draftB.slug, {
                        expected_version: ordered.version, reason: "Supplier kurang stok",
                        cancellations: items.map((item) => ({
                            item_slug: item.slug, cancel_qty: 1, manual_cancel_qty: 0,
                            allocation_cancellations: [{ work_order_id: item.allocations[0]!.work_order_id, cancel_qty: 1 }],
                        })),
                    }, system, ACTOR));
                    await waitForWaitersOn(observer, holder.pid, 1);
                },
                async () => {
                    writers.push(addToDraft("LOCAL", RM_HIGH, {
                        supplier_slug: `${PREFIX}sup-a`, qty: 5, unit_price: 1000, currency: "IDR",
                        work_order_id: woHigh, expected_work_order_version: wo.version, month: wo.month, year: wo.year, idempotency_key: randomUUID(),
                    }, system, ACTOR));
                    // The merge queues on WO_LOW behind cancel (a tuple lock on the cancel, not on the holder).
                    await waitForAnyBlocked(observer, 2);
                },
            ], writers, async () => undefined);
        } finally {
            await observer.end();
        }

        expect(outcomes.filter(isDeadlock)).toEqual([]);
        expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
        expect((await prisma.purchaseOrderItem.count({ where: { po: { slug: draftA.slug } } }))).toBe(3);
    });
});

describe("CODE be r2 F1: draft create locks the warehouse before the WO, as replace does", () => {
    // Create of supplier A sends RM_LOW with the WO of RM_HIGH (a pair the service rejects only after its locks).
    // Replace of supplier B holds the warehouse and needs that WO. With the WO locked before the warehouse,
    // create held the WO and waited for the warehouse while replace held the warehouse and waited for the WO.
    test("a create with a WO of another RM and a replace on the same warehouse and WO do not deadlock", async () => {
        const draftB = await createDraft(draftBody("sup-b", [line(RM_HIGH, woHigh, 10)], FIXED_NOW) as never, system, undefined, ACTOR);
        // Fixed order (CODE be r3 F1). One holder on the WO.
        // 1. Create A starts and waits on the WO. Old order: it holds no warehouse yet. New order: it holds the warehouse.
        // 2. Replace B starts. Old order: it takes the free warehouse and queues on the WO behind create. New order: it
        //    waits on the warehouse that create holds.
        // 3. Release the WO. Old order: create takes the WO and waits on the warehouse that replace holds, while replace
        //    waits on the WO that create holds — a cycle (40P01). New order: create finishes first, then replace.
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        await observer.connect();
        const woHolder = await rowLockHolder([{ sql: "SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", values: [woHigh] }]);
        const writers: Promise<unknown>[] = [];
        let outcomes: PromiseSettledResult<unknown>[];
        try {
            outcomes = await runOrdered([woHolder], [
                async () => {
                    writers.push(createDraft(draftBody("sup-a", [line(RM_LOW, woHigh, 5)], FIXED_NOW) as never, system, undefined, ACTOR));
                    await waitForWaitersOn(observer, woHolder.pid, 1);
                },
                async () => {
                    writers.push(replaceDraft(draftB.slug, { ...draftBody("sup-b", [line(RM_HIGH, woHigh, 10)], FIXED_NOW), expected_version: draftB.version } as never, system, undefined, ACTOR));
                    await waitForAnyBlocked(observer, 2);
                },
            ], writers, async () => undefined);
        } finally {
            await observer.end();
        }

        expect(outcomes.filter(isDeadlock)).toEqual([]);
        // Writers in start order: create is refused for the wrong RM–WO pair; replace saves.
        expect(outcomes[0]).toMatchObject({ status: "rejected", reason: { statusCode: 422 } });
        expect(outcomes[1]?.status).toBe("fulfilled");
    });
});
