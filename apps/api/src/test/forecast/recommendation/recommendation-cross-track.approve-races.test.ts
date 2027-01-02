import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { SUPPLIER_CATEGORY } from "../../../lib/locks.js";
import { recommendationActionRequests } from "../../../modules/application/forecast/internal/sign-off/recommendation-action-request.shared.js";
import { computeRecommendationStates, lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import * as SupplierService from "../../../modules/application/suppliers/supplier.service.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createSupplier } from "../../fixtures/legacy-move.fixture.js";
import {
    cleanupApproveFlow, draftPosOf, holdRows, only, refOf, waitingUnit,
} from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { ACTOR, createItemRm, createSigner } from "../sign-off/sign-off.fixtures.js";

// T74 (integration, BE): the approve races of N17 on the merged branch, through the real endpoints and services (plan T74, SD5).
// Every race is deterministic: a held lock decides the order, and `pg_locks` shows each wait before the test lets it go. No sleep
// decides an order (L036, L042, L153). Every unit sits in 2090, far from the periods of the other files.
//   M74-1  approve against reject                       M74-4  AC54b, first clause
//   M74-2  approve against an item group move           M74-5  AC54b, second clause (the replay)
//   M74-3  approve against a supplier source change     M74-6  AC55 (both variants) and AC55b
//          (proved by assertion only, PT1)
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const REJECT_URL = "/api/app/forecast/recommendation/reject";
const YEAR = 2090;
const WRITER = "t74.writer@wosg.test";
const LOCK_NAMESPACE = "recommendation_unit";

const groupUnit = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });

let approveToken: string;

async function cleanup() {
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupApproveFlow();
}
beforeEach(async () => {
    await cleanup();
    const manager = await createSigner("t74-manager");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanup);
useApprovalRelease();

// Every held lock is released after its test, also when an assertion fails before the test releases it (the next test must not wait).
type Held = { release: () => void; done: Promise<unknown>; pid: number };
const holders: Held[] = [];
const track = <T extends Held>(holder: T): T => { holders.push(holder); return holder; };
afterEach(async () => {
    mock.restore();
    for (const holder of holders.splice(0)) { holder.release(); await holder.done.catch(() => undefined); }
});

const bodyOf = (units: RecommendationApproveEntryDTO[], extra: Record<string, unknown> = {}) => ({ idempotency_key: crypto.randomUUID(), units, ...extra });
const approve = async (body: unknown): Promise<Response> => postJson(APPROVE_URL, body, approveToken);
const approved = async (res: Response) => ResponseRecommendationApproveSchema.parse(await dataOf(res));
type ErrorBody = { code?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
type Settled<T> = { value: T; error?: undefined } | { error: unknown; value?: undefined };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> => promise.then((value): Settled<T> => ({ value }), (error: unknown): Settled<T> => ({ error }));
const randomSigned = (unit: SignOffUnit): RecommendationApproveEntryDTO => ({ mode: "SIGNED", unit: refOf(unit), fingerprint: "a".repeat(64), maker_sign_off_id: crypto.randomUUID() });

/** Every row that an approve can write, as counts: a refused request leaves them as they were. */
const writtenRows = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    events: await prisma.recommendationUnitEvent.count({ where: { year: YEAR } }),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } }),
});

// ---------------------------------------------------------------------------------------------------------------------
// pg_locks: who waits for what
// ---------------------------------------------------------------------------------------------------------------------

type Waiter = { pid: number; kind: "UNIT" | "DOMAIN" | "ROW"; unitKey: string | null; blockedBy: number[] };
type WaiterRow = { pid: number; locktype: string; classid: bigint; objid: bigint; objsubid: number; blocked_by: number[] };

/**
 * The backends of this database that wait for a lock, read from `pg_locks`. An advisory lock with two keys is a unit lock
 * (`lockUnits`: the hash of the namespace and the hash of the unit key); an advisory lock with one key is a domain lock; any other
 * wait is a row wait (`blockedBy` names the backends that hold what it needs).
 */
async function waiters(known: readonly SignOffUnit[]): Promise<Waiter[]> {
    const rows = await prisma.$queryRaw<WaiterRow[]>`
        SELECT DISTINCT ON (l.pid) l.pid, l.locktype, l.classid::bigint AS classid, l.objid::bigint AS objid, l.objsubid,
               pg_blocking_pids(l.pid) AS blocked_by
        FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE NOT l.granted AND a.datname = current_database() AND l.pid <> pg_backend_pid()
        ORDER BY l.pid`;
    const hashes = new Map<string, string>();
    for (const unit of known) {
        const key = unitKeyOf(unit);
        const [row] = await prisma.$queryRaw<Array<{ ns: bigint; k: bigint }>>`
            SELECT hashtext(${LOCK_NAMESPACE}::text)::oid::bigint AS ns, hashtext(${key}::text)::oid::bigint AS k`;
        hashes.set(`${row!.ns}:${row!.k}`, key);
    }
    return rows.map((row): Waiter => {
        const blockedBy = row.blocked_by;
        if (row.locktype === "advisory" && row.objsubid === 2) {
            return { pid: row.pid, kind: "UNIT", unitKey: hashes.get(`${row.classid}:${row.objid}`) ?? `unknown:${row.classid}:${row.objid}`, blockedBy };
        }
        if (row.locktype === "advisory" && row.objsubid === 1) {
            const key = Number(row.classid) * 2 ** 32 + Number(row.objid);
            return { pid: row.pid, kind: "DOMAIN", unitKey: `domain:${key}`, blockedBy };
        }
        return { pid: row.pid, kind: "ROW", unitKey: null, blockedBy };
    });
}

/** The advisory locks of one domain key (`takeDomainLock`, `takeSharedDomainLock`), granted and waiting, with their modes (T1-R1-F1). */
async function domainLocksOf(key: number): Promise<Array<{ pid: number; mode: string; granted: boolean }>> {
    return prisma.$queryRaw<Array<{ pid: number; mode: string; granted: boolean }>>`
        SELECT l.pid, l.mode, l.granted FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE a.datname = current_database() AND l.locktype = 'advisory' AND l.objsubid = 1 AND l.classid::bigint = ${Math.floor(key / 2 ** 32)}::bigint AND l.objid::bigint = ${key % 2 ** 32}::bigint
        ORDER BY l.pid`;
}

/** Waits until exactly `count` backends wait, and returns them. A third read after a short pause proves that no more arrive. */
async function waitForWaiters(count: number, known: readonly SignOffUnit[] = []): Promise<Waiter[]> {
    for (let attempt = 0; attempt < 600; attempt += 1) {
        const now = await waiters(known);
        if (now.length === count) return now;
        await Bun.sleep(25);
    }
    throw new Error(`Expected ${count} lock waiter(s), found ${(await waiters(known)).length}: ${JSON.stringify(await waiters(known))}`);
}

/** The compact form of a waiter list for an assertion: kind and key, in a stable order. */
const shapeOf = (list: readonly Waiter[]) => list.map((waiter) => `${waiter.kind}:${waiter.unitKey ?? "-"}`).sort();
const DOMAIN_KEY = `DOMAIN:domain:${SUPPLIER_CATEGORY}`;

// ---------------------------------------------------------------------------------------------------------------------
// Held connections
// ---------------------------------------------------------------------------------------------------------------------

/** A connection that keeps the unit lock until `release()`. It resolves after the lock is taken. */
const holdUnit = async (unit: SignOffUnit): Promise<Held> => track(await holdRows((tx) => lockUnits(tx, [unit], "EXCLUSIVE"), async () => undefined, { timeout: 180_000 }));

/** A connection that keeps the supplier row `FOR UPDATE` until `release()`. */
const holdSupplier = async (supplierId: number): Promise<Held> =>
    track(await holdRows((tx) => tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplierId} FOR UPDATE`, async () => undefined));

/**
 * A connection that asks for the unit lock at once and may wait for it (H2 of the replay case). `started` resolves after its backend
 * is known, `acquired` after the lock is granted, `release()` ends the transaction.
 */
function holdUnitWhenGranted(unit: SignOffUnit) {
    let release!: () => void;
    let acquired!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const acquiredPromise = new Promise<void>((resolve) => { acquired = resolve; });
    const startedPromise = new Promise<void>((resolve) => { started = resolve; });
    const holder = { release, pid: 0, done: Promise.resolve<unknown>(undefined), acquired: acquiredPromise, started: startedPromise };
    holder.done = prisma.$transaction(async (tx) => {
        [{ pid: holder.pid }] = await tx.$queryRaw<[{ pid: number }]>`SELECT pg_backend_pid() AS pid`;
        started();
        await lockUnits(tx, [unit], "EXCLUSIVE");
        acquired();
        await gate;
    }, { timeout: 180_000, maxWait: 10_000 });
    holders.push(holder);
    return holder;
}

// ---------------------------------------------------------------------------------------------------------------------
// Data builders
// ---------------------------------------------------------------------------------------------------------------------

/** The deadlock check of a 40P01 RED (N18, PU3): the endpoint answers 500 for it, and the handler logs "Unhandled Exception". */
const watchDeadlocks = () => {
    const spy = spyOn(logger, "error");
    return () => spy.mock.calls.filter((call) => JSON.stringify(call).includes("deadlock detected")).length;
};
const isDeadlock = (outcome: { error?: unknown }) => outcome.error instanceof Error && outcome.error.message.includes("deadlock detected");

/** The category, unit, and updater of an item that the fixtures make (the sample exists once per test; `cleanup` removes it with the rest). */
const RM_ITEM_BASE = async () => {
    const sample = (await prisma.item.findUnique({ where: { sku: "WOSG-T74SAMPLE" }, select: { id: true } })) ?? await createItemRm("T74SAMPLE", "NONE");
    return prisma.item.findUniqueOrThrow({ where: { id: sample.id }, select: { category_id: true, unit_id: true, updated_by: true } });
};

/**
 * `count` RM items that prefer `supplierId`, made in a few statements. `unit` gives each of them one General WO of quantity 1 in its
 * month (a DRAFT unit of the group of the supplier); without `unit` they have no WO yet (the items of the WO writer).
 */
async function bulkItems(tag: string, count: number, supplierId: number, unit?: SignOffUnit): Promise<string[]> {
    const base = await RM_ITEM_BASE();
    await prisma.item.createMany({
        data: Array.from({ length: count }, (_unused, index) => ({
            sku: `WOSG-${tag}-${String(index).padStart(4, "0")}`, type: "RM" as const, name: `WOSG ${tag} ${index}`,
            category_id: base.category_id, unit_id: base.unit_id, updated_by: base.updated_by,
        })),
    });
    const ids = (await prisma.item.findMany({ where: { sku: { startsWith: `WOSG-${tag}-` } }, select: { id: true }, orderBy: { sku: "asc" } })).map((row) => row.id);
    await prisma.itemSupplier.createMany({ data: ids.map((item_id) => ({ item_id, supplier_id: supplierId, unit_price: 10, currency: "IDR", is_preferred: true })) });
    if (unit) {
        await prisma.rMWorkOrder.createMany({
            data: ids.map((item_id) => ({
                item_id, item_type: "RM" as const, source: "GENERAL" as const, month: unit.month, year: unit.year, quantity: new Prisma.Decimal(1),
                created_by: WRITER, updated_by: WRITER,
            })),
        });
    }
    return ids;
}

/** One General save of an item: the real WO writer (T24). One save creates at most one WO. */
const saveOne = (itemId: string, unit: SignOffUnit) =>
    saveWorkOrder({ item_id: itemId, month: unit.month, year: unit.year, work_order_quantity: 1, expected_work_order_id: null, expected_version: 0 }, WRITER);

const workOrderTotal = async (units: readonly SignOffUnit[]): Promise<number> => {
    const states = await computeRecommendationStates(prisma, [...units]);
    return units.reduce((sum, unit) => sum + (states.get(unitKeyOf(unit))?.workOrderIds.length ?? 0), 0);
};

/** The real item save that makes `supplierSlug` the preferred supplier of an item (item.service.ts:757 → replaceItemSuppliers). */
async function saveWithSupplier(itemId: string, supplierSlug: string) {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, include: { category: true, unit: true } });
    return updateItem({
        type: "RM", id: itemId,
        data: { name: row.name, category: row.category.name, unit: row.unit.name, version: row.version, suppliers: [{ supplier_slug: supplierSlug, unit_price: 1, currency: "IDR", is_preferred: true }] },
    }, ACTOR);
}
const preferredSlugOf = async (itemId: string) =>
    (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;

// =====================================================================================================================
// M74-1: the approve against a reject of the same unit
// =====================================================================================================================

describe("approve against reject (M74-1, api.md → Tests, POST reject)", () => {
    test("Given the reject holds the unit lock and has ended the MAKER row, then the approve waits on the unit lock, and after the commit it answers 409 RECOMMENDATION_WRONG_STAGE and stores no APPROVER row", async () => {
        const supplier = await createSupplier("t74a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const { entry, makerId, fingerprint } = await waitingUnit(unit, [{ suffix: "RJ1", quantity: 5, supplierId: supplier.id }]);
        const before = await writtenRows();

        // The real reject (route, service, `runRecommendationAction`) pauses after its writes, while it holds the unit lock: the
        // first call of the action request store of the reject runs in its transaction (flow.md → Replay and idempotency).
        const original = recommendationActionRequests.insert.bind(recommendationActionRequests);
        let reached!: () => void;
        let proceed!: () => void;
        const rejectReached = new Promise<void>((resolve) => { reached = resolve; });
        const gate = new Promise<void>((resolve) => { proceed = resolve; });
        spyOn(recommendationActionRequests, "insert").mockImplementation(async (tx, request, result) => {
            if (request.scope.startsWith("recommendation:reject:")) { reached(); await gate; }
            return original(tx, request, result);
        });
        const rejecting = postJson(REJECT_URL, {
            idempotency_key: crypto.randomUUID(), reason: "Qty terlalu besar",
            units: [{ unit: refOf(unit), fingerprint, maker_sign_off_id: makerId }],
        }, approveToken);
        await rejectReached;

        const approving = approve(bodyOf([entry]));
        const waiting = await waitForWaiters(1, [unit]);

        expect(shapeOf(waiting)).toEqual([`UNIT:${unitKeyOf(unit)}`]);
        // The reject has ended the MAKER row in its own, uncommitted transaction: the committed state is still WAITING_APPROVAL.
        expect(await prisma.recommendationSignOff.count({ where: { id: makerId, ended_at: null } })).toBe(1);
        proceed();
        const rejectRes = await rejecting;
        const approveRes = await approving;

        expect(rejectRes.status).toBe(200);
        expect(approveRes.status).toBe(409);
        expect(await errorOf(approveRes)).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "REVISION_REQUIRED" } });
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: makerId }, select: { end_reason: true } })).toEqual({ end_reason: "REJECTED" });
        expect(await writtenRows()).toEqual(before);
        expect(await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:reject:" } } })).toBe(1);
    }, 60_000);
});

// =====================================================================================================================
// M74-2 and M74-3: the approve against an item group move and against a supplier source change
// =====================================================================================================================

describe("approve against a group move and a source change (M74-2, M74-3; AC40f second clause)", () => {
    /** A group unit with two items that prefer a LOCAL supplier, in WAITING_APPROVAL, and the approve of it. */
    async function waitingGroupUnit(month: number) {
        const local = await createSupplier(`t74l${month}`, "LOCAL");
        const unit = groupUnit(month);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: `GM${month}A`, quantity: 5, supplierId: local.id },
            { suffix: `GM${month}B`, quantity: 5, supplierId: local.id },
        ]);
        return { local, unit, items, entry };
    }

    test("M74-2: Given a held connection keeps the unit lock, the approve waits on it, then an item save that moves the item to another group starts and waits, then after the release the approve commits first and the move sees the APPROVED stage (409 RECOMMENDATION_LOCKED); no 40P01", async () => {
        const { local, unit, items, entry } = await waitingGroupUnit(3);
        const importSupplier = await createSupplier("t74imp", "IMPORT");
        const deadlocks = watchDeadlocks();
        const holder = await holdUnit(unit);

        const approving = approve(bodyOf([entry]));
        const afterApprove = await waitForWaiters(1, [unit]);
        const moving = settle(saveWithSupplier(items[0]!.item.id, importSupplier.slug));
        const afterMove = await waitForWaiters(2, [unit]);

        // Both wait on the unit lock of the origin unit that the held connection keeps; the approve came first.
        expect(shapeOf(afterApprove)).toEqual([`UNIT:${unitKeyOf(unit)}`]);
        expect(shapeOf(afterMove)).toEqual([`UNIT:${unitKeyOf(unit)}`, `UNIT:${unitKeyOf(unit)}`]);
        expect(afterMove.every((waiter) => waiter.blockedBy.includes(holder.pid))).toBe(true);
        holder.release();
        const approveRes = await approving;
        const moved = await moving;

        expect(approveRes.status).toBe(200);
        expect((await approved(approveRes)).results[0]).toMatchObject({ result: "APPROVED" });
        expect(isDeadlock(moved)).toBe(false);
        expect(moved).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCKED" } });
        expect(deadlocks()).toBe(0);
        expect(await preferredSlugOf(items[0]!.item.id)).toBe(local.slug);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: YEAR } })).toBe(0);
        expect(only(await draftPosOf(local.id)).items).toHaveLength(2);
    }, 60_000);

    test("M74-3 (proved by assertion only, PT1): Given a held connection keeps the unit lock, the approve holds SUPPLIER_CATEGORY shared and waits on the unit; the supplier source change waits on SUPPLIER_CATEGORY, holds no unit or supplier row, and after the approve commits it sees the APPROVED stage (409 RECOMMENDATION_LOCKED); no 40P01", async () => {
        const { local, unit, entry } = await waitingGroupUnit(4);
        const deadlocks = watchDeadlocks();
        const holder = await holdUnit(unit);

        const approving = approve(bodyOf([entry]));
        const afterApprove = await waitForWaiters(1, [unit]);
        const updating = settle(SupplierService.update(local.slug, { source: "IMPORT" }, ACTOR));
        const afterUpdate = await waitForWaiters(2, [unit]);

        // The update waits for the domain lock that the approve holds shared. It holds no unit lock and no supplier row yet.
        expect(shapeOf(afterApprove)).toEqual([`UNIT:${unitKeyOf(unit)}`]);
        expect(shapeOf(afterUpdate)).toEqual([DOMAIN_KEY, `UNIT:${unitKeyOf(unit)}`].sort());
        const domainWaiter = afterUpdate.find((waiter) => waiter.kind === "DOMAIN")!;
        const approveWaiter = afterUpdate.find((waiter) => waiter.kind === "UNIT")!;
        expect(domainWaiter.blockedBy).toContain(approveWaiter.pid);
        expect(approveWaiter.blockedBy).toContain(holder.pid);
        // The modes (T1-R1-F1): the approve holds SUPPLIER_CATEGORY SHARED, so approves run together; the supplier update waits for it
        // EXCLUSIVE. An approve that took the exclusive form would still pass the identity and PID checks above.
        const domainLocks = await domainLocksOf(SUPPLIER_CATEGORY);
        expect(domainLocks.filter((lock) => lock.granted)).toEqual([{ pid: approveWaiter.pid, mode: "ShareLock", granted: true }]);
        expect(domainLocks.filter((lock) => !lock.granted)).toEqual([{ pid: domainWaiter.pid, mode: "ExclusiveLock", granted: false }]);
        holder.release();
        const approveRes = await approving;
        const updated = await updating;

        expect(approveRes.status).toBe(200);
        expect((await approved(approveRes)).results[0]).toMatchObject({ result: "APPROVED" });
        expect(isDeadlock(updated)).toBe(false);
        expect(updated).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCKED" } });
        expect(deadlocks()).toBe(0);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: local.id }, select: { source: true } })).source).toBe("LOCAL");
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: YEAR } })).toBe(0);
    }, 60_000);
});

// =====================================================================================================================
// M74-4 and M74-5: AC54b, both clauses
// =====================================================================================================================

describe("AC54b: the 2000-WO bound under the locks (M74-4, M74-5)", () => {
    const A = discontinueUnit(1, YEAR);
    const B = discontinueUnit(2, YEAR);
    const C = groupUnit(1);

    /**
     * Units A and B (Discontinue, WAITING_APPROVAL, one WO each) and the DRAFT unit C of 1988 General WOs: 1990 WOs in all. A is the
     * first key of the request (`DISCONTINUE:...-01` sorts before `...-02` and `RM_GROUP:...`). `s0` is the first supplier of the
     * request (the lowest id), `s1` the supplier of B and of C. The 20 items of the WO writer prefer s1, so they join unit C.
     */
    async function seed() {
        const s0 = await createSupplier("t74s0", "LOCAL");
        const s1 = await createSupplier("t74s1", "LOCAL");
        const first = await waitingUnit(A, [{ suffix: "BA", quantity: 5, supplierId: s0.id }]);
        const second = await waitingUnit(B, [{ suffix: "BB", quantity: 5, supplierId: s1.id }]);
        await bulkItems("T74C", 1988, s1.id, C);
        const saveItemIds = await bulkItems("T74S", 20, s1.id);
        expect(await workOrderTotal([A, B, C])).toBe(1990);
        return { s0, s1, entries: [first.entry, second.entry, randomSigned(C)], saveItemIds };
    }

    test("M74-4 / AC54b first clause: Given 3 units of 1990 WOs, a held connection keeps the lock of unit A, and the real WO writer adds 20 WOs to the DRAFT unit C while the approve waits on A, then the approve counts 2010 WOs under the locks, answers 422 RECOMMENDATION_BATCH_TOO_LARGE, and stores nothing", async () => {
        const { entries, saveItemIds } = await seed();
        const before = await writtenRows();
        const holder = await holdUnit(A);

        const approving = approve(bodyOf(entries));
        const waiting = await waitForWaiters(1, [A, B, C]);
        // The approve waits on A (the first key) and holds no lock of C, so no save waits: the 20 saves commit one after the other.
        for (const itemId of saveItemIds) await saveOne(itemId, C);

        expect(shapeOf(waiting)).toEqual([`UNIT:${unitKeyOf(A)}`]);
        expect(shapeOf(await waiters([A, B, C]))).toEqual([`UNIT:${unitKeyOf(A)}`]);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: { in: saveItemIds }, month: C.month, year: C.year } })).toBe(20);
        expect(await workOrderTotal([A, B, C])).toBe(2010);
        holder.release();
        const res = await approving;

        expect(res.status).toBe(422);
        expect((await errorOf(res)).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await writtenRows()).toEqual(before);
    }, 120_000);

    test("M74-5 / AC54b second clause: Given a replay of key K whose parallel first request commits while the replay waits for the locks, and the real WO writer brings the units from 1990 to 2010 WOs before the replay gets them, then the replay returns the stored first result with replayed true, not 422", async () => {
        const { s0, entries, saveItemIds } = await seed();
        const [firstSave, ...laterSaves] = saveItemIds;
        const body = bodyOf(entries);
        const known = [A, B, C];
        // H1 keeps supplier S0 FOR UPDATE: S0 is the lowest id of the supplier set, so the first request locks A, B, and C, then waits on S0.
        const holder1 = await holdSupplier(s0.id);

        const first = approve(body);
        const afterFirst = await waitForWaiters(1, known);
        expect(afterFirst[0]!.kind).toBe("ROW");
        expect(afterFirst[0]!.blockedBy).toContain(holder1.pid);

        // One General save of an item of C starts and waits on C (the first request holds it).
        const save = saveOne(firstSave!, C);
        const afterSave = await waitForWaiters(2, known);
        // H2 asks for the lock of A and waits behind the first request.
        const holder2 = holdUnitWhenGranted(A);
        await holder2.started;
        const afterHolder2 = await waitForWaiters(3, known);
        // The replay starts: its first key lookup misses, and it waits on A behind H2.
        const replay = approve(body);
        const afterReplay = await waitForWaiters(4, known);

        expect(shapeOf(afterSave)).toEqual(["ROW:-", `UNIT:${unitKeyOf(C)}`]);
        expect(shapeOf(afterHolder2)).toEqual(["ROW:-", `UNIT:${unitKeyOf(A)}`, `UNIT:${unitKeyOf(C)}`]);
        expect(shapeOf(afterReplay)).toEqual(["ROW:-", `UNIT:${unitKeyOf(A)}`, `UNIT:${unitKeyOf(A)}`, `UNIT:${unitKeyOf(C)}`]);
        // The first request holds 1990 WOs under its locks when it counts.
        expect(await workOrderTotal([A, B, C])).toBe(1990);

        // H1 lets S0 go: the first request commits, H2 gets A, and the waiting save gets C and commits.
        holder1.release();
        const firstRes = await first;
        await holder2.acquired;
        await save;
        expect(firstRes.status).toBe(200);
        const firstData = await approved(firstRes);
        expect(firstData).toMatchObject({ replayed: false, approved_count: 2, skipped_count: 1 });

        // While H2 still holds A, the other 19 saves commit one after the other and none waits: only the replay waits (on A).
        for (const itemId of laterSaves) await saveOne(itemId, C);
        const waitingNow = await waitForWaiters(1, known);
        expect(shapeOf(waitingNow)).toEqual([`UNIT:${unitKeyOf(A)}`]);
        expect(waitingNow[0]!.blockedBy).toContain(holder2.pid);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: { in: saveItemIds }, month: C.month, year: C.year } })).toBe(20);
        expect(await workOrderTotal([A, B, C])).toBe(2010);
        const stored = await writtenRows();

        // Only now H2 lets A go: the replay gets its locks after the 20 commits. Its second key check finds the first result.
        holder2.release();
        const replayRes = await replay;

        expect(replayRes.status).toBe(200);
        expect(await approved(replayRes)).toEqual({ ...firstData, replayed: true });
        expect(await writtenRows()).toEqual(stored);
    }, 180_000);
});

// =====================================================================================================================
// M74-6: AC55 (both variants) and AC55b with a real item save
// =====================================================================================================================

describe("AC55 and AC55b: the preferred supplier changes during the approve (M74-6)", () => {
    const U1 = discontinueUnit(1, YEAR);
    const U2 = discontinueUnit(2, YEAR);

    /**
     * Scope of this proof (T1-R1-F2): the supplier change here commits while the approve waits for the SUPPLIER row, so any re-read after
     * that wait sees it. The read ORDER (the classification re-read runs after the ITEM lock, not between the supplier and the item
     * lock) is proved by the held-item-lock case "AC55: Given item X moves from supplier A to B ..." in
     * `recommendation-approval.approve.order.test.ts`: a classification that runs before the item lock fails that case.
     *
     * The wait point (flow.md → Planning group move step 1, the no-move branch): item Z of the request prefers S0, the lowest id of
     * the approve supplier set, and a held connection keeps S0 `FOR UPDATE`. The approve makes its first read (X prefers `old`), then
     * waits on S0 and holds no supplier row yet. The real item save of X then commits, because the same-category new supplier keeps
     * the group, its affected unit set is empty, it takes no unit lock, and its `FOR SHARE` on the new supplier does not wait.
     */
    async function changeSupplierDuringApprove(approving: () => Promise<Response>, s0: { id: number }, change: () => Promise<unknown>) {
        const holder = await holdSupplier(s0.id);
        const pending = approving();
        const first = await waitForWaiters(1, [U1, U2]);
        expect(first[0]!.kind).toBe("ROW");
        expect(first[0]!.blockedBy).toContain(holder.pid);
        await change();
        // The item save committed, and the approve still waits on S0 alone.
        expect(shapeOf(await waiters([U1, U2]))).toEqual(["ROW:-"]);
        holder.release();
        return pending;
    }

    test("AC55, new supplier outside the locked set: Given item X of unit 1 changes its preferred supplier to N, which no item of the request uses, then unit 1 is skipped with SUPPLIER_CHANGED, unit 2 is approved, and no Draft PO of the old supplier or of N exists", async () => {
        const s0 = await createSupplier("t74z0", "LOCAL");
        const old = await createSupplier("t74old", "LOCAL");
        const next = await createSupplier("t74new", "LOCAL");
        const one = await waitingUnit(U1, [{ suffix: "AX", quantity: 5, supplierId: old.id }]);
        const two = await waitingUnit(U2, [{ suffix: "AZ", quantity: 5, supplierId: s0.id }]);
        const x = one.items[0]!;

        const res = await changeSupplierDuringApprove(() => approve(bodyOf([one.entry, two.entry])), s0, () => saveWithSupplier(x.item.id, next.slug));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data.results).toMatchObject([{ result: "SKIPPED", cause: "SUPPLIER_CHANGED", draft_pos: [] }, { result: "APPROVED", cause: null }]);
        expect(data).toMatchObject({ approved_count: 1, skipped_count: 1, draft_po_count: 1 });
        expect(await preferredSlugOf(x.item.id)).toBe(next.slug);
        expect(await draftPosOf(old.id)).toEqual([]);
        expect(await draftPosOf(next.id)).toEqual([]);
        expect(only(await draftPosOf(s0.id)).items).toHaveLength(1);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: x.workOrder.id }, select: { status: true } })).toEqual({ status: "DRAFT" });
        expect(await prisma.recommendationSignOff.count({ where: { role: "APPROVER", ended_at: null } })).toBe(1);
    }, 60_000);

    test("AC55, new supplier already in the locked set: Given item X moves from supplier A to B while item Y of the request already uses B, then unit 1 is skipped with SUPPLIER_CHANGED and the Draft PO of B holds Y only", async () => {
        const s0 = await createSupplier("t74y0", "LOCAL");
        const supplierA = await createSupplier("t74ya", "LOCAL");
        const supplierB = await createSupplier("t74yb", "LOCAL");
        const one = await waitingUnit(U1, [{ suffix: "BX", quantity: 5, supplierId: supplierA.id }]);
        const two = await waitingUnit(U2, [{ suffix: "BZ", quantity: 5, supplierId: s0.id }, { suffix: "BY", quantity: 5, supplierId: supplierB.id }]);
        const x = one.items[0]!;
        const y = two.items[1]!;

        const res = await changeSupplierDuringApprove(() => approve(bodyOf([one.entry, two.entry])), s0, () => saveWithSupplier(x.item.id, supplierB.slug));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data.results).toMatchObject([{ result: "SKIPPED", cause: "SUPPLIER_CHANGED", draft_pos: [] }, { result: "APPROVED", cause: null }]);
        expect(await preferredSlugOf(x.item.id)).toBe(supplierB.slug);
        expect(await draftPosOf(supplierA.id)).toEqual([]);
        const poOfB = only(await draftPosOf(supplierB.id));
        expect(poOfB.items.map((line) => line.item_id)).toEqual([y.item.id]);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: x.workOrder.id }, select: { status: true } })).toEqual({ status: "DRAFT" });
    }, 60_000);

    test("AC55b: Given a single-unit approve meets the same real item save, and the new supplier is already in the locked set because item Y of the unit uses it, then it answers 409 RECOMMENDATION_SUPPLIER_CHANGED and stores nothing", async () => {
        // The new supplier is in the locked set on purpose. A new supplier outside the set is refused a second time by the write step
        // (`recommendation-approval.write.shared.ts:210`), so only this variant proves the re-read of the classification (M74-6).
        const s0 = await createSupplier("t74w0", "LOCAL");
        const old = await createSupplier("t74wold", "LOCAL");
        const next = await createSupplier("t74wnew", "LOCAL");
        const one = await waitingUnit(U1, [
            { suffix: "CX", quantity: 5, supplierId: old.id }, { suffix: "CZ", quantity: 5, supplierId: s0.id }, { suffix: "CY", quantity: 5, supplierId: next.id },
        ]);
        const x = one.items[0]!;
        const before = await writtenRows();

        const res = await changeSupplierDuringApprove(() => approve(bodyOf([one.entry])), s0, () => saveWithSupplier(x.item.id, next.slug));

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("RECOMMENDATION_SUPPLIER_CHANGED");
        expect(await writtenRows()).toEqual(before);
        expect(await preferredSlugOf(x.item.id)).toBe(next.slug);
        expect(await draftPosOf(old.id)).toEqual([]);
        expect(await draftPosOf(s0.id)).toEqual([]);
        expect(await draftPosOf(next.id)).toEqual([]);
        expect(await prisma.rMWorkOrder.count({ where: { id: { in: one.items.map((item) => item.workOrder.id) }, status: "APPROVED" } })).toBe(0);
    }, 60_000);
});
