import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import {
    backendPidOf,
    connectTestClient,
    isRowLockWait,
    outcome,
    sql,
    waitForLockWait,
    type LockWait,
} from "../sampling-standard/sampling-standard.fixture.js";
import { settle } from "./incoming.coverage.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    applyArchive,
    applyDefaultMove,
    cleanupPlanIncoming,
    countedLot,
    decisionRequestOf,
    decisionStateOf,
    pcsItem,
    planKeysOf,
    publishNamedVersion,
    publishPlanVersion,
    renameItemUnit,
    seedPlanIncoming,
    versionTwoRanges,
    wireOf,
    type SeededPlanIncoming,
} from "./incoming.sampling-plan.fixture.js";

// T15.11 and T15.12 (plan 2026-12-04-qc-sampling-standard, N3): held-lock races of the decision write. A test connection
// holds a row lock; each test waits until pg_locks shows the ungranted lock of the decision (pg_blocking_pids names the
// holder), then acts. No test sleeps for a fixed time (L381). Every hook removes the rows of the file (L494).

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
});
afterEach(async () => {
    await cleanupPlanIncoming();
});

type Statement = ReturnType<typeof sql>;

/** A test connection that holds the row lock of `lock` in an open transaction. `end` always closes it and drops the lock. */
const holdRowLock = async (lock: Statement) => {
    const holder = await connectTestClient();
    const pid = await backendPidOf(holder);
    await holder.query(sql`BEGIN`);
    await holder.query(lock);
    return {
        pid,
        release: async (): Promise<void> => {
            await holder.query(sql`COMMIT`);
        },
        end: (): Promise<void> => holder.end(),
    };
};

/** One change of the plan source while the decision waits for the lot, without a new lot or Incoming version (T15.11). */
type SourceChange = [label: string, change: (seeded: SeededPlanIncoming) => Promise<unknown>];
const SOURCE_CHANGES: SourceChange[] = [
    ["case one: another session makes version 2 active", () => publishPlanVersion(observer, 2, { ranges: versionTwoRanges(), as_default: true })],
    ["case two: the unit name of the item changes from PCS to ROLL (units by id, BR16), with an empty uom_snapshot", (seeded) => renameItemUnit(seeded.item_ids[0]!, "ROLL")],
];

describe("T15.11 plan check after the lot locks (N3)", () => {
    test.each(SOURCE_CHANGES)("T15.11 %s while the decision waits for the lot row: 409 SAMPLING_PLAN_CHANGED; no decision, posting, follow-up, or plan; the versions stay", async (_label, change) => {
        await publishPlanVersion(observer, 1);
        // A COUNT Incoming and a REJECT: a decision that passed would also open a follow-up of the PO (BR6).
        const seeded = await seedPlanIncoming([pcsItem(countedLot("10000"))], { coverage_rule: "COUNT", hold_balance: true });
        const [key] = await planKeysOf(seeded);
        const request = await decisionRequestOf(seeded, [{ lot: 0, good: 9_000, reject: 1_000, sampling_plan_key: key! }]);
        const before = await decisionStateOf(seeded);
        const holder = await holdRowLock(sql`SELECT "id" FROM "qc_lots" WHERE "id" = ${seeded.lot_ids[0]}::uuid FOR UPDATE`);
        try {
            const decision = settle(incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR));
            await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holder.pid), "the decision waits for the lot row");
            // The decision holds the PO and the Incoming row locks while it waits for the lot (lock order, plan N5).
            expect(await outcome(observer, sql`SELECT "id" FROM "purchase_orders" WHERE "id" = ${seeded.po_id} FOR UPDATE NOWAIT`)).toMatchObject({ code: "55P03" });
            expect(await outcome(observer, sql`SELECT "id" FROM "qc_incomings" WHERE "id" = ${seeded.id}::uuid FOR UPDATE NOWAIT`)).toMatchObject({ code: "55P03" });
            await change(seeded);
            await holder.release();

            const settled = await decision;

            expect(settled.ok ? "the decision was stored" : settled.error).toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });
            expect(await decisionStateOf(seeded)).toEqual(before);
        } finally {
            await holder.end();
        }
    });
});

describe("T15.12 two equal sends (N3)", () => {
    test("T15.12 behind a held Incoming lock send one waits for the Incoming row and send two for the PO row of send one; send one answers the first result and send two the same stored result as a replay; one posting group, decision, posting set, and plan row", async () => {
        await publishPlanVersion(observer, 1);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("10000"))], { hold_balance: true });
        const [key] = await planKeysOf(seeded);
        // A REJECT part, so the decision posts stock: GOOD out and REJECT in at Q, in the one group of the decision (BR14, BR32).
        const request = await decisionRequestOf(seeded, [{ lot: 0, good: 9_000, reject: 1_000, sampling_plan_key: key! }]);
        // The GOOD balance of the fixture has its own movement; only the movements after this point belong to the sends.
        const movementsWhere = { item_id: { in: seeded.item_ids } };
        const earlier = (await prisma.itemStockMovement.findMany({ where: movementsWhere, select: { id: true } })).map(({ id }) => id);
        const holder = await holdRowLock(sql`SELECT "id" FROM "qc_incomings" WHERE "id" = ${seeded.id}::uuid FOR UPDATE`);
        try {
            const first = settle(incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR));
            const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holder.pid), "send one waits for the Incoming row");
            const second = settle(incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR));
            await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(firstWait.pid), "send two waits for the PO row that send one holds");
            await holder.release();

            const one = await first;
            const two = await second;

            if (!one.ok) throw one.error;
            if (!two.ok) throw two.error;
            expect([one.value.replayed, two.value.replayed]).toEqual([false, true]);
            expect(wireOf(two.value.incoming)).toEqual(wireOf(one.value.incoming));
            const movements = await prisma.itemStockMovement.findMany({ where: { ...movementsWhere, id: { notIn: earlier } }, select: { posting_group_id: true } });
            const decisions = await prisma.qCDecision.findMany({ where: { incoming_id: seeded.id }, select: { posting_group_id: true } });
            // One posting set: GOOD out and REJECT in at Q, in the one posting group of the one decision.
            expect(movements).toHaveLength(2);
            expect(decisions).toHaveLength(1);
            expect([...new Set(movements.map((movement) => movement.posting_group_id))]).toEqual([decisions[0]!.posting_group_id]);
            expect(await prisma.qCDecisionSamplingPlan.count()).toBe(1);
        } finally {
            await holder.end();
        }
    });
});

// ─── T13 (plan 2026-12-09-qc-sampling-standard-simplify): the standard table lock of the decision ────────────
// flow.md → Locks steps 4 and 5 (D14, AB12): after its lot locks the decision takes the table lock of
// qc_sampling_standards in SHARE mode, then reads the default and each chosen version in new statements. A test
// connection holds SHARE ROW EXCLUSIVE, the table lock of every standard write, with that write not yet committed.

const UMUM = { name: "Umum AQL 4,0", aql: 4 } as const;
const KRITIS = { name: "Kritis AQL 1,0", aql: 1 } as const;

/** A test connection in an open transaction with the table lock of a standard write and that write done. `end` always closes it. */
const holdStandardWrite = async (write: (client: Client) => Promise<void>) => {
    const holder = await connectTestClient();
    const pid = await backendPidOf(holder);
    await holder.query(sql`BEGIN`);
    await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);
    await write(holder);
    return {
        pid,
        release: async (): Promise<void> => {
            await holder.query(sql`COMMIT`);
        },
        end: (): Promise<void> => holder.end(),
    };
};

/** The wait of a session on the table lock of qc_sampling_standards that `pid` holds. */
const isStandardTableWait = (pid: number) => (wait: LockWait): boolean =>
    wait.locktype === "relation" && wait.relation === "qc_sampling_standards" && wait.blockers.includes(pid);

describe("T13 standard table lock of the decision (flow.md → Locks steps 4 and 5)", () => {
    test("T13 AB12: a decision without sampling_plan_key waits, holding its lot lock, for the table lock of a default move; it then stores the plan of the default that committed", async () => {
        await publishNamedVersion(observer, 1, UMUM);
        const kritis = await publishNamedVersion(observer, 2, KRITIS);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { hold_balance: true });
        const request = await decisionRequestOf(seeded, [{ lot: 0, good: 1_000 }]);
        const holder = await holdStandardWrite((client) => applyDefaultMove(client, kritis));
        const decision = settle(incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR));
        try {
            await waitForLockWait(observer, isStandardTableWait(holder.pid), "the decision waits for the standard table lock");
            // Step 4: the table lock comes after the lot locks, so the decision holds the lot row while it waits.
            expect(await outcome(observer, sql`SELECT "id" FROM "qc_lots" WHERE "id" = ${seeded.lot_ids[0]}::uuid FOR UPDATE NOWAIT`)).toMatchObject({ code: "55P03" });
            await holder.release();

            const settled = await decision;

            if (!settled.ok) throw settled.error;
            // Step 5: the default read after the lock sees the move: the plan of "Kritis AQL 1,0" (501–1.200 × II: 80 / 2).
            expect(await prisma.qCDecisionSamplingPlan.findMany({
                where: { decision: { incoming_id: seeded.id } },
                select: { standard_id: true, sample_size: true, ac: true, was_default: true, chosen_reason: true },
            })).toEqual([{ standard_id: kritis.id, sample_size: 80, ac: 2, was_default: true, chosen_reason: null }]);
        } finally {
            await holder.end();
            await decision;
        }
    });

    test("T13 AC18: an archive of the chosen version holds the table lock; the decision waits for it, then answers 409 SAMPLING_PLAN_CHANGED; no decision, posting, follow-up, or plan", async () => {
        await publishNamedVersion(observer, 1, UMUM);
        const kritis = await publishNamedVersion(observer, 2, KRITIS);
        // A COUNT Incoming and a REJECT: a decision that passed would also open a follow-up of the PO (BR6).
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        const plans = await incomingService.samplingPlans(seeded.slug, { standard: kritis.slug }, SYSTEM_ACTOR);
        const request = await decisionRequestOf(seeded, [{
            lot: 0, good: 900, reject: 100, sampling_standard_slug: kritis.slug, sampling_reason: "Botol kaca, supplier baru",
            sampling_plan_key: plans.lots[0]!.sampling_plan.plan_key,
        }]);
        const before = await decisionStateOf(seeded);
        const holder = await holdStandardWrite((client) => applyArchive(client, kritis));
        const decision = settle(incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR));
        try {
            await waitForLockWait(observer, isStandardTableWait(holder.pid), "the decision waits for the standard table lock");
            await holder.release();

            const settled = await decision;

            expect(settled.ok ? "the decision was stored" : settled.error).toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });
            expect(await decisionStateOf(seeded)).toEqual(before);
        } finally {
            await holder.end();
            await decision;
        }
    });
});
