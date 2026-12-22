import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { parseStoredIncoming } from "../../../modules/application/qc/incoming/internal/incoming-stored-result.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf } from "../../fixtures/statements.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { decide, finalRequestOf, finish, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    cleanupPlanIncoming,
    countedLot,
    pcsItem,
    publishNamedVersion,
    seedPlanIncoming,
    type SeededPlanIncoming,
} from "./incoming.sampling-plan.fixture.js";

// The history of the supplier batch in the Incoming detail (final-decision BR45, AC55; api.md → GET /qc/incoming/:slug;
// plan T11, N10): the 20 newest changes of each lot, shown oldest first, from one read. The timeline leaves out batch events.
// The internal batch number in the detail and at the batch gate (BR60, AC83, AC77; plan 2026-12-21 T11).

const observer = await connectTestClient();
afterAll(async () => { await observer.end(); });
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

const RECEIVER = staffActor([PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS], undefined, "gudang@test.local");
const BASE_TIME = Date.parse("2026-12-01T01:00:00.000Z");

const detailOf = (seeded: Pick<SeededPlanIncoming, "slug">) => incomingService.detail(seeded.slug, SYSTEM_ACTOR);
const lotsOf = async (seeded: Pick<SeededPlanIncoming, "slug" | "lot_slugs">) => {
    const lots = (await detailOf(seeded)).items?.flatMap((item) => item.lots) ?? [];
    return seeded.lot_slugs.map((slug) => {
        const lot = lots.find((candidate) => candidate.slug === slug);
        if (lot === undefined) throw new Error(`lotsOf: the detail of ${seeded.slug} shows no lot ${slug}`);
        return lot;
    });
};
const changeBatch = (seeded: Pick<SeededPlanIncoming, "slug" | "lot_slugs">, from: string | null, to: string, actor = SYSTEM_ACTOR) =>
    changeSupplierBatches(seeded.slug, { idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: seeded.lot_slugs[0]!, expected_supplier_batch: from, supplier_batch: to }] }, actor);
/** One open lot of 100 per entry, all without a supplier batch. */
const seedOpen = (lots: number) => seedPlanIncoming([pcsItem(...Array.from({ length: lots }, () => ({ ...countedLot("100"), supplier_batch: null })))]);
/** A UUID whose last group sorts by `order`, so a test fixes the id order of rows with the same time. */
const idOf = (lot: number, order: number) => `00000000-0000-4000-8000-${lot}${String(order).padStart(11, "0")}`;
type HistoryRow = {
    id?: string; lot_id: string; old_value: string | null; new_value: string; changed_at: Date; tag: string; old_internal?: boolean; new_internal?: boolean;
};
const insertHistory = (rows: readonly HistoryRow[]) => prisma.qCLotBatchChange.createMany({
    data: rows.map(({ tag, ...row }) => ({ ...row, slug: `qcbc-read-${tag}-${crypto.randomUUID()}`, changed_by: "gudang@test.local", changed_by_id: "gudang" })),
});
const toValues = (lot: { batch_changes?: Array<{ to: string }> | undefined }) => lot.batch_changes?.map((change) => change.to);

describe("the history of the batch in the detail (BR45)", () => {
    test("AC55: the detail gives - → B-2411 and B-2411 → B-2412 with the account and the time of each change", async () => {
        const seeded = await seedOpen(1);
        await changeBatch(seeded, null, "B-2411");
        await changeBatch(seeded, "B-2411", "B-2412", RECEIVER);

        const [lot] = await lotsOf(seeded);

        const stored = await prisma.qCLotBatchChange.findMany({ where: { lot_id: seeded.lot_ids[0]! } });
        expect(lot!.batch_changes!.map((change) => [change.from, change.to, change.changed_by])).toEqual([
            [null, "B-2411", SYSTEM_ACTOR.email],
            ["B-2411", "B-2412", "gudang@test.local"],
        ]);
        // Each shown change is its stored row: the same slug and the same time (BE1-14).
        const bySlug = (rows: ReadonlyArray<{ slug: string; changed_at: Date }>) =>
            rows.map((row) => [row.slug, row.changed_at.toISOString()]).sort(([a], [b]) => String(a).localeCompare(String(b)));
        expect(lot!.batch_changes!.every((change) => change.changed_at instanceof Date)).toBe(true);
        expect(bySlug(lot!.batch_changes!)).toEqual(bySlug(stored));
        expect(lot!.supplier_batch).toBe("B-2412");
    });

    test("two lots with 25 changes each give the newest 20 of each, oldest first; a tie of times follows the id, in both id orders", async () => {
        const seeded = await seedOpen(2);
        // Rows i and i + 1 (i even) share one time. Lot 0 has ids in the order of i, lot 1 in the opposite order.
        const historyOf = (lot: number, order: (i: number) => number): HistoryRow[] => Array.from({ length: 25 }, (_value, i) => ({
            id: idOf(lot, order(i)), lot_id: seeded.lot_ids[lot]!, old_value: i === 0 ? null : `V-${i - 1}`, new_value: `V-${i}`,
            changed_at: new Date(BASE_TIME + Math.floor(i / 2) * 1_000), tag: `${lot}-${i}`,
        }));
        await insertHistory([...historyOf(0, (i) => i), ...historyOf(1, (i) => 24 - i)]);

        const [first, second] = await lotsOf(seeded);

        expect(toValues(first!)).toEqual(Array.from({ length: 20 }, (_value, index) => `V-${index + 5}`));
        expect(toValues(second!)).toEqual([4, 7, 6, 9, 8, 11, 10, 13, 12, 15, 14, 17, 16, 19, 18, 21, 20, 23, 22, 24].map((i) => `V-${i}`));
        expect(await prisma.qCLotBatchChange.count({ where: { lot_id: { in: seeded.lot_ids } } })).toBe(50);
    });

    test("a lot without a change gives an empty history", async () => {
        const seeded = await seedOpen(1);

        const [lot] = await lotsOf(seeded);

        expect(lot!.batch_changes).toEqual([]);
    });
});

describe("the timeline and the stored answers (S22)", () => {
    test("the timeline keeps events without a source type and of other sources, and drops the batch events", async () => {
        const seeded = await seedOpen(1);
        const before = await prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id } });
        const tag = crypto.randomUUID().slice(0, 8);
        const actor = { actor_id: "gudang", actor_email: "gudang@test.local" };
        await prisma.qCAuditEvent.createMany({
            data: [
                { slug: `qca-read-${tag}-none`, event_type: "INCOMING_UPDATED", incoming_id: seeded.id, source_type: null, ...actor },
                { slug: `qca-read-${tag}-receipt`, event_type: "INCOMING_RECEIVED", incoming_id: seeded.id, source_type: "PURCHASE_RECEIPT", ...actor },
            ],
        });
        await changeBatch(seeded, null, "B-2411");

        const view = await detailOf(seeded);

        expect(before).toBe(0);
        expect(await prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id, source_type: "QC_SUPPLIER_BATCH" } })).toBe(1);
        expect(view.timeline!.map((event) => event.slug).sort()).toEqual([`qca-read-${tag}-none`, `qca-read-${tag}-receipt`]);
    });

    test("an answer stored before batch_changes still parses, as a stored answer and as a response", async () => {
        const seeded = await seedOpen(1);
        await changeBatch(seeded, null, "B-2411");
        const current = JSON.parse(JSON.stringify(await detailOf(seeded))) as { items: Array<{ lots: Array<Record<string, unknown>> }> };
        for (const lot of current.items.flatMap((item) => item.lots)) delete lot.batch_changes;

        const parsed = parseStoredIncoming(current);

        expect(parsed.items![0]!.lots[0]!.batch_changes).toBeUndefined();
        expect(parsed.items![0]!.lots[0]!.supplier_batch).toBe("B-2411");
        expect(ResponseQCIncomingSchema.safeParse(current).success).toBe(true);
    });
});

describe("query count (D09, N10)", () => {
    const textOf = (statement: unknown): string =>
        typeof statement === "string" ? statement : typeof statement === "object" && statement !== null && "text" in statement ? String(statement.text) : "";

    test("one statement reads the history of every lot, and 30 lots take as many statements as one", async () => {
        const one = await seedOpen(1);
        const thirty = await seedOpen(30);
        await insertHistory([...one.lot_ids, ...thirty.lot_ids].flatMap((lotId, index) => [
            { lot_id: lotId, old_value: null, new_value: "H-1", changed_at: new Date(BASE_TIME), tag: `${index}-1` },
            { lot_id: lotId, old_value: "H-1", new_value: "H-2", changed_at: new Date(BASE_TIME + 1_000), tag: `${index}-2` },
        ]));

        // Identity and order first: each lot gets its own two rows, oldest first.
        expect((await lotsOf(thirty)).map(toValues)).toEqual(Array.from({ length: 30 }, () => ["H-1", "H-2"]));
        expect((await lotsOf(one)).map(toValues)).toEqual([["H-1", "H-2"]]);

        expect(await statementsOf(() => detailOf(thirty))).toBe(await statementsOf(() => detailOf(one)));
        const query = spyOn(Client.prototype, "query");
        query.mockClear();
        try {
            await detailOf(thirty);
            expect(query.mock.calls.filter(([statement]) => textOf(statement).includes("qc_lot_batch_changes"))).toHaveLength(1);
        } finally {
            query.mockRestore();
        }
    });

    test("S22, BE-SEC-01: the one history statement is bounded per lot in SQL; two lots with 25 changes each show the newest 20", async () => {
        const seeded = await seedOpen(2);
        await insertHistory(seeded.lot_ids.flatMap((lotId, lot) => Array.from({ length: 25 }, (_value, i) => ({
            lot_id: lotId, old_value: i === 0 ? null : `L${lot}-${i - 1}`, new_value: `L${lot}-${i}`, changed_at: new Date(BASE_TIME + i * 1_000), tag: `limit-${lot}-${i}`,
        }))));
        const query = spyOn(Client.prototype, "query");
        query.mockClear();
        try {
            const [first, second] = await lotsOf(seeded);

            const history = query.mock.calls.flatMap(([statement], index) => textOf(statement).includes("qc_lot_batch_changes") ? [index] : []);
            expect(history).toHaveLength(1);
            // A nested Prisma `take` sends `... OFFSET $n` without a LIMIT and pages every row in memory.
            expect(textOf(query.mock.calls[history[0]!]![0])).toMatch(/\bLIMIT\b/);
            expect(toValues(first!)).toEqual(Array.from({ length: 20 }, (_value, i) => `L0-${i + 5}`));
            expect(toValues(second!)).toEqual(Array.from({ length: 20 }, (_value, i) => `L1-${i + 5}`));
        } finally {
            query.mockRestore();
        }
    });
});

describe("one snapshot (BR45, D03, BE1-11)", () => {
    test("a batch change that commits while the detail reads shows wholly or not at all: the batch and its history agree", async () => {
        const seeded = await seedOpen(1);
        await changeBatch(seeded, null, "B-2411");
        const [lotId] = seeded.lot_ids;
        if (lotId === undefined) throw new Error("one snapshot: seedOpen gave no lot");
        // A second connection writes what a change writes, the batch and its history row, and holds the history table. The
        // detail reads the lot first, then waits at the history read until the change commits.
        const change = await holdLock(async (tx) => {
            await tx.$executeRaw`LOCK TABLE qc_lot_batch_changes IN ACCESS EXCLUSIVE MODE`;
            await tx.qCLot.update({ where: { id: lotId }, data: { supplier_batch: "B-2412" } });
            await tx.qCLotBatchChange.create({
                data: { slug: `qcbc-read-snapshot-${crypto.randomUUID()}`, lot_id: lotId, old_value: "B-2411", new_value: "B-2412", changed_by: "gudang@test.local", changed_by_id: "gudang" },
            });
        });
        const reading = lotsOf(seeded);
        await waitForLockWaiters(1);
        await change.release();

        const [lot] = await reading;
        if (lot === undefined) throw new Error("one snapshot: the detail shows no lot");

        type Shown = [string | null | undefined, Array<Array<string | null>> | undefined];
        const shown: Shown = [lot.supplier_batch, lot.batch_changes?.map((row) => [row.from, row.to])];
        const before: Shown = ["B-2411", [[null, "B-2411"]]];
        const after: Shown = ["B-2412", [[null, "B-2411"], ["B-2411", "B-2412"]]];
        expect([before, after]).toContainEqual(shown);
    });
});

describe("the internal batch number in the detail and at the batch gate (BR60, plan 2026-12-21 T11)", () => {
    const NUMBER = "SJ-2612-IMP-001";
    /**
     * What the receive of AC78 stores (flow.md → Internal batch number, step 3): the Incoming number first, then the mark on the
     * lots. The triggers of I19 and I20 guard these writes as they guard the receive.
     */
    const markInternal = async (seeded: Pick<SeededPlanIncoming, "id" | "lot_ids">, lotIndexes: readonly number[]) => {
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { internal_batch_number: NUMBER } });
        await prisma.qCLot.updateMany({
            where: { id: { in: lotIndexes.map((index) => seeded.lot_ids[index]!) } },
            data: { supplier_batch: NUMBER, supplier_batch_internal: true },
        });
    };
    /** Two counted lots of one item without a batch, each with its quality check done, so each waits for its final decision. */
    const seedReady = async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        return seedPlanIncoming(
            [pcsItem({ received: "1000", counted: "998", supplier_batch: null }, { received: "1000", counted: "998", supplier_batch: null })],
            { coverage_rule: "COUNT", hold_balance: true },
        );
    };
    const refusalOf = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string });

    test("AC83: the detail gives the internal number of the Incoming and the mark of the marked lot; the other lot gives false", async () => {
        const seeded = await seedPlanIncoming([pcsItem(countedLot("500"), countedLot("500"))]);
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[1]! }, data: { supplier_batch: "B-2411" } });
        await markInternal(seeded, [0]);

        const view = await detailOf(seeded);
        const lots = await lotsOf(seeded);

        expect(ResponseQCIncomingSchema.safeParse(JSON.parse(JSON.stringify(view))).success).toBe(true);
        expect(view.internal_batch_number).toBe(NUMBER);
        expect(lots.map((lot) => [lot.supplier_batch, lot.supplier_batch_internal])).toEqual([[NUMBER, true], ["B-2411", false]]);
    });

    test("an old Incoming without a number gives null, and its lot without the mark gives false", async () => {
        const seeded = await seedOpen(1);

        const view = await detailOf(seeded);
        const [lot] = await lotsOf(seeded);

        expect([view.internal_batch_number, lot!.supplier_batch, lot!.supplier_batch_internal]).toEqual([null, null, false]);
    });

    test("BR60, BR62: each batch change gives from_internal and to_internal; an ordinary change gives false for both", async () => {
        const seeded = await seedOpen(2);
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { internal_batch_number: NUMBER } });
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { supplier_batch: "B-2413" } });
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[1]! }, data: { supplier_batch: "B-2411" } });
        await insertHistory([
            { lot_id: seeded.lot_ids[0]!, old_value: null, new_value: NUMBER, new_internal: true, changed_at: new Date(BASE_TIME), tag: "mark-1" },
            { lot_id: seeded.lot_ids[0]!, old_value: NUMBER, old_internal: true, new_value: "B-2413", changed_at: new Date(BASE_TIME + 1_000), tag: "mark-2" },
            { lot_id: seeded.lot_ids[1]!, old_value: null, new_value: "B-2411", changed_at: new Date(BASE_TIME), tag: "plain-1" },
        ]);

        const [replaced, plain] = await lotsOf(seeded);

        const shown = (lot: typeof replaced) => lot!.batch_changes!.map((change) => [change.from, change.from_internal, change.to, change.to_internal]);
        expect(shown(replaced)).toEqual([[null, false, NUMBER, true], [NUMBER, true, "B-2413", false]]);
        expect(shown(plain)).toEqual([[null, false, "B-2411", false]]);
        expect([replaced!.supplier_batch_internal, plain!.supplier_batch_internal]).toEqual([false, false]);
    });

    test("AC83, AC77: the final decision of the marked lot passes the batch gate; the lot without a batch is still refused with 422", async () => {
        const seeded = await seedReady();
        await markInternal(seeded, [0]);
        for (const index of [0, 1]) await decide(seeded, await requestOf(seeded, { defects: THREE }, index));

        const passed = await finish(seeded, await finalRequestOf(seeded, {}, 0));
        const refused = await refusalOf(finish(seeded, await finalRequestOf(seeded, {}, 1)));

        expect(passed.replayed).toBe(false);
        expect(refused).toMatchObject({ statusCode: 422, code: "QC_SUPPLIER_BATCH_REQUIRED" });
        const lots = await prisma.qCLot.findMany({ where: { id: { in: seeded.lot_ids } }, select: { id: true, supplier_batch: true, supplier_batch_internal: true, hold_qty: true, quality_status: true } });
        const lotOf = (index: number) => {
            const lot = lots.find((row) => row.id === seeded.lot_ids[index]);
            if (lot === undefined) throw new Error(`lotOf: no lot ${seeded.lot_ids[index]} (index ${index}) of the Incoming ${seeded.slug}`);
            return [lot.supplier_batch, lot.supplier_batch_internal, Number(lot.hold_qty), lot.quality_status];
        };
        expect([lotOf(0), lotOf(1)]).toEqual([[NUMBER, true, 0, "RELEASE"], [null, false, 998, null]]);
    });
});
