import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { mergeDrafts } from "../../../../modules/application/purchase/po/merge/merge.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T28 (be-merge, BR17, BR18, S11, AC26, AC28, AB5, AB6): races and idempotency of the merge of draft POs. The races run
// against the real test Postgres: a parallel pair, and held-lock tests with a second connection (L381). Each test removes
// its own rows.

const PREFIX = "MGR-";
const ACTOR = "merge-races@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
// The Work Orders sit in 2079, far from the periods of the other files.
const YEAR = 2079;
const keys: string[] = [];

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await prisma.recommendationUnitEvent.deleteMany({ where: { po_slug: { startsWith: "mgr-" } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: ACTOR } });
    await fixture.cleanup();
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "mgr-" } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

let tagCounter = 0;
const nextTag = (): string => `${(tagCounter += 1)}${crypto.randomUUID().slice(0, 5)}`;

type Seeded = { poId: string; slug: string; version: number; lineSlug: string; woId: number };

/** A Draft PO of one line with one General WO allocation. The version is set by the caller (BR17). */
async function seedDraft(input: { slug: string; supplierId: number; item: PoItemRef; qty: number; version: number }): Promise<Seeded> {
    const order = await prisma.rMWorkOrder.create({
        data: { item_id: input.item.id, item_type: "RM", month: 1, year: YEAR, quantity: 1_000_000, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    const total = input.qty * 100;
    const lineSlug = `${input.slug}-l1`;
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: input.slug, supplier_id: input.supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: input.version, po_date: new Date(Date.UTC(YEAR, 0, 1)),
            subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total,
            created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: lineSlug, item_id: input.item.id, item_type: "RM", unit_id: input.item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: input.item.sku,
                rm_name_snapshot: input.item.sku, rm_uom_snapshot: "KG", ordered_qty: input.qty, cancelled_qty: 0, manual_qty: 0, unit_price: 100, unit_price_idr: 100,
                line_total: total, line_total_idr: total,
            }] },
        },
        include: { items: { select: { id: true } } },
    });
    await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: order.id, po_item_id: po.items[0]!.id, allocated_qty: input.qty, created_by: ACTOR } });
    return { poId: po.id, slug: po.slug, version: po.version, lineSlug, woId: order.id };
}

/** DPO-001 at version 3 and DPO-002 at version 5 of one supplier (AC26). */
async function seedPair() {
    const supplier = await fixture.createSupplier(nextTag());
    const [one, two] = [await fixture.createItem(`${PREFIX}a-${nextTag()}`), await fixture.createItem(`${PREFIX}b-${nextTag()}`)];
    const tag = nextTag();
    const first = await seedDraft({ slug: `mgr-dpo-001-${tag}`, supplierId: supplier.id, item: one, qty: 10, version: 3 });
    const second = await seedDraft({ slug: `mgr-dpo-002-${tag}`, supplierId: supplier.id, item: two, qty: 20, version: 5 });
    return { supplier, first, second, drafts: [first, second] };
}

const body = (drafts: Seeded[], main: Seeded, key: string = crypto.randomUUID()) => {
    keys.push(key);
    return { drafts: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: main.slug, reason: null, idempotency_key: key };
};
const merge = (drafts: Seeded[], main: Seeded, key?: string) => mergeDrafts(body(drafts, main, key), SYSTEM_ACTOR, ACTOR);

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(call: Promise<T>): Promise<Settled<T>> => call.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

async function workOrderSums(woIds: number[]): Promise<Record<number, string>> {
    const rows = await prisma.pOWorkOrderAllocation.groupBy({ by: ["work_order_id"], where: { work_order_id: { in: woIds } }, _sum: { allocated_qty: true, cancelled_qty: true } });
    return Object.fromEntries(rows.map((row) => [row.work_order_id, row._sum.allocated_qty!.minus(row._sum.cancelled_qty ?? 0).toFixed(2)]));
}

/** What a merge writes: the drafts, their lines, and the history rows. It stays equal after a refusal. */
async function stateOf(drafts: Seeded[]) {
    const slugs = drafts.map((draft) => draft.slug);
    return {
        pos: (await prisma.purchaseOrder.findMany({ where: { slug: { in: slugs } }, orderBy: { slug: "asc" }, select: { slug: true, status: true, version: true } })),
        lines: await prisma.purchaseOrderItem.findMany({ where: { po: { slug: { in: slugs } } }, orderBy: { slug: "asc" }, select: { slug: true, po_id: true } }),
        audits: await prisma.purchaseOrderDeletionAudit.count({ where: { actor_email: ACTOR } }),
        changes: await prisma.purchaseOrderChange.count({ where: { po: { slug: { in: slugs } }, type: "DRAFT_MERGED" } }),
    };
}

const mergedChanges = (poId: string) => prisma.purchaseOrderChange.count({ where: { po_id: poId, type: "DRAFT_MERGED" } });
const lineCount = (slugs: string[]) => prisma.purchaseOrderItem.count({ where: { slug: { in: slugs } } });

/* ------------------------------------- held-lock helpers ------------------------------------- */

async function lockWaiters(holder: Client): Promise<number> {
    const rows = await holder.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
    return rows.rows[0]?.n ?? 0;
}
async function waitForWaiters(holder: Client, count: number): Promise<boolean> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await lockWaiters(holder) >= count) return true;
        await Bun.sleep(20);
    }
    return false;
}

/**
 * Opens a transaction on a second connection, runs `hold`, starts each call in turn and proves that it waits on a lock, then
 * runs `release` and commits. It awaits every call before an error leaves, so no writer outlives the test.
 */
async function raceAgainstHeldTransaction(
    hold: (holder: Client) => Promise<void>,
    calls: ReadonlyArray<{ start: () => Promise<unknown>; waitersAfter: number }>,
    release: (holder: Client) => Promise<void> = async () => undefined,
): Promise<Settled<unknown>[]> {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    const settled: Array<Promise<Settled<unknown>>> = [];
    let barrierError: unknown = null;
    try {
        await holder.query("BEGIN");
        await hold(holder);
        for (const call of calls) {
            settled.push(settle(call.start()));
            expect(await waitForWaiters(holder, call.waitersAfter)).toBe(true);
        }
        await release(holder);
    } catch (error) {
        barrierError = error;
    }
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

/* ------------------------------------------- tests ------------------------------------------- */

describe("AC26 (BR17): two merges of the same drafts in parallel", () => {
    test("one succeeds, the other answers 409 STALE_PURCHASE_ORDER_VERSION, no line exists twice, each WO total is equal", async () => {
        const { first, second, drafts } = await seedPair();
        const sumsBefore = await workOrderSums([first.woId, second.woId]);

        const outcomes = await Promise.all([settle(merge(drafts, first)), settle(merge(drafts, first))]);

        const won = outcomes.filter((outcome) => outcome.ok);
        const lost = outcomes.filter((outcome): outcome is { ok: false; error: unknown } => !outcome.ok);
        expect(won).toHaveLength(1);
        expect(lost).toHaveLength(1);
        expect(lost[0]!.error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.purchaseOrder.count({ where: { slug: second.slug } })).toBe(0);
        const mainLines = await prisma.purchaseOrderItem.findMany({ where: { po_id: first.poId }, select: { slug: true } });
        expect(mainLines.map((line) => line.slug).sort()).toEqual([first.lineSlug, second.lineSlug].sort());
        expect(await lineCount([first.lineSlug, second.lineSlug])).toBe(2);
        expect(await mergedChanges(first.poId)).toBe(1);
        expect(await workOrderSums([first.woId, second.woId])).toEqual(sumsBefore);
    }, 60_000);
});

describe("AC28, AB5 (BR18, S11): the idempotency key of the merge", () => {
    test("the same merge twice with one key has one effect; the second answer is the first result with replayed true", async () => {
        const { first, second, drafts } = await seedPair();
        const key = crypto.randomUUID();

        const firstAnswer = await merge(drafts, first, key);
        const secondAnswer = await merge(drafts, first, key);

        expect(firstAnswer).toMatchObject({ main: { slug: first.slug, version: 4, line_count: 2 }, replayed: false });
        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect(await mergedChanges(first.poId)).toBe(1);
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { actor_email: ACTOR } })).toBe(1);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: key } })).toBe(1);
        expect(await lineCount([first.lineSlug, second.lineSlug])).toBe(2);
    }, 60_000);

    test("the same key with other drafts answers 409 IDEMPOTENCY_CONFLICT and changes nothing", async () => {
        const { first, second, drafts } = await seedPair();
        const other = await seedPair();
        const key = crypto.randomUUID();
        await merge(drafts, first, key);
        const before = await stateOf([first, second, ...other.drafts]);

        const outcome = await settle(merge(other.drafts, other.first, key));

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect(await stateOf([first, second, ...other.drafts])).toEqual(before);
    }, 60_000);

    test("two parallel requests with one key give one effect; one answer is replayed", async () => {
        const { first, second, drafts } = await seedPair();
        const key = crypto.randomUUID();
        const sumsBefore = await workOrderSums([first.woId, second.woId]);

        const outcomes = await Promise.all([settle(merge(drafts, first, key)), settle(merge(drafts, first, key))]);

        expect(outcomes.every((outcome) => outcome.ok)).toBe(true);
        const answers = outcomes.flatMap((outcome) => (outcome.ok ? [outcome.value as Awaited<ReturnType<typeof merge>>] : []));
        expect(answers.map((answer) => answer.replayed).sort()).toEqual([false, true]);
        expect(answers[0]!.main).toEqual(answers[1]!.main);
        expect(await mergedChanges(first.poId)).toBe(1);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: key } })).toBe(1);
        expect(await lineCount([first.lineSlug, second.lineSlug])).toBe(2);
        expect(await workOrderSums([first.woId, second.woId])).toEqual(sumsBefore);
    }, 60_000);

    test("a replay after the drafts changed still returns the first result (S11)", async () => {
        const { first, drafts } = await seedPair();
        const key = crypto.randomUUID();
        const firstAnswer = await merge(drafts, first, key);
        // The main draft changes after the merge: its version moves and a later check would be stale.
        await prisma.purchaseOrder.update({ where: { id: first.poId }, data: { version: { increment: 3 }, notes: "changed after the merge" } });

        const replay = await merge(drafts, first, key);

        expect(replay).toEqual({ ...firstAnswer, replayed: true });
        expect(await mergedChanges(first.poId)).toBe(1);
    }, 60_000);
});

describe("AB6 (BR17, D12, D14): a merge and a submit of the same draft", () => {
    test("the merge waits on the PO row lock while a submit of DPO-002 commits, then refuses and nothing changes", async () => {
        const { first, second, drafts } = await seedPair();
        const before = await stateOf(drafts);

        const [outcome] = await raceAgainstHeldTransaction(
            // The holder is the submit: it owns the PO row of DPO-002 and, before its commit, moves it to approval and bumps the version.
            (holder) => holder.query("SELECT id FROM purchase_orders WHERE slug = $1 FOR UPDATE", [second.slug]).then(() => undefined),
            [{ start: () => merge(drafts, first), waitersAfter: 1 }],
            (holder) => holder.query("UPDATE purchase_orders SET status = 'PENDING_APPROVAL', version = version + 1 WHERE slug = $1", [second.slug]).then(() => undefined),
        );

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 422, code: "PO_ACTION_BLOCKED" } });
        const after = await stateOf(drafts);
        expect(after.lines).toEqual(before.lines);
        expect(after.audits).toBe(before.audits);
        expect(after.changes).toBe(0);
        expect(after.pos.map((po) => [po.slug, po.status])).toEqual([[first.slug, "DRAFT"], [second.slug, "PENDING_APPROVAL"]]);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug }, select: { version: true } })).toEqual({ version: 3 });
    }, 60_000);

    test("the reverse order: the submit waits while the merge commits, then fails because DPO-002 is gone", async () => {
        const { first, second, drafts } = await seedPair();
        await prisma.warehouse.create({ data: { slug: `mgr-wh-${nextTag()}`, name: "MGR RM", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        await prisma.purchaseOrder.update({ where: { id: second.poId }, data: { destination_warehouse_id: (await prisma.warehouse.findFirstOrThrow({ where: { slug: { startsWith: "mgr-wh-" } } })).id } });
        await completeDraftForGate(second.slug);

        const outcomes = await raceAgainstHeldTransaction(
            // The holder owns the WO row of DPO-002 (lock step 6). The merge holds the PO rows and waits here; the submit then waits on the PO row.
            (holder) => holder.query("SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", [second.woId]).then(() => undefined),
            [
                { start: () => merge(drafts, first), waitersAfter: 1 },
                { start: () => submitPurchaseOrderData(second.slug, { expected_version: second.version }, SYSTEM_ACTOR, ACTOR), waitersAfter: 2 },
            ],
        );

        expect(outcomes[0]).toMatchObject({ ok: true });
        expect(outcomes[1]).toMatchObject({ ok: false, error: { statusCode: 404 } });
        expect(await prisma.purchaseOrder.count({ where: { slug: second.slug } })).toBe(0);
        expect(await prisma.purchaseApproval.count({ where: { purchase_order_id: second.poId } })).toBe(0);
        expect(await lineCount([first.lineSlug, second.lineSlug])).toBe(2);
        expect(await mergedChanges(first.poId)).toBe(1);
    }, 60_000);
});
