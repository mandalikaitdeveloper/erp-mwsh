import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { moveToFullInspection } from "../../../modules/application/qc/incoming/incoming.full-inspection.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { attachReceiveDocuments, seedHold, seedHoldRevisions, type HoldKind } from "../qc.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { boxEntry, countBody, fortyBoxes } from "./incoming.count-body.fixture.js";
import { decide, finalRequestOf, finish, requestOf } from "./incoming.decision-lot.fixture.js";
import { cleanupQcIncoming, createInput, jakartaDate, seedQcContext, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { change, correctionOf, countOf, endHold, readLot, seedHeldLot, send, textsOf, type HeldLot } from "./incoming.hold-action.fixture.js";
import { publishNamedVersion } from "./incoming.sampling-plan.fixture.js";

// The answer of every Incoming write, its replay, and its stored result have no Berita Acara text, no history, and no inspection form
// (docs/modules/qc/form-templates/api.md → Response fields; CODE review 2026-12-22 round 1, F1). A writer can lack qc:incoming:read, so
// only the detail read returns them. The route cases stand in incoming.hold-action.routes.test.ts.

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const SECRET = "TEKS-BERITA-ACARA";
const HISTORY_TABLE = "qc_hold_actions";
type Write = () => Promise<incomingService.IncomingResult>;
/** `key` is the idempotency key of the request. `own` counts the statements on the text revisions that the write itself needs. */
type Case = { name: string; own?: number; prepare: () => Promise<{ key: string; write: Write }> };

const created = async () => {
    const ctx = await seedQcContext({ ordered: [1_000] });
    const po_item_slug = ctx.po.po_item_slugs[0]!;
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug, delivery_note_qty: 1_000 }] }), SYSTEM_ACTOR);
    return { slug: incoming.slug, po_item_slug };
};
/** A lot whose HOLD has texts. */
const edited = async (kind: HoldKind): Promise<HeldLot> => {
    const lot = await seedHeldLot(kind);
    await change(lot, { root_cause: SECRET });
    return lot;
};
const keyed = <Input extends { idempotency_key: string }>(input: Input, write: (input: Input) => ReturnType<Write>) =>
    ({ key: input.idempotency_key, write: () => write(input) });
const CHECKS = { decision: "QUALITY", count: "COUNT" } as const;
/** The move of a HOLD with texts to its full inspection. A sort needs a sampling plan (full-inspection BR4). */
const moveOf = async (lot: HeldLot) => {
    const { view, row } = await readLot(lot);
    return keyed({
        expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, check: CHECKS[lot.kind],
    }, (input) => moveToFullInspection(lot.slug, input, SYSTEM_ACTOR));
};
const editedWithPlan = async (kind: HoldKind): Promise<HeldLot> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    return edited(kind);
};
const recordOf = async (lot: HeldLot, entry: Parameters<typeof boxEntry>[1]) => {
    const { view, row } = await readLot(lot);
    return keyed(countBody(view, [boxEntry(row, entry)]), (input) => incomingService.recordCounts(lot.slug, input, SYSTEM_ACTOR));
};
/** A HOLD with texts that waits for its full inspection. The result of a sort needs a finished count (full-inspection A1). */
const waiting = async (kind: HoldKind): Promise<HeldLot> => {
    const lot = await editedWithPlan(kind);
    if (kind === "decision") await (await recordOf(lot, fortyBoxes(1_000))).write();
    await (await moveOf(lot)).write();
    return lot;
};
/** The result of "Sortir 100%": 3 of 1.000 are the issues of the sample, so 997 are left. */
const sortResultOf = async (lot: HeldLot) =>
    keyed(await requestOf(lot, { result: "RELEASED", checked_qty: 997 }), (input) => decide(lot, input));
/** The result of "Hitung 100%": every one of the 40 boxes is open. */
const fullCountOf = async (lot: HeldLot) => recordOf(lot, { ...fortyBoxes(995, 40), full_count: true });
/** The texts of one HOLD on a lot whose other HOLD has texts too. */
const changeTexts = (kind: HoldKind): Case => ({
    // The read of the current revision and the insert of the next one.
    name: `changeHoldAction of a ${kind} HOLD`, own: 2,
    prepare: async () => {
        const lot = await edited(kind);
        const other = await seedHold(kind === "count" ? "decision" : "count", { incoming_id: lot.incomingId, lot_id: lot.lotId });
        await seedHoldRevisions(other, [{ revision: 1, root_cause: SECRET, changed_at: new Date() }]);
        return keyed(await textsOf(lot, { conclusion: SECRET }), (input) => send(lot, input));
    },
});

const CASES: Case[] = [
    { name: "create", prepare: async () => keyed(createInput(await seedQcContext()), (input) => incomingService.create(input, SYSTEM_ACTOR)) },
    {
        name: "update", prepare: async () => {
            const { slug } = await created();
            return keyed({ expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "Catatan" }, (input) => incomingService.update(slug, input, SYSTEM_ACTOR));
        },
    },
    {
        name: "cancel", prepare: async () => {
            const { slug } = await created();
            return keyed({ expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, (input) => incomingService.cancel(slug, input, SYSTEM_ACTOR));
        },
    },
    {
        name: "receive", prepare: async () => {
            const { slug, po_item_slug } = await created();
            await attachReceiveDocuments(slug);
            return keyed({
                expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
                items: [{ po_item_slug, received_qty: 1_000, supplier_batch: "B-1" }],
            }, (input) => incomingService.receive(slug, input, SYSTEM_ACTOR));
        },
    },
    { name: "recordCounts", prepare: async () => countOf(await edited("count"), "RELEASED") },
    {
        name: "recordDecisions", prepare: async () => {
            const lot = await edited("decision");
            return keyed(await requestOf(lot, { result: "RELEASED", total_reject_qty: 0, deviation_reason: "Sudah disortir" }), (input) => decide(lot, input));
        },
    },
    {
        name: "recordFinalDecision", prepare: async () => {
            const lot = await edited("decision");
            await endHold(lot);
            await (await countOf(lot, "RELEASED")).write();
            return keyed(await finalRequestOf(lot), (input) => finish(lot, input));
        },
    },
    { name: "correct of a count", prepare: async () => correctionOf(await edited("count")) },
    { name: "correct of a decision", prepare: async () => correctionOf(await edited("decision")) },
    { name: "correct of a receipt", prepare: async () => correctionOf(await edited("count"), "receipt") },
    {
        name: "changeSupplierBatches", prepare: async () => {
            const lot = await edited("decision");
            return keyed({
                idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[0]!, expected_supplier_batch: "B-1", supplier_batch: "B-2" }],
            }, (input) => changeSupplierBatches(lot.slug, input, SYSTEM_ACTOR));
        },
    },
    { name: "moveToFullInspection of a decision HOLD", prepare: async () => moveOf(await editedWithPlan("decision")) },
    { name: "moveToFullInspection of a count HOLD", prepare: async () => moveOf(await editedWithPlan("count")) },
    { name: "the result of Sortir 100%", prepare: async () => sortResultOf(await waiting("decision")) },
    { name: "the result of Hitung 100%", prepare: async () => fullCountOf(await waiting("count")) },
    {
        name: "correct of a sort result", prepare: async () => {
            const lot = await waiting("decision");
            await (await sortResultOf(lot)).write();
            return correctionOf(lot);
        },
    },
    changeTexts("decision"),
    changeTexts("count"),
];

describe("a write answers and stores no text of a HOLD (F1)", () => {
    test.each(CASES)("$name", async ({ own = 0, prepare }) => {
        const { key, write } = await prepare();

        const { result: first, statements } = await traceStatements(write);
        const replay = await traceStatements(write);

        expect([first.replayed, replay.result.replayed]).toEqual([false, true]);
        const { payload } = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key }, select: { payload: true } });
        expect(payload).toMatchObject({ result: { slug: first.incoming.slug } });
        for (const answer of [first.incoming, replay.result.incoming, payload]) {
            const wire = JSON.stringify(answer);
            for (const absent of ["hold_action", "inspection_form", SECRET]) expect(wire).not.toContain(absent);
        }
        expect(statements.filter((statement) => statement.includes(HISTORY_TABLE))).toHaveLength(own);
        expect(replay.statements.filter((statement) => statement.includes(HISTORY_TABLE))).toEqual([]);
    });

    test("the detail still shows the texts, the history, and the form after such a write", async () => {
        const lot = await edited("decision");
        await endHold(lot);

        const { row } = await readLot(lot);

        expect(row.decisions.map((decision) => decision.hold_action?.root_cause ?? null)).toEqual([SECRET, null]);
        expect(row.hold_action_changes).toHaveLength(1);
        expect(row.inspection_form).toMatchObject({ status: "INCOMPLETE" });
    });

    test.each([["decision", sortResultOf, "WAITING_FINAL_DECISION"], ["count", fullCountOf, "INCOMPLETE"]] as const)("the detail keeps the texts of a %s HOLD through its move and its result", async (kind, resultOf, status) => {
        const lot = await waiting(kind);
        await (await resultOf(lot)).write();

        const { row } = await readLot(lot);

        const checks = kind === "decision" ? row.decisions : row.counts;
        expect(checks.map((check) => [Boolean(check.full_inspection), check.hold_action?.root_cause ?? null])).toEqual([[true, SECRET], [false, null]]);
        expect(row.hold_action_changes).toHaveLength(1);
        expect(row.inspection_form).toMatchObject({ status });
    });
});
