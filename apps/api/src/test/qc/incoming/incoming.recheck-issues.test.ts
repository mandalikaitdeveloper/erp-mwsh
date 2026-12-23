import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { summarizeFinalDecision } from "@erp/shared/qc/incoming/final-decision-calculation";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { moveToFullInspection } from "../../../modules/application/qc/incoming/incoming.full-inspection.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { statementsOf } from "../../fixtures/statements.js";
import { connectTestClient, templateRanges, withCell } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem, NEW_SAMPLE, recheckRow, specialTestItem, type CheckRow } from "./incoming.decision-body.fixture.js";
import { finalRequestOf, finish } from "./incoming.decision-lot.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    correctNewest, invalidAt, issues, KEPALA_QC, lotRowOf, newestOf, newSample, PLAIN_HOLD, refusalOf, save, savedStateOf, seedDirectLot, seedDirectSpecialLot,
    seedOlderLots, seedOlderRecheck, SORT, sortResult, STAFF,
} from "./incoming.full-inspection.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, publishPlanVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T12 of docs/plans/2026-12-22-qc-full-inspection-main.md: the issues of a "Cek ulang" of Cek Kualitas stay in REJECT
// (docs/modules/qc/full-inspection/README.md BR19; data.md → Issues of a "Cek ulang"). The units that must stay in the lot are in
// incoming.recheck-issues-stock.test.ts, and the lines for Purchasing in purchase/po/po.reject-followup.test.ts.
// The lot has 1.000 pcs: the visual sample is 80, Ac 7 / Re 8. The Default Uji Khusus is 13, Ac 0 / Re 1.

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

const RECHECK = (qty: number): CheckRow => recheckRow(qty > 0 ? issues(qty) : { defects: [] });
const seedLot = (): Promise<SeededPlanIncoming> => seedDirectLot(observer);
/** The quantities that Keputusan Akhir proposes for the lot as it is now. */
const proposalOf = async (seeded: SeededPlanIncoming): Promise<[good: number, reject: number]> => prisma.$transaction(async (tx) => {
    const [lot] = await qcShared.lockItemLots(tx, [seeded.lot_ids[0]!]);
    const summary = summarizeFinalDecision({ received_qty: 1000, lot: toDecisionLot(lot!, await loadDecisionHistory(tx, lot!.id), null), samples: [] });
    return [summary.good_qty, summary.reject_quality_qty];
});
const decidedOf = async (seeded: SeededPlanIncoming): Promise<[good: number, reject: number]> => {
    await finish(seeded, await finalRequestOf(seeded));
    const row = await lotRowOf(seeded);
    return [row.good_qty, row.reject_qty];
};
type PlanView = [lotQty: number, key: string];
/** The live plans of the detail: the visual and the special one. */
const plansOf = async (seeded: SeededPlanIncoming): Promise<{ visual: PlanView; special: PlanView }> => {
    const row = await lotRowOf(seeded);
    if (row.sampling_plan?.state !== "APPLICABLE" || !row.special_plan) throw new Error("the lot has no live plans");
    return { visual: [row.sampling_plan.lot_qty, row.sampling_plan.plan_key!], special: [row.special_plan.lot_qty, row.special_plan.plan_key!] };
};
/** The same plans from "Cek Kualitas" with a chosen version. */
const chosenPlansOf = async (seeded: SeededPlanIncoming) => {
    const [visual, special] = await prisma.qCSamplingStandard.findMany({ where: { OR: [{ is_default: true }, { is_special_default: true }] }, orderBy: { version_number: "asc" }, select: { slug: true } });
    const read = async (standard: string, purpose: "VISUAL" | "SPECIAL"): Promise<PlanView> => {
        const plan = (await incomingService.samplingPlans(seeded.slug, { standard, purpose }, SYSTEM_ACTOR)).lots[0]!.sampling_plan;
        if (plan.state !== "APPLICABLE") throw new Error("the chosen version gives no plan");
        return [plan.lot_qty, plan.plan_key!];
    };
    return { visual: await read(visual!.slug, "VISUAL"), special: await read(special!.slug, "SPECIAL") };
};

describe("the issues of a Cek ulang stay in REJECT (BR19)", () => {
    test("AC36: 5 issues and Cek ulang, then a Cek 2 with 0: GOOD 995 and REJECT 5", async () => {
        const seeded = await seedLot();
        await save(seeded, RECHECK(5), STAFF);
        await save(seeded, {}, STAFF);
        expect(await decidedOf(seeded)).toEqual([995, 5]);
        expect(await newestOf(seeded)).toMatchObject({ result: "DECIDED" });
    });

    test("AC38: 5 issues and Cek ulang, then Sortir 100% with 9: the rest to sort is 986, and any other checked quantity is refused", async () => {
        const seeded = await seedLot();
        await save(seeded, RECHECK(5), STAFF);
        await save(seeded, SORT, STAFF);
        for (const checked of [991, 985, 987]) expect(await refusalOf(save(seeded, sortResult(checked), STAFF))).toEqual(invalidAt("checked_qty"));
        await save(seeded, sortResult(986, 6), STAFF);
        expect(await decidedOf(seeded)).toEqual([980, 20]);
    });

    test("AC39: a Cek lagi after the Hold replaces the Hold and the Cek ulang before it: GOOD 998 and REJECT 2; its correction makes both count again", async () => {
        const seeded = await seedLot();
        await save(seeded, RECHECK(5), STAFF);
        await save(seeded, PLAIN_HOLD, STAFF);
        expect(await proposalOf(seeded)).toEqual([986, 14]);
        await save(seeded, await newSample(seeded, { ...NEW_SAMPLE, ...issues(2) }), STAFF);
        expect(await proposalOf(seeded)).toEqual([998, 2]);

        await correctNewest(seeded);
        expect(await proposalOf(seeded)).toEqual([986, 14]);
        await save(seeded, await newSample(seeded, { ...NEW_SAMPLE, ...issues(2) }), STAFF);
        expect(await decidedOf(seeded)).toEqual([998, 2]);
    });

    test("AC40: a reversed Cek ulang does not count; of 5 and then 3 only the 5 stay after the second is reversed", async () => {
        const seeded = await seedLot();
        await save(seeded, RECHECK(5), STAFF);
        await save(seeded, RECHECK(3), STAFF);
        expect(await proposalOf(seeded)).toEqual([992, 8]);
        await correctNewest(seeded);
        expect(await proposalOf(seeded)).toEqual([995, 5]);
        await correctNewest(seeded);
        expect(await proposalOf(seeded)).toEqual([1000, 0]);
    });

    test("AC41: a Cek ulang of 20 from before this change, without a reason, does not count; the plan keeps 1.000", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await seedOlderRecheck(seeded);
        expect(await proposalOf(seeded)).toEqual([1000, 0]);
        expect((await plansOf(seeded)).visual[0]).toBe(1000);
        await save(seeded, {}, STAFF);
        expect(await decidedOf(seeded)).toEqual([1000, 0]);
    });

    test("AB12: Cek ulang with 7, 6, and 5 issues, then a check with 0: REJECT is 18", async () => {
        const seeded = await seedLot();
        for (const qty of [7, 6, 5]) await save(seeded, RECHECK(qty), STAFF);
        await save(seeded, {}, STAFF);
        expect(await decidedOf(seeded)).toEqual([982, 18]);
    });

    test("special-test N9: a Cek ulang with 3 visual issues and 1 of a special test below its Re leaves out 4 units, not the n of the test; Keputusan Akhir proposes REJECT 4", async () => {
        const seeded = await seedLot();
        // The visual default "Umum AQL 4,0" also holds the mark, so the special test has n 80, Ac 7 / Re 8.
        const umum = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { is_default: true }, select: { slug: true } });
        const { version } = await samplingStandardService.detail(umum.slug);
        await samplingStandardService.setSpecialDefault(umum.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
        const key = (await plansOf(seeded)).special[1];

        await save(seeded, { ...RECHECK(3), special_tests: [specialTestItem(key, { defects: [defectItem(1, "Bocor", [2])] })] }, STAFF);

        expect(await proposalOf(seeded)).toEqual([996, 4]);
        expect((await plansOf(seeded)).visual[0]).toBe(996);
        expect(await prisma.qCIssue.count()).toBe(0);
    });
});

describe("the plan of the next check (AC37, A9)", () => {
    test("AC37: after 5 issues the detail and a chosen version show 995 with the same keys, for both plans, and the save takes those keys", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await save(seeded, RECHECK(5), STAFF);

        const plans = await plansOf(seeded);
        expect([plans.visual[0], plans.special[0]]).toEqual([995, 995]);
        expect(await chosenPlansOf(seeded)).toEqual(plans);

        await save(seeded, { ...issues(1), sampling_plan_key: plans.visual[1], special_tests: [specialTestItem(plans.special[1])] }, STAFF);
        expect(Number((await newestOf(seeded)).sampling_plan!.lot_qty)).toBe(995);
        expect((await prisma.qCDecisionSpecialTest.findMany({ select: { lot_qty: true } })).map((row) => Number(row.lot_qty))).toEqual([995]);
        expect(await proposalOf(seeded)).toEqual([994, 6]);
    });

    test("before the count the plan is provisional on the received quantity minus the issues", async () => {
        await seedDirectSpecialLot(observer);
        const seeded = await seedOlderLots({ received: "1000" });
        await save(seeded, RECHECK(5), STAFF);
        expect((await lotRowOf(seeded)).sampling_plan).toMatchObject({ lot_qty: 995, is_provisional: true });
        expect(await chosenPlansOf(seeded)).toEqual(await plansOf(seeded));
    });

    test("a held lot shows the plans of Cek lagi on 1.000, also with a Cek ulang before the Hold, and the save takes the keys", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await save(seeded, RECHECK(5), STAFF);
        await save(seeded, PLAIN_HOLD, STAFF);
        const plans = await plansOf(seeded);
        expect([plans.visual[0], plans.special[0]]).toEqual([1000, 1000]);
        expect(await chosenPlansOf(seeded)).toEqual(plans);
        await save(seeded, { ...NEW_SAMPLE, sampling_plan_key: plans.visual[1], special_tests: [specialTestItem(plans.special[1])] }, STAFF);
        expect(Number((await newestOf(seeded)).sampling_plan!.lot_qty)).toBe(1000);
    });

    test("the detail reads one lot and three lots with a Cek ulang in the same number of statements, and so does a chosen version", async () => {
        const one = await seedLot();
        const three = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1000"), countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        await save(one, RECHECK(5));
        for (const lot of [0, 1, 2]) await save(three, RECHECK(5), SYSTEM_ACTOR, lot);
        const { slug: standard } = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { is_default: true }, select: { slug: true } });
        for (const read of [
            (seeded: SeededPlanIncoming) => incomingService.detail(seeded.slug, SYSTEM_ACTOR),
            (seeded: SeededPlanIncoming) => incomingService.samplingPlans(seeded.slug, { standard }, SYSTEM_ACTOR),
        ]) expect(await statementsOf(() => read(three))).toBe(await statementsOf(() => read(one)));
    });
});

describe("the bounds of the next check", () => {
    test("AC43: a lot without a plan and with a rest of 10: a Cek ulang with 10 issues is refused, and one with 9 leaves 1 unit to check", async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const seeded = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("10")] }], { coverage_rule: "COUNT", hold_balance: true });
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, RECHECK(10), STAFF))).toEqual(invalidAt("result"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, RECHECK(9), STAFF);
        expect(await refusalOf(save(seeded, issues(2), STAFF))).toEqual(invalidAt("total_reject_qty"));
        expect(await refusalOf(save(seeded, RECHECK(1), STAFF))).toEqual(invalidAt("result"));
        await save(seeded, issues(1), STAFF);
        expect(await decidedOf(seeded)).toEqual([0, 10]);
    });

    test("the samples of all tests fit the lot without the issues: 13 + 13 + 13 fits a rest of 40 minus 1, not of 39 minus 1", async () => {
        await seedDirectSpecialLot(observer);
        const check = async (seeded: SeededPlanIncoming): Promise<CheckRow> => {
            const key = (await plansOf(seeded)).special[1];
            return { special_tests: [specialTestItem(key, { name: "Uji Tekan" }), specialTestItem(key, { name: "Uji Bakar" })] };
        };
        const [small, enough] = [await seedOlderLots(countedLot("39")), await seedOlderLots(countedLot("40"))];
        for (const seeded of [small, enough]) await save(seeded, RECHECK(1), STAFF);
        expect(await refusalOf(save(small, await check(small), STAFF))).toMatchObject({ statusCode: 422, code: "QC_SPECIAL_SAMPLE_ABOVE_LOT" });
        await save(enough, await check(enough), STAFF);
    });
});

describe("AC48: a Cek 2 that examines all 995 units (BR4)", () => {
    const NOT_OFFERED = { statusCode: 422, code: "QC_FULL_INSPECTION_NOT_OFFERED" };
    const seedCovered = async (): Promise<SeededPlanIncoming> => {
        await publishPlanVersion(observer, 1, { ranges: withCell(templateRanges(), 501, "III", { sample_size: 2000, ac: 7 }) });
        const seeded = await seedOlderLots();
        await save(seeded, RECHECK(5), STAFF);
        return seeded;
    };

    test("the choice Sortir 100% is refused, with no order and no stock change", async () => {
        const seeded = await seedCovered();
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, SORT, STAFF))).toEqual({ ...NOT_OFFERED, paths: [["decision_items", 0, "full_inspection"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("the move of its Hold is refused, with no order and no stock change", async () => {
        const seeded = await seedCovered();
        await save(seeded, PLAIN_HOLD, STAFF);
        expect((await newestOf(seeded)).sampling_plan).toMatchObject({ sample_size: 995 });
        const before = await savedStateOf(seeded);
        const [view, row] = [await incomingService.detail(seeded.slug, SYSTEM_ACTOR), await lotRowOf(seeded)];
        const move = moveToFullInspection(seeded.slug, {
            expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, check: "QUALITY",
        }, KEPALA_QC);
        expect(await refusalOf(move)).toEqual({ ...NOT_OFFERED, paths: [["check"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});
