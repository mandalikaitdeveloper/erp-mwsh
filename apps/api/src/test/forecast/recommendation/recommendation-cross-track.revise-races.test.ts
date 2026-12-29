import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { logger } from "../../../lib/logger.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { waitUntil } from "../../fixtures/race.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { holdRows, refOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { openQtyOfPoLine } from "../sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { createSigner } from "../sign-off/sign-off.fixtures.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { stageNow } from "./recommendation.action.fixtures.js";
import { withSupplierShareHeld } from "./recommendation.po-lock-probe.js";
import { approvedUnit, approvedUnitOnLine, postRevise, reviseBody } from "./recommendation.revise.fixtures.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// T75 (integration, BE): the revise races of N17 on the merged branch, through the real endpoints and services (plan T75, SD5). Every race is
// deterministic: a held lock decides the order, and `pg_locks` shows each wait before the test lets it go. No sleep decides an order (L036, L042,
// L153). The unit lock is the first lock of the revise (flow.md → Lock order, row Revise), so each race holds it from a second connection.
//   M75-1  PO cancel, case A (the revise reads the open quantity after its supplier and PO locks)
//   M75-2  PO cancel, case B (the cancel takes the supplier row first and holds no PO row while it waits)
//   M75-3  revise against a draft delete (T38)          M75-5  AB3, the approve after the revise (stage check before the id check)
//   M75-4  revise against a draft replace (T40)
// The PO lines of the two cancel cases have the line unit of the item (ratio 1/1); the snapshot name of the unit is `ROLL`. Every unit sits in 2093,
// far from the periods of the other files.
const REVISE_URL_KEY = "recommendation:revise:";
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2093;
const ACTOR = "t75.races@wosg.test";
const LOCK_NAMESPACE = "recommendation_unit";
const groupUnit = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });

let reviseToken: string;
let approveToken: string;
let deleteToken: string;
let writeToken: string;
let superToken: string;

async function cleanup() {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: "t32.fixture@wosg.test" } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupDeleteFlow();
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(async () => {
    await cleanup();
    const manager = await createSigner("t75-manager");
    const purchaser = await createSigner("t75-purchaser");
    reviseToken = await tokenFor(manager, ["forecast:rm:submit"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
    writeToken = await tokenFor(purchaser, ["purchase:po:local:write"]);
});
afterAll(cleanup);
useApprovalRelease();

// Every held connection is released after its test, also when an assertion fails before the test releases it (the next test must not wait).
type Held = { release: () => void; done: Promise<unknown>; pid: number };
const holders: Held[] = [];
const track = <T extends Held>(holder: T): T => { holders.push(holder); return holder; };
afterEach(async () => {
    mock.restore();
    for (const holder of holders.splice(0)) { holder.release(); await holder.done.catch(() => undefined); }
});

type ErrorBody = { code?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const revise = async (unit: SignOffUnit, approverId: string): Promise<Response> => postRevise(reviseBody(unit, approverId), reviseToken);
const approve = async (entries: RecommendationApproveEntryDTO[]): Promise<Response> => postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), units: entries }, approveToken);
const approverOf = async (unit: SignOffUnit) => prisma.recommendationSignOff.findFirstOrThrow({
    where: { scope: unit.scope, month: unit.month, year: unit.year, role: "APPROVER", ended_at: null }, select: { id: true },
});

/** Every row that a revise can write, as counts: a refused revise leaves them as they were (BR16). */
const reviseRows = async () => ({
    endedSignOffs: await prisma.recommendationSignOff.count({ where: { year: YEAR, ended_at: { not: null } } }),
    activeSignOffs: await prisma.recommendationSignOff.count({ where: { year: YEAR, ended_at: null } }),
    draftWorkOrders: await prisma.rMWorkOrder.count({ where: { year: YEAR, status: "DRAFT", item: { sku: { startsWith: "WOSG-" } } } }),
    resetRows: await prisma.rMWorkOrderChange.count({ where: { year: YEAR, type: "RESET" } }),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: REVISE_URL_KEY } } }),
});

// ---------------------------------------------------------------------------------------------------------------------
// pg_locks: who waits for what (the form of the T74 file)
// ---------------------------------------------------------------------------------------------------------------------

type Waiter = { pid: number; kind: "UNIT" | "DOMAIN" | "ROW"; unitKey: string | null; blockedBy: number[] };
type WaiterRow = { pid: number; locktype: string; classid: bigint; objid: bigint; objsubid: number; blocked_by: number[] };

/**
 * The backends of this database that wait for a lock, read from `pg_locks`. An advisory lock with two keys is a unit lock (`lockUnits`: the
 * hash of the namespace and the hash of the unit key); an advisory lock with one key is a domain lock; any other wait is a row wait
 * (`blockedBy` names the backends that hold what it needs).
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
        if (row.locktype === "advisory" && row.objsubid === 1) return { pid: row.pid, kind: "DOMAIN", unitKey: `domain:${Number(row.classid) * 2 ** 32 + Number(row.objid)}`, blockedBy };
        return { pid: row.pid, kind: "ROW", unitKey: null, blockedBy };
    });
}

/** Waits until exactly `count` backends wait, and returns them. */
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

/** A connection that keeps the unit lock until `release()`. It resolves after the lock is taken. */
const holdUnit = async (unit: SignOffUnit): Promise<Held> => track(await holdRows((tx) => lockUnits(tx, [unit], "EXCLUSIVE"), async () => undefined));

/** A connection that keeps the PO row `FOR UPDATE` until `release()`. */
const holdPurchaseOrderRow = async (poId: string): Promise<Held> =>
    track(await holdRows((tx) => tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${poId} FOR UPDATE`, async () => undefined));

/** The deadlock check of a 40P01 RED (N18, PU3): the endpoint answers 500 for it, and the handler logs "Unhandled Exception". */
const watchDeadlocks = () => {
    const spy = spyOn(logger, "error");
    return () => spy.mock.calls.filter((call) => JSON.stringify(call).includes("deadlock detected")).length;
};

// =====================================================================================================================
// M75-3 and M75-4: the revise against a draft delete (T38) and against a draft replace (T40)
// =====================================================================================================================

type DraftRace = Awaited<ReturnType<typeof raceOnDraft>>;

/**
 * An APPROVED unit that holds a Draft PO (a real approve made it), a held unit lock, the revise that waits on it, then the writer of the draft that
 * starts and waits behind it (PS1). Both waits are seen in `pg_locks` before the release. Returns the answers of both after the release.
 */
async function raceOnDraft(writer: (draft: Awaited<ReturnType<typeof makeRecommendationDraft>>) => Promise<Response>) {
    const unit = discontinueUnit(1, YEAR);
    const draft = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
    const approver = await approverOf(unit);
    const draftAllocated = (await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item: { po_id: draft.po.id } }, select: { allocated_qty: true } })).allocated_qty.toNumber();
    const before = await reviseRows();
    const deadlocks = watchDeadlocks();
    const holder = await holdUnit(unit);

    const revising = revise(unit, approver.id);
    const afterRevise = await waitForWaiters(1, [unit]);
    const writing = writer(draft);
    const afterWriter = await waitForWaiters(2, [unit]);
    // Both wait on the unit lock of the held connection; the revise came first.
    expect(shapeOf(afterRevise)).toEqual([`UNIT:${unitKeyOf(unit)}`]);
    expect(shapeOf(afterWriter)).toEqual([`UNIT:${unitKeyOf(unit)}`, `UNIT:${unitKeyOf(unit)}`]);
    expect(afterWriter.every((waiter) => waiter.blockedBy.includes(holder.pid))).toBe(true);
    holder.release();
    const reviseRes = await revising;
    const writerRes = await writing;
    return { unit, draft, draftAllocated, approverId: approver.id, before, deadlocks, reviseRes, writerRes };
}

/**
 * What the revise must leave (BR12): the open Draft no longer blocks. The revise ran first under the unit lock, so it read the draft
 * and counted its WO as draft-adjust; the unit is in revision and no deadlock happened.
 */
async function expectRevisedWithOpenDraft(race: DraftRace) {
    expect(race.deadlocks()).toBe(0);
    expect(race.reviseRes.status).toBe(200);
    expect(await dataOf(race.reviseRes)).toMatchObject({ stage: "REVISION_REQUIRED", linked_work_order_count: 0, draft_adjust_work_order_count: 1 });
    expect(await reviseRows()).not.toEqual(race.before);
    expect(await stageNow(race.unit)).toBe("REVISION_REQUIRED");
}

describe("the revise against a draft delete and a draft replace (M75-3, M75-4; BR15, D14)", () => {
    test("M75-3: Given a held connection keeps the unit lock, the revise waits on it, then the draft delete starts and waits, then after the release the revise succeeds and counts the open draft (BR12), and the delete commits; no 40P01", async () => {
        const race = await raceOnDraft((draft) => deleteDraftRequest(draft.po.slug, { expected_version: draft.po.version, reason: "Salah supplier" }, deleteToken));

        await expectRevisedWithOpenDraft(race);
        expect(race.writerRes.status).toBe(200);
        expect(await dataOf(race.writerRes)).toEqual({ deleted_slug: race.draft.po.slug, matched_version: race.draft.po.version });
        expect(await prisma.purchaseOrder.count({ where: { id: race.draft.po.id } })).toBe(0);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: race.draft.po.id } } })).toBe(0);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_DELETED", year: YEAR } })).toBe(1);
    }, 90_000);

    /** The replace of the draft as the screen sends it: the stored lines, with `raise` added to the allocated quantity of each allocation. */
    const replaceWriter = (raise: number) => async (draft: Awaited<ReturnType<typeof makeRecommendationDraft>>): Promise<Response> => {
        const po = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { id: draft.po.id },
            include: { supplier: { select: { slug: true } }, items: { include: { allocations: true }, orderBy: { created_at: "asc" } } },
        });
        const body = {
            supplier_slug: po.supplier.slug, po_date: po.po_date.toISOString().slice(0, 10), expected_version: po.version,
            items: po.items.map((line) => ({
                item_id: line.item_id as string, unit_id: line.unit_id as number, ordered_qty: line.ordered_qty.toNumber() + raise, manual_qty: line.manual_qty.toNumber(),
                ...(line.manual_reason === null ? {} : { manual_reason: line.manual_reason }), unit_price: line.unit_price.toNumber(),
                allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty.toNumber() + raise })),
            })),
        };
        return app.request(`/api/app/purchase/po/${draft.po.slug}`, {
            method: "PUT", headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` }, body: JSON.stringify(body),
        });
    };

    test("M75-4: Given a held connection keeps the unit lock, the revise waits on it, then the unchanged draft replace starts and waits, then after the release the revise succeeds and counts the open draft (BR12), and the replace answers 200, bumps the version once, keeps the draft and its allocation with the sign-off row; no 40P01", async () => {
        const race = await raceOnDraft(replaceWriter(0));

        await expectRevisedWithOpenDraft(race);
        // BR15, AC21 (T44): the replace sends the same lines and the same allocation, so the kept allocation of the WO in revision passes the allocation gate.
        expect(race.writerRes.status).toBe(200);
        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: race.draft.po.id }, select: { version: true, status: true } });
        expect(after.status).toBe("DRAFT");
        expect(after.version).toBe(race.draft.po.version + 1);
        const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: race.draft.po.id } }, select: { recommendation_sign_off_id: true } });
        expect(allocations).toHaveLength(1);
        // The allocation keeps the APPROVER row that the revise ended (the approve of the revision moves it, BR16).
        expect(allocations[0]!.recommendation_sign_off_id).toBe(race.approverId);
    }, 90_000);

    test("M75-4b: the same race with a replace that raises the allocation of the reset WO is refused and changes nothing; no 40P01", async () => {
        const race = await raceOnDraft(replaceWriter(1));

        await expectRevisedWithOpenDraft(race);
        // The allocation gate refuses a changed allocation of a WO that is not approved.
        expect(race.writerRes.status).toBe(409);
        expect(await errorOf(race.writerRes)).toMatchObject({ code: "RECOMMENDATION_FLOW_UNIT" });
        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: race.draft.po.id }, select: { version: true, status: true } });
        expect(after.status).toBe("DRAFT");
        expect(after.version).toBe(race.draft.po.version);
        const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: race.draft.po.id } }, select: { allocated_qty: true, recommendation_sign_off_id: true } });
        expect(allocations.map((row) => row.allocated_qty.toNumber())).toEqual([race.draftAllocated]);
        expect(allocations.map((row) => row.recommendation_sign_off_id)).toEqual([race.approverId]);
    }, 90_000);
});

// =====================================================================================================================
// M75-1 and M75-2: the revise against the PO cancel through the production lockPurchaseOrder (T32; PM1, flow.md:392-398)
// =====================================================================================================================

// T14 (BR23): the cancel endpoint stores a request; the race runs the effect through the core of the approve (N6 lock order).
const cancelRequest = async (poSlug: string, body: Parameters<typeof cancelRemainderResponseForTest>[1]): Promise<Response> => cancelRemainderResponseForTest(poSlug, body);

describe("the revise against the PO cancel (M75-1, M75-2; PM1)", () => {
    test("M75-1, case A: Given an APPROVED unit whose WO is allocated on line L1 of an ORDERED PO (10 ROLL, none received), a held connection keeps the PO row, the cancel of 4 ROLL on L1 takes the supplier row and waits on the PO row, then the revise waits behind the cancel, after the release the cancel commits (open_qty 6) and the revise reads after it: 200, one linked WO (open_qty 6, not 10)", async () => {
        const po = await seedItemOrderedPo([10]);
        const line = po.po_item_ids[0]!;
        await prisma.purchaseOrderItem.update({ where: { id: line }, data: { manual_qty: 0, rm_uom_snapshot: "ROLL" } });
        const unit = groupUnit(1);
        const { approver, wo } = await approvedUnitOnLine(unit, line, 10, "T32L", { sameItem: true });
        expect(await openQtyOfPoLine(line)).toBe(10);
        const before = await reviseRows();
        const deadlocks = watchDeadlocks();
        const holder = await holdPurchaseOrderRow(po.po_id);

        const cancelling = cancelRequest(po.po_slug, {
            expected_version: po.version, reason: "Supplier kurang stok",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 4, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: wo.order.id, cancel_qty: 4 }] }],
        });
        const afterCancel = await waitForWaiters(1, [unit]);
        const revising = revise(unit, approver.id);
        const afterRevise = await waitForWaiters(2, [unit]);

        // The cancel holds the unit lock (N6 step 2, T14: the cancel core takes the PU3 lock order) and waits on the PO row of the held connection.
        // The revise waits on the unit lock behind the cancel: it has read no open quantity yet, so the read comes after both locks.
        const cancelWaiter = afterCancel[0]!;
        expect(cancelWaiter.kind).toBe("ROW");
        expect(cancelWaiter.blockedBy).toEqual([holder.pid]);
        const reviseWaiter = afterRevise.find((waiter) => waiter.pid !== cancelWaiter.pid)!;
        expect(reviseWaiter.kind).toBe("UNIT");
        expect(reviseWaiter.blockedBy).toContain(cancelWaiter.pid);
        expect(reviseWaiter.blockedBy).not.toContain(holder.pid);
        holder.release();
        const cancelRes = await cancelling;
        const reviseRes = await revising;

        expect(deadlocks()).toBe(0);
        expect(cancelRes.status).toBe(200);
        expect(await openQtyOfPoLine(line)).toBe(6);
        // BR12: the line keeps open quantity 6 on an ORDERED PO; the revise no longer refuses, it counts the WO as linked (BR13).
        expect(reviseRes.status).toBe(200);
        expect(await dataOf(reviseRes)).toMatchObject({ stage: "REVISION_REQUIRED", linked_work_order_count: 1, draft_adjust_work_order_count: 0 });
        expect(await reviseRows()).not.toEqual(before);
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect((await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: line }, select: { cancelled_qty: true } })).cancelled_qty.toNumber()).toBe(4);
    }, 90_000);

    test("M75-2, case B: Given L1 holds the allocation of the unit and is fully received and L2 is a manual line of 5 ROLL, a held connection keeps the supplier row FOR SHARE, the cancel of 5 ROLL on L2 waits on it and holds no PO row (a third connection locks the PO row FOR UPDATE NOWAIT), then the revise starts, and after the release both commit, the revise succeeds and the cancel stores 5 ROLL on L2; no 40P01", async () => {
        const po = await seedItemOrderedPo([10, 5]);
        const [l1, l2] = po.po_item_ids as [string, string];
        await prisma.purchaseOrderItem.updateMany({ where: { id: { in: [l1, l2] } }, data: { rm_uom_snapshot: "ROLL" } });
        await prisma.purchaseOrderItem.update({ where: { id: l1 }, data: { manual_qty: 0 } });
        const unit = groupUnit(2);
        // BE-R2-F5: `sameItem` moves L1 onto the item of the WO and throws on a mismatch. The identity is proven before the receipt exists.
        const { approver } = await approvedUnitOnLine(unit, l1, 10, "T32L", { sameItem: true });
        const receipt = await seedItemReceipt(po, { item_index: 0, qty: 10 });
        expect(await openQtyOfPoLine(l1)).toBe(0);
        expect(await openQtyOfPoLine(l2)).toBe(5);
        const supplierId = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } })).supplier_id;
        const deadlocks = watchDeadlocks();
        let reviseRun: Promise<Response> | undefined;
        let reviseSettled = false;
        let beforeRevise: Waiter[] = [];

        const run = await withSupplierShareHeld(
            { supplierId, poId: po.po_id },
            () => cancelRequest(po.po_slug, {
                expected_version: receipt.po_version, reason: "Supplier kurang stok",
                cancellations: [{ item_slug: po.po_item_slugs[1]!, cancel_qty: 5, manual_cancel_qty: 5, cancel_unit: "LINE", allocation_cancellations: [] }],
            }),
            async () => {
                // The cancel waits on the supplier row, as `pg_locks` shows (the holder keeps no other lock); the PO row probe ran after this wait.
                beforeRevise = await waiters([unit]);
                // The revise starts while the cancel waits. It ends before the release, or it waits: both are allowed, so the wait ends on either.
                reviseRun = revise(unit, approver.id);
                void reviseRun.then(() => { reviseSettled = true; }, () => { reviseSettled = true; });
                await waitUntil(async () => reviseSettled || (await waiters([unit])).length >= 2, "the revise to end or to wait");
            },
        );
        const reviseRes = await reviseRun!;

        // The cancel was the only waiter, on a row that the held connection blocks. The NOWAIT probe: it held no PO row, so a third connection took it.
        expect(beforeRevise.map((waiter) => [waiter.kind, waiter.blockedBy.length])).toEqual([["ROW", 1]]);
        expect(run.probe).toEqual({ ok: true });
        expect(deadlocks()).toBe(0);
        expect(run.settled.ok).toBe(true);
        expect((run.settled as { ok: true; value: Response }).value.status).toBe(200);
        expect(reviseRes.status).toBe(200);
        expect((await dataOf<{ stage: string }>(reviseRes)).stage).toBe("REVISION_REQUIRED");
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: l2 }, select: { cancelled_qty: true } })).cancelled_qty.toNumber()).toBe(5);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: l1 }, select: { cancelled_qty: true } })).cancelled_qty.toNumber()).toBe(0);
        expect(await openQtyOfPoLine(l1)).toBe(0);
        expect(await openQtyOfPoLine(l2)).toBe(0);
    }, 90_000);

    test("M75-1, case C (T1-R1-F3): Given a held connection keeps ONLY the PO row (no supplier row, no cancel), the revise waits on that PO row, and the held connection settles the line before it commits, then the revise reads the open quantity after the commit and succeeds (200); a revise that did not lock the PO row FOR SHARE would read open_qty 10 and answer 409", async () => {
        const po = await seedItemOrderedPo([10]);
        const line = po.po_item_ids[0]!;
        await prisma.purchaseOrderItem.update({ where: { id: line }, data: { manual_qty: 0 } });
        const unit = groupUnit(4);
        const { approver } = await approvedUnitOnLine(unit, line, 10, "T32L", { sameItem: true });
        expect(await openQtyOfPoLine(line)).toBe(10);
        const deadlocks = watchDeadlocks();
        // The change of the held connection: it settles the whole line as cancelled, in its own transaction, before the PO row is released.
        const holder = track(await holdRows(
            (tx) => tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${po.po_id} FOR UPDATE`,
            (tx) => tx.purchaseOrderItem.update({ where: { id: line }, data: { cancelled_qty: 10 } }),
        ));

        const revising = revise(unit, approver.id);
        const afterRevise = await waitForWaiters(1, [unit]);

        // The revise holds the unit lock, passed the supplier row (nobody holds it), and waits on the PO row of the held connection alone.
        expect(afterRevise[0]!.kind).toBe("ROW");
        expect(afterRevise[0]!.blockedBy).toEqual([holder.pid]);
        expect(await openQtyOfPoLine(line)).toBe(10);
        holder.release();
        const reviseRes = await revising;

        expect(deadlocks()).toBe(0);
        expect(reviseRes.status).toBe(200);
        expect((await dataOf<{ stage: string }>(reviseRes)).stage).toBe("REVISION_REQUIRED");
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect(await openQtyOfPoLine(line)).toBe(0);
    }, 90_000);
});

// =====================================================================================================================
// M75-5: AB3, the approve after the revise
// =====================================================================================================================

describe("the approve of the same unit after the revise (AB3, M75-5)", () => {
    test("M75-5 / AB3: Given a held connection keeps the unit lock, the revise waits on it, then the approve of the same unit waits behind it, then after the release the revise commits first and the approve answers 409 RECOMMENDATION_WRONG_STAGE with current_stage REVISION_REQUIRED, not SIGN_OFF_STALE, and stores no APPROVER row", async () => {
        const unit = groupUnit(3);
        const { maker, approver } = await approvedUnit(unit, { lines: [{ wo: 0, quantity: 30, settled: true }] });
        // The entry that a stale screen sends: the MAKER row and the fingerprint of the APPROVED unit (the approve is replayed by another manager).
        const entry: RecommendationApproveEntryDTO = {
            mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: maker.id,
        };
        const approversBefore = await prisma.recommendationSignOff.count({ where: { role: "APPROVER", year: YEAR } });
        const holder = await holdUnit(unit);

        const revising = revise(unit, approver.id);
        const afterRevise = await waitForWaiters(1, [unit]);
        const approving = approve([entry]);
        const afterApprove = await waitForWaiters(2, [unit]);

        expect(shapeOf(afterRevise)).toEqual([`UNIT:${unitKeyOf(unit)}`]);
        expect(shapeOf(afterApprove)).toEqual([`UNIT:${unitKeyOf(unit)}`, `UNIT:${unitKeyOf(unit)}`]);
        expect(afterApprove.every((waiter) => waiter.blockedBy.includes(holder.pid))).toBe(true);
        holder.release();
        const reviseRes = await revising;
        const approveRes = await approving;

        expect(reviseRes.status).toBe(200);
        expect(approveRes.status).toBe(409);
        expect(await errorOf(approveRes)).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "REVISION_REQUIRED" } });
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        // The approve stored no new APPROVER row, and the revise ended the two rows that it owns.
        expect(await prisma.recommendationSignOff.count({ where: { role: "APPROVER", year: YEAR } })).toBe(approversBefore);
        expect(await prisma.recommendationSignOff.count({ where: { year: YEAR, ended_at: null } })).toBe(0);
    }, 90_000);
});
