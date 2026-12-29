import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import {
    assertWorkOrderSumsUnchanged,
    lockDraftActionResources,
    type DraftActionLockStep,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.locks.shared.js";
import { lockUnits, unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { waitForLockWaiters, holdLock } from "../../../fixtures/race.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";

// T10 (be-basis, N6, BR12, BR17): the lock steps 1–7 of a PU2 draft action (flow.md → Lock order), the status and
// `expected_version` checks, the unit lock modes (L660), the stale WO set (L659), and the WO sum guard (BR12).
// A probe after each step records the order. A second connection proves each lock with `FOR UPDATE NOWAIT`, never with a sleep.

const PREFIX = "DAL-";
const ACTOR = "draft-action-locks@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
// The units of this file sit in 2071 (legacy) and 2072 (new flow), far from the periods of the other files.
const LEGACY_YEAR = 2071;
const NEW_FLOW_YEAR = 2072;

type Seeded = { poId: string; slug: string; poItemId: string; supplierId: number; itemId: string; woId: number; allocationId: string };

async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

/** A Draft PO of one line that holds one allocation of 10 on a new Work Order of 100. `legacy` puts the WO in a released legacy unit. */
async function seedDraft(options: { legacy?: boolean; version?: number; woId?: number; itemId?: string; supplierId?: number } = {}): Promise<Seeded> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await fixture.createSupplier(tag)).id;
    const item = options.itemId ? { id: options.itemId, unitId: (await prisma.item.findUniqueOrThrow({ where: { id: options.itemId }, select: { unit_id: true } })).unit_id, sku: "" } : await fixture.createItem(`${PREFIX}${tag}`);
    if (!options.itemId) await fixture.linkSupplier(item.id, supplierId, 1000);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const wo = options.woId
        ? { id: options.woId }
        : options.legacy
            ? await fixture.createWorkOrder(item.id, 1, LEGACY_YEAR, 100)
            : await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", month: 1, year: NEW_FLOW_YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            version: options.version ?? 1, po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000, supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000,
            created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: unit.name, ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
            }] },
        },
        include: { items: { select: { id: true } } },
    });
    const allocation = await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.items[0]!.id, allocated_qty: 10, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
    });
    return { poId: po.id, slug: po.slug, poItemId: po.items[0]!.id, supplierId, itemId: item.id, woId: wo.id, allocationId: allocation.id };
}

const lockInput = (seeded: Seeded, extra: Record<string, unknown> = {}) =>
    ({ actor: SYSTEM_ACTOR, drafts: [{ slug: seeded.slug, expectedVersion: 1 }], ...extra });
const inTransaction = <T>(work: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>) =>
    prisma.$transaction(work, { timeout: 30_000, maxWait: 10_000 });

type RowTable = "suppliers" | "purchase_orders" | "items" | "rm_work_orders";
/** True when another session holds a row lock on the row: `FOR UPDATE NOWAIT` from a fresh connection fails with 55P03. */
async function rowIsLocked(table: RowTable, id: string | number): Promise<boolean> {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
        await client.query("BEGIN");
        try {
            await client.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id]);
            return false;
        } catch (error) {
            if ((error as { code?: string }).code === "55P03") return true;
            throw error;
        } finally {
            await client.query("ROLLBACK");
        }
    } finally {
        await client.end();
    }
}

describe("the lock steps run in the order 1–7 (N6, flow.md → Lock order)", () => {
    test("the probe records the steps in order, and each row lock appears at its own step", async () => {
        const seeded = await seedDraft({ legacy: true });
        const steps: DraftActionLockStep[] = [];
        const held: Record<number, Record<string, boolean>> = {};

        await inTransaction(async (tx) => {
            await lockDraftActionResources(tx, lockInput(seeded, {
                onStep: async (step: DraftActionLockStep) => {
                    steps.push(step);
                    held[step] = {
                        supplier: await rowIsLocked("suppliers", seeded.supplierId),
                        po: await rowIsLocked("purchase_orders", seeded.poId),
                        item: await rowIsLocked("items", seeded.itemId),
                        workOrder: await rowIsLocked("rm_work_orders", seeded.woId),
                    };
                },
            }));
        });

        expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
        const none = { supplier: false, po: false, item: false, workOrder: false };
        expect(held[1]).toEqual(none);
        expect(held[2]).toEqual(none);
        expect(held[3]).toEqual({ ...none, supplier: true });
        expect(held[4]).toEqual({ ...none, supplier: true, po: true });
        expect(held[5]).toEqual({ ...none, supplier: true, po: true, item: true });
        expect(held[6]).toEqual({ supplier: true, po: true, item: true, workOrder: true });
        expect(held[7]).toEqual({ supplier: true, po: true, item: true, workOrder: true });
    });

    test("the shared domain lock is the first statement, before the slug check reads the drafts (D14)", async () => {
        const seeded = await seedDraft();
        const calls: string[] = [];

        await inTransaction(async (tx) => {
            const spy = new Proxy(tx, {
                get(target, property, receiver) {
                    const value = Reflect.get(target, property, receiver) as unknown;
                    if (property === "$executeRaw" && typeof value === "function") {
                        return (strings: TemplateStringsArray, ...rest: unknown[]) => {
                            calls.push(`$executeRaw ${strings.join("?")}`);
                            return (value as (...args: unknown[]) => unknown).call(target, strings, ...rest);
                        };
                    }
                    if (property === "purchaseOrder") calls.push("purchaseOrder");
                    return value;
                },
            });
            await lockDraftActionResources(spy, lockInput(seeded));
        });

        expect(calls[0]).toContain("pg_advisory_xact_lock_shared");
        expect(calls.indexOf("purchaseOrder")).toBeGreaterThan(0);
    });

    test("an unknown slug answers 404 after the shared domain lock, not before it", async () => {
        const calls: string[] = [];

        await expect(inTransaction((tx) => {
            const spy = new Proxy(tx, {
                get(target, property, receiver) {
                    const value = Reflect.get(target, property, receiver) as unknown;
                    if (property === "$executeRaw" && typeof value === "function") {
                        return (strings: TemplateStringsArray, ...rest: unknown[]) => {
                            calls.push(`$executeRaw ${strings.join("?")}`);
                            return (value as (...args: unknown[]) => unknown).call(target, strings, ...rest);
                        };
                    }
                    return value;
                },
            });
            return lockDraftActionResources(spy, { actor: SYSTEM_ACTOR, drafts: [{ slug: "no-such-draft", expectedVersion: 1 }] });
        })).rejects.toMatchObject({ statusCode: 404 });
        expect(calls[0]).toContain("pg_advisory_xact_lock_shared");
    });

    test("the locks release at the end of the transaction", async () => {
        const seeded = await seedDraft({ legacy: true });
        await inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded)));

        expect(await rowIsLocked("purchase_orders", seeded.poId)).toBe(false);
        expect(await rowIsLocked("rm_work_orders", seeded.woId)).toBe(false);
    });
});

describe("the status and the version under the lock (BR17)", () => {
    test("a stale expected_version answers 409 STALE_PURCHASE_ORDER_VERSION and names every stale draft", async () => {
        const first = await seedDraft({ version: 3 });
        const second = await seedDraft({ version: 5 });
        const fresh = await seedDraft({ version: 2 });

        const refused = inTransaction((tx) => lockDraftActionResources(tx, {
            actor: SYSTEM_ACTOR,
            drafts: [{ slug: first.slug, expectedVersion: 2 }, { slug: second.slug, expectedVersion: 5 }, { slug: fresh.slug, expectedVersion: 1 }],
        }));

        await expect(refused).rejects.toMatchObject({
            statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION", details: { slugs: [first.slug, fresh.slug].sort() },
        });
    });

    test("a draft that is no longer DRAFT answers the existing refusal", async () => {
        const seeded = await seedDraft();
        await prisma.purchaseOrder.update({ where: { id: seeded.poId }, data: { status: "CANCELLED", cancelled_by: ACTOR, cancelled_at: new Date() } });

        await expect(inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded))))
            .rejects.toMatchObject({ statusCode: 422, message: "Hanya draft yang dapat diganti" });
    });

    test("a draft in approval answers 422 PO_ACTION_BLOCKED with IN_APPROVAL", async () => {
        const seeded = await seedDraft();
        await prisma.purchaseOrder.update({ where: { id: seeded.poId }, data: { status: "PENDING_APPROVAL" } });

        await expect(inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded))))
            .rejects.toMatchObject({
                statusCode: 422, code: "PO_ACTION_BLOCKED",
                details: { blockers: [{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [], details: null }] },
            });
    });

    test("an unknown slug answers 404", async () => {
        await expect(inTransaction((tx) => lockDraftActionResources(tx, { actor: SYSTEM_ACTOR, drafts: [{ slug: "no-such-draft", expectedVersion: 1 }] })))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("more drafts than the bound of a merge plus its main draft answer 400 before any statement (S22, D09)", async () => {
        const steps: DraftActionLockStep[] = [];
        const drafts = Array.from({ length: 12 }, (_, index) => ({ slug: `no-such-draft-${index}`, expectedVersion: 1 }));

        await expect(inTransaction((tx) => lockDraftActionResources(tx, { actor: SYSTEM_ACTOR, drafts, onStep: (step: DraftActionLockStep) => { steps.push(step); } })))
            .rejects.toMatchObject({ statusCode: 400 });
        expect(steps).toEqual([]);
    });

    test("a token of another category answers 403 before any unit lock (S05)", async () => {
        const seeded = await seedDraft({ legacy: true });
        const outsider: RequestUser = { id: "x", role: "staff", perms: [], email: ACTOR, is_system: false };
        const steps: DraftActionLockStep[] = [];

        await expect(inTransaction((tx) => lockDraftActionResources(tx, { ...lockInput(seeded), actor: outsider, onStep: (step: DraftActionLockStep) => { steps.push(step); } })))
            .rejects.toMatchObject({ statusCode: 403 });
        expect(steps).toEqual([]);
    });
});

describe("a WO that joins a touched draft after step 2 (L659)", () => {
    test("step 7 answers 409 STALE_RM_WORK_ORDER and nothing stays locked", async () => {
        const seeded = await seedDraft({ legacy: true });
        const otherDraft = await seedDraft({ legacy: true });
        const refused = inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded, {
            onStep: async (step: DraftActionLockStep) => {
                // Another request adds the allocation of a WO that step 2 did not read, on its own connection and committed.
                if (step === 2) {
                    await prisma.pOWorkOrderAllocation.create({
                        data: { work_order_id: otherDraft.woId, po_item_id: seeded.poItemId, allocated_qty: 1, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
                    });
                }
            },
        })));

        await expect(refused).rejects.toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
        expect(await rowIsLocked("purchase_orders", seeded.poId)).toBe(false);
    });

    test("a draft that had no allocation at step 2 and gets one answers the same", async () => {
        const seeded = await seedDraft({ legacy: true });
        await prisma.pOWorkOrderAllocation.delete({ where: { id: seeded.allocationId } });
        const other = await seedDraft({ legacy: true });
        const refused = inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded, {
            onStep: async (step: DraftActionLockStep) => {
                if (step === 2) {
                    await prisma.pOWorkOrderAllocation.create({
                        data: { work_order_id: other.woId, po_item_id: seeded.poItemId, allocated_qty: 1, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
                    });
                }
            },
        })));

        await expect(refused).rejects.toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
    });
});

describe("the unit lock mode follows the flow of the unit (L660)", () => {
    const unitOf = async (woId: number) => {
        const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woId }, select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true } });
        const [unit] = await unitsOfWorkOrders(prisma, [wo]);
        return unit!;
    };

    test("a legacy unit takes EXCLUSIVE: it waits for a SHARED holder of the unit", async () => {
        const seeded = await seedDraft({ legacy: true });
        const unit = await unitOf(seeded.woId);
        const holder = await holdLock((tx) => lockUnits(tx, [unit], "SHARED"));

        let settled = "pending";
        const locking = inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded))).then(() => { settled = "locked"; });
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await holder.release();
        await locking;

        expect(settled).toBe("locked");
    });

    test("a new-flow unit takes SHARED: it does not wait for a SHARED holder, and it waits for an EXCLUSIVE holder", async () => {
        const seeded = await seedDraft();
        const unit = await unitOf(seeded.woId);
        const shared = await holdLock((tx) => lockUnits(tx, [unit], "SHARED"));
        await inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded)));
        await shared.release();

        const exclusive = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
        let settled = "pending";
        const locking = inTransaction((tx) => lockDraftActionResources(tx, lockInput(seeded))).then(() => { settled = "locked"; });
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await exclusive.release();
        await locking;

        expect(settled).toBe("locked");
    });
});

describe("the WO sum guard (BR12, data.md → Allocation invariants)", () => {
    test("a move that keeps Σ(allocated − cancelled) per WO passes", async () => {
        const seeded = await seedDraft({ legacy: true });
        const target = await seedDraft({ itemId: seeded.itemId, supplierId: seeded.supplierId, woId: seeded.woId });

        await inTransaction(async (tx) => {
            const locked = await lockDraftActionResources(tx, {
                actor: SYSTEM_ACTOR, drafts: [{ slug: seeded.slug, expectedVersion: 1 }, { slug: target.slug, expectedVersion: 1 }],
            });
            expect(locked.workOrderSums.get(seeded.woId)?.toString()).toBe("20");
            // The allocation of the origin moves to the target line and joins its row: the sum stays 20.
            await tx.pOWorkOrderAllocation.delete({ where: { id: seeded.allocationId } });
            await tx.pOWorkOrderAllocation.update({ where: { id: target.allocationId }, data: { allocated_qty: 20 } });
            await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
        });
    });

    test("a wrong allocated sum answers 422 PO_ACTION_BLOCKED with QUANTITY_MISMATCH and the transaction rolls back", async () => {
        const seeded = await seedDraft({ legacy: true });

        const refused = inTransaction(async (tx) => {
            const locked = await lockDraftActionResources(tx, lockInput(seeded));
            // The writes of a defective action: one unit too many on the allocation.
            await tx.pOWorkOrderAllocation.update({ where: { id: seeded.allocationId }, data: { allocated_qty: 11 } });
            await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
        });

        await expect(refused).rejects.toMatchObject({
            statusCode: 422, code: "PO_ACTION_BLOCKED",
            details: { blockers: [{ cause: "QUANTITY_MISMATCH", owners: ["PURCHASE_STAFF"], action: "MATCH_ORIGINAL_QUANTITY" }] },
        });
        expect((await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: seeded.allocationId } })).allocated_qty.toString()).toBe("10");
    });

    test("a wrong cancelled sum answers the same", async () => {
        const seeded = await seedDraft({ legacy: true });

        const refused = inTransaction(async (tx) => {
            const locked = await lockDraftActionResources(tx, lockInput(seeded));
            await tx.pOWorkOrderAllocation.update({ where: { id: seeded.allocationId }, data: { cancelled_qty: 1 } });
            await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
        });

        await expect(refused).rejects.toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
    });
});
