import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lotState, seedCountedLot } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countedAs, countItem } from "./incoming.count-body.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, issuePaths, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedBaFiles } from "./incoming.decision-place.fixture.js";
import { balanceOf, jakartaPeriod, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, decisionStateOf } from "./incoming.sampling-plan.fixture.js";

// HOLD with its Berita Acara, the quality status, and the corrections (lot-inspection BR39, BR40, BR47, BR49-BR51, BR53, BR57;
// lot-release BR6; plan T13). The lot has 1.000 pcs: 80 unit, Ac 7 / Re 8.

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

const HOLD_9: Entry = { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] };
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
            const movements = await prisma.stockMovement.count();

            await save(lot, HOLD_9);

            const hold = await newestOf(lot);
            expect(hold).toMatchObject({ result: "HOLD", recommendation: "HOLD", deviation_reason: null, posting_group_id: null });
            expect([hold.good_qty, hold.reject_qty, hold.held_qty, hold.defect_qty].map(Number)).toEqual([0, 0, 1000, 9]);
            expect(hold.ba_number).toMatch(/^BAH-\d{6}-\d{5}$/);
            expect(hold.sampling_plan).toMatchObject({ sample_size: 80, ac: 7 });
            expect(hold.defects.map((defect) => [defect.reason, defect.photos.length])).toEqual([["Tutup bocor", 1]]);
            expect(await lotState(lot.lot_slugs[0]!)).toEqual({ ...before, version: before.version + 1 });
            expect(await statusOf(lot)).toBe("HOLD");
            expect(await prisma.stockMovement.count()).toBe(movements);
            expect(await prisma.purchaseRejectFollowup.count({ where: { qc_lot_id: lot.lot_ids[0]! } })).toBe(0);
        },
    );

    test("AB15: GOOD or REJECT at 9 of 80 is refused, also as the rejection of the whole lot", async () => {
        const lot = await seedSampledLot(observer);
        const before = await decisionStateOf(lot);
        for (const [good_qty, reject_qty] of [[991, 9], [0, 1000]] as const) {
            await expect(save(lot, { good_qty, reject_qty, defects: HOLD_9.defects })).rejects.toMatchObject({ statusCode: 422, code: "QC_HOLD_REQUIRED" });
        }
        expect(await decisionStateOf(lot)).toEqual(before);
    });

    test("BA numbers follow each other, and a correction does not free a number", async () => {
        const lot = await seedSampledLot(observer);
        const numbers: number[] = [];
        for (let round = 0; round < 2; round += 1) {
            await save(lot, HOLD_9);
            const hold = await newestOf(lot);
            numbers.push(Number(hold.ba_number!.split("-")[2]));
            await correctDecisionOf(lot, hold.slug);
        }
        expect(numbers[1]).toBe(numbers[0]! + 1);
    });

    test("AC59: a KG lot without a plan needs a typed reason for a HOLD", async () => {
        const counted = await seedCountedLot({ qty: 100 });
        const lot: Lot = { slug: counted.incoming.slug, lot_slugs: [counted.lotSlug], lot_ids: [counted.lotId] };
        expect(await issuePaths(save(lot, { result: "HOLD", no_defects: true }))).toEqual([["decision_items", 0, "deviation_reason"]]);
        await save(lot, { result: "HOLD", no_defects: true, deviation_reason: "Bau menyimpang" });
        expect(await newestOf(lot)).toMatchObject({ result: "HOLD", recommendation: null, deviation_reason: "Bau menyimpang" });
        expect(await statusOf(lot)).toBe("HOLD");
    });

    test("a second HOLD on an open HOLD, and a HOLD without an undecided quantity, are refused", async () => {
        const { lot } = await seedHeldLot();
        await expect(save(lot, { result: "HOLD", deviation_reason: "Lagi" })).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        await save(lot, { good_qty: 0, reject_qty: 1000 });
        await expect(save(lot, { result: "HOLD", deviation_reason: "Lagi" })).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await decisionsOf(lot.lot_ids[0]!)).toHaveLength(2);
    });
});

describe("end a HOLD", () => {
    test("AC62, AB13: without an active BA file a sort and a rejection are refused; with one file the rejection of the whole lot is saved", async () => {
        const { lot, hold } = await seedHeldLot();
        await prisma.qCAttachment.updateMany({ where: { decision_id: hold.id }, data: { deleted_at: new Date(), deleted_by: "x", delete_reason: "Salah file" } });
        const before = await decisionStateOf(lot);
        for (const entry of [{ good_qty: 991, reject_qty: 9, deviation_reason: "Sudah disortir" }, { good_qty: 0, reject_qty: 1000 }]) {
            await expect(save(lot, entry)).rejects.toMatchObject({ statusCode: 409, code: "QC_HOLD_BA_REQUIRED" });
        }
        expect(await decisionStateOf(lot)).toEqual(before);

        await seedBaFiles(hold);
        await save(lot, { good_qty: 0, reject_qty: 1000 });
        expect(await newestOf(lot)).toMatchObject({ sample_decision_id: hold.id, deviation_reason: null, defects: [] });
        expect(await statusOf(lot)).toBe("REJECT");
    });

    test("AC46: GOOD after a HOLD needs a typed reason; S3 AC6: GOOD 900 and REJECT 100 gives RELEASE", async () => {
        const { lot } = await seedHeldLot(1, "QC_WAREHOUSE");
        expect(await issuePaths(save(lot, { good_qty: 991, reject_qty: 9 }))).toEqual([["decision_items", 0, "deviation_reason"]]);
        await save(lot, { good_qty: 900, reject_qty: 100, deviation_reason: "Sudah disortir", defects: [defectItem(91, "Tutup bocor", [1], "SORTING")] });
        expect((await newestOf(lot)).deviation_reason).toBe("Sudah disortir");
        expect(await statusOf(lot)).toBe("RELEASE");
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 900, reject: 100, hold: 0 });
    });

    test("AC53: REJECT 60 needs the cacat sortir 51, and the recommendation still names 9 of 80", async () => {
        const { lot, hold } = await seedHeldLot();
        const entry: Entry = { good_qty: 940, reject_qty: 60, deviation_reason: "Sudah disortir" };
        expect(await issuePaths(save(lot, entry))).toEqual([["decision_items", 0, "reject_qty"]]);
        await save(lot, { ...entry, defects: [defectItem(51, "Tutup bocor", [1], "SORTING")] });
        expect(await newestOf(lot)).toMatchObject({ sample_decision_id: hold.id, defect_qty: null, recommendation: null });
        expect(Number((await decisionsOf(lot.lot_ids[0]!))[0]!.defect_qty)).toBe(9);
    });

    test("AC66: after GOOD 600 the HOLD holds 400; REJECT 400 needs a cacat sortir of 400", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { good_qty: 600, reject_qty: 0, no_defects: true });
        expect(await statusOf(lot)).toBe("RELEASE");
        await save(lot, { result: "HOLD", deviation_reason: "Sisa basah" });
        const hold = await newestOf(lot);
        expect(Number(hold.held_qty)).toBe(400);
        expect(await statusOf(lot)).toBe("HOLD");
        await seedBaFiles(hold);
        expect(await issuePaths(save(lot, { good_qty: 0, reject_qty: 400 }))).toEqual([["decision_items", 0, "reject_qty"]]);
        await save(lot, { good_qty: 0, reject_qty: 400, defects: [defectItem(400, "Basah", [1], "SORTING")] });
        expect(await statusOf(lot)).toBe("RELEASE");
    });

    test("AB17: a delete of the last BA file and a decision at the same time: exactly one is saved", async () => {
        const { lot, hold } = await seedHeldLot();
        const file = await prisma.qCAttachment.findFirstOrThrow({ where: { decision_id: hold.id } });
        const request = await requestOf(lot, { good_qty: 0, reject_qty: 1000 });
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

describe("corrections", () => {
    test("AC65: the correction of a HOLD makes 1.000 undecided and moves no stock; after a sort it is refused", async () => {
        const { lot, hold } = await seedHeldLot();
        const movements = await prisma.stockMovement.count();
        await correctDecisionOf(lot, hold.slug);
        expect(await statusOf(lot)).toBeNull();
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 1000, good: 0, reject: 0 });
        expect(await prisma.stockMovement.count()).toBe(movements);
        expect(await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: hold.id } })).toMatchObject({ posting_group_id: null });

        // The lot is undecided again, so its next decision is a first one.
        await save(lot, HOLD_9);
        const second = await newestOf(lot);
        await seedBaFiles(second);
        await save(lot, { good_qty: 0, reject_qty: 1000 });
        const before = await decisionStateOf(lot);
        await expect(correctDecisionOf(lot, second.slug)).rejects.toMatchObject(DOWNSTREAM);
        expect(await decisionStateOf(lot)).toEqual(before);
    });

    test("AC65: a new count of 990 after the correction keeps the held quantity 1.000 and the BA number", async () => {
        const counted = await seedCountedLot({ qty: 1000 });
        const lot: Lot = { slug: counted.incoming.slug, lot_slugs: [counted.lotSlug], lot_ids: [counted.lotId] };
        await save(lot, { result: "HOLD", no_defects: true, deviation_reason: "Bau menyimpang" });
        const hold = await newestOf(lot);
        await correctDecisionOf(lot, hold.slug);
        let view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await incomingService.correct(lot.slug, {
            expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT",
            source_event_slug: view.items![0]!.lots[0]!.counts.at(-1)!.slug, reason: "Salah hitung",
        }, SYSTEM_ACTOR);
        view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
        await incomingService.recordCounts(lot.slug, countBody(view, [countItem(view.items![0]!.lots[0]!, countedAs(990, "Kurang"))]), SYSTEM_ACTOR);

        expect(await lotState(counted.lotSlug)).toMatchObject({ accepted: 990, hold: 990 });
        const after = await newestOf(lot);
        expect([Number(after.held_qty), after.ba_number]).toEqual([1000, hold.ba_number]);
    });

    test("AC56, AC67: REJECT 9 then 991; the HOLD stays ended while one is active, and opens again without both", async () => {
        const { lot, hold } = await seedHeldLot();
        await save(lot, { good_qty: 0, reject_qty: 9 });
        const nine = await newestOf(lot);
        expect(await statusOf(lot)).toBeNull();
        await save(lot, { good_qty: 0, reject_qty: 991 });
        const rest = await newestOf(lot);
        expect(await statusOf(lot)).toBe("REJECT");

        await correctDecisionOf(lot, nine.slug);
        expect(await statusOf(lot)).toBeNull();
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 9, reject: 991 });
        await prisma.qCAttachment.updateMany({ where: { decision_id: hold.id }, data: { deleted_at: new Date(), deleted_by: "x", delete_reason: "Uji" } });
        await save(lot, { good_qty: 0, reject_qty: 9 });
        await correctDecisionOf(lot, (await newestOf(lot)).slug);

        await correctDecisionOf(lot, rest.slug);
        expect(await statusOf(lot)).toBe("HOLD");
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 1000, reject: 0 });
        await expect(save(lot, { good_qty: 0, reject_qty: 1000 })).rejects.toMatchObject({ statusCode: 409, code: "QC_HOLD_BA_REQUIRED" });
    });

    test("a decision before an active HOLD is corrected only after that HOLD, because the BA names the undecided quantity (BR39)", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { good_qty: 600, reject_qty: 0, no_defects: true });
        const first = await newestOf(lot);
        await save(lot, { result: "HOLD", deviation_reason: "Sisa basah" });
        const hold = await newestOf(lot);
        await expect(correctDecisionOf(lot, first.slug)).rejects.toMatchObject({ ...DOWNSTREAM, message: expect.stringContaining(hold.ba_number!) });
        await correctDecisionOf(lot, hold.slug);
        await correctDecisionOf(lot, first.slug);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ hold: 1000, good: 0 });
        expect(await statusOf(lot)).toBeNull();
    });

    test.each([["a lot in Gudang QC", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "%s: the correction of GOOD 597 and REJECT 3 gives both back to the undecided stock; the status follows the rest", async (_label, place) => {
            const lot = await seedSampledLot(observer, place ? { place } : {});
            await save(lot, { good_qty: 597, reject_qty: 3, defects: THREE });
            const first = await newestOf(lot);
            await save(lot, { good_qty: 100, reject_qty: 0 });
            await correctDecisionOf(lot, first.slug);

            const stock = (condition: "GOOD" | "HOLD" | "REJECT") => balanceOf(lot.rm_ids[0]!, lot.qc_warehouse_id, condition, jakartaPeriod());
            expect([await stock("GOOD"), await stock("HOLD"), await stock("REJECT")]).toEqual([100, 900, 0]);
            expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 100, hold: 900, reject: 0 });
            expect(await statusOf(lot)).toBe("RELEASE");

            // The next decision is a first one again. Its plan covers the counted quantity: A15 is only for a decision from before the release.
            await save(lot, { good_qty: 900, reject_qty: 0, no_defects: true });
            const next = await newestOf(lot);
            expect(next.sample_decision_id).toBeNull();
            expect(Number(next.sampling_plan!.lot_qty)).toBe(1000);
        },
    );
});
