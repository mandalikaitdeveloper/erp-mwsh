import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { RequestQCIncomingDecisionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { QC_BATCH_EQUALS_INTERNAL_MESSAGE, QC_INTERNAL_BATCH_REQUIRED_MESSAGE } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { isPrismaUniqueViolationOn } from "../../../lib/prisma-errors.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import { RequestQCIncomingSupplierBatchSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import { changeSupplierBatches, type SupplierBatchInput } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { suggestInternalBatch } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import { loadIncoming } from "../../../modules/application/qc/incoming/internal/incoming-read.shared.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf } from "../../fixtures/statements.js";
import { connectTestClient, sql } from "../sampling-standard/sampling-standard.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";
import { decisionBody, defectItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedBaFiles } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// Ubah Terima Fisik: the supplier batch of the open lots of an Incoming (final-decision BR41-BR47; AC52, AC56, AC57; AB17, AB18,
// AB21; plan T9, N5, N6). Only the batch changes. Each changed lot adds one history row; one audit event holds the key.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

const RECEIVER = staffActor([PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS]);
const DUPLICATE = "Item PO dan batch supplier tidak boleh duplikat";

type Seeded = Pick<SeededPlanIncoming, "id" | "slug" | "lot_slugs" | "lot_ids">;
type Line = { lot: number; expected: string | null; to: string; slug?: string };

/** A lot-only body: `lots` is optional since BR68, and the fixtures of this file always send it. */
type LotBody = SupplierBatchInput & { lots: NonNullable<SupplierBatchInput["lots"]> };
const withLots = (body: SupplierBatchInput): LotBody => {
    if (body.lots === undefined) throw new Error("withLots: the body has no lots");
    return { ...body, lots: body.lots };
};

/** The validated body, as the route hands it to the service: the shared schema trims the batch. */
const bodyOf = (seeded: Seeded, lines: readonly Line[], key: string = crypto.randomUUID()): LotBody => withLots(RequestQCIncomingSupplierBatchSchema.parse({
    idempotency_key: key,
    lots: lines.map((line) => ({ lot_slug: line.slug ?? seeded.lot_slugs[line.lot]!, expected_supplier_batch: line.expected, supplier_batch: line.to })),
}));
const change = (seeded: Pick<Seeded, "slug">, body: SupplierBatchInput, actor = SYSTEM_ACTOR) => changeSupplierBatches(seeded.slug, body, actor);

/** Sets the stored batch of each lot; the lots are open, so the guard of I15 lets it pass. */
const setBatches = async (seeded: Seeded, batches: ReadonlyArray<string | null>): Promise<void> => {
    for (const [index, batch] of batches.entries()) await prisma.qCLot.update({ where: { id: seeded.lot_ids[index]! }, data: { supplier_batch: batch } });
};
/** One Incoming with one item per entry, one open counted lot of 100 per batch value, in input order. */
const seedOpen = async (items: ReadonlyArray<ReadonlyArray<string | null>>): Promise<SeededPlanIncoming> => {
    const seeded = await seedPlanIncoming(items.map((lots) => pcsItem(...lots.map(() => countedLot("100")))));
    await setBatches(seeded, items.flat());
    return seeded;
};
/** A closed lot as a decision leaves it: the batch and hold 0 in one write, so the guard of I15 sees the old open row. */
const closeLot = (lotId: string, batch: string | null) => prisma.qCLot.update({ where: { id: lotId }, data: { supplier_batch: batch, hold_qty: 0, good_qty: 100 } });

const batchesOf = async (seeded: Pick<Seeded, "lot_ids">) => {
    const rows = await prisma.qCLot.findMany({ where: { id: { in: seeded.lot_ids } }, select: { id: true, supplier_batch: true } });
    return seeded.lot_ids.map((id) => {
        const row = rows.find((candidate) => candidate.id === id);
        if (row === undefined) throw new Error(`batchesOf: the lot ${id} does not exist`);
        return row.supplier_batch;
    });
};
/** History rows as [lot index, old value, new value, account], sorted by lot index. */
const historyOf = async (seeded: Pick<Seeded, "lot_ids">) => {
    const rows = await prisma.qCLotBatchChange.findMany({ where: { lot_id: { in: seeded.lot_ids } } });
    return rows.map((row) => [seeded.lot_ids.indexOf(row.lot_id), row.old_value, row.new_value, row.changed_by] as const).sort((a, b) => a[0] - b[0]);
};
const batchEventsOf = (seeded: Pick<Seeded, "id">) => prisma.qCAuditEvent.findMany({ where: { incoming_id: seeded.id, source_type: "QC_SUPPLIER_BATCH" } });
const versionsOf = async (seeded: Seeded) => [
    (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id } })).version,
    ...(await prisma.qCLot.findMany({ where: { id: { in: seeded.lot_ids } }, orderBy: { id: "asc" } })).map((lot) => lot.version),
];
/** A refused request changes no batch and no version, and adds no history row and no audit event. */
const expectNothingChanged = async (seeded: Seeded, refused: () => unknown) => {
    const before = [await batchesOf(seeded), await versionsOf(seeded), await historyOf(seeded), (await batchEventsOf(seeded)).length];
    await refused();
    expect([await batchesOf(seeded), await versionsOf(seeded), await historyOf(seeded), (await batchEventsOf(seeded)).length]).toEqual(before);
};
const holdIncoming = (seeded: Pick<Seeded, "id">) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`; });

// ─── Final decision and rejection, through the services ──────────────────────

const HOLD_9: Entry = { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] };
/** Lot 0 released by the quality check, with "B-2411"; lot 1 of the same item stays open without a batch. */
const seedReleased = async (): Promise<SeededPlanIncoming> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
    await setBatches(seeded, ["B-2411", null]);
    await decide(seeded, await requestOf(seeded, { defects: THREE }));
    return seeded;
};
/**
 * The AC59 body of REJECT_LOT on a fresh detail read: no totals and no defects (incoming.decision-hold.test.ts). The route
 * schema parses it, so the setup sends only a body that the route also accepts (BR1-S1-07).
 */
const rejectLotRequestOf = async (seeded: Pick<Seeded, "id" | "slug" | "lot_slugs">): Promise<DecideIncomingInput> => {
    const view = await loadIncoming(prisma, seeded.id);
    const row = view.items?.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[0]);
    if (row === undefined) throw new Error(`rejectLotRequestOf: the detail of ${seeded.slug} shows no lot ${seeded.lot_slugs[0]}`);
    const { photos, ...payload } = decisionBody(view, [{ lot_slug: row.slug, expected_lot_version: row.version, result: "REJECT_LOT" }]);
    return { ...RequestQCIncomingDecisionSchema.parse(payload), photos };
};
/** The lot of AC59 held by the quality check, with "B-2411", then rejected whole (REJECT_LOT). */
const seedRejectedWhole = async (): Promise<SeededPlanIncoming> => {
    const seeded = await seedSampledLot(observer);
    await setBatches(seeded, ["B-2411"]);
    await decide(seeded, await requestOf(seeded, HOLD_9));
    await seedBaFiles((await decisionsOf(seeded.lot_ids[0]!)).at(-1)!);
    await decide(seeded, await rejectLotRequestOf(seeded));
    return seeded;
};

describe("save", () => {
    test("AC52, BR45: \"B-2412\" on a lot without a batch is saved with one history row and one keyed event; no version changes", async () => {
        const seeded = await seedOpen([[null]]);
        const versions = await versionsOf(seeded);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "  B-2412 " }]);

        const { incoming, replayed } = await change(seeded, body, RECEIVER);

        expect(replayed).toBe(false);
        expect(incoming.items!.flatMap((item) => item.lots).map((lot) => lot.supplier_batch)).toEqual(["B-2412"]);
        expect(await batchesOf(seeded)).toEqual(["B-2412"]);
        expect(await historyOf(seeded)).toEqual([[0, null, "B-2412", RECEIVER.email]]);
        const [history] = await prisma.qCLotBatchChange.findMany({ where: { lot_id: seeded.lot_ids[0]! } });
        expect(history).toMatchObject({ changed_by_id: RECEIVER.id, slug: expect.stringMatching(/^qcbc-/) });
        const events = await batchEventsOf(seeded);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            event_type: "INCOMING_UPDATED", actor_id: RECEIVER.id, actor_email: RECEIVER.email, idempotency_key: body.idempotency_key,
            idempotency_scope: `QC_INCOMING_SUPPLIER_BATCH:${RECEIVER.id}`,
            payload: { kind: "SUPPLIER_BATCH", lots: [{ lot_slug: seeded.lot_slugs[0]!, from: null, to: "B-2412" }] },
        });
        expect(await versionsOf(seeded)).toEqual(versions);
    });

    test("AC55: \"B-2411\" changes to \"B-2412\" without a reason; the history keeps the old and the new value", async () => {
        const seeded = await seedOpen([["B-2411"]]);
        await change(seeded, bodyOf(seeded, [{ lot: 0, expected: "B-2411", to: "B-2412" }]));
        expect(await historyOf(seeded)).toEqual([[0, "B-2411", "B-2412", SYSTEM_ACTOR.email]]);
    });

    test("AC57: a swap of \"B-2411\" and \"B-2412\" saves both with exactly two history rows; an unchanged line adds none", async () => {
        const seeded = await seedOpen([["B-2411", "B-2412", "B-2413"]]);

        const { changed_lots } = await change(seeded, bodyOf(seeded, [
            { lot: 0, expected: "B-2411", to: "B-2412" },
            { lot: 1, expected: "B-2412", to: "B-2411" },
            { lot: 2, expected: "B-2413", to: "B-2413" },
        ]));

        expect(changed_lots).toBe(2);
        expect(await batchesOf(seeded)).toEqual(["B-2412", "B-2411", "B-2413"]);
        expect(await historyOf(seeded)).toEqual([[0, "B-2411", "B-2412", SYSTEM_ACTOR.email], [1, "B-2412", "B-2411", SYSTEM_ACTOR.email]]);
        expect((await batchEventsOf(seeded))[0]!.payload).toMatchObject({ lots: [{ from: "B-2411", to: "B-2412" }, { from: "B-2412", to: "B-2411" }] });
    });

    test("BR47: the same batch on lots of two different items is valid", async () => {
        const seeded = await seedOpen([["B-2411"], [null]]);
        await change(seeded, bodyOf(seeded, [{ lot: 1, expected: null, to: "B-2411" }]));
        expect(await batchesOf(seeded)).toEqual(["B-2411", "B-2411"]);
    });

    test("every line unchanged answers 400 QC_SUPPLIER_BATCH_UNCHANGED at lots, with no history and no audit event", async () => {
        const seeded = await seedOpen([["B-2411", "B-2412"]]);
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [
            { lot: 0, expected: "B-2411", to: "B-2411" },
            { lot: 1, expected: "B-2412", to: " B-2412" },
        ]))).rejects.toMatchObject({
            statusCode: 400, code: "QC_SUPPLIER_BATCH_UNCHANGED", details: [{ path: ["lots"], message: "Tidak ada batch yang berubah" }],
        }));
    });
});

describe("refusals", () => {
    test.each(["AWAITING_RECEIPT", "CANCELLED"] as const)("an Incoming in %s answers 400 QC_STATE_INVALID before the lot lookup", async (status) => {
        const seeded = await seedOpen([[null]]);
        // The CHECKs of qc_incomings: no receipt before the receive; a reason and a time on a cancelled Incoming.
        await prisma.qCIncoming.update({
            where: { id: seeded.id },
            data: status === "AWAITING_RECEIPT" ? { status, receipt_id: null, received_on: null } : { status, cancelled_at: new Date(), cancel_reason: "Batal fixture" },
        });
        // An unknown lot would answer 404 after the lookup; the state refusal comes first.
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412", slug: "qcl-unknown" }]), RECEIVER))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" }));
    });

    test("a lot of another Incoming answers 404 and changes nothing", async () => {
        const seeded = await seedOpen([[null]]);
        const other = await seedOpen([[null]]);
        await expectNothingChanged(other, () => expect(change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412", slug: other.lot_slugs[0]! }])))
            .rejects.toMatchObject({ statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" }));
    });

    test("S05: an account without the PO category receive key answers 403 and changes nothing", async () => {
        const seeded = await seedOpen([[null]]);
        const reader = staffActor([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead]);
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]), reader))
            .rejects.toMatchObject({ statusCode: 403 }));
    });

    test("D12: another stored batch than the expected one answers 409 STALE_VERSION and changes nothing", async () => {
        const seeded = await seedOpen([["B-2411"]]);
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }])))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" }));
    });

    test("AC57: a batch of an open sibling of the item answers 400 QC_SUPPLIER_BATCH_DUPLICATE at its line", async () => {
        const seeded = await seedOpen([["B-2411", null]]);
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [{ lot: 1, expected: null, to: "B-2411" }]))).rejects.toMatchObject({
            statusCode: 400, code: "QC_SUPPLIER_BATCH_DUPLICATE", message: DUPLICATE, details: [{ path: ["lots", 0, "supplier_batch"], message: DUPLICATE }],
        }));
    });

    test("AC57, I12: a batch of a closed sibling counts too", async () => {
        const seeded = await seedOpen([[null, null, null]]);
        await closeLot(seeded.lot_ids[0]!, "B-2411");
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [
            { lot: 1, expected: null, to: "B-2412" },
            { lot: 2, expected: null, to: "B-2411" },
        ]))).rejects.toMatchObject({ statusCode: 400, code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: ["lots", 1, "supplier_batch"], message: DUPLICATE }] }));
    });

    test("AC57: two lines that give two lots of one item the same batch are both refused at their lines", async () => {
        const seeded = await seedOpen([[null, null]]);
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [
            { lot: 0, expected: null, to: "B-2411" },
            { lot: 1, expected: null, to: "B-2411" },
        ]))).rejects.toMatchObject({
            code: "QC_SUPPLIER_BATCH_DUPLICATE",
            details: [{ path: ["lots", 0, "supplier_batch"], message: DUPLICATE }, { path: ["lots", 1, "supplier_batch"], message: DUPLICATE }],
        }));
    });

});

// ─── Tidak ada batch and the internal batch number (BR61, BR62; AC84–AC86; plan T12, N6) ───

const NUMBER = "SJ-2612-IMP-001";
type MarkLine = { lot: number; expected: string | null; to?: string; absent?: true };

/** A validated body with supplier batch lines or marked lines ("Tidak ada batch"), and the optional root number. */
const markBodyOf = (seeded: Seeded, lines: readonly MarkLine[], number?: string, key: string = crypto.randomUUID()): LotBody =>
    withLots(RequestQCIncomingSupplierBatchSchema.parse({
        idempotency_key: key,
        ...(number !== undefined && { internal_batch_number: number }),
        lots: lines.map((line) => ({
            lot_slug: seeded.lot_slugs[line.lot]!, expected_supplier_batch: line.expected, ...(line.absent ? { supplier_batch_absent: true } : { supplier_batch: line.to }),
        })),
    }));
/** The Incoming stores the number, then the lots get it with the mark, in the order of a receive (I19, I20). */
const markLots = async (seeded: Pick<Seeded, "id" | "lot_ids">, number: string, lots: readonly number[]): Promise<void> => {
    await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { internal_batch_number: number } });
    for (const index of lots) await prisma.qCLot.update({ where: { id: seeded.lot_ids[index]! }, data: { supplier_batch: number, supplier_batch_internal: true } });
};
/** The stored number of the Incoming and [batch, mark] of each lot, in input order. */
const marksOf = async (seeded: Pick<Seeded, "id" | "lot_ids">) => {
    const { internal_batch_number } = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { internal_batch_number: true } });
    const rows = await prisma.qCLot.findMany({ where: { id: { in: seeded.lot_ids } }, select: { id: true, supplier_batch: true, supplier_batch_internal: true } });
    return {
        number: internal_batch_number,
        lots: seeded.lot_ids.map((id) => {
            const row = rows.find((candidate) => candidate.id === id);
            if (row === undefined) throw new Error(`marksOf: the lot ${id} does not exist`);
            return [row.supplier_batch, row.supplier_batch_internal];
        }),
    };
};
/** History rows as [lot index, old value, old mark, new value, new mark], sorted by lot index. */
const markHistoryOf = async (seeded: Pick<Seeded, "lot_ids">) => {
    const rows = await prisma.qCLotBatchChange.findMany({ where: { lot_id: { in: seeded.lot_ids } } });
    return rows.map((row) => [seeded.lot_ids.indexOf(row.lot_id), row.old_value, row.old_internal, row.new_value, row.new_internal] as const).sort((a, b) => a[0] - b[0]);
};
const lotCodeOf = async (lotId: string) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: { lot_code: true } })).lot_code;
/** A refused request also leaves the stored number and the marks as they were. */
const expectNoMarkChange = async (seeded: Seeded, refused: () => unknown) => {
    const before = await marksOf(seeded);
    await expectNothingChanged(seeded, refused);
    expect(await marksOf(seeded)).toEqual(before);
};
const duplicateAt = (path: Array<string | number>, message: string) => ({ statusCode: 400, code: "QC_SUPPLIER_BATCH_DUPLICATE", message, details: [{ path, message }] });

describe("Tidak ada batch in Ubah Terima Fisik (BR61)", () => {
    test("AC84: the lot takes the new number SJ-2612-IMP-002 with the mark; the Incoming stores it; the history shows - → the number with new_internal", async () => {
        const other = await seedOpen([[null]]);
        await markLots(other, NUMBER, [0]);
        const seeded = await seedOpen([[null]]);
        expect(await suggestInternalBatch(prisma, "SJ-2612-IMP-")).toBe("SJ-2612-IMP-002");

        const { incoming, changed_lots } = await change(seeded, markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }], "SJ-2612-IMP-002"), RECEIVER);

        expect(changed_lots).toBe(1);
        expect(await marksOf(seeded)).toEqual({ number: "SJ-2612-IMP-002", lots: [["SJ-2612-IMP-002", true]] });
        expect(await markHistoryOf(seeded)).toEqual([[0, null, false, "SJ-2612-IMP-002", true]]);
        expect(incoming.internal_batch_number).toBe("SJ-2612-IMP-002");
        expect(incoming.items!.flatMap((item) => item.lots).map((lot) => [lot.supplier_batch, lot.supplier_batch_internal])).toEqual([["SJ-2612-IMP-002", true]]);
        expect((await batchEventsOf(seeded))[0]!.payload).toMatchObject({ lots: [{ from: null, to: "SJ-2612-IMP-002", from_internal: false, to_internal: true }] });
        expect(await marksOf(other)).toEqual({ number: NUMBER, lots: [[NUMBER, true]] });
    });

    test("AC85: a marked line without a root number reuses the stored number; no new number is made", async () => {
        const seeded = await seedOpen([[null], [null]]);
        await markLots(seeded, NUMBER, [0]);

        await change(seeded, markBodyOf(seeded, [{ lot: 1, expected: null, absent: true }]));

        expect(await marksOf(seeded)).toEqual({ number: NUMBER, lots: [[NUMBER, true], [NUMBER, true]] });
        expect(await markHistoryOf(seeded)).toEqual([[1, null, false, NUMBER, true]]);
        expect(await prisma.qCIncoming.count({ where: { internal_batch_number: { not: null } } })).toBe(1);
    });

    test("AC85: a root number equal to the stored number is accepted", async () => {
        const seeded = await seedOpen([[null], [null]]);
        await markLots(seeded, NUMBER, [0]);

        await change(seeded, markBodyOf(seeded, [{ lot: 1, expected: null, absent: true }], NUMBER));

        expect(await marksOf(seeded)).toEqual({ number: NUMBER, lots: [[NUMBER, true], [NUMBER, true]] });
    });

    test("a marked line without a number on an Incoming without one answers 422 at internal_batch_number and changes nothing", async () => {
        const seeded = await seedOpen([[null]]);
        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }]))).rejects.toMatchObject({
            statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }],
        }));
        expect((await marksOf(seeded)).number).toBeNull();
    });

    test("QC_INTERNAL_BATCH_FIXED: another root number than the stored one answers 400 at internal_batch_number and changes nothing", async () => {
        const seeded = await seedOpen([[null], [null]]);
        await markLots(seeded, NUMBER, [0]);
        const message = `Nomor internal Incoming ini sudah ${NUMBER}`;

        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 1, expected: null, absent: true }], "SJ-2612-IMP-009")))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_INTERNAL_BATCH_FIXED", message, details: [{ path: ["internal_batch_number"], message }] }));
    });

    test("BR61: a marked line on a lot with a supplier batch answers 400 QC_STATE_INVALID at the line and stores no number", async () => {
        const seeded = await seedOpen([["B-2411"]]);
        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: "B-2411", absent: true }], NUMBER)))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID", details: [{ path: ["lots", 0] }] }));
        expect((await marksOf(seeded)).number).toBeNull();
    });

    test("a marked lot sent marked answers 400 QC_SUPPLIER_BATCH_UNCHANGED with zero changes", async () => {
        const seeded = await seedOpen([[null]]);
        await markLots(seeded, NUMBER, [0]);
        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: NUMBER, absent: true }], NUMBER)))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_SUPPLIER_BATCH_UNCHANGED" }));
    });

    test("ASSUMPTION 3: a first number equal to a closed lot's supplier batch of another item answers 400 at internal_batch_number with the lot code", async () => {
        const seeded = await seedOpen([[null], [null]]);
        await closeLot(seeded.lot_ids[0]!, NUMBER);
        const message = `Nomor sama dengan batch supplier ${await lotCodeOf(seeded.lot_ids[0]!)}`;

        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 1, expected: null, absent: true }], NUMBER)))
            .rejects.toMatchObject(duplicateAt(["internal_batch_number"], message)));
        expect((await marksOf(seeded)).number).toBeNull();
    });

    test("AB27: a number that another Incoming stores answers 400 QC_INTERNAL_BATCH_TAKEN at internal_batch_number and changes nothing", async () => {
        const other = await seedOpen([[null]]);
        await markLots(other, NUMBER, [0]);
        const seeded = await seedOpen([[null]]);
        const message = `Nomor ${NUMBER} sudah dipakai`;

        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }], NUMBER), RECEIVER))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message }] }));
        expect((await marksOf(seeded)).number).toBeNull();
    });

    test("ASSUMPTION 4, I12: a marked line on a lot of an item that already has the number answers 400 at lots.<i>.supplier_batch_absent", async () => {
        const seeded = await seedOpen([[null, null]]);
        await markLots(seeded, NUMBER, [0]);
        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 1, expected: null, absent: true }])))
            .rejects.toMatchObject(duplicateAt(["lots", 0, "supplier_batch_absent"], "Item PO ini sudah punya lot dengan nomor internal")));
    });
});

describe("a supplier batch and the internal batch number (BR62, ASSUMPTION 3)", () => {
    test("AC86: a supplier batch replaces the number; the mark goes; the history keeps old_internal; I20 holds after both writes", async () => {
        const seeded = await seedOpen([[null]]);
        await markLots(seeded, NUMBER, [0]);

        await change(seeded, markBodyOf(seeded, [{ lot: 0, expected: NUMBER, to: "B-2413" }]), RECEIVER);

        // The triggers of I20 run on the clear and on the set; either write would raise on a broken row.
        expect(await marksOf(seeded)).toEqual({ number: NUMBER, lots: [["B-2413", false]] });
        expect(await markHistoryOf(seeded)).toEqual([[0, NUMBER, true, "B-2413", false]]);
    });

    test("AC86, BR44: after the final decision of the marked lot, a change answers 400 QC_STATE_INVALID", async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        await markLots(seeded, NUMBER, [0]);
        await decide(seeded, await requestOf(seeded, { defects: THREE }));
        await finish(seeded, await finalRequestOf(seeded));

        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: NUMBER, to: "B-2413" }]), RECEIVER))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" }));
        expect((await marksOf(seeded)).lots[0]).toEqual([NUMBER, true]);
    });

    const equalToNumber: Array<[string, (seeded: Seeded) => Promise<SupplierBatchInput>, number]> = [
        ["the stored number", async (seeded) => {
            await markLots(seeded, NUMBER, [0]);
            return markBodyOf(seeded, [{ lot: 1, expected: null, to: NUMBER }]);
        }, 0],
        ["the new number of the same request", async (seeded) => markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }, { lot: 1, expected: null, to: NUMBER }], NUMBER), 1],
    ];
    test.each(equalToNumber)("a typed batch equal to %s answers 400 at lots.<i>.supplier_batch", async (_label, bodyFor, index) => {
        const seeded = await seedOpen([[null], [null]]);
        const body = await bodyFor(seeded);

        await expectNoMarkChange(seeded, () => expect(change(seeded, body))
            .rejects.toMatchObject(duplicateAt(["lots", index, "supplier_batch"], QC_BATCH_EQUALS_INTERNAL_MESSAGE)));
    });

    test("a marked lot unchecked and sent with its own number as supplier text answers the same 400, not QC_SUPPLIER_BATCH_UNCHANGED", async () => {
        const seeded = await seedOpen([[null]]);
        await markLots(seeded, NUMBER, [0]);
        await expectNoMarkChange(seeded, () => expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: NUMBER, to: NUMBER }])))
            .rejects.toMatchObject(duplicateAt(["lots", 0, "supplier_batch"], QC_BATCH_EQUALS_INTERNAL_MESSAGE)));
    });
});

describe("the idempotency key with the internal batch number (S11, AB31)", () => {
    test("the same marked body replays; the same key with another number or another mark answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const seeded = await seedOpen([[null, null]]);
        const key = crypto.randomUUID();
        const body = markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }], NUMBER, key);
        const first = await change(seeded, body);

        const again = await change(seeded, body);

        expect(again).toEqual({ incoming: first.incoming, replayed: true, changed_lots: 0, sj_change: null });
        await expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: null, absent: true }], "SJ-2612-IMP-002", key)))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(change(seeded, markBodyOf(seeded, [{ lot: 0, expected: null, to: "B-2411" }], undefined, key)))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect([(await markHistoryOf(seeded)).length, (await batchEventsOf(seeded)).length]).toEqual([1, 1]);
    });

    test("a request body from before the change keeps the hash of the old rule and replays", async () => {
        const seeded = await seedOpen([[null]]);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]);
        // The hash of the batch change before plan T12 (incoming.supplier-batch.service.ts at 66ba6706f, lines 74–77).
        const legacyHash = qcShared.qcRequestHash({
            slug: seeded.slug,
            lots: body.lots.map((line) => ({ lot_slug: line.lot_slug, expected_supplier_batch: line.expected_supplier_batch, supplier_batch: line.supplier_batch })),
        });

        await change(seeded, body);

        const [event] = await batchEventsOf(seeded);
        expect(event!.request_hash).toBe(legacyHash);
        expect((await change(seeded, body)).replayed).toBe(true);
    });
});

describe("closed lots (BR44)", () => {
    test("AB17, AC56: a lot after its final decision answers 400 QC_STATE_INVALID; an open sibling in the same request does not change", async () => {
        const seeded = await seedReleased();
        await finish(seeded, await finalRequestOf(seeded));

        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [
            { lot: 0, expected: "B-2411", to: "B-2412" },
            { lot: 1, expected: null, to: "B-2413" },
        ]), RECEIVER)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" }));
        expect(await batchesOf(seeded)).toEqual(["B-2411", null]);
    });

    test("AB17, AC56: a lot rejected whole (REJECT_LOT) answers 400 QC_STATE_INVALID and changes nothing", async () => {
        const seeded = await seedRejectedWhole();
        await expectNothingChanged(seeded, () => expect(change(seeded, bodyOf(seeded, [{ lot: 0, expected: "B-2411", to: "B-2412" }]), RECEIVER))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" }));
    });

    test("AC56: a lot opens again after a corrected final decision", async () => {
        const seeded = await seedReleased();
        await finish(seeded, await finalRequestOf(seeded));
        const [lotId] = seeded.lot_ids;
        if (lotId === undefined) throw new Error(`the Incoming ${seeded.slug} has no lot`);
        const final = (await decisionsOf(lotId)).at(-1);
        if (final === undefined) throw new Error(`the lot ${lotId} of the Incoming ${seeded.slug} has no decision`);
        for (const handover of await prisma.qCHandover.findMany({ where: { items: { some: { lot_id: lotId } } } })) {
            await penyerahanService.reverse(handover.slug, { expected_version: handover.version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR);
        }
        await correctDecisionOf(seeded, final.slug);

        await change(seeded, bodyOf(seeded, [{ lot: 0, expected: "B-2411", to: "B-2412" }]));

        expect(await batchesOf(seeded)).toEqual(["B-2412", null]);
    });

    test("AC56, BR13: an older lot with a part decision stays open for its rest", async () => {
        // A counted lot of 100 without a batch, 60 of it decided GOOD by a free split (the lots from before final-decision have these rows).
        const seeded = await seedPlanIncoming([pcsItem({ ...countedLot("100"), supplier_batch: null })], { coverage_rule: "COUNT", hold_balance: true });
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { version: true } });
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { slug: true, version: true } });
        await recordSplit(seeded.slug, splitBody(incoming, lot, { good: 60, reject: 0 }), SYSTEM_ACTOR);

        await change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]));

        expect(await historyOf(seeded)).toEqual([[0, null, "B-2412", SYSTEM_ACTOR.email]]);
    });
});

describe("idempotency key (AB21, S11)", () => {
    test("the same key and body replays the first answer", async () => {
        const seeded = await seedOpen([[null]]);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]);
        const first = await change(seeded, body);

        const again = await change(seeded, body);

        expect(first.changed_lots).toBe(1);
        expect(again).toEqual({ incoming: first.incoming, replayed: true, changed_lots: 0, sj_change: null });
        expect([(await historyOf(seeded)).length, (await batchEventsOf(seeded)).length]).toEqual([1, 1]);
    });

    const conflicts: Array<[string, (seeded: Seeded, other: Seeded, key: string) => { slug: string; body: SupplierBatchInput }]> = [
        ["another Incoming path", (seeded, other, key) => ({ slug: other.slug, body: bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }], key) })],
        ["another lot_slug", (seeded, _other, key) => ({ slug: seeded.slug, body: bodyOf(seeded, [{ lot: 1, expected: null, to: "B-2412" }], key) })],
        ["another expected_supplier_batch", (seeded, _other, key) => ({ slug: seeded.slug, body: bodyOf(seeded, [{ lot: 0, expected: "B-2412", to: "B-2412" }], key) })],
        ["another supplier_batch", (seeded, _other, key) => ({ slug: seeded.slug, body: bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2413" }], key) })],
    ];
    test.each(conflicts)("the same key with %s answers 409 IDEMPOTENCY_CONFLICT", async (_label, variant) => {
        const seeded = await seedOpen([[null, null]]);
        const other = await seedOpen([[null]]);
        const key = crypto.randomUUID();
        await change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }], key));
        const { slug, body } = variant(seeded, other, key);

        await expect(changeSupplierBatches(slug, body, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect([(await historyOf(seeded)).length, (await batchEventsOf(seeded)).length, (await historyOf(other)).length]).toEqual([1, 1, 0]);
    });

    test("the same key from another account runs as its own command", async () => {
        const seeded = await seedOpen([[null, null]]);
        const key = crypto.randomUUID();
        await change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2411" }], key));

        const theirs = await change(seeded, bodyOf(seeded, [{ lot: 1, expected: null, to: "B-2412" }], key), RECEIVER);

        expect(theirs.replayed).toBe(false);
        expect(await historyOf(seeded)).toEqual([[0, null, "B-2411", SYSTEM_ACTOR.email], [1, null, "B-2412", RECEIVER.email]]);
        expect(await batchEventsOf(seeded)).toHaveLength(2);
    });
});

describe("races on the Incoming lock (AB18, D14)", () => {
    test("two changes of one lot: one is saved, the other answers 409 STALE_VERSION", async () => {
        const seeded = await seedOpen([[null]]);
        const lock = await holdIncoming(seeded);
        const settled = Promise.allSettled(["B-2411", "B-2412"].map((to) => change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to }]))));
        await waitForLockWaiters(2);
        await lock.release();

        const results = await settled;

        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { statusCode: 409, code: "STALE_VERSION" } });
        expect([(await historyOf(seeded)).length, (await batchEventsOf(seeded)).length]).toEqual([1, 1]);
    });

    test("two lots of one item set to the same batch: one is saved, the other answers 400 QC_SUPPLIER_BATCH_DUPLICATE at its line", async () => {
        const seeded = await seedOpen([[null, null]]);
        const lock = await holdIncoming(seeded);
        const settled = Promise.allSettled([0, 1].map((lot) => change(seeded, bodyOf(seeded, [{ lot, expected: null, to: "B-2411" }]))));
        await waitForLockWaiters(2);
        await lock.release();

        const results = await settled;

        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({
            reason: { statusCode: 400, code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: ["lots", 0, "supplier_batch"], message: DUPLICATE }] },
        });
        expect([(await historyOf(seeded)).length, (await batchEventsOf(seeded)).length]).toEqual([1, 1]);
    });

    test("the same request twice with one key: one change, and the second answer is the replay of the first", async () => {
        const seeded = await seedOpen([[null]]);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]);
        const lock = await holdIncoming(seeded);
        const running = Promise.all([change(seeded, body), change(seeded, body)]);
        await waitForLockWaiters(2);
        await lock.release();

        const results = await running;

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(results[0]!.incoming).toEqual(results[1]!.incoming);
        expect([(await historyOf(seeded)).length, (await batchEventsOf(seeded)).length]).toEqual([1, 1]);
    });
});

describe("unique violations of the audit key at the write (N6)", () => {
    /**
     * A second connection writes the keyed event of the same actor and key and keeps it uncommitted. The service reads no
     * replay, and its own event waits on the unique index of the key until `release` commits the first one. The held event
     * belongs to another Incoming: an event of the seeded Incoming would wait for the Incoming lock of the service (its key
     * share of the foreign key), so the service would read it as a committed replay instead (L232).
     */
    const holdKeyedEvent = async (owner: Pick<Seeded, "id">, body: SupplierBatchInput, hash: string, result: object) => {
        const lock = await holdLock((tx) => qcShared.writeAuditEvents(tx, [{
            event_type: "INCOMING_UPDATED",
            owner: { incoming_id: owner.id },
            actor: SYSTEM_ACTOR,
            idempotency: { scope: qcShared.qcScope("QC_INCOMING_SUPPLIER_BATCH", SYSTEM_ACTOR.id), key: body.idempotency_key, hash },
            source_type: "QC_SUPPLIER_BATCH",
            payload: { kind: "SUPPLIER_BATCH", lots: [], result: qcShared.toQcResultJson(result) },
        }]));
        return lock;
    };
    /** The request hash of the service (its slug and the three fields of each line), so the held event matches the request. */
    const hashOf = (seeded: Pick<Seeded, "slug">, body: LotBody) => qcShared.qcRequestHash({
        slug: seeded.slug,
        lots: body.lots.map((line) => ({ lot_slug: line.lot_slug, expected_supplier_batch: line.expected_supplier_batch, supplier_batch: line.supplier_batch })),
    });

    test("a violation by a concurrent identical request: the answer is its stored result, and the request changes nothing", async () => {
        const seeded = await seedOpen([[null]]);
        const other = await seedOpen([[null]]);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]);
        const stored = await loadIncoming(prisma, other.id);

        await expectNothingChanged(seeded, async () => {
            const first = await holdKeyedEvent(other, body, hashOf(seeded, body), stored);
            const running = change(seeded, body);
            await waitForLockWaiters(1);
            await first.release();

            const again = await running;

            expect(again.replayed).toBe(true);
            expect(qcShared.toQcResultJson(again.incoming)).toEqual(qcShared.toQcResultJson(stored));
        });
    });

    test("a violation by the same key with another body answers 409 IDEMPOTENCY_CONFLICT and changes nothing", async () => {
        const seeded = await seedOpen([[null]]);
        const other = await seedOpen([[null]]);
        const body = bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }]);

        await expectNothingChanged(seeded, async () => {
            const first = await holdKeyedEvent(other, body, hashOf(other, body), await loadIncoming(prisma, other.id));
            const running = change(seeded, body);
            await waitForLockWaiters(1);
            await first.release();

            await expect(running).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        });
    });
});

describe("unique violations that are not a replay race (N6, I12)", () => {
    type SqlQuery = ReturnType<typeof sql>;
    /**
     * Runs `run` while a probe trigger of the test database exists, and drops it in `finally` (fixture pattern of
     * `sampling-standard.reset.test.ts`). The probe changes no constraint of the schema (L214).
     */
    const withProbe = async (create: readonly SqlQuery[], drop: readonly SqlQuery[], run: () => Promise<void>): Promise<void> => {
        try {
            for (const statement of create) await observer.query(statement);
            await run();
        } finally {
            for (const statement of drop) await observer.query(statement);
        }
    };

    test("a history slug that already exists: the P2002 of the slug propagates, and nothing changes", async () => {
        const other = await seedOpen([[null]]);
        await change(other, bodyOf(other, [{ lot: 0, expected: null, to: "B-2411" }]));
        const seeded = await seedOpen([[null]]);

        // Each new history row takes the slug of the history row of `other`.
        await withProbe([
            sql`CREATE FUNCTION "qcsb_probe_slug"() RETURNS trigger LANGUAGE plpgsql AS $$
             BEGIN
               SELECT slug INTO NEW.slug FROM "qc_lot_batch_changes" WHERE lot_id <> NEW.lot_id LIMIT 1;
               RETURN NEW;
             END;
             $$`,
            sql`CREATE TRIGGER "qcsb_probe_slug" BEFORE INSERT ON "qc_lot_batch_changes" FOR EACH ROW EXECUTE FUNCTION "qcsb_probe_slug"()`,
        ], [
            sql`DROP TRIGGER IF EXISTS "qcsb_probe_slug" ON "qc_lot_batch_changes"`,
            sql`DROP FUNCTION IF EXISTS "qcsb_probe_slug"()`,
        ], async () => {
            await expectNothingChanged(seeded, async () => {
                const refused = await change(seeded, bodyOf(seeded, [{ lot: 0, expected: null, to: "B-2412" }])).then(
                    () => null,
                    (err: unknown) => err,
                );
                expect(refused).toMatchObject({ code: "P2002" });
                expect(isPrismaUniqueViolationOn(refused, "qc_lot_batch_changes_slug_key")).toBe(true);
            });
        });
        expect(await historyOf(other)).toEqual([[0, null, "B-2411", SYSTEM_ACTOR.email]]);
    });

    test("I12 at the batch update: 400 QC_SUPPLIER_BATCH_DUPLICATE at the line, and nothing changes", async () => {
        // The second lot starts with a batch, so the clear before the set (service, swap step) must roll back too (BE r3 F1).
        const seeded = await seedOpen([["B-2411", "B-2413"]]);

        // The set of "B-2412" writes the batch of the sibling lot instead, after the duplicate check of the service.
        await withProbe([
            sql`CREATE FUNCTION "qcsb_probe_batch"() RETURNS trigger LANGUAGE plpgsql AS $$
             BEGIN
               NEW.supplier_batch := 'B-2411';
               RETURN NEW;
             END;
             $$`,
            sql`CREATE TRIGGER "qcsb_probe_batch" BEFORE UPDATE OF supplier_batch ON "qc_lots"
             FOR EACH ROW WHEN (NEW.supplier_batch = 'B-2412') EXECUTE FUNCTION "qcsb_probe_batch"()`,
        ], [
            sql`DROP TRIGGER IF EXISTS "qcsb_probe_batch" ON "qc_lots"`,
            sql`DROP FUNCTION IF EXISTS "qcsb_probe_batch"()`,
        ], async () => {
            await expectNothingChanged(seeded, async () => {
                await expect(change(seeded, bodyOf(seeded, [{ lot: 1, expected: "B-2413", to: "B-2412" }]))).rejects.toMatchObject({
                    statusCode: 400, code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: ["lots", 0, "supplier_batch"], message: DUPLICATE }],
                });
            });
        });
        expect(await batchesOf(seeded)).toEqual(["B-2411", "B-2413"]);
    });
});

test("D09: the statements of a change are the same for 1 and 200 lines", async () => {
    const lots = (count: number) => Array.from({ length: count }, (): string | null => null);
    const one = await seedOpen([lots(200)]);
    const many = await seedOpen([lots(200)]);
    await change(one, bodyOf(one, [{ lot: 0, expected: null, to: "W-0" }]));

    const forOne = await statementsOf(() => change(one, bodyOf(one, [{ lot: 1, expected: null, to: "W-1" }])));
    const forMany = await statementsOf(() => change(many, bodyOf(many, many.lot_ids.map((_id, lot) => ({ lot, expected: null, to: `B-${lot}` })))));

    expect(forMany).toBe(forOne);
    expect((await historyOf(many)).length).toBe(200);
});

test("D09: the statements of one change are the same with 1 and with 200 stored lots of the item", async () => {
    const lots = (count: number) => Array.from({ length: count }, (): string | null => null);
    const few = await seedOpen([lots(1)]);
    const many = await seedOpen([lots(200)]);
    await change(few, bodyOf(few, [{ lot: 0, expected: null, to: "W-0" }]));
    await change(many, bodyOf(many, [{ lot: 1, expected: null, to: "W-0" }]));

    const forFew = await statementsOf(() => change(few, bodyOf(few, [{ lot: 0, expected: "W-0", to: "W-1" }])));
    const forMany = await statementsOf(() => change(many, bodyOf(many, [{ lot: 0, expected: null, to: "W-1" }])));

    expect(forMany).toBe(forFew);
    expect((await historyOf(many)).length).toBe(2);
});
