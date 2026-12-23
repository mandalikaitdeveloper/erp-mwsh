import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCIncomingSchema, type ResponseQCHoldActionChangeDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { statementsOf, traceStatements } from "../../fixtures/statements.js";
import { seedHold, seedHoldRevisions, type HoldRevision, type SeededHold } from "../qc.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The Berita Acara texts of a HOLD in the reads of an Incoming (form-templates BR1, BR10; data.md → Reads; api.md → Response fields;
// plan 2026-12-22 T11, N4, N9): the current texts of each HOLD, and the 20 newest changes of each lot in the detail only.

beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

const BASE_TIME = Date.parse("2026-12-22T01:00:00.000Z");
const at = (second: number): Date => new Date(BASE_TIME + second * 1_000);
const NO_TEXTS = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
const HISTORY_TABLE = "qc_hold_actions";

/** One open lot of 100 per entry, all on one item. */
const seedLots = (lots: number) => seedPlanIncoming([pcsItem(...Array.from({ length: lots }, () => countedLot("100")))]);
const holdOf = (seeded: SeededPlanIncoming, kind: SeededHold["kind"], lot = 0, second = 0) =>
    seedHold(kind, { incoming_id: seeded.id, lot_id: seeded.lot_ids[lot]! }, at(second));
const detailOf = (seeded: Pick<SeededPlanIncoming, "slug">) => incomingService.detail(seeded.slug, SYSTEM_ACTOR);
type Lot = NonNullable<Awaited<ReturnType<typeof detailOf>>["items"]>[number]["lots"][number];
const lotsIn = (view: Awaited<ReturnType<typeof detailOf>>, seeded: SeededPlanIncoming): Lot[] => {
    const lots = view.items?.flatMap((item) => item.lots) ?? [];
    return seeded.lot_slugs.map((slug) => {
        const lot = lots.find((candidate) => candidate.slug === slug);
        if (lot === undefined) throw new Error(`lotsIn: ${seeded.slug} shows no lot ${slug}`);
        return lot;
    });
};
const lotsOf = async (seeded: SeededPlanIncoming) => lotsIn(await detailOf(seeded), seeded);
/** The current texts of one HOLD in the answer. */
const textsOf = (lot: Lot, hold: SeededHold) => (hold.kind === "decision" ? lot.decisions : lot.counts).find((check) => check.slug === hold.slug)?.hold_action;
/** Revisions 1 to `count` that change only the root cause: `<prefix>-1`, `<prefix>-2`, and so on. */
const revisionsOf = (prefix: string, count: number, row: (revision: number) => Pick<HoldRevision, "changed_at" | "id">): HoldRevision[] =>
    Array.from({ length: count }, (_value, index) => ({ revision: index + 1, root_cause: `${prefix}-${index + 1}`, ...row(index + 1) }));
const rootCauses = (changes: readonly ResponseQCHoldActionChangeDTO[] | undefined) =>
    changes?.map(({ changes: [first] }) => [first?.from ?? null, first?.to ?? null]);

describe("the current texts of a HOLD (BR1)", () => {
    test("each HOLD gives its newest revision; a never-edited HOLD and a check that is not a HOLD give null", async () => {
        const seeded = await seedLots(1);
        const quality = await holdOf(seeded, "decision", 0, 1);
        const quantity = await holdOf(seeded, "count", 0, 2);
        const untouched = await holdOf(seeded, "decision", 0, 3);
        await seedHoldRevisions(quality, [
            { revision: 1, root_cause: "Segel box rusak", changed_at: at(10) },
            { revision: 2, root_cause: "Segel box rusak", corrective_action: "Sortir ulang", preventive_action: "Ganti lakban", conclusion: "Baris satu\nBaris dua", changed_at: at(11) },
        ]);
        await seedHoldRevisions(quantity, [{ revision: 1, conclusion: "Barang diretur", changed_at: at(12) }]);

        const view = await detailOf(seeded);
        const [lot] = lotsIn(view, seeded);

        expect(textsOf(lot!, quality)).toEqual({
            root_cause: "Segel box rusak", corrective_action: "Sortir ulang", preventive_action: "Ganti lakban", conclusion: "Baris satu\nBaris dua",
        });
        expect(textsOf(lot!, quantity)).toEqual({ ...NO_TEXTS, conclusion: "Barang diretur" });
        expect(textsOf(lot!, untouched)).toBeNull();
        // The Release of the count that seedPlanIncoming wrote.
        expect(lot!.counts.filter((count) => count.outcome === "RELEASED").map((count) => count.hold_action)).toEqual([null]);
        expect(ResponseQCIncomingSchema.parse(JSON.parse(JSON.stringify(view))).items![0]!.lots[0]!.hold_action_changes).toHaveLength(3);
    });

    test.each(["decision", "count"] as const)("a %s HOLD whose texts were all cleared gives four nulls, and its history shows the clear", async (kind) => {
        const seeded = await seedLots(1);
        const hold = await holdOf(seeded, kind);
        await seedHoldRevisions(hold, [
            { revision: 1, root_cause: "A", conclusion: "B", changed_at: at(1) },
            { revision: 2, changed_at: at(2) },
        ]);

        const [lot] = await lotsOf(seeded);

        expect(textsOf(lot!, hold)).toEqual(NO_TEXTS);
        expect(lot!.hold_action_changes!.at(-1)!.changes).toEqual([{ field: "root_cause", from: "A", to: null }, { field: "conclusion", from: "B", to: null }]);
    });

    test("a corrected HOLD keeps its texts and its history (BR8)", async () => {
        const seeded = await seedLots(1);
        const hold = await holdOf(seeded, "decision");
        await seedHoldRevisions(hold, [{ revision: 1, root_cause: "A", changed_at: at(1) }]);
        await prisma.qCIncomingCorrection.create({
            data: {
                slug: `qc-hold-corr-${crypto.randomUUID()}`, incoming_id: seeded.id, kind: "DECISION", decision_id: hold.id, reason: "Salah input",
                occurred_on: at(2), created_by: "qc@test.local", created_by_id: "qc",
            },
        });

        const [lot] = await lotsOf(seeded);

        expect(lot!.decisions[0]!.reversed).toBe(true);
        expect(textsOf(lot!, hold)).toEqual({ ...NO_TEXTS, root_cause: "A" });
        expect(rootCauses(lot!.hold_action_changes)).toEqual([[null, "A"]]);
    });
});

describe("the history of the texts in the detail (BR10)", () => {
    test("AC13: a change gives the BA number, only the texts that changed with the old and new value, the account, and the time", async () => {
        const seeded = await seedLots(2);
        const quality = await holdOf(seeded, "decision", 0);
        const quantity = await holdOf(seeded, "count", 1);
        await seedHoldRevisions(quality, [
            { revision: 1, root_cause: "A", conclusion: "Tetap", changed_at: at(1), changed_by: "staf@test.local" },
            { revision: 2, root_cause: "B", corrective_action: "Sortir", conclusion: "Tetap", changed_at: at(2), changed_by: "kepala@test.local" },
        ]);
        await seedHoldRevisions(quantity, [{ revision: 1, preventive_action: "Hitung ulang", changed_at: at(3) }]);
        const stored = await prisma.qCHoldAction.findMany({ where: { decision_id: quality.id }, orderBy: { revision: "asc" } });

        const [first, second] = await lotsOf(seeded);

        expect(first!.hold_action_changes).toEqual([
            {
                slug: stored[0]!.slug, ba_number: quality.ba_number, changed_by: "staf@test.local", changed_at: at(1),
                changes: [{ field: "root_cause", from: null, to: "A" }, { field: "conclusion", from: null, to: "Tetap" }],
            },
            {
                slug: stored[1]!.slug, ba_number: quality.ba_number, changed_by: "kepala@test.local", changed_at: at(2),
                changes: [{ field: "root_cause", from: "A", to: "B" }, { field: "corrective_action", from: null, to: "Sortir" }],
            },
        ]);
        expect(second!.hold_action_changes!.map((change) => [change.ba_number, change.changes])).toEqual([
            [quantity.ba_number, [{ field: "preventive_action", from: null, to: "Hitung ulang" }]],
        ]);
    });

    test("the 20 newest changes of a lot come from both HOLD kinds, oldest first; equal times follow the revision, then the id", async () => {
        const seeded = await seedLots(1);
        const quality = await holdOf(seeded, "decision", 0, 1);
        const quantity = await holdOf(seeded, "count", 0, 2);
        // A later revision has a lower id, so the id alone gives the wrong order (L481). At one revision the quality HOLD has the lower
        // id at 1, 5, and 9, and the quantity HOLD at every other number.
        const idOf = (kind: SeededHold["kind"], revision: number) =>
            `00000000-0000-4000-8000-${String(99 - revision).padStart(11, "0")}${(kind === "decision") === (revision % 4 === 1) ? 1 : 2}`;
        // At one time t: D(2t+1) and D(2t+2) of the quality HOLD, C(2t) and C(2t+1) of the quantity HOLD.
        await seedHoldRevisions(quality, revisionsOf("D", 12, (revision) => ({ id: idOf("decision", revision), changed_at: at(Math.floor((revision - 1) / 2)) })));
        await seedHoldRevisions(quantity, revisionsOf("C", 12, (revision) => ({ id: idOf("count", revision), changed_at: at(Math.floor(revision / 2)) })));

        const [lot] = await lotsOf(seeded);

        // 24 changes: D-1, C-1, D-2, and C-2 are the four oldest.
        const shown = ["C-3", "D-3", "D-4", "C-4", "D-5", "C-5", "D-6", "C-6", "C-7", "D-7", "D-8", "C-8", "D-9", "C-9", "D-10", "C-10", "C-11", "D-11", "D-12", "C-12"];
        const before = (text: string) => `${text.slice(0, 2)}${Number(text.slice(2)) - 1}`;
        expect(rootCauses(lot!.hold_action_changes)).toEqual(shown.map((text) => [before(text), text]));
        expect(lot!.hold_action_changes!.map((change) => change.ba_number)).toEqual(
            shown.map((text) => (text.startsWith("D") ? quality.ba_number : quantity.ba_number)));
    });

    test.each(["decision", "count"] as const)("the first shown change of a %s HOLD with 25 revisions has its old text, which is outside the 20", async (kind) => {
        const seeded = await seedLots(1);
        const hold = await holdOf(seeded, kind);
        await seedHoldRevisions(hold, revisionsOf("V", 25, (revision) => ({ changed_at: at(revision) })));

        const [lot] = await lotsOf(seeded);

        expect(rootCauses(lot!.hold_action_changes)).toEqual(Array.from({ length: 20 }, (_value, index) => [`V-${index + 5}`, `V-${index + 6}`]));
        expect(textsOf(lot!, hold)).toEqual({ ...NO_TEXTS, root_cause: "V-25" });
    });

    test("each lot has its own 20, and a lot without a change gives an empty history", async () => {
        const seeded = await seedLots(4);
        const holds = [await holdOf(seeded, "decision", 0), await holdOf(seeded, "count", 1), await holdOf(seeded, "decision", 2)];
        for (const [index, hold] of holds.slice(0, 2).entries()) {
            await seedHoldRevisions(hold, revisionsOf(`L${index}`, 21, (revision) => ({ changed_at: at(revision) })));
        }

        const lots = await lotsOf(seeded);

        expect(lots.map((lot) => lot.hold_action_changes?.length)).toEqual([20, 20, 0, 0]);
        expect(lots.slice(0, 2).map((lot) => rootCauses(lot.hold_action_changes)?.at(-1))).toEqual([["L0-20", "L0-21"], ["L1-20", "L1-21"]]);
    });
});

describe("the cost of the reads (D09, D10, S22)", () => {
    test("five lots with both HOLD kinds take as many statements as one lot, and each read of the texts is one statement", async () => {
        const seedEdited = async (lots: number) => {
            const seeded = await seedLots(lots);
            for (let lot = 0; lot < lots; lot += 1) {
                for (const kind of ["decision", "count"] as const) {
                    await seedHoldRevisions(await holdOf(seeded, kind, lot), revisionsOf(`${kind}-${lot}`, 2, (revision) => ({ changed_at: at(revision) })));
                }
            }
            return seeded;
        };
        const one = await seedEdited(1);
        const five = await seedEdited(5);
        expect((await lotsOf(five)).map((lot) => lot.hold_action_changes?.length)).toEqual([4, 4, 4, 4, 4]);

        expect(await statementsOf(() => detailOf(five))).toBe(await statementsOf(() => detailOf(one)));
        const { statements } = await traceStatements(() => detailOf(five));
        // The current texts, then the history.
        expect(statements.filter((statement) => statement.includes(HISTORY_TABLE))).toHaveLength(2);
    });

    // One HOLD per case: EXPLAIN gives the rounded average rows of a loop, and a second HOLD would change that average.
    test.each(["decision", "count"] as const)("the database reads 20 of the 30 rows of a %s HOLD for the history, and one for its current texts", async (kind) => {
        const seeded = await seedLots(1);
        await seedHoldRevisions(await holdOf(seeded, kind), revisionsOf(kind, 30, (revision) => ({ changed_at: at(revision) })));

        const scans = await Promise.all((await textStatementsOf(seeded)).map(scansOf));

        // Each scan of a HOLD goes through a unique index of one owner kind. A read of the whole HOLD would show 30 rows. The history
        // reads the texts of its shown rows by their id.
        const indexes = ["qc_hold_actions_count_id_revision_key", "qc_hold_actions_decision_id_revision_key"];
        expect(scans.map((found) => [...new Set(found.map((scan) => scan.index))].sort())).toEqual([indexes, [...indexes, "qc_hold_actions_pkey"]]);
        expect(scans.map((found) => Math.max(...found.map((scan) => scan.rows)))).toEqual([1, 20]);
    });

    test.each(["decision", "count"] as const)("F3: with 25 %s HOLDs on one lot the history is the newest 20 of 100 changes, and only those rows and the ones before them give their texts", async (kind) => {
        const seeded = await seedLots(1);
        const holds: SeededHold[] = [];
        // Revision r of HOLD h is at r * 100 + h, so the newest 20 changes are revision 4 of the HOLDs 5 to 24.
        for (let hold = 0; hold < 25; hold += 1) {
            holds.push(await holdOf(seeded, kind, 0, hold));
            await seedHoldRevisions(holds[hold]!, revisionsOf(`H${hold}`, 4, (revision) => ({ changed_at: at(revision * 100 + hold) })));
        }

        const [lot] = await lotsOf(seeded);
        const [, history] = await Promise.all((await textStatementsOf(seeded)).map(scansOf));

        const shown = Array.from({ length: 20 }, (_value, index) => index + 5);
        expect(rootCauses(lot!.hold_action_changes)).toEqual(shown.map((hold) => [`H${hold}-3`, `H${hold}-4`]));
        expect(lot!.hold_action_changes!.map((change) => change.ba_number)).toEqual(shown.map((hold) => holds[hold]!.ba_number));
        const read = (scans: typeof history) => scans!.reduce((sum, scan) => sum + scan.rows * scan.loops, 0);
        // 100 keys, then the texts of 20 shown rows and of the 20 rows before them.
        expect(read(history!.filter((scan) => !scan.texts))).toBe(100);
        expect(read(history!.filter((scan) => scan.texts))).toBe(40);
    });
});

/** The statements on the text revisions that one detail read sends, with their values: the current texts, then the history. */
async function textStatementsOf(seeded: SeededPlanIncoming): Promise<Array<{ text: string; values: unknown[] }>> {
    const query = spyOn(Client.prototype, "query");
    query.mockClear();
    try {
        await detailOf(seeded);
        return query.mock.calls.flatMap(([statement]) => {
            const config = statement as unknown as { text?: string; values?: unknown[] };
            return config.text?.includes(HISTORY_TABLE) ? [{ text: config.text, values: config.values ?? [] }] : [];
        });
    } finally {
        query.mockRestore();
    }
}

type PlanNode = {
    "Node Type": string; "Relation Name"?: string; "Index Name"?: string; "Actual Rows": number; "Actual Loops": number; "Rows Removed by Filter"?: number;
    Output?: string[]; Plans?: PlanNode[];
};
/** `rows` is what one loop read. `texts` says that the scan gives a text to the rest of the plan, so PostgreSQL carries it on. */
type HistoryScan = { index: string | undefined; rows: number; loops: number; texts: boolean };
/** The scans of qc_hold_actions in the executed plan of one statement. */
async function scansOf({ text, values }: { text: string; values: unknown[] }): Promise<HistoryScan[]> {
    const client = await connectTestClient();
    try {
        // The table is tiny here, so the planner would read all of it. A large table takes the index.
        await client.query("SET enable_seqscan = off");
        await client.query("SET enable_bitmapscan = off");
        const { rows } = await client.query<{ "QUERY PLAN": Array<{ Plan: PlanNode }> }>({ text: `EXPLAIN (ANALYZE, VERBOSE, FORMAT JSON) ${text}`, values });
        const nodes = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodes)];
        return rows[0]!["QUERY PLAN"].flatMap(({ Plan }) => nodes(Plan)).filter((node) => node["Relation Name"] === HISTORY_TABLE)
            .map((node) => ({
                index: node["Index Name"], rows: node["Actual Rows"] + (node["Rows Removed by Filter"] ?? 0), loops: node["Actual Loops"],
                texts: node.Output?.some((column) => column.endsWith(".root_cause")) ?? false,
            }));
    } finally {
        await client.end();
    }
}

describe("the timeline, the stored results, and the list (N9, S22, H06)", () => {
    const changeBatch = (seeded: SeededPlanIncoming, idempotency_key: string) => changeSupplierBatches(seeded.slug, {
        idempotency_key, lots: [{ lot_slug: seeded.lot_slugs[0]!, expected_supplier_batch: "B-1", supplier_batch: "B-2411" }],
    }, SYSTEM_ACTOR);
    const seedEvents = async (seeded: SeededPlanIncoming, sources: ReadonlyArray<string | null>) => {
        await prisma.qCAuditEvent.createMany({
            data: sources.map((source_type) => ({
                slug: `qca-hold-${source_type ?? "none"}-${seeded.id}`, event_type: "INCOMING_UPDATED" as const, incoming_id: seeded.id, source_type,
                actor_id: "qc", actor_email: "qc@test.local",
            })),
        });
        return (source: string | null) => `qca-hold-${source ?? "none"}-${seeded.id}`;
    };

    test("the timeline of the detail and of a stored result leaves out only the batch and the text events", async () => {
        const seeded = await seedLots(1);
        const slugOf = await seedEvents(seeded, [null, "PURCHASE_RECEIPT", "QC_SUPPLIER_BATCH", "QC_HOLD_ACTION"]);
        const shown = [slugOf("PURCHASE_RECEIPT"), slugOf(null)].sort();

        const { incoming } = await changeBatch(seeded, crypto.randomUUID());

        expect(incoming.timeline!.map((event) => event.slug).sort()).toEqual(shown);
        expect((await detailOf(seeded)).timeline!.map((event) => event.slug).sort()).toEqual(shown);
    });

    test("a mutation and its replay have no text and no history, also after a later change; the detail has both", async () => {
        const seeded = await seedLots(1);
        const hold = await holdOf(seeded, "decision");
        await seedHoldRevisions(hold, [{ revision: 1, root_cause: "A", changed_at: at(1) }]);
        const key = crypto.randomUUID();

        const first = await changeBatch(seeded, key);
        await seedHoldRevisions(hold, [{ revision: 2, root_cause: "B", changed_at: at(2) }]);
        const replay = await changeBatch(seeded, key);

        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key } });
        expect(JSON.stringify(event.payload)).toContain('"decisions":[{');
        expect(JSON.stringify(event.payload)).not.toContain("hold_action");
        expect([first.replayed, replay.replayed]).toEqual([false, true]);
        for (const { incoming } of [first, replay]) {
            const [lot] = lotsIn(incoming, seeded);
            expect(lot!.decisions.map((decision) => decision.slug)).toEqual([hold.slug]);
            expect(JSON.stringify(incoming)).not.toContain("hold_action");
        }
        const [lot] = await lotsOf(seeded);
        expect(textsOf(lot!, hold)).toEqual({ ...NO_TEXTS, root_cause: "B" });
        expect(rootCauses(lot!.hold_action_changes)).toEqual([[null, "A"], ["A", "B"]]);
    });

    test("the list has no field of the texts and reads no revision", async () => {
        const seeded = await seedLots(1);
        await seedHoldRevisions(await holdOf(seeded, "count"), [{ revision: 1, root_cause: "Segel box rusak", changed_at: at(1) }]);

        const { result, statements } = await traceStatements(() => incomingService.list({ page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" }, SYSTEM_ACTOR));

        const wire = JSON.stringify(result);
        expect(wire).toContain(seeded.slug);
        for (const absent of ["hold_action", "Segel box rusak"]) expect(wire).not.toContain(absent);
        expect(statements.filter((statement) => statement.includes(HISTORY_TABLE))).toEqual([]);
    });
});
