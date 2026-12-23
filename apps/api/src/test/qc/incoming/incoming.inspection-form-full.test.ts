import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as s3Lib from "../../../lib/s3.js";
import { moveToFullInspection } from "../../../modules/application/qc/incoming/incoming.full-inspection.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { boxEntry, countBody, fortyBoxes } from "./incoming.count-body.fixture.js";
import { NEW_SAMPLE, recheckRow, type CheckRow } from "./incoming.decision-body.fixture.js";
import { finalRequestOf, finish } from "./incoming.decision-lot.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    correctNewest, issues, KEPALA_QC, lotRowOf, newSample, PLAIN_HOLD, save, saveDestructiveSort, seedDirectSpecialLot, seedReceivedLots, SORT, sortResult, STAFF,
} from "./incoming.full-inspection.fixture.js";
import { publishNamedVersion, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// The form FRM-QC-02 (docs/modules/qc/form-templates BR15-BR22) of a lot with a full inspection (docs/modules/qc/full-inspection BR5-BR8,
// BR11, BR19), on rows that the services wrote. The lot has 1.000 pcs in 40 boxes of 25; the visual sample is 80, Ac 7 / Re 8.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

const PLAN = { sample_size: 80, ac: 7, re: 8 };
const NOT_DECIDED = { good_qty: null, issue_qty: null };
type CountEntry = Omit<Parameters<typeof boxEntry>[1], "lot_slug" | "expected_lot_version">;
const HELD_COUNT: CountEntry = { ...fortyBoxes(998), outcome: "HOLD" };
const fullCount = (counted: number): CountEntry => ({ ...fortyBoxes(counted, 40), full_count: true });

/** A received lot that is not counted. */
const seedReceived = async (): Promise<SeededPlanIncoming> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    return { ...(await seedReceivedLots()), po_slug: "", decision_slugs: [] };
};
const count = async (seeded: SeededPlanIncoming, entry: CountEntry) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return incomingService.recordCounts(seeded.slug, countBody(view, [boxEntry(await lotRowOf(seeded), entry)]), SYSTEM_ACTOR);
};
const move = async (seeded: SeededPlanIncoming, check: "QUALITY" | "COUNT") => {
    const [view, row] = [await incomingService.detail(seeded.slug, SYSTEM_ACTOR), await lotRowOf(seeded)];
    return moveToFullInspection(seeded.slug, {
        expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, check,
    }, KEPALA_QC);
};
const formOf = async (seeded: SeededPlanIncoming) => (await lotRowOf(seeded)).inspection_form;
/** The form after Keputusan Akhir without samples. */
const decidedFormOf = async (seeded: SeededPlanIncoming) => {
    await finish(seeded, await finalRequestOf(seeded));
    return formOf(seeded);
};
const recheck = (qty: number): CheckRow => recheckRow(issues(qty));

describe("a lot that waits for its full inspection prints HOLD, and its result does not change the sample", () => {
    test.each([
        ["chosen in the check", async (seeded: SeededPlanIncoming) => { await save(seeded, SORT, STAFF); }],
        ["a move by Kepala QC", async (seeded: SeededPlanIncoming) => { await save(seeded, PLAIN_HOLD, STAFF); await move(seeded, "QUALITY"); }],
    ])("Sortir 100%, %s: HOLD with its BA number, then the final decision, then Good 900 and Issue 100", async (_name, order) => {
        const seeded = await seedReceived();
        await count(seeded, fortyBoxes(1000));
        await order(seeded);
        const { ba_number } = (await lotRowOf(seeded)).decisions[0]!;
        const sample = { visual_test: { result: "ABOVE_LIMIT", defect_qty: 9, ...PLAN }, special_tests: [], ba_numbers: [ba_number], release_reasons: [], notes: [] };
        expect(ba_number).toBeTruthy();
        expect(await formOf(seeded)).toMatchObject({ ...sample, status: "HOLD", ...NOT_DECIDED });

        await save(seeded, sortResult(991, 91), STAFF);
        expect(await formOf(seeded)).toMatchObject({ ...sample, status: "WAITING_FINAL_DECISION", ...NOT_DECIDED });

        expect(await decidedFormOf(seeded)).toMatchObject({ ...sample, status: "PARTIAL_RELEASE", good_qty: 900, issue_qty: 100 });
    });

    test.each([
        ["chosen in the count", async (seeded: SeededPlanIncoming) => { await count(seeded, { ...HELD_COUNT, full_inspection: true }); }],
        ["a move by Kepala QC", async (seeded: SeededPlanIncoming) => { await count(seeded, HELD_COUNT); await move(seeded, "COUNT"); }],
    ])("Hitung 100%, %s: HOLD with its BA number, then the full count with every box opened", async (_name, order) => {
        const seeded = await seedReceived();
        await save(seeded, {}, STAFF);
        await order(seeded);
        const { ba_number } = (await lotRowOf(seeded)).counts[0]!;
        expect(ba_number).toBeTruthy();
        expect(await formOf(seeded)).toMatchObject({
            quantity: { result: "SHORT", difference_qty: 2, is_hold: true }, status: "HOLD", box_count: 40, opened_box_count: 8, ba_numbers: [ba_number], ...NOT_DECIDED,
        });

        await count(seeded, fullCount(995));
        const counted = {
            quantity: { result: "SHORT", difference_qty: 5, is_hold: false }, visual_test: { result: "PASSED", defect_qty: 0, ...PLAN },
            box_count: 40, opened_box_count: 40, ba_numbers: [], release_reasons: [],
        };
        expect(await formOf(seeded)).toMatchObject({ ...counted, status: "WAITING_FINAL_DECISION", ...NOT_DECIDED });

        // A shortage of the count is no issue (BR20, A2).
        expect(await decidedFormOf(seeded)).toMatchObject({ ...counted, status: "RELEASE", good_qty: 995, issue_qty: 0 });
    });

    test("both at once: HOLD with both BA numbers until the second result", async () => {
        const seeded = await seedReceived();
        await save(seeded, SORT, STAFF);
        await count(seeded, { ...HELD_COUNT, full_inspection: true });
        const { counts, decisions } = await lotRowOf(seeded);
        expect(await formOf(seeded)).toMatchObject({ status: "HOLD", ba_numbers: [counts[0]!.ba_number, decisions[0]!.ba_number] });

        await count(seeded, fullCount(1000));
        expect(await formOf(seeded)).toMatchObject({ quantity: { result: "MATCH", is_hold: false }, status: "HOLD", ba_numbers: [decisions[0]!.ba_number] });

        await save(seeded, sortResult(991), STAFF);
        expect(await formOf(seeded)).toMatchObject({ status: "WAITING_FINAL_DECISION", opened_box_count: 40 });
    });

    test("a sort that finds more issues than Re allows keeps the visual and the special results of the own sample", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await saveDestructiveSort(seeded);
        const sample = {
            visual_test: { result: "PASSED", defect_qty: 3, ...PLAN },
            special_tests: [{ name: "Uji Bakar", result: "ABOVE_LIMIT", defect_qty: 1, sample_size: 13, ac: 0, re: 1 }],
        };
        expect(await formOf(seeded)).toMatchObject({ ...sample, status: "HOLD" });

        await save(seeded, sortResult(984, 20), STAFF);
        expect(await formOf(seeded)).toMatchObject({ ...sample, status: "WAITING_FINAL_DECISION" });

        // The 13 destroyed units left the lot at the check: 987 - 3 - 20 (special-test BR13, BR17).
        expect(await decidedFormOf(seeded)).toMatchObject({ ...sample, status: "PARTIAL_RELEASE", good_qty: 964, issue_qty: 23 });
    });

    test("a corrected sort result: the lot waits again and prints HOLD", async () => {
        const seeded = await seedReceived();
        await count(seeded, fortyBoxes(1000));
        await save(seeded, SORT, STAFF);
        await save(seeded, { ...sortResult(991, 91), notes: "Salah lot" }, STAFF);
        expect(await formOf(seeded)).toMatchObject({ status: "WAITING_FINAL_DECISION", notes: ["Salah lot"] });

        await correctNewest(seeded);

        expect(await formOf(seeded)).toMatchObject({ status: "HOLD", visual_test: { defect_qty: 9 }, notes: [] });
    });
});

describe("the issues of a Cek ulang are in Issue, never in the sample (BR19)", () => {
    const seedCounted = async () => {
        const seeded = await seedReceived();
        await count(seeded, fortyBoxes(1000));
        return seeded;
    };

    test("5 of the Cek ulang, 9 of the sample, and 6 of the sort: Good 980 and Issue 20", async () => {
        const seeded = await seedCounted();
        await save(seeded, recheck(5), STAFF);
        await save(seeded, SORT, STAFF);
        await save(seeded, sortResult(986, 6), STAFF);
        const sample = { visual_test: { result: "ABOVE_LIMIT", defect_qty: 9, ...PLAN } };
        expect(await formOf(seeded)).toMatchObject({ ...sample, status: "WAITING_FINAL_DECISION", ...NOT_DECIDED });

        expect(await decidedFormOf(seeded)).toMatchObject({ ...sample, status: "PARTIAL_RELEASE", good_qty: 980, issue_qty: 20 });
    });

    test("a next check without issues passes, and the lot is still a partial release", async () => {
        const seeded = await seedCounted();
        await save(seeded, recheck(5), STAFF);
        await save(seeded, {}, STAFF);

        expect(await decidedFormOf(seeded)).toMatchObject({ visual_test: { result: "PASSED", defect_qty: 0, ...PLAN }, status: "PARTIAL_RELEASE", good_qty: 995, issue_qty: 5 });
    });

    test("a corrected Cek ulang and one before a Cek lagi do not count", async () => {
        const corrected = await seedCounted();
        await save(corrected, recheck(5), STAFF);
        await correctNewest(corrected);
        await save(corrected, {}, STAFF);
        expect(await decidedFormOf(corrected)).toMatchObject({ status: "RELEASE", good_qty: 1000, issue_qty: 0 });

        await cleanupItemAndPlanIncoming();
        const replaced = await seedCounted();
        await save(replaced, recheck(5), STAFF);
        await save(replaced, PLAIN_HOLD, STAFF);
        await save(replaced, await newSample(replaced, { ...NEW_SAMPLE, ...issues(2) }), STAFF);
        expect(await decidedFormOf(replaced)).toMatchObject({ visual_test: { result: "PASSED", defect_qty: 2 }, status: "PARTIAL_RELEASE", good_qty: 998, issue_qty: 2 });
    });
});
