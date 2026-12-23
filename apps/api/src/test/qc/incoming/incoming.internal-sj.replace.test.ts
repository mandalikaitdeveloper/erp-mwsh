import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QCTimelineSjChangeSchema, ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { auditIdentityOf, logActivityFor } from "../../../lib/activity-logger.js";
import { supplierBatchActivity } from "../../../modules/application/qc/incoming/incoming.controller.js";
import { RequestQCIncomingSupplierBatchSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches, type SupplierBatchInput } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { internalBatchHead } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import { waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { jakartaDate, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { qcQty, seedItemQcContext, type ItemQcContext } from "../qc-item.fixture.js";
import { settleUnderHeldLock } from "./incoming.internal-batch.fixture.js";
import { arrivalWithoutSj, receiveBody, storedSjOf } from "./incoming.internal-sj.fixture.js";
import { auth, BASE, send, token } from "./incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-sj.replace.test.ts
// "Ubah Terima Fisik" replaces the internal SJ number with the real number and its date (final-decision BR68–BR71, api.md → Goods
// without an SJ number, flow.md → Replacement, plan T8 and N3). AC96–AC101, AB34–AB36.
beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

const NUMBER = `${internalBatchHead("IMPORT", jakartaDate())}005`;
const REAL = "SJ/XII/778";
const TODAY = jakartaDate();
const YESTERDAY = jakartaDate(-1);
const SJ_SOURCE = "QC_SJ_NUMBER";
// The longest SJ numbers (VARCHAR(100)): the internal number and the real number of a replacement. Each log test has its own real
// number, so its log lookup cannot find the row of another test (T06).
const LONG_NUMBER = NUMBER.padEnd(100, "9");
const LONG_REAL = REAL.padEnd(100, "7");
const LONG_REAL_ACT_AS = REAL.padEnd(100, "8");
const LONG_REAL_COMBINED = REAL.padEnd(100, "6");
/** The real actor of the act-as cases, and the act-as target of the code review r2 (25 characters). */
const ACT_AS_ACTOR_EMAIL = "qc-admin@test.local";
const ACT_AS_TARGET_EMAIL = "warehouse.team@test.local";

/** The activity log rows of one actor that name one value: a log test expects exactly one. */
const logsOf = async (email: string, value: string) =>
    (await prisma.loggingActivity.findMany({ where: { email, description: { contains: value } }, select: { description: true } })).map((row) => row.description);

/** The keys of Terima Fisik for an IMPORT PO (BR46, BR71). */
const RECEIVER_KEYS = [PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReceive];
const RECEIVER = staffActor(RECEIVER_KEYS);
/** A second account with the same keys and its own ID, so a stale check scoped to one account fails the races (AB35, T11). */
const OTHER_RECEIVER = staffActor(RECEIVER_KEYS, TEST_SUPERADMIN_ID, "other@test.local");

/** The Incoming lock of flow.md → Replacement, taken by a test transaction (Pattern B). */
const lockIncomingOf = (seeded: Pick<Marked, "id">) => async (tx: Prisma.TransactionClient): Promise<void> => {
    await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`;
};

type Marked = { id: string; slug: string; lot_slugs: string[] };

/**
 * A received Incoming of AC89: "Tidak ada nomor SJ" with the internal number, Tanggal terima today, one open lot "B-2411". With
 * `absentLine` it is the Incoming of AC90: a second item with "Tidak ada batch", so its lot has the internal number too.
 */
const seedMarked = async (absentLine = false, number = NUMBER): Promise<Marked> => {
    const ctx = await seedItemQcContext({ ordered: absentLine ? [100, 50] : [100], category: "IMPORT" });
    const arrival = await arrivalWithoutSj(ctx, absentLine ? [100, 50] : [100]);
    const rows = absentLine ? [{ index: 0, qty: 100, batch: "B-2411" }, { index: 1, qty: 50, absent: true as const }] : [{ qty: 100, batch: "B-2411" }];
    await incomingService.receive(arrival.slug, receiveBody(ctx, arrival, rows, { delivery_note_number_absent: true, internal_batch_number: number }), SYSTEM_ACTOR);
    const row = await prisma.qCIncoming.findUniqueOrThrow({
        where: { slug: arrival.slug }, select: { id: true, lots: { select: { slug: true }, orderBy: { lot_code: "asc" } } },
    });
    return { id: row.id, slug: arrival.slug, lot_slugs: row.lots.map((lot) => lot.slug) };
};

type Sj = { expected_delivery_note_number?: string; delivery_note_number?: string; delivery_note_date?: string };
type LotLine = { lot_slug: string; expected_supplier_batch: string | null; supplier_batch: string };

/** The validated body, as the route hands it to the service. The default `sj` is the replacement of AC96. */
const bodyOf = (input: { sj?: Sj | null; lots?: LotLine[]; key?: string } = {}): SupplierBatchInput => RequestQCIncomingSupplierBatchSchema.parse({
    idempotency_key: input.key ?? crypto.randomUUID(),
    ...(input.sj !== null && { sj: { expected_delivery_note_number: NUMBER, delivery_note_number: REAL, delivery_note_date: YESTERDAY, ...input.sj } }),
    ...(input.lots !== undefined && { lots: input.lots }),
});
const replace = (seeded: Pick<Marked, "slug">, body: SupplierBatchInput, actor = RECEIVER) => changeSupplierBatches(seeded.slug, body, actor);

/** The SJ data, the lots, the lot history, the events of the replacement and of the batch change, and the activity log rows. */
const stateOf = async (seeded: Marked) => {
    const events = await prisma.qCAuditEvent.findMany({
        where: { incoming_id: seeded.id, source_type: { in: [SJ_SOURCE, "QC_SUPPLIER_BATCH"] } },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { source_type: true, idempotency_key: true, payload: true },
    });
    return {
        ...(await storedSjOf(seeded.slug)),
        history: await prisma.qCLotBatchChange.count({ where: { lot: { incoming_id: seeded.id } } }),
        sj_events: events.filter((event) => event.source_type === SJ_SOURCE).map((event) => event.payload),
        keyed_events: events.filter((event) => event.source_type === "QC_SUPPLIER_BATCH").length,
        logs: await prisma.loggingActivity.count({ where: { description: { contains: seeded.slug } } }),
    };
};

/** The state of a marked Incoming of AC89 that nothing changed. */
const untouched = (
    lots: Array<{ supplier_batch: string; supplier_batch_internal: boolean }> = [{ supplier_batch: "B-2411", supplier_batch_internal: false }],
): Awaited<ReturnType<typeof stateOf>> => ({
    status: "QUANTITY_CHECK", delivery_note_number: NUMBER, delivery_note_date: TODAY, delivery_note_number_internal: true, internal_batch_number: NUMBER, lots,
    history: 0, sj_events: [], keyed_events: 0, logs: 0,
});
const SJ_CHANGE = { from: NUMBER, from_date: TODAY, to: REAL, to_date: YESTERDAY };

/** The timeline events with an SJ change, each parsed with the shared schema. */
const sjChangesOf = (incoming: ResponseQCIncomingDTO) => (incoming.timeline ?? [])
    .filter((event) => event.sj_change !== undefined)
    .map((event) => ({ ...event, sj_change: QCTimelineSjChangeSchema.parse(event.sj_change) }));

/** A decided lot, as a final decision leaves it: hold 0 (BR44). */
const decideAll = async (seeded: Marked) => {
    await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { hold_qty: 0, good_qty: 100 } });
    await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { status: "INSPECTION_COMPLETED" } });
};

describe("Ubah Terima Fisik replaces the internal SJ number (BR68–BR71)", () => {
    test("AC96: the real number and date replace the internal ones without the mark; Riwayat shows the change with the account and the time", async () => {
        const seeded = await seedMarked();

        const { incoming, replayed, changed_lots } = await replace(seeded, bodyOf());

        expect([replayed, changed_lots]).toEqual([false, 0]);
        expect(ResponseQCIncomingSchema.safeParse(incoming).success).toBe(true);
        expect(incoming).toMatchObject({ delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false, internal_batch_number: NUMBER });
        expect(sjChangesOf(incoming)).toEqual([expect.objectContaining({ event_type: "INCOMING_UPDATED", actor_email: RECEIVER.email, lot_slug: null, sj_change: SJ_CHANGE })]);
        expect(await stateOf(seeded)).toMatchObject({
            delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }], history: 0, sj_events: [SJ_CHANGE], keyed_events: 1,
        });
        const keyed = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: seeded.id, source_type: "QC_SUPPLIER_BATCH" }, select: { payload: true } });
        expect(keyed.payload).toMatchObject({ kind: "SUPPLIER_BATCH", lots: [] });
    });

    test("AC96: the detail read shows the change in Riwayat with the slug and the time of its own event", async () => {
        const seeded = await seedMarked();
        // The receipt events an hour earlier: a timeline that gives the replacement the receipt time fails (C11).
        await prisma.qCAuditEvent.updateMany({ where: { incoming_id: seeded.id }, data: { created_at: new Date(Date.now() - 3_600_000) } });
        await replace(seeded, bodyOf());
        const stored = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: seeded.id, source_type: SJ_SOURCE }, select: { slug: true, created_at: true } });

        const detail = await incomingService.detail(seeded.slug, RECEIVER);

        expect(sjChangesOf(detail).map((event) => ({ slug: event.slug, created_at: new Date(event.created_at).toISOString(), sj_change: event.sj_change })))
            .toEqual([{ slug: stored.slug, created_at: stored.created_at.toISOString(), sj_change: SJ_CHANGE }]);
        expect(detail.timeline!.filter((event) => event.sj_change === undefined).every((event) => !("sj_change" in event))).toBe(true);
    });

    test("BR65 with a stored SJ date: the history names the stored date as the old date", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const arrival = await arrivalWithoutSj(ctx, [100], { delivery_note_date: YESTERDAY });
        await incomingService.receive(arrival.slug, receiveBody(ctx, arrival, [{ qty: 100, batch: "B-2411" }], { delivery_note_number_absent: true, internal_batch_number: NUMBER }), SYSTEM_ACTOR);

        const { incoming } = await replace({ slug: arrival.slug }, bodyOf({ sj: { delivery_note_date: TODAY } }));

        expect(sjChangesOf(incoming).map((event) => event.sj_change)).toEqual([{ from: NUMBER, from_date: YESTERDAY, to: REAL, to_date: TODAY }]);
    });

    const REFUSED: ReadonlyArray<[string, Sj, object]> = [
        ["the internal number as the real number", { delivery_note_number: NUMBER },
            { statusCode: 400, code: "QC_SJ_NUMBER_INTERNAL", details: [{ path: ["sj", "delivery_note_number"] }] }],
        ["a date after Tanggal terima", { delivery_note_date: jakartaDate(1) },
            { statusCode: 400, code: "STOCK_DATE_INVALID", details: [{ path: ["sj", "delivery_note_date"] }] }],
    ];
    for (const [name, sj, error] of REFUSED) {
        test(`AC97: ${name} is refused at its field; nothing is saved`, async () => {
            const seeded = await seedMarked();

            await expect(replace(seeded, bodyOf({ sj }))).rejects.toMatchObject(error);

            expect(await stateOf(seeded)).toEqual(untouched());
        });
    }

    test("AC97: Tanggal terima itself is a valid SJ date", async () => {
        const seeded = await seedMarked();

        await replace(seeded, bodyOf({ sj: { delivery_note_date: TODAY } }));

        expect(await stateOf(seeded)).toMatchObject({ delivery_note_number: REAL, delivery_note_date: TODAY, delivery_note_number_internal: false });
    });

    test("AC98, AB34: after the replacement, a change of the real number is refused at sj; the real number stays", async () => {
        const seeded = await seedMarked();
        await replace(seeded, bodyOf());
        const before = await stateOf(seeded);

        await expect(replace(seeded, bodyOf({ sj: { expected_delivery_note_number: REAL, delivery_note_number: "SJ/XII/779" } }))).rejects.toMatchObject({
            statusCode: 400, code: "QC_STATE_INVALID", details: [{ path: ["sj"], message: "Nomor SJ asli tidak dapat diubah" }],
        });

        expect(await stateOf(seeded)).toEqual(before);
    });

    test("AB34: an Incoming received with a real SJ number refuses a replacement; nothing changes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const arrival = await arrivalWithoutSj(ctx, [100], { kinds: ["PACKING_LIST", "DELIVERY_NOTE"] });
        await incomingService.receive(arrival.slug, receiveBody(ctx, arrival, [{ qty: 100, batch: "B-2411" }], { delivery_note_number: "SJ-01", delivery_note_date: TODAY }), SYSTEM_ACTOR);

        await expect(replace({ slug: arrival.slug }, bodyOf({ sj: { expected_delivery_note_number: "SJ-01" } }))).rejects.toMatchObject({
            statusCode: 400, code: "QC_STATE_INVALID", details: [{ path: ["sj"] }],
        });

        expect(await storedSjOf(arrival.slug)).toMatchObject({ delivery_note_number: "SJ-01", delivery_note_date: TODAY, delivery_note_number_internal: false });
    });

    test("AB35: a replacement that expects another stored number answers 409 STALE_VERSION; the first number stays", async () => {
        const seeded = await seedMarked();
        await replace(seeded, bodyOf());
        const before = await stateOf(seeded);

        await expect(replace(seeded, bodyOf({ sj: { delivery_note_number: "SJ/XII/900" } }), OTHER_RECEIVER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await stateOf(seeded)).toEqual(before);
    });

    test("AB35: two accounts replace with other numbers behind a held Incoming lock: one saves, the other answers 409 STALE_VERSION", async () => {
        const seeded = await seedMarked();
        const attempts = [{ actor: RECEIVER, number: REAL }, { actor: OTHER_RECEIVER, number: "SJ/XII/900" }];

        const results = await settleUnderHeldLock(
            lockIncomingOf(seeded),
            () => attempts.map(({ actor, number }) => replace(seeded, bodyOf({ sj: { delivery_note_number: number } }), actor)),
            () => waitForLockWaiters(2),
        );

        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        const winner = attempts[results.findIndex((result) => result.status === "fulfilled")]!;
        expect((results.find((result) => result.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await stateOf(seeded)).toMatchObject({
            delivery_note_number: winner.number, delivery_note_number_internal: false, keyed_events: 1, sj_events: [{ ...SJ_CHANGE, to: winner.number }],
        });
        const changes = sjChangesOf(await incomingService.detail(seeded.slug, RECEIVER));
        expect(changes.map((event) => [event.actor_email, event.sj_change.to])).toEqual([[winner.actor.email, winner.number]]);
    });

    test("AB35: the same request twice at once with one key and one account has one effect; both answers are the first one", async () => {
        const seeded = await seedMarked();
        const body = bodyOf();

        const results = await settleUnderHeldLock(lockIncomingOf(seeded), () => [replace(seeded, body), replace(seeded, body)], () => waitForLockWaiters(2));

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const [first, second] = results.map((result) => (result as PromiseFulfilledResult<Awaited<ReturnType<typeof replace>>>).value);
        expect([first!.replayed, second!.replayed].sort()).toEqual([false, true]);
        expect({ ...second!.incoming }).toEqual({ ...first!.incoming });
        expect(await stateOf(seeded)).toMatchObject({ delivery_note_number: REAL, sj_events: [SJ_CHANGE], keyed_events: 1 });
    });
});

describe("Ubah Terima Fisik: the status of the Incoming and its lots (AC99, BR44)", () => {
    test.each(["QUANTITY_CHECK", "QUALITY_CHECK"] as const)("AC99: an Incoming in %s with an open lot saves the replacement", async (status) => {
        const seeded = await seedMarked();
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { status } });

        await replace(seeded, bodyOf());

        expect(await stateOf(seeded)).toMatchObject({ status, delivery_note_number: REAL, delivery_note_number_internal: false });
    });

    test("AC99: with every lot decided (INSPECTION_COMPLETED), the real SJ number and date are saved; no lot changes", async () => {
        const seeded = await seedMarked();
        await decideAll(seeded);

        await replace(seeded, bodyOf());

        expect(await stateOf(seeded)).toMatchObject({
            status: "INSPECTION_COMPLETED", delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }], history: 0, sj_events: [SJ_CHANGE],
        });
    });

    test("AC99: a cancelled Incoming (whole receipt corrected) answers QC_STATE_INVALID; nothing changes", async () => {
        const seeded = await seedMarked();
        // The state that a full receive correction leaves: the receipt and the mark stay (data.md I22).
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { status: "CANCELLED", cancelled_at: new Date(), cancel_reason: "Koreksi penerimaan" } });

        await expect(replace(seeded, bodyOf())).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await stateOf(seeded)).toEqual({ ...untouched(), status: "CANCELLED" });
    });

    test("AC99: an Incoming before its receipt answers QC_STATE_INVALID; nothing changes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const arrival = await arrivalWithoutSj(ctx, [100]);

        await expect(replace({ slug: arrival.slug }, bodyOf())).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await storedSjOf(arrival.slug)).toMatchObject({ status: "AWAITING_RECEIPT", delivery_note_number: null, delivery_note_number_internal: false });
    });

    test("AC99, AC101: a batch change of a decided lot with the replacement in one request answers QC_STATE_INVALID; neither is saved", async () => {
        const seeded = await seedMarked();
        await decideAll(seeded);

        await expect(replace(seeded, bodyOf({ lots: [{ lot_slug: seeded.lot_slugs[0]!, expected_supplier_batch: "B-2411", supplier_batch: "B-2412" }] })))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await stateOf(seeded)).toEqual({ ...untouched(), status: "INSPECTION_COMPLETED" });
    });
});

describe("Ubah Terima Fisik: the replacement and the lots (AC100, AC101, BR70)", () => {
    const AC90_LOTS = [{ supplier_batch: "B-2411", supplier_batch_internal: false }, { supplier_batch: NUMBER, supplier_batch_internal: true }];

    test("AC100: an SJ-only replacement keeps the internal number of the lot with Tanpa batch supplier and of the Incoming", async () => {
        const seeded = await seedMarked(true);

        await replace(seeded, bodyOf());

        expect(await stateOf(seeded)).toMatchObject({ delivery_note_number: REAL, delivery_note_number_internal: false, internal_batch_number: NUMBER, lots: AC90_LOTS, history: 0 });
    });

    test("AC101: the real SJ number, its date, and the batch B-2411 of the marked lot save together", async () => {
        const seeded = await seedMarked(true);

        const { incoming, changed_lots } = await replace(seeded, bodyOf({ lots: [{ lot_slug: seeded.lot_slugs[1]!, expected_supplier_batch: NUMBER, supplier_batch: "B-2411" }] }));

        expect(changed_lots).toBe(1);
        expect(sjChangesOf(incoming).map((event) => event.sj_change)).toEqual([SJ_CHANGE]);
        expect(await stateOf(seeded)).toMatchObject({
            delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }, { supplier_batch: "B-2411", supplier_batch_internal: false }],
            history: 1, sj_events: [SJ_CHANGE], keyed_events: 1,
        });
    });

    test("AC101: a refused SJ part refuses the lot part too; nothing is saved", async () => {
        const seeded = await seedMarked(true);

        await expect(replace(seeded, bodyOf({ sj: { delivery_note_number: NUMBER }, lots: [{ lot_slug: seeded.lot_slugs[1]!, expected_supplier_batch: NUMBER, supplier_batch: "B-2411" }] })))
            .rejects.toMatchObject({ code: "QC_SJ_NUMBER_INTERNAL" });

        expect(await stateOf(seeded)).toEqual(untouched(AC90_LOTS));
    });

    test("AC101: a refused lot part refuses the SJ part too; nothing is saved", async () => {
        const seeded = await seedMarked(true);

        await expect(replace(seeded, bodyOf({ lots: [{ lot_slug: seeded.lot_slugs[1]!, expected_supplier_batch: "B-OLD", supplier_batch: "B-2411" }] })))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await stateOf(seeded)).toEqual(untouched(AC90_LOTS));
    });
});

describe("Ubah Terima Fisik: the replay of the replacement (S11, AB35)", () => {
    const REPLAYS: ReadonlyArray<[string, (seeded: Marked, key: string) => SupplierBatchInput, boolean]> = [
        ["an SJ-only request", (_seeded, key) => bodyOf({ key }), true],
        ["a lot-only request", (seeded, key) => bodyOf({ key, sj: null, lots: [{ lot_slug: seeded.lot_slugs[1]!, expected_supplier_batch: NUMBER, supplier_batch: "B-2411" }] }), false],
        ["a combined request", (seeded, key) => bodyOf({ key, lots: [{ lot_slug: seeded.lot_slugs[1]!, expected_supplier_batch: NUMBER, supplier_batch: "B-2411" }] }), true],
    ];
    const lotBatchesOf = (incoming: ResponseQCIncomingDTO) => incoming.items!.flatMap((item) => item.lots).map((lot) => lot.supplier_batch);
    /** A newer batch change of the open lot B-2411, with its own key. */
    const changeOpenBatch = (seeded: Marked) =>
        replace(seeded, bodyOf({ sj: null, lots: [{ lot_slug: seeded.lot_slugs[0]!, expected_supplier_batch: "B-2411", supplier_batch: "B-2499" }] }));

    for (const [name, bodyFor, withSj] of REPLAYS) {
        test(`the replay of ${name} after a newer change returns the first answer with its SJ data, lots, and history; the database keeps the newer state`, async () => {
            const seeded = await seedMarked(true);
            const body = bodyFor(seeded, crypto.randomUUID());
            const first = await replace(seeded, body);
            // A retry that reloads the current Incoming instead of the first answer shows this newer change (C10).
            if (withSj) await changeOpenBatch(seeded);
            else await replace(seeded, bodyOf());
            const newer = await stateOf(seeded);

            const again = await replace(seeded, body);

            expect([again.replayed, again.changed_lots]).toEqual([true, 0]);
            expect(ResponseQCIncomingSchema.parse(again.incoming)).toEqual(ResponseQCIncomingSchema.parse(first.incoming));
            expect(again.incoming).toMatchObject(withSj ? { delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false } : { delivery_note_number: NUMBER, delivery_note_number_internal: true });
            expect(sjChangesOf(again.incoming).map((event) => event.sj_change)).toEqual(withSj ? [SJ_CHANGE] : []);
            expect(lotBatchesOf(again.incoming)).not.toContain("B-2499");
            expect(newer).toMatchObject(withSj
                ? { delivery_note_number: REAL, lots: [{ supplier_batch: "B-2499", supplier_batch_internal: false }, { supplier_batch: expect.any(String) }] }
                : { delivery_note_number: REAL, delivery_note_number_internal: false, sj_events: [SJ_CHANGE] });
            expect(await stateOf(seeded)).toEqual(newer);
        });
    }

    const CONFLICTS: ReadonlyArray<[string, Sj]> = [["another SJ number", { delivery_note_number: "SJ/XII/900" }], ["another SJ date", { delivery_note_date: TODAY }]];
    for (const [name, sj] of CONFLICTS) {
        test(`the same key with ${name} answers 409 IDEMPOTENCY_CONFLICT without a second effect`, async () => {
            const seeded = await seedMarked();
            const key = crypto.randomUUID();
            await replace(seeded, bodyOf({ key }));
            const after = await stateOf(seeded);

            await expect(replace(seeded, bodyOf({ key, sj }))).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

            expect(await stateOf(seeded)).toEqual(after);
        });
    }
});

describe("PATCH /qc/incoming/:slug/supplier-batches with sj (BR71, AB36)", () => {
    const pathOf = (seeded: Pick<Marked, "slug">) => `${BASE}/${seeded.slug}/supplier-batches`;
    const wire = (extra: Record<string, unknown> = {}) => ({
        idempotency_key: crypto.randomUUID(), sj: { expected_delivery_note_number: NUMBER, delivery_note_number: REAL, delivery_note_date: YESTERDAY }, ...extra,
    });

    test("401 without a token; nothing changes", async () => {
        const seeded = await seedMarked();

        const res = await app.request(pathOf(seeded), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(wire()) });

        expect(res.status).toBe(401);
        expect(await stateOf(seeded)).toEqual(untouched());
    });

    test("AB36: 403 without qc:incoming:receive, without the PO category read key, and without its receive key; nothing changes", async () => {
        const seeded = await seedMarked();
        const tokens = [
            await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReceive]),
            await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.purchase.importReceive]),
            await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryImportRead]),
            // The keys of another PO category do not count (S05).
            await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]),
        ];

        const statuses = [];
        for (const t of tokens) statuses.push((await send(t, "PATCH", pathOf(seeded), wire())).status);

        expect(statuses).toEqual([403, 403, 403, 403]);
        expect(await stateOf(seeded)).toEqual(untouched());
    });

    test("BR71: a non-system account with exactly the keys of Terima Fisik saves it (200); the activity log names the old and the new number once", async () => {
        const seeded = await seedMarked();
        const receiver = await token(RECEIVER_KEYS);
        const body = wire();

        const saved = await send(receiver, "PATCH", pathOf(seeded), body);
        const replay = await send(receiver, "PATCH", pathOf(seeded), body);

        expect([saved.status, replay.status]).toEqual([200, 200]);
        const savedBody = (await saved.json()) as { data: ResponseQCIncomingDTO & { replayed: boolean } };
        expect(savedBody.data).toMatchObject({ delivery_note_number: REAL, delivery_note_number_internal: false, replayed: false });
        expect(ResponseQCIncomingSchema.safeParse(savedBody.data).success).toBe(true);
        expect(((await replay.json()) as { data: { replayed: boolean } }).data.replayed).toBe(true);
        const logs = await prisma.loggingActivity.findMany({ where: { description: { contains: seeded.slug } }, select: { description: true } });
        const incomingNumber = (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { incoming_number: true } })).incoming_number;
        expect(logs.map((log) => log.description)).toEqual([`Replaced SJ (nomor internal) ${NUMBER} with ${REAL} on QC Incoming ${incomingNumber} (${seeded.slug}); 0 lot`]);
    });

    test("BR71, S02: with two SJ numbers of 100 characters the log keeps the label, both full numbers, and the lot count", async () => {
        const seeded = await seedMarked(false, LONG_NUMBER);
        const incomingNumber = (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { incoming_number: true } })).incoming_number;

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), wire({ sj: { expected_delivery_note_number: LONG_NUMBER, delivery_note_number: LONG_REAL, delivery_note_date: YESTERDAY } }));

        expect(res.status).toBe(200);
        expect(await logsOf("staff@test.local", LONG_REAL)).toEqual([`SJ (nomor internal) ${LONG_NUMBER} -> ${LONG_REAL} on ${incomingNumber}; 0 lot`]);
    });

    test("BR71, S02: in act-as, the prefix comes first and the log still keeps the label, both full numbers, and the lot count", async () => {
        const seeded = await seedMarked(false, LONG_NUMBER);
        const actor = { ...RECEIVER, act: { id: TEST_SUPERADMIN_ID, email: ACT_AS_ACTOR_EMAIL, sid: crypto.randomUUID() } };
        const result = await replace(seeded, bodyOf({ sj: { expected_delivery_note_number: LONG_NUMBER, delivery_note_number: LONG_REAL_ACT_AS } }), actor);

        await logActivityFor(auditIdentityOf(actor), "UPDATE", supplierBatchActivity(result, actor));

        expect(await logsOf(ACT_AS_ACTOR_EMAIL, LONG_REAL_ACT_AS)).toEqual([`[act-as ${RECEIVER.email}] SJ internal ${LONG_NUMBER}->${LONG_REAL_ACT_AS};0`]);
    });

    test("BR71, BE1-08: a combined save in act-as as a target of 25 characters keeps the label, both full numbers, and its lot count", async () => {
        const seeded = await seedMarked(false, LONG_NUMBER);
        const actor = { ...RECEIVER, email: ACT_AS_TARGET_EMAIL, act: { id: TEST_SUPERADMIN_ID, email: ACT_AS_ACTOR_EMAIL, sid: crypto.randomUUID() } };
        const result = await replace(seeded, bodyOf({
            sj: { expected_delivery_note_number: LONG_NUMBER, delivery_note_number: LONG_REAL_COMBINED },
            lots: [{ lot_slug: seeded.lot_slugs[0]!, expected_supplier_batch: "B-2411", supplier_batch: "B-2412" }],
        }), actor);

        await logActivityFor(auditIdentityOf(actor), "UPDATE", supplierBatchActivity(result, actor));

        expect(result.changed_lots).toBe(1);
        const logs = await logsOf(ACT_AS_ACTOR_EMAIL, LONG_REAL_COMBINED);
        expect(logs).toEqual([`[act-as ${ACT_AS_TARGET_EMAIL}] SJ internal ${LONG_NUMBER}->${LONG_REAL_COMBINED};1`]);
        expect(logs[0]!.length).toBeLessThanOrEqual(255);
        // An SJ-only change of the same numbers logs another text (S02).
        expect(supplierBatchActivity({ ...result, changed_lots: 0 }, actor)).not.toBe(supplierBatchActivity(result, actor));
    });

    test("BR71, S02: for act-as targets of 25, 27, and 100 characters with 1 and 100 changed lots, the stored log is never cut", async () => {
        const seeded = await seedMarked(false, LONG_NUMBER);
        const base = { ...RECEIVER, act: { id: TEST_SUPERADMIN_ID, email: ACT_AS_ACTOR_EMAIL, sid: crypto.randomUUID() } };
        const result = await replace(seeded, bodyOf({ sj: { expected_delivery_note_number: LONG_NUMBER, delivery_note_number: LONG_REAL_ACT_AS } }), base);
        const incomingNumber = result.incoming.incoming_number;
        // Account emails allow 100 characters (user.schema.ts).
        const targets = [ACT_AS_TARGET_EMAIL, "warehouse.team12@test.local", `${"w".repeat(89)}@test.local`];
        const numbers = (lots: number) => `SJ internal ${LONG_NUMBER}->${LONG_REAL_ACT_AS};${lots}`;
        const noNumbers = (lots: number) => `Replaced SJ (nomor internal) on ${incomingNumber}; ${lots} lot; numbers in Riwayat`;
        const cases = targets.flatMap((target) => [1, 100].map((lots) => ({ target, lots })));

        const stored: string[] = [];
        for (const { target, lots } of cases) {
            const actor = { ...base, email: target };
            await logActivityFor(auditIdentityOf(actor), "UPDATE", supplierBatchActivity({ ...result, changed_lots: lots }, actor));
            const row = await prisma.loggingActivity.findFirstOrThrow({ where: { email: ACT_AS_ACTOR_EMAIL }, orderBy: { id: "desc" }, select: { description: true } });
            stored.push(row.description);
        }

        expect(targets.map((target) => target.length)).toEqual([25, 27, 100]);
        expect(stored).toEqual(cases.map(({ target, lots }) => `[act-as ${target}] ${target.length < 100 ? numbers(lots) : noNumbers(lots)}`));
        for (const [index, description] of stored.entries()) {
            expect(description.length).toBeLessThanOrEqual(255);
            expect(description.endsWith("...")).toBe(false);
            expect(description).toContain(" internal");
            expect(description).toMatch(new RegExp(`(;${cases[index]!.lots}| ${cases[index]!.lots} lot;)`));
        }
    });

    const MALFORMED: ReadonlyArray<[string, Record<string, unknown>, Array<string | number>]> = [
        ["AC97: an SJ number without a date", { sj: { expected_delivery_note_number: NUMBER, delivery_note_number: REAL } }, ["sj", "delivery_note_date"]],
        ["an extra key in sj", { sj: { expected_delivery_note_number: NUMBER, delivery_note_number: REAL, delivery_note_date: YESTERDAY, delivery_note_number_internal: false } }, ["sj"]],
        ["an empty real number", { sj: { expected_delivery_note_number: NUMBER, delivery_note_number: "  ", delivery_note_date: YESTERDAY } }, ["sj", "delivery_note_number"]],
        ["an SJ date at the root", { delivery_note_date: YESTERDAY }, []],
        ["neither sj nor lots", { sj: undefined }, []],
    ];
    for (const [name, extra, path] of MALFORMED) {
        test(`${name} answers 422 at ${JSON.stringify(path)}; nothing changes`, async () => {
            const seeded = await seedMarked();

            const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), wire(extra));

            expect(res.status).toBe(422);
            expect(((await res.json()) as { details: unknown[] }).details).toContainEqual(expect.objectContaining({ path }));
            expect(await stateOf(seeded)).toEqual(untouched());
        });
    }
});
