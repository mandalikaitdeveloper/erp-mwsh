import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { lotState, seedCountedItemLot as seedCountedLot } from "../qc-item.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { decisionBody, defectItem, sendDecision } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, issuePaths, finalRequestOf, finish, requestOf, seedSampledLot, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedBaFiles } from "./incoming.decision-place.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";

// HOLD of the quality check with its Berita Acara, and the corrections (final-decision BR12-BR14, AC12; lot-inspection BR51, BR53,
// BR57; lot-release BR6). The lot has 1.000 pcs: 80 unit, Ac 7 / Re 8.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
// The tracking and shipping rows of `seedCountedItemLot` go first: they reference the PO lines that `cleanupPlanIncoming` removes.
const cleanup = async () => {
    await cleanupItemIncoming();
    await cleanupPlanIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

const HOLD_9: Entry = { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] };
const RELEASE: Entry = { deviation_reason: "Sudah disortir" };
const DOWNSTREAM = { statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" };

type Lot = { slug: string; lot_slugs: string[]; lot_ids: string[] };
const statusOf = async ({ lot_ids: [id] }: Lot) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: id! } })).quality_status;
const save = async (lot: Lot, entry: Entry) => decide(lot, await requestOf(lot, entry));
/** The newest active or corrected decision of the lot. */
const newestOf = async (lot: Lot) => (await decisionsOf(lot.lot_ids[0]!)).at(-1)!;
/** AC45: 9 of 80 on HOLD, with its signed BA when `files` is above 0. */
const seedHeldLot = async (files = 1, place?: "QC_WAREHOUSE") => {
    const lot = await seedSampledLot(observer, place ? { place } : {});
    await save(lot, HOLD_9);
    const hold = await newestOf(lot);
    if (files > 0) await seedBaFiles(hold, files);
    return { lot, hold };
};

describe("save a HOLD", () => {
    test.each([["a lot in Gudang QC", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "AC45 %s: 9 of 80 stores the HOLD with its BA number; 1.000 stays undecided, no stock moves, no follow-up", async (_label, place) => {
            const lot = await seedSampledLot(observer, place ? { place } : {});
            const before = await lotState(lot.lot_slugs[0]!);
            const movements = await prisma.itemStockMovement.count();

            await save(lot, HOLD_9);

            const hold = await newestOf(lot);
            expect(hold).toMatchObject({ result: "HOLD", recommendation: "HOLD", deviation_reason: null, posting_group_id: null });
            expect([hold.good_qty, hold.reject_qty, hold.held_qty, hold.defect_qty].map(Number)).toEqual([0, 0, 1000, 9]);
            expect(hold.ba_number).toMatch(/^BA-QC-KUA-\d{2}-\d{2}-\d{2}-\d{3,}$/);
            expect(hold.sampling_plan).toMatchObject({ sample_size: 80, ac: 7 });
            expect(hold.defects.map((defect) => [defect.reason, defect.photos.length])).toEqual([["Tutup bocor", 1]]);
            expect(await lotState(lot.lot_slugs[0]!)).toEqual({ ...before, version: before.version + 1 });
            expect(await statusOf(lot)).toBe("HOLD");
            expect(await prisma.itemStockMovement.count()).toBe(movements);
            expect(await prisma.purchaseRejectFollowup.count({ where: { qc_lot_id: lot.lot_ids[0]! } })).toBe(0);
        },
    );

    test("BA numbers follow each other, and a correction does not free a number", async () => {
        const lot = await seedSampledLot(observer);
        const numbers: number[] = [];
        // One business day for both saves: the sequence starts again each day (final-decision BR48).
        setSystemTime(new Date(`${jakartaDate()}T05:00:00.000Z`)); // 12:00 WIB
        try {
            for (let round = 0; round < 2; round += 1) {
                // Each round has its own clock second: the rows of a frozen clock tie on `created_at`, and `newestOf` orders by it (L293).
                setSystemTime(new Date(`${jakartaDate()}T05:00:0${round}.000Z`));
                await save(lot, HOLD_9);
                const hold = await newestOf(lot);
                // The daily sequence is the last part of BA-QC-KUA-YY-MM-DD-NNN.
                numbers.push(Number(hold.ba_number!.slice(hold.ba_number!.lastIndexOf("-") + 1)));
                await correctDecisionOf(lot, hold.slug);
            }
        } finally {
            setSystemTime();
        }
        expect(numbers.every(Number.isInteger)).toBe(true);
        expect(numbers[1]).toBe(numbers[0]! + 1);
    });

    test("AC59: a HOLD that the plan does not ask for needs a typed reason: a KG lot without a plan, and a lot below Re", async () => {
        // Both lots come from the plan fixture: its cleanup also removes the item stock rows of the plan items (T6f).
        const kg: Lot = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("100")] }]);
        const pcs = await seedSampledLot(observer);
        for (const [lot, recommendation] of [[kg, null], [pcs, "ACCEPT"]] as const) {
            const entry: Entry = { result: "HOLD", defects: [defectItem(2, "Bau menyimpang")] };
            expect(await issuePaths(save(lot, entry))).toEqual([["decision_items", 0, "deviation_reason"]]);
            await save(lot, { ...entry, deviation_reason: "Tunggu supplier" });
            expect(await newestOf(lot)).toMatchObject({ result: "HOLD", recommendation, deviation_reason: "Tunggu supplier" });
            expect(await statusOf(lot)).toBe("HOLD");
        }
    });

    test("without a new sample an open HOLD refuses a second HOLD and a Cek ulang, and a lot without a HOLD refuses the rejection of the lot", async () => {
        const { lot } = await seedHeldLot();
        for (const result of ["HOLD", "RECHECK"] as const) {
            await expect(save(lot, { result, defects: [defectItem(1)], deviation_reason: "Lagi" })).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        }
        await save(lot, { result: "REJECT_LOT" });
        await expect(save(lot, HOLD_9)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await decisionsOf(lot.lot_ids[0]!)).toHaveLength(2);
        await cleanupPlanIncoming();
        await expect(save(await seedSampledLot(observer), { result: "REJECT_LOT" })).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
    });
});

describe("end a HOLD", () => {
    test("AC43: a Release needs a reason and no signed BA, also when the plan accepts the sample", async () => {
        const { lot } = await seedHeldLot(0);
        expect(await issuePaths(save(lot, {}))).toEqual([["decision_items", 0, "deviation_reason"]]);
        await save(lot, RELEASE);
        expect(await newestOf(lot)).toMatchObject({ result: "RELEASED", deviation_reason: "Sudah disortir" });
        await cleanupPlanIncoming();

        const accepted = await seedSampledLot(observer);
        await save(accepted, { result: "HOLD", defects: [defectItem(2)], deviation_reason: "Tunggu supplier" });
        expect(await issuePaths(save(accepted, {}))).toEqual([["decision_items", 0, "deviation_reason"]]);
    });

    test("BR36: without qc:incoming:release a held lot is neither released nor rejected; a new check is open to QC staff", async () => {
        const { lot } = await seedHeldLot(0);
        const staff = staffActor([PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        const before = await decisionStateOf(lot);
        for (const entry of [RELEASE, { result: "REJECT_LOT" } as const]) {
            await expect(incomingService.recordDecisions(lot.slug, await requestOf(lot, entry), staff)).rejects.toMatchObject({ statusCode: 403 });
        }
        expect(await decisionStateOf(lot)).toEqual(before);
        const { plan_key } = (await incomingService.detail(lot.slug, SYSTEM_ACTOR)).items![0]!.lots[0]!.sampling_plan!;
        await incomingService.recordDecisions(lot.slug, await requestOf(lot, { defects: [defectItem(2, "Tutup bocor")], sampling_plan_key: plan_key }), staff);
        expect(await newestOf(lot)).toMatchObject({ result: "RELEASED", posting_group_id: null });
    });

    test("AC13: the rejection of the lot is its final decision, without a signed BA", async () => {
        const { lot, hold } = await seedHeldLot(0);
        await save(lot, { result: "REJECT_LOT" });
        const rejected = await newestOf(lot);
        expect(rejected).toMatchObject({ result: "DECIDED", sample_decision_id: hold.id, deviation_reason: null, defects: [] });
        expect([rejected.good_qty, rejected.reject_qty].map(Number)).toEqual([0, 1000]);
        expect(await statusOf(lot)).toBe("REJECT");
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 0, reject: 1000, hold: 0 });
        expect(await prisma.purchaseRejectFollowup.count({ where: { qc_decision_id: rejected.id } })).toBe(1);
        await expect(finish(lot, await finalRequestOf(lot))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
    });

    test("AC66: the rest of an older lot with GOOD 600 is not rejected without lines; a Release with 400 sorted rejects does it", async () => {
        const lot = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
        const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await recordSplit(lot.slug, splitBody(view, view.items![0]!.lots[0]!, { good: 600, reject: 0 }), SYSTEM_ACTOR);
        await save(lot, { result: "HOLD", defects: [], deviation_reason: "Cetakan pudar" });
        await seedBaFiles(await newestOf(lot));
        const before = await decisionStateOf(lot);
        expect(await issuePaths(save(lot, { result: "REJECT_LOT", deviation_reason: "Pudar semua" }))).toEqual([["decision_items", 0, "result"]]);
        expect(await decisionStateOf(lot)).toEqual(before);

        await save(lot, { defects: [defectItem(400, "Cetakan pudar")], deviation_reason: "Sisa lot pudar" });
        await finish(lot, await finalRequestOf(lot));
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 600, reject: 400, hold: 0 });
    });

    test("a Release after a HOLD needs a typed reason; its 51 sorted pcs and the 9 of the sample give REJECT 60 in the final decision", async () => {
        const { lot, hold } = await seedHeldLot(1, "QC_WAREHOUSE");
        const entry: Entry = { defects: [defectItem(51, "Tutup bocor")] };
        expect(await issuePaths(save(lot, entry))).toEqual([["decision_items", 0, "deviation_reason"]]);
        await save(lot, { ...entry, deviation_reason: "Sudah disortir" });
        const release = await newestOf(lot);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: hold.id, defect_qty: null, recommendation: null, deviation_reason: "Sudah disortir" });
        expect(release.defects.map((defect) => [defect.source, Number(defect.defect_qty)])).toEqual([["SORTING", 51]]);
        expect(await statusOf(lot)).toBeNull();

        await finish(lot, await finalRequestOf(lot));
        expect([(await newestOf(lot)).good_qty, (await newestOf(lot)).reject_qty].map(Number)).toEqual([940, 60]);
        expect(await statusOf(lot)).toBe("RELEASE");
    });

    test("AB17: a delete of the last BA file and a decision at the same time: exactly one is saved", async () => {
        const { lot, hold } = await seedHeldLot();
        const file = await prisma.qCAttachment.findFirstOrThrow({ where: { decision_id: hold.id } });
        const request = await requestOf(lot, { result: "REJECT_LOT" });
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.lot_ids[0]!}::uuid FOR UPDATE`; });
        const settled = Promise.allSettled([
            decide(lot, request),
            attachmentService.remove("DECISION", hold.slug, file.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah file" }, SYSTEM_ACTOR),
        ]);
        await waitForLockWaiters(2);
        await lock.release();

        const [decided, removed] = await settled;
        expect([decided.status, removed.status].sort()).toEqual(["fulfilled", "rejected"]);
        // The loser gets a business refusal, not a deadlock or an internal error.
        expect(decided).toMatchObject(decided.status === "fulfilled" ? {} : { reason: { statusCode: 409, code: "STALE_VERSION" } });
        expect(removed).toMatchObject(removed.status === "fulfilled" ? {} : { reason: { statusCode: 409, code: "QC_ATTACHMENT_LOCKED" } });
        const active = await prisma.qCAttachment.count({ where: { decision_id: hold.id, deleted_at: null } });
        expect([(await decisionsOf(lot.lot_ids[0]!)).length, active]).toEqual(decided.status === "fulfilled" ? [2, 1] : [1, 0]);
    });
});

describe("a new check of a held lot (final-decision BR34)", () => {
    /** The live plan of the lot: a check that names it takes a new sample. */
    const again = async (lot: Lot, entry: Entry) => {
        const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        return save(lot, { ...entry, sampling_plan_key: view.items![0]!.lots[0]!.sampling_plan!.plan_key });
    };

    test("AC44: 2 rejects of the new sample replace the 9 of the HOLD, so the final decision rejects 2", async () => {
        const { lot } = await seedHeldLot(0, "QC_WAREHOUSE");
        await again(lot, { defects: [defectItem(2, "Tutup bocor")] });
        const release = await newestOf(lot);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: null, recommendation: "ACCEPT", deviation_reason: null });
        expect([Number(release.defect_qty), release.defects[0]!.source]).toEqual([2, "SAMPLE"]);
        expect(await statusOf(lot)).toBeNull();
        await finish(lot, await finalRequestOf(lot));
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 998, reject: 2, hold: 0 });
    });

    test("a Cek ulang ends the HOLD, a second HOLD gets its own BA, and a correction opens the first HOLD again", async () => {
        const { lot, hold } = await seedHeldLot(0);
        await again(lot, { result: "RECHECK", defects: [defectItem(1)] });
        expect(await statusOf(lot)).toBeNull();
        await correctDecisionOf(lot, (await newestOf(lot)).slug);
        expect(await statusOf(lot)).toBe("HOLD");
        await again(lot, HOLD_9);
        const second = await newestOf(lot);
        expect(second).toMatchObject({ result: "HOLD", sample_decision_id: null });
        expect(second.ba_number).not.toBe(hold.ba_number);
        expect(await statusOf(lot)).toBe("HOLD");
    });

    test("a chosen version gives the plan of a held lot, and a new check still has at most 3 Cek ulang", async () => {
        const { lot } = await seedHeldLot(0);
        const { sampling_plan } = (await incomingService.detail(lot.slug, SYSTEM_ACTOR)).items![0]!.lots[0]!;
        if (sampling_plan?.state !== "APPLICABLE") throw new Error("the held lot has no plan");
        const { lots } = await incomingService.samplingPlans(lot.slug, { standard: sampling_plan.standard.slug }, SYSTEM_ACTOR);
        expect(lots.map((row) => [row.lot_slug, row.sampling_plan.plan_key])).toEqual([[lot.lot_slugs[0]!, sampling_plan.plan_key!]]);
        for (let round = 0; round < 3; round += 1) await again(lot, { result: "RECHECK", defects: [defectItem(1)] });
        await expect(again(lot, { result: "RECHECK", defects: [defectItem(1)] })).rejects.toMatchObject({ statusCode: 409, code: "QC_RECHECK_LIMIT" });
    });
});

describe("corrections", () => {
    test("AC65: the correction of a HOLD makes 1.000 undecided and moves no stock; after a Release it is refused", async () => {
        const { lot, hold } = await seedHeldLot();
        const movements = await prisma.itemStockMovement.count();
        await correctDecisionOf(lot, hold.slug);
        expect(await statusOf(lot)).toBeNull();
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 1000, good: 0, reject: 0 });
        expect(await prisma.itemStockMovement.count()).toBe(movements);
        expect(await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: hold.id } })).toMatchObject({ posting_group_id: null });

        // The lot is undecided again, so its next check is a first one.
        await save(lot, HOLD_9);
        const second = await newestOf(lot);
        await seedBaFiles(second);
        await save(lot, RELEASE);
        const before = await decisionStateOf(lot);
        await expect(correctDecisionOf(lot, second.slug)).rejects.toMatchObject(DOWNSTREAM);
        expect(await decisionStateOf(lot)).toEqual(before);
    });

    test("AC65: a new count of 990 after the correction keeps the held quantity 1.000 and the BA number", async () => {
        const counted = await seedCountedLot({ qty: 1000 });
        const lot: Lot = { slug: counted.incoming.slug, lot_slugs: [counted.lotSlug], lot_ids: [counted.lotId] };
        await save(lot, { result: "HOLD", defects: [defectItem(1)], deviation_reason: "Bau menyimpang" });
        const hold = await newestOf(lot);
        await correctDecisionOf(lot, hold.slug);
        let view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await incomingService.correct(lot.slug, {
            expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT",
            source_event_slug: view.items![0]!.lots[0]!.counts.at(-1)!.slug, reason: "Salah hitung",
        }, SYSTEM_ACTOR);
        view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await incomingService.recordCounts(lot.slug, countBody(view, [countItem(view.items![0]!.lots[0]!, { ...countedAs(990, "Kurang"), ...NO_WEIGHT })]), SYSTEM_ACTOR);

        expect(await lotState(counted.lotSlug)).toMatchObject({ accepted: 990, hold: 990 });
        const after = await newestOf(lot);
        expect([Number(after.held_qty), after.ba_number]).toEqual([1000, hold.ba_number]);
    });

    test("the steps are corrected from the newest: the final decision, the Release, then the HOLD that opens again", async () => {
        const { lot, hold } = await seedHeldLot();
        await save(lot, RELEASE);
        const release = await newestOf(lot);
        await finish(lot, await finalRequestOf(lot));
        const final = await newestOf(lot);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 991, reject: 9, hold: 0 });

        await expect(correctDecisionOf(lot, release.slug)).rejects.toMatchObject(DOWNSTREAM);
        await correctDecisionOf(lot, final.slug);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 0, reject: 0, hold: 1000 });
        expect(await statusOf(lot)).toBeNull();
        await correctDecisionOf(lot, release.slug);
        expect(await statusOf(lot)).toBe("HOLD");
    });

    test.each([["a lot in Gudang QC", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "%s with two split decisions from before final-decision: the first one is corrected alone, and the next check is a first one", async (_label, place) => {
            const lot = await seedSampledLot(observer, place ? { place } : {});
            const split = async (good: number, reject: number) => {
                const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
                await recordSplit(lot.slug, splitBody(view, view.items![0]!.lots[0]!, { good, reject }), SYSTEM_ACTOR);
                return newestOf(lot);
            };
            const first = await split(597, 3);
            await split(100, 0);
            await correctDecisionOf(lot, first.slug);

            const stock = async (condition: "GOOD" | "HOLD" | "REJECT") => (await itemBalance(lot.item_ids[0]!, lot.qc_warehouse_id, condition)).qty;
            expect([await stock("GOOD"), await stock("HOLD"), await stock("REJECT")]).toEqual([100, 900, 0]);
            expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 100, hold: 900, reject: 0 });
            expect(await statusOf(lot)).toBe("RELEASE");

            await save(lot, {});
            const next = await newestOf(lot);
            expect(next.sample_decision_id).toBeNull();
            expect(Number(next.sampling_plan!.lot_qty)).toBe(1000);
        },
    );

    test("a split decision before an active HOLD is corrected only after that HOLD, because the BA names the undecided quantity (BR39)", async () => {
        const lot = await seedSampledLot(observer);
        const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await recordSplit(lot.slug, splitBody(view, view.items![0]!.lots[0]!, { good: 600, reject: 0 }), SYSTEM_ACTOR);
        const first = await newestOf(lot);
        await save(lot, { result: "HOLD", defects: [defectItem(1)], deviation_reason: "Sisa basah" });
        const hold = await newestOf(lot);
        expect(Number(hold.held_qty)).toBe(400);
        await expect(correctDecisionOf(lot, first.slug)).rejects.toMatchObject({ ...DOWNSTREAM, message: expect.stringContaining(hold.ba_number!) });
        await correctDecisionOf(lot, hold.slug);
        await correctDecisionOf(lot, first.slug);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 1000, good: 0 });
    });
});

describe("supplier batch gate of the rejection of the lot (final-decision BR43, BR44, AB20)", () => {
    const REQUIRED = { statusCode: 422, code: "QC_SUPPLIER_BATCH_REQUIRED" };
    const refusalOf = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string });
    const changeBatch = (lot: Lot, from: string | null, to: string) =>
        changeSupplierBatches(lot.slug, { idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[0]!, expected_supplier_batch: from, supplier_batch: to }] }, SYSTEM_ACTOR);
    const batchOf = async (lot: Lot) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } })).supplier_batch;
    /** The history rows, the batch audit events, and the keyed audit events (one per saved command) of the lot. */
    const trailOf = async (lot: Lot) => ({
        history: await prisma.qCLotBatchChange.count({ where: { lot_id: lot.lot_ids[0]! } }),
        batch_events: await prisma.qCAuditEvent.count({ where: { incoming: { slug: lot.slug }, source_type: "QC_SUPPLIER_BATCH" } }),
        keyed_events: await prisma.qCAuditEvent.count({ where: { incoming: { slug: lot.slug }, idempotency_key: { not: null } } }),
    });
    const versionsOf = async (lot: Lot) => [
        (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.slug } })).version,
        (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } })).version,
    ];
    const holdLot = (lot: Lot) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.lot_ids[0]!}::uuid FOR UPDATE`; });
    const REJECTED = { good: 0, reject: 1000, hold: 0 };
    /** The item stock of the lot in Gudang QC as [GOOD, HOLD, REJECT], in the item unit. */
    const rmStockOf = async ({ item_ids: [itemId], qc_warehouse_id }: Pick<SeededPlanIncoming, "item_ids" | "qc_warehouse_id">) => {
        if (itemId === undefined) throw new Error("rmStockOf: the seeded lot has no item");
        return Promise.all((["GOOD", "HOLD", "REJECT"] as const).map(async (condition) => (await itemBalance(itemId, qc_warehouse_id, condition)).qty));
    };
    /** The AC59 body of REJECT_LOT on a fresh detail read: no totals and no defects, as the shared schema asks (BE1-13). */
    const rejectLotRequestOf = async (lot: Lot) => {
        const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        const row = view.items?.[0]?.lots[0];
        if (row === undefined) throw new Error("rejectLotRequestOf: the detail shows no lot");
        return decisionBody(view, [{ lot_slug: row.slug, expected_lot_version: row.version, result: "REJECT_LOT" }]);
    };

    test("AC59: a multipart REJECT_LOT of a held lot without a batch answers 422 that names the lot and Ubah Terima Fisik, and no stock moves; with B-2412 the same body saves", async () => {
        const lot = await seedSampledLot(observer, { batch: null });
        await save(lot, HOLD_9);
        const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        const row = view.items![0]!.lots[0]!;
        const body = decisionBody(view, [{ lot_slug: row.slug, expected_lot_version: row.version, result: "REJECT_LOT" }]);
        const path = `${BASE}/${lot.slug}/decisions`;
        const kepalaQc = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingRelease, ...LOCAL_PURCHASE_KEYS]);
        const before = [await lotState(lot.lot_slugs[0]!), await prisma.itemStockMovement.count(), await decisionsOf(lot.lot_ids[0]!).then((rows) => rows.length)];

        const refused = await sendDecision(kepalaQc, path, body);

        expect(refused.status).toBe(422);
        const answer = (await refused.json()) as { error?: string; code?: string; message?: string };
        expect([answer.error, answer.code]).toEqual(["ValidationError", REQUIRED.code]);
        expect([answer.message?.includes(row.lot_code), answer.message?.includes("Ubah Terima Fisik")]).toEqual([true, true]);
        expect([await lotState(lot.lot_slugs[0]!), await prisma.itemStockMovement.count(), await decisionsOf(lot.lot_ids[0]!).then((rows) => rows.length)]).toEqual(before);

        await changeBatch(lot, null, "B-2412");
        expect((await sendDecision(kepalaQc, path, body)).status).toBe(201);
        expect(await statusOf(lot)).toBe("REJECT");
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject(REJECTED);
    });

    test("the service refuses a REJECT_LOT without a batch with the same code and stores nothing", async () => {
        const lot = await seedSampledLot(observer, { batch: null });
        await save(lot, HOLD_9);
        const before = await decisionStateOf(lot);

        expect(await refusalOf(decide(lot, await rejectLotRequestOf(lot)))).toMatchObject(REQUIRED);
        expect(await decisionStateOf(lot)).toEqual(before);
    });

    test("races: a batch change that waits behind a REJECT_LOT sees the closed lot and adds no history", async () => {
        const { lot } = await seedHeldLot(0);
        await prisma.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { supplier_batch: "B-2411" } });
        const request = await rejectLotRequestOf(lot);
        const before = await trailOf(lot);
        const versions = await versionsOf(lot);
        const held = await holdLot(lot);
        const decided = decide(lot, request);
        await waitForLockWaiters(1);
        const changed = refusalOf(changeBatch(lot, "B-2411", "B-2412"));
        await waitForLockWaiters(2);
        await held.release();

        const { replayed } = await decided;
        expect(replayed).toBe(false);
        expect(await changed).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject(REJECTED);
        expect(await rmStockOf(lot)).toEqual([0, 0, 1000]);
        expect(await batchOf(lot)).toBe("B-2411");
        // From before the race: the rejection adds one to the Incoming and one to the lot; the refused change adds none.
        expect(await versionsOf(lot)).toEqual(versions.map((version) => version + 1));
        expect(await trailOf(lot)).toEqual({ ...before, keyed_events: before.keyed_events + 1 });
    });

    test("races: a REJECT_LOT that waits behind a batch change sees the batch and saves", async () => {
        const lot = await seedSampledLot(observer, { batch: null });
        await save(lot, HOLD_9);
        const request = await rejectLotRequestOf(lot);
        const before = await trailOf(lot);
        const versions = await versionsOf(lot);
        const held = await holdLot(lot);
        const changed = changeBatch(lot, null, "B-2412");
        await waitForLockWaiters(1);
        const decided = decide(lot, request);
        await waitForLockWaiters(2);
        await held.release();

        expect((await changed).replayed).toBe(false);
        const { incoming, replayed } = await decided;
        expect([replayed, incoming.items![0]!.lots[0]!.supplier_batch]).toEqual([false, "B-2412"]);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject(REJECTED);
        expect(await rmStockOf(lot)).toEqual([0, 0, 1000]);
        // From before the race: the batch change adds no version; the rejection adds one to the Incoming and one to the lot.
        expect(await versionsOf(lot)).toEqual(versions.map((version) => version + 1));
        expect(await trailOf(lot)).toEqual({ history: before.history + 1, batch_events: before.batch_events + 1, keyed_events: before.keyed_events + 2 });
    });
});
