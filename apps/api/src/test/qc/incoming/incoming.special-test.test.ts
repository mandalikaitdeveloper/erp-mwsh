import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadDecisionHistory } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { seedCountedItemLot as seedCountedLot } from "../qc-item.fixture.js";
import { connectTestClient, type StandardRow } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, defectItem, recheckRow, RELEASE_WITH_REASON, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { seedHold } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";
import { countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T13 of docs/plans/2026-12-21-qc-special-test.md: the save of a check with special tests through the service
// (docs/modules/qc/special-test/README.md BR2–BR10, BR21, BR24; api.md → Special test item, Order of the checks; plan N2, N4, N10).
// L1 (README → Acceptance criteria): the counted PCS lot of 1.000 in Gudang QC. The visual default "Umum AQL 4,0" (Level II)
// gives n 80, Ac 7 / Re 8; "Uji Khusus AQL 1,0" (Level S2, ISO code letter C, the AQL column points down to E) gives n 13,
// Ac 0 / Re 1; "Kritis AQL 0,65" (Level S2, C points down to F) gives n 20, Ac 0 / Re 1.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
// `seedCountedItemLot` (the KG lot without a plan) adds tracking rows beside the plan lots.
const cleanup = cleanupItemAndPlanIncoming;
beforeEach(async () => {
    await cleanup();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanup);

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;
const KRITIS_065 = { name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2" } as const;
/** A well-formed key that names no plan: the request of a lot that the detail gave no special plan. */
const ANY_KEY = "a".repeat(64);

/** A publisher moves the mark "Default Uji Khusus" to `standard` through the service of T11 (BR6). */
const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};

/** L1 with "Uji Khusus AQL 1,0" (version 2) marked and "Kritis AQL 0,65" (version 3) published. */
const seedL1 = async (input: { lots?: number; mark?: boolean } = {}) => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE", ...(input.lots && { lots: input.lots }) });
    const ujiKhusus = await publishNamedVersion(observer, 2, UJI_KHUSUS);
    const kritis = await publishNamedVersion(observer, 3, KRITIS_065);
    if (input.mark !== false) await markSpecialDefault(ujiKhusus);
    return { seeded, ujiKhusus, kritis };
};

type Lots = { slug: string; lot_slugs: string[] };
const lotOf = async (seeded: Lots, lot = 0) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[lot])! };
};
/** The check of one lot on a fresh detail read; `tests` gets the `special_plan` key of the lot (or ANY_KEY without one). */
const specialCheckOf = async (seeded: Lots, entry: CheckRow, tests: (key: string) => SpecialTestItem[], lot = 0): Promise<DecideIncomingInput> => {
    const { view, row } = await lotOf(seeded, lot);
    return decisionBody(view, [checkItem(row, { ...entry, special_tests: tests(row.special_plan?.plan_key ?? ANY_KEY) })]);
};
const decideAs = (seeded: { slug: string }, request: DecideIncomingInput, actor: QCActor = SYSTEM_ACTOR) =>
    incomingService.recordDecisions(seeded.slug, request, actor);

/** The answer of a refused call: status, code, and the paths of its details. */
const refusalOf = async (call: Promise<unknown>) => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).not.toBeNull();
    const { statusCode, code, details } = error as { statusCode: number; code: string; details?: Array<{ path: unknown }> };
    return { statusCode, code, paths: (details ?? []).map((issue) => issue.path) };
};

/** The stored special tests of a lot with their lines and photos, by decision and position. */
const specialTestsOf = (lotId: string) => prisma.qCDecisionSpecialTest.findMany({
    where: { decision: { lot_id: lotId } },
    orderBy: [{ decision: { created_at: "asc" } }, { position: "asc" }],
    include: { defects: { orderBy: { position: "asc" }, include: { photos: { orderBy: { position: "asc" } } } } },
});
const linesOf = (lotId: string) => prisma.qCDecisionDefect.findMany({
    where: { decision: { lot_id: lotId } },
    orderBy: { position: "asc" },
    select: { position: true, reason: true, special_test: { select: { position: true } }, photos: { select: { original_name: true }, orderBy: { position: "asc" } } },
});
/** Nothing of a refused check is stored: the decision state, no special test, no Goods Issue of the Incoming. */
const savedStateOf = async (seeded: SeededPlanIncoming) => ({
    ...(await decisionStateOf(seeded)),
    special_tests: await prisma.qCDecisionSpecialTest.count(),
    issues: await prisma.qCIssue.count(),
});

const decideKeys = [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS];

describe("T13 a check with special tests is stored (BR2–BR5, BR7, BR24)", () => {
    test("AC37: a check without the tick saves as today (no special test, no Goods Issue, the visual key only); the write answer shows the special plan of the other lot", async () => {
        const { seeded } = await seedL1({ lots: 2 });
        const { view, row } = await lotOf(seeded);
        const other = (await lotOf(seeded, 1)).row.special_plan;
        expect(other).toMatchObject({ sample_size: 13, ac: 0 });

        const answer = await decideAs(seeded, decisionBody(view, [checkItem(row, { sampling_plan_key: row.sampling_plan?.plan_key ?? "" })]));

        expect(await specialTestsOf(seeded.lot_ids[0]!)).toEqual([]);
        expect(await prisma.qCIssue.count()).toBe(0);
        // T12 note (a): the write answer passes the marked version of its own read, so the open lot keeps its special plan.
        const answered = answer.incoming.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[1]);
        expect(answered?.special_plan).toEqual(other);
    });

    test("AC8, AC15: a chosen 'Kritis AQL 0,65' with the reason 'Botol kaca baru' and Total Issue 0 without a line stores 20 pcs, Ac 0, the version and the reason", async () => {
        const { seeded, kritis } = await seedL1();
        const actor = staffActor([...decideKeys, PERMISSIONS.qc.incomingSamplingChoose]);
        const plans = await incomingService.samplingPlans(seeded.slug, { standard: kritis.slug, purpose: "SPECIAL" }, actor);
        const kritisKey = plans.lots[0]!.sampling_plan.plan_key;
        expect(plans.lots[0]!.sampling_plan).toMatchObject({ sample_size: 20, ac: 0, re: 1 });

        await decideAs(seeded, await specialCheckOf(seeded, {}, () => [
            specialTestItem(kritisKey, { name: "Uji Pecah", sampling_standard_slug: kritis.slug, sampling_reason: "Botol kaca baru", total_issue_qty: 0 }),
        ]), actor);

        const [stored] = await specialTestsOf(seeded.lot_ids[0]!);
        expect(stored).toMatchObject({
            position: 1, name: "Uji Pecah", destructive: false, standard_id: kritis.id, level: "S2", sample_size: 20, ac: 0,
            recommendation: "ACCEPT", was_default: false, chosen_reason: "Botol kaca baru", full_inspection_reason: null, defects: [],
        });
        expect(Number(stored!.defect_qty)).toBe(0);
        expect(await prisma.qCIssue.count()).toBe(0);
    });

    test("BR7: a test on the Default Uji Khusus stores was_default and no reason; the chosen default version stores no reason either", async () => {
        const { seeded, ujiKhusus } = await seedL1();
        const actor = staffActor([...decideKeys, PERMISSIONS.qc.incomingSamplingChoose]);

        await decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [
            specialTestItem(key, { name: "Uji Bocor" }),
            specialTestItem(key, { name: "Uji Tekan", sampling_standard_slug: ujiKhusus.slug, sampling_reason: "Sama saja" }),
        ]), actor);

        expect((await specialTestsOf(seeded.lot_ids[0]!)).map((row) => [row.position, row.standard_id, row.sample_size, row.was_default, row.chosen_reason]))
            .toEqual([[1, ujiKhusus.id, 13, true, null], [2, ujiKhusus.id, 13, true, null]]);
    });

    test("N2: the lines are numbered once per decision, visual first, then the lines of tests 1 to 3, each with its test", async () => {
        const { seeded } = await seedL1();

        await decideAs(seeded, await specialCheckOf(seeded, { ...RELEASE_WITH_REASON, defects: [defectItem(2, "V1", []), defectItem(1, "V2", [])] }, (key) => [
            specialTestItem(key, { name: "Uji A", defects: [defectItem(1, "A1", [])] }),
            specialTestItem(key, { name: "Uji B", total_issue_qty: 0 }),
            specialTestItem(key, { name: "Uji C", defects: [defectItem(1, "C1", []), defectItem(1, "C2", [])] }),
        ]));

        expect((await linesOf(seeded.lot_ids[0]!)).map((line) => [line.position, line.reason, line.special_test?.position ?? null]))
            .toEqual([[1, "V1", null], [2, "V2", null], [3, "A1", 1], [4, "C1", 3], [5, "C2", 3]]);
        expect((await specialTestsOf(seeded.lot_ids[0]!)).map((row) => [row.name, Number(row.defect_qty), row.recommendation]))
            .toEqual([["Uji A", 1, "HOLD"], ["Uji B", 0, "ACCEPT"], ["Uji C", 2, "HOLD"]]);
    });

    test("AC9: a test of 13 pcs with Total Issue 14 is refused against the plan under the lock; 13 saves", async () => {
        const { seeded } = await seedL1();
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [specialTestItem(key, { defects: [defectItem(14, "Bocor", [])] })])));
        expect(refused).toEqual({ statusCode: 422, code: "VALIDATION_ERROR", paths: [["decision_items", 0, "special_tests", 0, "total_issue_qty"]] });
        expect(await savedStateOf(seeded)).toEqual(before);

        await decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [specialTestItem(key, { defects: [defectItem(13, "Bocor", [])] })]));
        expect(Number((await specialTestsOf(seeded.lot_ids[0]!))[0]!.defect_qty)).toBe(13);
    });
});

describe("T13 the recommendation and the outcome read every test (BR9, BR24)", () => {
    test("AC19, AC21: visual Jumlah cacat 3 and a special test with 1 recommend HOLD; Release without a reason is refused, with a reason it saves", async () => {
        const { seeded } = await seedL1();
        const entry = (reason?: string): CheckRow => ({ defects: [defectItem(3, "Penyok", [])], ...(reason && { deviation_reason: reason }) });
        const tests = (key: string) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [])] })];
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, entry(), tests))))
            .toEqual({ statusCode: 422, code: "VALIDATION_ERROR", paths: [["decision_items", 0, "deviation_reason"]] });
        expect(await savedStateOf(seeded)).toEqual(before);

        await decideAs(seeded, await specialCheckOf(seeded, entry("Disetujui kepala QC"), tests));
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: seeded.lot_ids[0]! } });
        expect(decision).toMatchObject({ result: "RELEASED", recommendation: "HOLD", deviation_reason: "Disetujui kepala QC" });
        expect(Number(decision.defect_qty)).toBe(3);
        expect((await specialTestsOf(seeded.lot_ids[0]!))[0]).toMatchObject({ recommendation: "HOLD" });
    });

    test("AC20: visual Jumlah cacat 3 and a special test with Total Issue 0 release without a deviation reason", async () => {
        const { seeded } = await seedL1();

        await decideAs(seeded, await specialCheckOf(seeded, { defects: [defectItem(3, "Penyok", [])] }, (key) => [specialTestItem(key, { total_issue_qty: 0 })]));

        expect(await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: seeded.lot_ids[0]! } })).toMatchObject({ recommendation: "ACCEPT", deviation_reason: null });
    });

    test("AC43, full-inspection BR15: visual Total Issue 0 and a special test with 1 refuse Cek ulang, destructive or not; Hold needs no reason, and Release needs one against HOLD", async () => {
        const { seeded } = await seedL1({ lots: 2 });
        const tests = (key: string) => [specialTestItem(key, { defects: [defectItem(1, "Bocor")] })];
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, tests, 0))))
            .toMatchObject({ statusCode: 422, paths: [["decision_items", 0, "deviation_reason"]] });
        for (const destructive of [false, true]) {
            const failed = (key: string) => [specialTestItem(key, { destructive, defects: [defectItem(1, "Bocor")] })];
            expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, recheckRow({ defects: [] }), failed, 0))))
                .toEqual({ statusCode: 422, code: "VALIDATION_ERROR", paths: [["decision_items", 0, "result"]] });
        }
        expect(await savedStateOf(seeded)).toEqual(before);
        await decideAs(seeded, await specialCheckOf(seeded, { result: "HOLD" }, tests, 0));
        await decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, tests, 1));

        const results = await Promise.all(seeded.lot_ids.map((id) => prisma.qCDecision.findFirstOrThrow({ where: { lot_id: id } })));
        expect(results.map((row) => [row.result, row.recommendation, Number(row.defect_qty)])).toEqual([["HOLD", "HOLD", 0], ["RELEASED", "HOLD", 0]]);
    });
});

describe("T13 who may name a version, and where a special test is allowed (BR7, BR8, BR16)", () => {
    test("AC16, AB3: a user without qc:incoming:sampling-choose names a version: 403, nothing saved", async () => {
        const { seeded, kritis } = await seedL1();
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [
            specialTestItem(key, { sampling_standard_slug: kritis.slug, sampling_reason: "Botol kaca baru" }),
        ]), staffActor(decideKeys)));

        expect(refused).toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB4: a user without the PO category grant saves a check with a special test: 403 FORBIDDEN, nothing saved", async () => {
        const { seeded } = await seedL1();
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]), staffActor(QC_INCOMING_KEYS)));

        expect(refused).toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC17: without a Default Uji Khusus a test without a chosen version is refused with QC_SPECIAL_DEFAULT_MISSING; a chosen version saves", async () => {
        const { seeded, kritis } = await seedL1({ mark: false });
        const before = await savedStateOf(seeded);
        expect((await lotOf(seeded)).row.special_plan).toBeNull();

        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, () => [specialTestItem(ANY_KEY)]))))
            .toEqual({ statusCode: 422, code: "QC_SPECIAL_DEFAULT_MISSING", paths: [["decision_items", 0, "special_tests", 0]] });
        expect(await savedStateOf(seeded)).toEqual(before);

        const { lots } = await incomingService.samplingPlans(seeded.slug, { standard: kritis.slug, purpose: "SPECIAL" }, SYSTEM_ACTOR);
        await decideAs(seeded, await specialCheckOf(seeded, {}, () => [
            specialTestItem(lots[0]!.sampling_plan.plan_key, { sampling_standard_slug: kritis.slug, sampling_reason: "Belum ada default" }),
        ]));
        expect(await specialTestsOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("AC18: a KG lot without a plan refuses a special test with QC_SPECIAL_TEST_NOT_ALLOWED", async () => {
        await seedL1();
        const lot = await seedCountedLot({ qty: 100 });
        const seeded = { slug: lot.incoming.slug, lot_slugs: [lot.lotSlug] };

        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]))))
            .toEqual({ statusCode: 422, code: "QC_SPECIAL_TEST_NOT_ALLOWED", paths: [["decision_items", 0, "special_tests"]] });
        expect(await prisma.qCDecision.count({ where: { lot_id: lot.lotId } })).toBe(0);
    });

    test("BR16: REJECT_LOT and a follow-up of a HOLD without a new sample refuse a special test with QC_SPECIAL_TEST_NOT_ALLOWED", async () => {
        const { seeded } = await seedL1();
        const key = (await lotOf(seeded)).row.special_plan!.plan_key;
        await seedHold(seeded.lot_ids[0]!, 9);
        const before = await savedStateOf(seeded);
        const followup = async (entry: CheckRow) => {
            const { view, row } = await lotOf(seeded);
            return decisionBody(view, [checkItem(row, { ...entry, special_tests: [specialTestItem(key)] })]);
        };

        for (const entry of [{ result: "REJECT_LOT", total_reject_qty: undefined }, { deviation_reason: "Lolos sortir" }] satisfies CheckRow[]) {
            expect(await refusalOf(decideAs(seeded, await followup(entry))))
                .toEqual({ statusCode: 422, code: "QC_SPECIAL_TEST_NOT_ALLOWED", paths: [["decision_items", 0, "special_tests"]] });
        }
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC10, AB7: the mark moves between the open and the save: 409 SAMPLING_PLAN_CHANGED, nothing saved; the new key saves", async () => {
        const { seeded, kritis } = await seedL1();
        const opened = await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]);
        await markSpecialDefault(kritis);
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, opened))).toMatchObject({ statusCode: 409, code: "SAMPLING_PLAN_CHANGED" });
        expect(await savedStateOf(seeded)).toEqual(before);

        await decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]));
        expect((await specialTestsOf(seeded.lot_ids[0]!)).map((row) => [row.standard_id, row.sample_size, row.was_default])).toEqual([[kritis.id, 20, true]]);
    });

    test("AC29: a counted lot of 30 with the visual 13 and two tests of 13 (39) is refused with QC_SPECIAL_SAMPLE_ABOVE_LOT; one test (26) saves", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
        const { row } = await lotOf(seeded);
        expect([row.sampling_plan, row.special_plan]).toMatchObject([{ sample_size: 13, ac: 1 }, { sample_size: 13, ac: 0 }]);
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key, { name: "Uji A" }), specialTestItem(key, { name: "Uji B" })])));
        expect(refused).toEqual({ statusCode: 422, code: "QC_SPECIAL_SAMPLE_ABOVE_LOT", paths: [["decision_items", 0, "special_tests"]] });
        expect(await savedStateOf(seeded)).toEqual(before);

        await decideAs(seeded, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key, { name: "Uji A" })]));
        expect(await specialTestsOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });
});

describe("T13 the photos of every test (BR10, S19, plan N4)", () => {
    test("AC22: the visual test with 5 photos and a special test with 5 photos save; each photo stays on its line", async () => {
        const { seeded } = await seedL1();

        await decideAs(seeded, await specialCheckOf(seeded, { ...RELEASE_WITH_REASON, defects: [defectItem(5, "Penyok", [1, 2, 3, 4, 5])] }, (key) => [
            specialTestItem(key, { defects: [defectItem(2, "Bocor", [6, 7, 8]), defectItem(1, "Retak", [9, 10])] }),
        ]));

        expect((await linesOf(seeded.lot_ids[0]!)).map((line) => [line.position, line.special_test?.position ?? null, line.photos.map((photo) => photo.original_name)])).toEqual([
            [1, null, ["foto-1.jpg", "foto-2.jpg", "foto-3.jpg", "foto-4.jpg", "foto-5.jpg"]],
            [2, 1, ["foto-6.jpg", "foto-7.jpg", "foto-8.jpg"]],
            [3, 1, ["foto-9.jpg", "foto-10.jpg"]],
        ]);
        expect(put.mock.calls).toHaveLength(10);
    });

    test("AC23, AB5: 6 photos over two lines of a special test, or 6 in the visual test, are refused with QC_DEFECT_PHOTO_LIMIT before any file is stored", async () => {
        const { seeded } = await seedL1();
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [1, 2, 3])] }),
            specialTestItem(key, { name: "Uji Tekan", defects: [defectItem(1, "Retak", [4, 5, 6]), defectItem(1, "Penyok", [7, 8, 9])] }),
        ])))).toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_LIMIT", paths: [["decision_items", 0, "special_tests", 1, "defects"]] });
        expect(await refusalOf(decideAs(seeded, await specialCheckOf(seeded, { ...RELEASE_WITH_REASON, defects: [defectItem(1, "A", [1, 2, 3]), defectItem(1, "B", [4, 5, 6])] }, (key) => [specialTestItem(key)]))))
            .toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_LIMIT", paths: [["decision_items", 0, "defects"]] });

        expect(put.mock.calls).toEqual([]);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("N4: a new request above a limit takes the PO and Incoming locks and looks up the replay again before its refusal; it stores no file", async () => {
        const { seeded } = await seedL1();
        const request = await specialCheckOf(seeded, RELEASE_WITH_REASON,(key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [1, 2, 3]), defectItem(1, "Retak", [4, 5, 6])] })]);
        const lock = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${seeded.slug} FOR UPDATE`;
        });

        const call = refusalOf(decideAs(seeded, request));
        await waitForLockWaiters(1);
        await lock.release();

        expect(await call).toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_LIMIT", paths: [["decision_items", 0, "special_tests", 0, "defects"]] });
        expect(put.mock.calls).toEqual([]);
    });

    test("AC24: Hold with a special-test line without a photo is refused with QC_HOLD_PHOTO_REQUIRED at that line", async () => {
        const { seeded } = await seedL1();
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await specialCheckOf(seeded, { result: "HOLD", defects: [defectItem(1, "Penyok", [1])] }, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [2]), defectItem(1, "Retak", [])] }),
        ])));

        expect(refused).toEqual({ statusCode: 422, code: "QC_HOLD_PHOTO_REQUIRED", paths: [["decision_items", 0, "special_tests", 0, "defects", 1, "photos"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("photos: a file_position named by two cards, and a file that no line names, are refused at the path of the card", async () => {
        const { seeded } = await seedL1();
        const twice = await specialCheckOf(seeded, { ...RELEASE_WITH_REASON,defects: [defectItem(1, "Penyok", [1])] }, (key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [1])] })]);
        const unnamed = await specialCheckOf(seeded, RELEASE_WITH_REASON,(key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [1])] })]);

        expect(await refusalOf(decideAs(seeded, twice)))
            .toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID", paths: [["decision_items", 0, "special_tests", 0, "defects", 0, "photos", 0]] });
        expect(await refusalOf(decideAs(seeded, { ...unnamed, photos: [...unnamed.photos!, unnamed.photos![0]!] })))
            .toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID", paths: [["photos", 1]] });
        expect(put.mock.calls).toEqual([]);
    });

    test("photos: an earlier photo of a corrected decision is used again on a special-test line of its own lot and refused on another lot", async () => {
        const { seeded } = await seedL1({ lots: 2 });
        await decideAs(seeded, await specialCheckOf(seeded, recheckRow(), (key) => [specialTestItem(key)], 1));
        const [source] = await prisma.qCDecision.findMany({ where: { lot_id: seeded.lot_ids[1]! }, select: { slug: true } });
        const [earlier] = await prisma.qCDecisionDefectPhoto.findMany({ where: { defect: { decision: { lot_id: seeded.lot_ids[1]! } } } });
        // AB11: the correction makes the photo usable again, so only the lot filter can refuse it on lot 0.
        await correctDecisionOf(seeded, source!.slug);
        const withEarlier = (lot: number) => specialCheckOf(seeded, { ...RELEASE_WITH_REASON,defects: [defectItem(1, "Penyok", [1])] }, (key) => [
            specialTestItem(key, { defects: [{ defect_qty: 1, reason: "Lama", photos: [{ photo_slug: earlier!.slug }] }] }),
        ], lot);
        put.mockClear();

        const refused = await refusalOf(decideAs(seeded, await withEarlier(0)));

        expect(refused).toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID", paths: [["decision_items", 0, "special_tests", 0, "defects", 0, "photos", 0]] });
        expect(put.mock.calls).toHaveLength(1);
        expect(del.mock.calls.map(([key]) => key)).toEqual(put.mock.calls.map(([key]) => key));
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);

        await decideAs(seeded, await withEarlier(1));
        const reused = await prisma.qCDecisionDefectPhoto.findMany({ where: { defect: { special_test_id: { not: null }, decision: { lot_id: seeded.lot_ids[1]! } } } });
        expect(reused.map((photo) => [photo.file_key, photo.sha256, photo.slug === earlier!.slug])).toEqual([[earlier!.file_key, earlier!.sha256, false]]);
    });
});

describe("T13 the locked history gives the rules the test of each line (N10)", () => {
    test("each line carries its special_test_position, and each decision its tests with the destructive flag", async () => {
        const { seeded } = await seedL1();
        await decideAs(seeded, await specialCheckOf(seeded, { defects: [defectItem(1, "Penyok", [])], deviation_reason: "Disetujui kepala QC" }, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [])] }),
        ]));
        const stored = (await specialTestsOf(seeded.lot_ids[0]!))[0]!;

        // A destructive test needs its Goods Issue at the commit (T14), so this probe writes one in a transaction that rolls back.
        const probe = await prisma.$transaction(async (tx) => {
            const { id: _id, decision_id: _decision, defects: _defects, ...plan } = stored;
            const { id: decisionId } = await tx.qCDecision.create({
                data: {
                    slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, result: "RELEASED", good_qty: 0, reject_qty: 0,
                    defect_qty: 1, recommendation: "HOLD", deviation_reason: "Probe", occurred_on: new Date(new Date().toISOString().slice(0, 10)),
                    created_by: "probe@test.local", created_by_id: "probe",
                },
                select: { id: true },
            });
            const { id: testId } = await tx.qCDecisionSpecialTest.create({ data: { ...plan, decision_id: decisionId, destructive: true }, select: { id: true } });
            await tx.qCDecisionDefect.create({ data: { decision_id: decisionId, position: 1, source: "SAMPLE", defect_qty: 1, reason: "Probe", special_test_id: testId } });
            const history = await loadDecisionHistory(tx, seeded.lot_ids[0]!);
            throw Object.assign(new Error("rollback"), { history });
        }).then(() => null, (error: { history?: Awaited<ReturnType<typeof loadDecisionHistory>> }) => error.history ?? null);

        expect(probe!.rows.map((row) => row.defects.map((defect) => defect.special_test_id === null))).toEqual([[true, false], [false]]);
        expect(probe!.decisions.map((decision) => [decision.special_tests, decision.defects])).toEqual([
            [[{ position: 1, destructive: false }], [{ source: "SAMPLE", defect_qty: 1, special_test_position: null }, { source: "SAMPLE", defect_qty: 1, special_test_position: 1 }]],
            [[{ position: 1, destructive: true }], [{ source: "SAMPLE", defect_qty: 1, special_test_position: 1 }]],
        ]);
    });
});
