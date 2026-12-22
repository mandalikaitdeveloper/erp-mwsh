import { describe, expect, test } from "vitest";
import { decisionFormSchema, parseDecisionDraft, SpecialTestFormSchema } from "@/features/qc/incoming/incoming-decision-form.schema";
import {
    asksDeviationReason, blankSpecialTest, canRecheck, checkedGood, DECISION_PAYLOAD_TOO_LARGE, decisionContext, decisionPathMapper, decisionPayloadTooLarge, defectSum,
    destructiveRefusal, entryResult, recheckRefusal, shownRecommendation, sortMissesDestructiveTest, sortMoveNeedsReason, sortResultBlocker,
    specialTestsOnHold, startDecisionValues, toDecisionCommand,
    type CheckCommand, type DecisionFormValues, type DefectLine, type DefectPhoto, type SpecialTestLine,
} from "@/features/qc/incoming/incoming-decision-forms";
import { specialTestPlan } from "@/features/qc/incoming/incoming-decision-plans";
import { ResponseQCIncomingSamplingPlansSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { QC_DECISION_MAX_PAYLOAD_BYTES } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { incomingWith, livePlan, lotOf, noPlan, planFields, PLAN_KEY, wireBaFile, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

const photo = (name = "foto.jpg") => selectQCFile(new File(["x"], name, { type: "image/jpeg" }));
const line = (defect_qty: string, reason = "Tutup bocor", photos: DefectPhoto[] = [photo()]): DefectLine => ({ defect_qty, reason, photos });

/** full-inspection BR15: the refusal of a Cek ulang at or above Re. */
const AT_RE = "Issue sudah mencapai batas tolak. Sampel baru tidak boleh menggantikannya.";

/** A lot with the entries of one case: what the form shows, its errors, and the request. */
function formOf(fields: Parameters<typeof lotOf>[0] = {}, values: Partial<DecisionFormValues> = {}, uom = "Pcs") {
    const lot = lotOf(fields);
    const context = decisionContext(lot, uom, lot.sampling_plan, values.recheck);
    const entered = { ...startDecisionValues(lot, values.recheck), ...values };
    const errors = Object.fromEntries((decisionFormSchema(context, entered.standard !== "").safeParse(entered).error?.issues ?? [])
        .map((issue) => [issue.path.join("."), issue.message]));
    const command = () => toDecisionCommand(entered, context,
        { lot_slug: lot.slug, lot_code: lot.lot_code, expected_lot_version: lot.version, expected_version: 3 }, { sampling_plan_key: PLAN_KEY });
    return { context, entered, errors, command, result: entryResult(entered, context), mapPath: decisionPathMapper(entered, context) };
}

describe("a first check of a lot with a plan", () => {
    test("an empty Total Issue is an error, and nothing is chosen yet", () => {
        const form = formOf();
        expect(form.errors).toEqual({ total_reject_qty: expect.any(String) });
        expect(form.result).toBeUndefined();
        expect(checkedGood(form.entered, form.context)).toBeNull();
        expect(shownRecommendation(form.entered, form.context)).toBeNull();
    });

    test("Total Issue 0 is a Release without lines and without a choice (final-decision BR12)", () => {
        // The hidden lines of an earlier number stay in the form, but they are not sent.
        const form = formOf({}, { total_reject_qty: "0", result: "HOLD", defects: [line("3")] });
        expect(form.errors).toEqual({});
        expect(checkedGood(form.entered, form.context)).toBe(80);
        expect(form.command()).toEqual({
            kind: "CHECK", lot_code: "LOT-0012", expected_version: 3, photos: [],
            decision_items: [{ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: PLAN_KEY }],
        });
    });

    test.each([[["3", "1"], 4], [["3", "3"], 6]])("the lines %j do not add up to 5, so the form cannot save (final-decision BR11)", (counts, sum) => {
        const form = formOf({}, { total_reject_qty: "5", result: "RELEASED", defects: counts.map((count) => line(count)) });
        expect(form.errors).toEqual({ total_reject_qty: expect.stringContaining(`${sum}`) });
        expect(defectSum(form.entered, form.context)).toMatchObject({ matches: false });
    });

    test("the lines 3 and 2 are the Total Issue 5, and each keeps its keterangan and photos", () => {
        const tutup = photo("tutup.jpg");
        const form = formOf({}, { total_reject_qty: "5", result: "RELEASED", defects: [line("3", " Tutup bocor ", [tutup]), line("2", "Cetakan miring", [])] });
        expect(form.errors).toEqual({});
        expect(defectSum(form.entered, form.context)).toEqual({ matches: true, text: "Jumlah baris 5 dari 5" });
        expect(checkedGood(form.entered, form.context)).toBe(75);
        expect(form.command()).toMatchObject({
            photos: [tutup],
            decision_items: [{ result: "RELEASED", total_reject_qty: 5, defects: [{ defect_qty: 3, reason: "Tutup bocor", photos: [{ file_position: 1 }] }, { defect_qty: 2, reason: "Cetakan miring", photos: [] }] }],
        });
    });

    test("a issue without a choice cannot save", () => {
        expect(formOf({}, { total_reject_qty: "1", defects: [line("1")] }).errors).toEqual({ result: "Pilih cek ulang, release, atau hold" });
    });

    test("each line needs a whole jumlah and a keterangan; a photo is optional", () => {
        const errorsOf = (...defects: DefectLine[]) => formOf({}, { total_reject_qty: "1", result: "RECHECK", deviation_reason: "Lampu kurang terang", defects }).errors;
        expect(errorsOf(line("1", "Bocor", []))).toEqual({});
        expect(Object.keys(errorsOf(line("1"), line("0")))).toContain("defects.1.defect_qty");
        expect(Object.keys(errorsOf(line("1", " ")))).toEqual(["defects.0.reason"]);
        expect(Object.keys(formOf({}, { total_reject_qty: "1,5", result: "RECHECK", defects: [line("1,5")] }).errors)).toContain("defects.0.defect_qty");
    });

    test("Total Issue is at most the 80 units to check", () => {
        expect(Object.keys(formOf({}, { total_reject_qty: "81", result: "HOLD", defects: [line("81")] }).errors)).toContain("total_reject_qty");
    });

    test.each(["1.2", "abc", "-3"])("DS-O04 the number %j is refused with the example", (text) => {
        expect(formOf({}, { total_reject_qty: text }).errors).toEqual({ total_reject_qty: "Isi dengan angka, misalnya 1.200" });
        expect(formOf({}, { total_reject_qty: "1", result: "RECHECK", defects: [line(text)] }).errors).toEqual({ "defects.0.defect_qty": "Isi dengan angka, misalnya 1.200" });
    });

    test("a number that is too large for the rules shows at its field, and nothing calculates with it", () => {
        expect(formOf({}, { total_reject_qty: "1".padEnd(22, "0") }).errors).toEqual({ total_reject_qty: "Angka terlalu besar" });
    });

    test("Release at or above Re needs a typed reason, and Hold does not (final-decision BR12); AC18 Cek ulang is refused there", () => {
        const eight = { total_reject_qty: "8", defects: [line("8")] };
        expect(formOf({}, { ...eight, result: "RELEASED" }).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const explained = formOf({}, { ...eight, result: "RELEASED", deviation_reason: " Disetujui Kepala QC " });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ result: "RELEASED", deviation_reason: "Disetujui Kepala QC" });
        expect(formOf({}, { ...eight, result: "RECHECK", deviation_reason: "Lampu kurang terang" }).errors).toEqual({ result: AT_RE });
        const seven = { total_reject_qty: "7", defects: [line("7")], result: "RECHECK" as const };
        expect(formOf({}, seven).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const again = formOf({}, { ...seven, deviation_reason: " Lampu kurang terang " });
        expect(again.errors).toEqual({});
        expect(again.command().decision_items[0]).toMatchObject({ result: "RECHECK", total_reject_qty: 7, deviation_reason: "Lampu kurang terang" });
        expect(formOf({}, { ...eight, result: "HOLD" }).errors).toEqual({});
        expect(shownRecommendation(explained.entered, explained.context)).toBe("HOLD");
    });

    test("Release below Re needs no reason, and a hidden reason is not sent", () => {
        const form = formOf({}, { total_reject_qty: "7", result: "RELEASED", defects: [line("7")], deviation_reason: "Lama" });
        expect(asksDeviationReason(form.entered, form.context)).toBe(false);
        expect(form.command().decision_items[0]).not.toHaveProperty("deviation_reason");
    });

    test("after 3 Cek ulang another one is an error; the checks are counted (final-decision BR12)", () => {
        const recheck = (position: number) => wireDecision(`qcd-${position}`, { result: "RECHECK", sample_defect_qty: 1, defects: [wireDefect(1, 1, "Bocor")], sampling_plan: planFields });
        const one: Partial<DecisionFormValues> = { total_reject_qty: "1", result: "RECHECK", deviation_reason: "Lampu kurang terang", defects: [line("1")] };
        const second = formOf({ decisions: [recheck(1)] }, one);
        expect(second.context).toMatchObject({ stage: "FIRST", check_number: 2, rechecks_left: 2 });
        expect(second.errors).toEqual({});
        expect(second.entered.total_reject_qty).toBe("1");
        const fourth = formOf({ decisions: [1, 2, 3].map(recheck) }, one);
        expect(fourth.context).toMatchObject({ check_number: 4, rechecks_left: 0 });
        expect(fourth.errors).toEqual({ result: "Cek ulang sudah 3 kali" });
    });

    test("BR13 a chosen version needs its reason", () => {
        expect(formOf({}, { total_reject_qty: "0", standard: "kritis" }).errors).toEqual({ standard_reason: "Alasan wajib diisi" });
    });
});

test("a lot without a plan takes decimals, has no recommendation, and needs no reason", () => {
    const form = formOf({ sampling_plan: noPlan, accepted_qty: 100, hold_qty: 100 }, { total_reject_qty: "0,75", result: "RELEASED", defects: [line("0,75", "Basah")] }, "KG");
    expect(form.errors).toEqual({});
    expect(checkedGood(form.entered, form.context)).toBe(99.25);
    expect(shownRecommendation(form.entered, form.context)).toBeNull();
});

test("a later check of a partly decided lot names no plan (final-decision BR19)", () => {
    const first = wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields });
    const form = formOf({ good_qty: 597, reject_qty: 3, hold_qty: 400, decisions: [first], sampling_plan: planFields }, { total_reject_qty: "0" });
    expect(form.context.stage).toBe("LATER");
    expect(form.errors).toEqual({});
    expect(form.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0 });
});

describe("the photo rules of the form (final-decision BR50, BR53)", () => {
    const stored = (slug: string) => ({ slug, original_name: `${slug}.jpg` });

    test("AC65: a Hold refuses each line without a photo at that line; Cek ulang and Release send it", () => {
        const lines = [line("6"), line("4", "Cetakan miring", [])];
        expect(formOf({}, { total_reject_qty: "10", result: "HOLD", defects: lines }).errors).toEqual({ "defects.1.photos": "Foto wajib untuk Hold" });
        for (const result of ["RECHECK", "RELEASED"] as const) {
            expect(formOf({}, { total_reject_qty: "5", result, deviation_reason: "Lampu kurang terang", defects: [line("3"), line("2", "Cetakan miring", [])] }).errors).toEqual({});
        }
    });

    test("AC67: an earlier photo counts as the photo of a Hold line", () => {
        expect(formOf({}, { total_reject_qty: "9", result: "HOLD", defects: [line("9", "Tutup bocor", [stored("qdp-1")])] }).errors).toEqual({});
    });

    test("AC71: 5 photos together are allowed; 6 over two lines, also earlier ones, are refused below the lines for every result", () => {
        const five = [line("3", "Tutup bocor", [photo(), photo(), photo()]), line("2", "Cetakan miring", [stored("qdp-1"), photo()])];
        expect(formOf({}, { total_reject_qty: "5", result: "RELEASED", defects: five }).errors).toEqual({});
        const six = [five[0]!, { ...five[1]!, photos: [...five[1]!.photos, stored("qdp-2")] }];
        for (const result of ["RECHECK", "RELEASED", "HOLD"] as const) {
            // A Hold below Re needs its reason (BR13); the reason is given, so only the cap is left.
            expect(formOf({}, { total_reject_qty: "5", result, deviation_reason: "Tunggu supplier", defects: six }).errors).toEqual({ defects: "Paling banyak 5 foto per uji" });
        }
    });

    test("AC71: an older draft with 6 photos is read back, and the form refuses it until a photo goes", () => {
        const draft = { ...startDecisionValues(lotOf()), total_reject_qty: "6", result: "RELEASED" as const, defects: [1, 2, 3, 4, 5, 6].map((number) => line("1", `Issue ${number}`)) };
        expect(parseDecisionDraft(draft)?.defects).toHaveLength(6);
        // special-test BR10, AC22: the visual test has its own 5 photos, as each special test (CODE review branch r1 C11).
        expect(formOf({}, draft).errors).toEqual({ defects: "Paling banyak 5 foto per uji" });
    });
});

describe("a lot on HOLD", () => {
    const held = { decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, quality_status: "HOLD" };
    test("an action is required", () => {
        expect(formOf(held).context.stage).toBe("HOLD");
        expect(formOf(held).errors).toMatchObject({ result: "Pilih tindakan untuk lot ini" });
    });

    test("Tolak seluruh lot sends no Total Issue and no lines (final-decision BR13)", () => {
        const form = formOf(held, { result: "REJECT_LOT", total_reject_qty: "4", defects: [line("3")] });
        expect(form.errors).toEqual({});
        expect(checkedGood(form.entered, form.context)).toBe(0);
        expect(form.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "REJECT_LOT" });
    });

    test("Release takes the sorted rejects on top of the 9 of the sample, as final-decision AC12", () => {
        // BR35: without sorted rejects only the reason is left to type.
        expect(formOf(held, { result: "RELEASED" }).errors).toEqual({ deviation_reason: expect.any(String) });
        const form = formOf(held, { result: "RELEASED", total_reject_qty: "60", defects: [line("60", "Retak")], deviation_reason: "Sudah disortir" });
        expect(form.errors).toEqual({});
        expect(checkedGood(form.entered, form.context)).toBe(931);
        expect(form.command().decision_items[0]).toMatchObject({ result: "RELEASED", total_reject_qty: 60 });
    });
});

describe("start values, stored entries, and field paths", () => {
    test("AB11 a corrected first check gives its lines and earlier photos; the choice and the reasons start empty", () => {
        const corrected = wireDecision("qcd-1", {
            result: "RELEASED", reversed: true, sample_defect_qty: 3, recommendation: "ACCEPT", deviation_reason: "Lama", defects: [wireDefect(1, 3, "Bocor")],
        });
        const form = formOf({ decisions: [corrected] }, { result: "RELEASED" });
        expect(startDecisionValues(lotOf({ decisions: [corrected] }))).toMatchObject({
            total_reject_qty: "3", result: "", deviation_reason: "", defects: [{ defect_qty: "3", reason: "Bocor", photos: [{ slug: "photo-1", original_name: "foto-1.jpg" }] }],
        });
        expect(form.command()).toMatchObject({ photos: [], decision_items: [{ defects: [{ photos: [{ photo_slug: "photo-1" }] }] }] });
        expect(startDecisionValues(lotOf({ decisions: [corrected] })).defects[0]).toHaveProperty("copied", true);
        expect(JSON.stringify(form.command())).not.toContain("copied");
    });

    test("full-inspection AC37, AC40 a Cek ulang gives no lines, corrected or not; the follow-up of a HOLD starts at 0, and its new check with the lines of the HOLD", () => {
        const recheck = wireDecision("qcd-1", { result: "RECHECK", sample_defect_qty: 3, defects: [wireDefect(1, 3, "Bocor")] });
        expect(startDecisionValues(lotOf({ decisions: [recheck] }))).toMatchObject({ total_reject_qty: "", result: "", defects: [] });
        expect(startDecisionValues(lotOf({ decisions: [recheck, wireHold([])] }))).toMatchObject({ total_reject_qty: "0", defects: [], recheck: false });
        const again = lotOf({ decisions: [recheck, wireHold([])] });
        expect(startDecisionValues(again, true)).toMatchObject({ total_reject_qty: "9", defects: [{ defect_qty: "9", reason: "Tutup bocor", photos: [] }], recheck: true });
        // BR34: the new check stands alone, so its Release needs no reason below Re.
        expect(decisionContext(again, "Pcs", again.sampling_plan, true)).toMatchObject({ stage: "FIRST", hold: undefined, lot: { decisions: [] }, check_number: 3 });
        const corrected = { ...recheck, reversed: true };
        expect(startDecisionValues(lotOf({ decisions: [corrected] }))).toMatchObject({ total_reject_qty: "", defects: [] });
        // Also behind a corrected Release. "Cek lagi" keeps the lines of its HOLD.
        const released = wireDecision("qcd-0", { result: "RELEASED", reversed: true, sample_defect_qty: 3, defects: [wireDefect(1, 3, "Lecet")] });
        expect(startDecisionValues(lotOf({ decisions: [released, corrected] }))).toMatchObject({ total_reject_qty: "", defects: [] });
        expect(startDecisionValues(lotOf({ decisions: [wireHold([]), corrected] }), true)).toMatchObject({ total_reject_qty: "9", recheck: true });
    });

    test("entries with a File come back; another shape is refused (final-decision BR21)", () => {
        const { entered } = formOf({}, { total_reject_qty: "1", defects: [line("1")] });
        expect(parseDecisionDraft(entered)).toEqual(entered);
        expect(parseDecisionDraft({ ...entered, result: "DECIDED" })).toBeNull();
        expect(parseDecisionDraft("x")).toBeNull();
    });

    test("a server path reaches the line that the user sees, also for a file of the request", () => {
        const { mapPath } = formOf({}, { total_reject_qty: "2", defects: [line("1", "a", [photo(), photo()]), line("1")] });
        expect(mapPath("decision_items.0.defects.0.defect_qty")).toBe("defects.0.defect_qty");
        expect(mapPath("decision_items.0.defects.1.reason")).toBe("defects.1.reason");
        expect(mapPath("photos.1")).toBe("defects.0.photos");
        expect(mapPath("photos.2")).toBe("defects.1.photos");
        expect(mapPath("photos.3")).toBeNull();
        expect(mapPath("decision_items.0.result")).toBe("result");
        expect(mapPath("decision_items.0.defects")).toBe("total_reject_qty");
        expect(mapPath("decision_items.0.sampling_standard_slug")).toBe("standard_reason");
        expect(mapPath("decision_items.0.sampling_plan_key")).toBeNull();
    });

    test("another photo makes another payload for the key layer", () => {
        const commandOf = (entry: DefectLine["photos"][number]) =>
            JSON.stringify(formOf({ sampling_plan: livePlan }, { total_reject_qty: "1", defects: [{ defect_qty: "1", reason: "Bocor", photos: [entry] }] }).command());
        const same = photo();
        expect(commandOf(same)).toBe(commandOf(same));
        expect(commandOf(photo())).not.toBe(commandOf(photo()));
    });
});

test("a draft with the rejection of the lot asks again when the lot is partly GOOD (lot-inspection AC66)", () => {
    const first = wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields });
    const hold = { ...wireHold([wireBaFile()]), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400 };
    const form = formOf({ good_qty: 600, hold_qty: 400, quality_status: "HOLD", decisions: [first, hold] }, { result: "REJECT_LOT", deviation_reason: "Pudar semua" });
    expect(form.result).toBeUndefined();
    expect(form.errors).toMatchObject({ result: "Pilih tindakan untuk lot ini" });
});

// ─── Special test (Uji Khusus), docs/modules/qc/special-test ───────────────────────────────────────────────────────
// L1 of the README: 1.000 Pcs, counted, in Gudang QC. Visual "Umum AQL 4,0": n 80, Ac 7 / Re 8. Default Uji Khusus
// "Uji Khusus AQL 1,0": n 13, Ac 0 / Re 1.
const SPECIAL_KEY = "b".repeat(64);
const KRITIS_KEY = "c".repeat(64);
const specialPlan = {
    ...livePlan, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0", is_special_default: true },
    level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, plan_key: SPECIAL_KEY,
};
const kritisSpecial = { ...specialPlan, standard: { ...specialPlan.standard, slug: "kritis", name: "Kritis AQL 0,65", is_special_default: false }, cell_sample_size: 20, sample_size: 20, plan_key: KRITIS_KEY };
// The SPECIAL read of "Kritis AQL 0,65", parsed as the service parses it.
const specialReads = { kritis: ResponseQCIncomingSamplingPlansSchema.parse({
    standard: { slug: "kritis", version_number: 4, name: "Kritis AQL 0,65", is_default: false }, lots: [{ lot_slug: "lot-0012", sampling_plan: kritisSpecial }],
}) };
const special = (fields: Partial<SpecialTestLine> = {}): SpecialTestLine => ({ ...blankSpecialTest(), name: "Uji Bocor", total_issue_qty: "0", ...fields });

/** A lot of L1 with its special plan, and the entries of one case with special tests. */
function specialFormOf(lotFields: Parameters<typeof lotOf>[0] = {}, values: Partial<DecisionFormValues> = {}) {
    const lot = lotOf({ special_plan: specialPlan, special_test_blockers: [], special_sample_qty: 0, ...lotFields });
    const entered: DecisionFormValues = { ...startDecisionValues(lot), total_reject_qty: "0", ...values };
    const plans = entered.special_tests.map((test) => specialTestPlan(lot.special_plan, test.sampling_standard_slug, specialReads, lot.slug));
    const context = decisionContext(lot, "Pcs", lot.sampling_plan, false, plans);
    const errors = Object.fromEntries((decisionFormSchema(context, false).safeParse(entered).error?.issues ?? [])
        .map((issue) => [issue.path.join("."), issue.message]));
    const command = () => toDecisionCommand(entered, context,
        { lot_slug: lot.slug, lot_code: lot.lot_code, expected_lot_version: lot.version, expected_version: 3 }, { sampling_plan_key: PLAN_KEY });
    return { lot, context, entered, errors, command, result: entryResult(entered, context), mapPath: decisionPathMapper(entered, context) };
}
const ticked = (...special_tests: SpecialTestLine[]): Partial<DecisionFormValues> => ({ has_special_tests: true, special_tests });
/** A Release against the plan: a Cek ulang at Re is refused since full-inspection BR15. */
const released = { result: "RELEASED", deviation_reason: "Disetujui Kepala QC" } as const;

describe("special-test: the entries and the request", () => {
    test("the card schema extends the shared item: it keeps the strict object, so a quantity of the destroyed units is no field (AB1)", () => {
        expect(SpecialTestFormSchema.safeParse(special()).success).toBe(true);
        expect(SpecialTestFormSchema.safeParse({ ...special(), sample_qty: 13 }).success).toBe(false);
        expect(SpecialTestFormSchema.safeParse({ ...special(), destructive: "ya" }).error?.issues[0]?.message).toBe("Pilih apakah uji merusak sampel");
    });

    test("BR1 without the tick the cards of the draft are not sent (AC37)", () => {
        const form = specialFormOf({}, { has_special_tests: false, special_tests: [special({ total_issue_qty: "" })] });
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).not.toHaveProperty("special_tests");
        expect(form.result).toBe("RELEASED");
    });

    test("AB1 the request sends each card without a quantity or a Goods Issue line; its photos follow the visual photos", () => {
        const visual = photo("visual.jpg");
        const bocor = photo("bocor.jpg");
        const form = specialFormOf({}, {
            total_reject_qty: "3", defects: [line("3", "Tutup bocor", [visual])], ...released,
            ...ticked(special({ name: " Uji Bocor ", destructive: true, total_issue_qty: "1", defects: [line("1", " Bocor di tutup ", [bocor])] })),
        });
        expect(form.errors).toEqual({});
        const { photos, decision_items: [item] } = form.command();
        expect(photos).toEqual([visual, bocor]);
        expect(item.special_tests).toEqual([{
            name: "Uji Bocor", destructive: true, sampling_plan_key: SPECIAL_KEY, total_issue_qty: 1,
            defects: [{ defect_qty: 1, reason: "Bocor di tutup", photos: [{ file_position: 2 }] }],
        }]);
        expect(Object.keys(item.special_tests![0]!).sort()).toEqual(["defects", "destructive", "name", "sampling_plan_key", "total_issue_qty"]);
    });

    test("AC15 a chosen version sends its slug, its reason, and the key of its SPECIAL read", () => {
        const form = specialFormOf({}, ticked(special({ sampling_standard_slug: "kritis", sampling_reason: " Botol kaca baru " })));
        expect(form.context.special.plans[0]).toEqual({ plan: kritisSpecial, chosen: true });
        expect(form.command().decision_items[0].special_tests).toEqual([{
            name: "Uji Bocor", destructive: false, sampling_plan_key: KRITIS_KEY, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru", total_issue_qty: 0,
        }]);
        expect(specialFormOf({}, ticked(special({ sampling_standard_slug: "kritis" }))).errors).toEqual({ "special_tests.0.sampling_reason": "Alasan wajib diisi" });
    });

    test("BR7 a card without a Default Uji Khusus and without a pick asks for a version", () => {
        expect(specialFormOf({ special_plan: null }, ticked(special())).errors).toEqual({ "special_tests.0.sampling_standard_slug": "Pilih standar sampling" });
    });

    test("AC5 the tick with every card removed is refused with Tambahkan minimal satu uji khusus", () => {
        expect(specialFormOf({}, ticked()).errors).toEqual({ has_special_tests: "Tambahkan minimal satu uji khusus" });
    });

    test("AC6 \"Uji Bocor\" and \" uji bocor \" are one name: the second is refused", () => {
        expect(specialFormOf({}, ticked(special({ name: "Uji Bocor" }), special({ name: " uji bocor " }))).errors)
            .toEqual({ "special_tests.1.name": "Nama uji sudah dipakai" });
    });

    test.each(["", "   "])("AC7 the name %j is refused with Nama uji wajib diisi", (name) => {
        expect(specialFormOf({}, ticked(special({ name }))).errors).toEqual({ "special_tests.0.name": "Nama uji wajib diisi" });
    });

    test("AC8 a card without a Total Issue is refused; Total Issue 0 without a line saves", () => {
        expect(specialFormOf({}, ticked(special({ total_issue_qty: "" }))).errors).toEqual({ "special_tests.0.total_issue_qty": "Total issue wajib diisi" });
        const zero = specialFormOf({}, ticked(special({ total_issue_qty: "0" })));
        expect(zero.errors).toEqual({});
        expect(zero.command().decision_items[0].special_tests).toEqual([{ name: "Uji Bocor", destructive: false, sampling_plan_key: SPECIAL_KEY, total_issue_qty: 0 }]);
    });

    test("AC9 Total Issue 14 of a 13 pcs test is refused; 13 saves", () => {
        const of = (total: string) => specialFormOf({}, { ...released, ...ticked(special({ total_issue_qty: total, defects: [line(total)] })) }).errors;
        expect(of("14")).toEqual({ "special_tests.0.total_issue_qty": "Total issue melebihi 13 unit yang diperiksa" });
        expect(of("13")).toEqual({});
    });

    test("BR4 the lines are whole, above 0, and add up to the Total Issue", () => {
        const of = (total: string, ...counts: string[]) =>
            specialFormOf({}, { ...released, ...ticked(special({ total_issue_qty: total, defects: counts.map((count) => line(count)) })) }).errors;
        expect(of("2", "1", "1")).toEqual({});
        expect(of("2", "1")).toEqual({ "special_tests.0.total_issue_qty": expect.stringContaining("1") });
        expect(of("1,5", "1,5")).toMatchObject({ "special_tests.0.total_issue_qty": "Total issue harus bilangan bulat" });
        expect(of("2", "abc", "1")).toEqual({ "special_tests.0.defects.0.defect_qty": "Isi dengan angka, misalnya 1.200" });
    });

    test("AC23 a card with 6 photos over two lines is refused with Paling banyak 5 foto per uji; 5 + 5 photos over two tests save (AC22)", () => {
        const visualFive = { total_reject_qty: "1", defects: [line("1", "Tutup bocor", [photo(), photo(), photo(), photo(), photo()])], ...released };
        const card = (first: number, second: number) => special({ total_issue_qty: "2", defects: [line("1", "Bocor", Array.from({ length: first }, () => photo())), line("1", "Retak", Array.from({ length: second }, () => photo()))] });
        expect(specialFormOf({}, { ...visualFive, ...ticked(card(3, 3)) }).errors).toEqual({ "special_tests.0.defects": "Paling banyak 5 foto per uji" });
        const ten = specialFormOf({}, { ...visualFive, ...ticked(card(3, 2)) });
        expect(ten.errors).toEqual({});
        expect(ten.command().photos).toHaveLength(10);
    });

    test("AC24 Hold with a special-test line without a photo shows Foto wajib untuk Hold at that line", () => {
        // Visual 0 and Jumlah cacat 1 of a test with Ac 0: the recommendation is HOLD, so the Hold needs no reason.
        const card = special({ total_issue_qty: "2", defects: [line("1"), line("1", "Retak", [])] });
        expect(specialFormOf({}, { result: "HOLD", ...ticked(card) }).errors).toEqual({ "special_tests.0.defects.1.photos": "Foto wajib untuk Hold" });
        expect(specialFormOf({}, { ...released, ...ticked(card) }).errors).toEqual({});
    });

    test("AC29 the samples 13 + 13 + 13 = 39 of a lot of 30 are refused; 13 + 13 = 26 save", () => {
        // A counted lot of 30: the visual test (AQL 4,0 level II) checks 13, each special test 13.
        const thirty = { accepted_qty: 30, received_qty: 30, hold_qty: 30, sampling_plan: { ...livePlan, lot_qty: 30, lot_min: 26, lot_max: 50, cell_sample_size: 13, sample_size: 13, ac: 1, re: 2 } };
        const two = specialFormOf(thirty, ticked(special({ name: "Uji Bocor" }), special({ name: "Uji Tekan" })));
        expect(two.errors).toEqual({ special_tests: "Jumlah sampel semua uji melebihi sisa lot" });
        expect(specialFormOf(thirty, ticked(special())).errors).toEqual({});
    });

    test("C2 BR21 a first check without a special test still fits its visual sample: 12 undecided with n 13 is refused, 13 saves", () => {
        // Cek ulang, then a destructive test of 13 and a manual Goods Issue of 5 leave 12 of a lot of 30 (CODE review branch r1 C2).
        const lot = (hold_qty: number) => ({ accepted_qty: 30, received_qty: 30, hold_qty, sampling_plan: { ...livePlan, lot_qty: 30, lot_min: 26, lot_max: 50, cell_sample_size: 13, sample_size: 13, ac: 1, re: 2 } });
        expect(specialFormOf(lot(12), { has_special_tests: false, special_tests: [] }).errors).toEqual({ special_tests: "Jumlah sampel semua uji melebihi sisa lot" });
        expect(specialFormOf(lot(13), { has_special_tests: false, special_tests: [] }).errors).toEqual({});
    });

    test("C2 BR21 a later check that reuses the first sample takes no new sample, so 12 undecided with n 13 saves", () => {
        const first = wireDecision("qcd-1", { good_qty: 15, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields });
        const later = specialFormOf({ accepted_qty: 30, received_qty: 30, good_qty: 15, reject_qty: 3, hold_qty: 12, decisions: [first] }, {});
        expect(later.context.stage).toBe("LATER");
        expect(later.errors).toEqual({});
    });

    test("BR8 BR16 a later check that reuses the first sample sends no special test", () => {
        const first = wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields });
        const form = specialFormOf({ good_qty: 597, reject_qty: 3, hold_qty: 400, decisions: [first] }, ticked(special({ total_issue_qty: "" })));
        expect(form.context.special.offered).toBe(false);
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).not.toHaveProperty("special_tests");
    });

    test("BR8 a lot without a plan offers no special test", () => {
        const form = specialFormOf({ sampling_plan: noPlan }, { total_reject_qty: "0", ...ticked(special()) });
        expect(form.context.special.offered).toBe(false);
        expect(form.command().decision_items[0]).not.toHaveProperty("special_tests");
    });
});

describe("special-test: the tick Uji merusak sampel (BR12)", () => {
    test.each([
        ["AC38 a lot that is not counted yet", { counted_at: null, special_test_blockers: ["NOT_COUNTED"] }, "Selesaikan Cek Kuantitas dulu"],
        ["AC39 an older lot whose stock is in the destination warehouse", { stock_place: "DESTINATION", special_test_blockers: ["DESTINATION"] }, "Uji merusak tidak bisa dipakai: stok lot sudah di gudang tujuan"],
        ["AC28 a lot of 10 whose special plan is a full inspection of 10", {
            accepted_qty: 10, received_qty: 10, hold_qty: 10, sampling_plan: { ...livePlan, lot_qty: 10, sample_size: 10, full_inspection: "LOT_NOT_ABOVE_SAMPLE" },
            special_plan: { ...specialPlan, lot_qty: 10, sample_size: 10, full_inspection: "LOT_NOT_ABOVE_SAMPLE" },
        }, "Uji merusak tidak bisa dipakai pada pemeriksaan penuh"],
    ] as const)("%s: the tick is off with its reason, and a ticked draft is refused at the tick", (_case, lotFields, reason) => {
        const form = specialFormOf(lotFields, ticked(special({ destructive: true })));
        expect(destructiveRefusal(form.context, 0)).toBe(reason);
        expect(form.errors).toMatchObject({ "special_tests.0.destructive": reason });
        expect(destructiveRefusal(specialFormOf(lotFields, ticked(special())).context, 0)).toBe(reason);
    });

    test("AC39 a non-destructive test on the lot in the destination warehouse saves", () => {
        expect(specialFormOf({ stock_place: "DESTINATION", special_test_blockers: ["DESTINATION"] }, ticked(special())).errors).toEqual({});
    });

    test("AC39 a DIRECT lot in Gudang QC has no blocker: a destructive test saves", () => {
        const form = specialFormOf({ special_test_blockers: [] }, ticked(special({ destructive: true })));
        expect(destructiveRefusal(form.context, 0)).toBeNull();
        expect(form.errors).toEqual({});
    });
});

describe("special-test: the outcome and the recommendation from the shared rules", () => {
    test("AC19 visual Jumlah cacat 3 and a special test with Jumlah cacat 1: HOLD, and it names the test", () => {
        // Visual 3 ≤ Ac 7 is Terima; the special test 1 > Ac 0 reaches its Re 1.
        const form = specialFormOf({}, { total_reject_qty: "3", defects: [line("3")], ...ticked(special({ total_issue_qty: "1", defects: [line("1")] })) });
        expect(shownRecommendation(form.entered, form.context)).toBe("HOLD");
        expect(specialTestsOnHold(form.entered, form.context)).toEqual([{ position: 1, name: "Uji Bocor", defect_qty: 1, ac: 0 }]);
    });

    test("AC20 visual 3 and a special test with Total Issue 0: Terima, and Release needs no deviation reason", () => {
        const form = specialFormOf({}, { total_reject_qty: "3", defects: [line("3")], result: "RELEASED", ...ticked(special({ total_issue_qty: "0" })) });
        expect(shownRecommendation(form.entered, form.context)).toBe("ACCEPT");
        expect(specialTestsOnHold(form.entered, form.context)).toEqual([]);
        expect(asksDeviationReason(form.entered, form.context)).toBe(false);
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).not.toHaveProperty("deviation_reason");
    });

    test("AC43 visual 0 and a special test with Jumlah cacat 1: the outcome opens, and Release needs a reason against HOLD", () => {
        const issue = ticked(special({ total_issue_qty: "1", defects: [line("1")] }));
        const open = specialFormOf({}, issue);
        expect(open.result).toBeUndefined();
        expect(open.errors).toEqual({ result: "Pilih cek ulang, release, atau hold" });
        // full-inspection AC18: a special test at its Re refuses a new sample too, destructive or not.
        for (const destructive of [false, true]) {
            const atRe = ticked(special({ destructive, total_issue_qty: "1", defects: [line("1")] }));
            expect(specialFormOf({}, { ...atRe, result: "RECHECK", deviation_reason: "Lampu kurang terang" }).errors).toEqual({ result: AT_RE });
        }
        expect(specialFormOf({}, { ...issue, result: "HOLD" }).errors).toEqual({});
        expect(specialFormOf({}, { ...issue, result: "RELEASED" }).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const explained = specialFormOf({}, { ...issue, ...released });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ result: "RELEASED", total_reject_qty: 0, deviation_reason: "Disetujui Kepala QC" });
    });

    test("BR22 AC41 Tolak seluruh lot of the HOLD compares 987 with 1.000 − 13", () => {
        const holdOf = wireDecision("qcd-hold", {
            result: "HOLD", sample_defect_qty: 3, recommendation: "HOLD", ba_number: "BAH-202612-00001", held_qty: 987, sampling_plan: planFields,
            defects: [wireDefect(1, 3, "Tutup bocor"), { ...wireDefect(2, 1, "Bocor"), special_test_position: 1 }],
            special_tests: [{ position: 1, name: "Uji Bocor", destructive: true, sampling_plan: planFields, defect_qty: 1, recommendation: "HOLD", issue: null }],
        });
        const form = specialFormOf({ hold_qty: 987, special_sample_qty: 13, quality_status: "HOLD", decisions: [holdOf] }, { result: "REJECT_LOT", deviation_reason: "Bocor" });
        expect(form.context.stage).toBe("HOLD");
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "REJECT_LOT" });
    });
});

describe("special-test: drafts, start values, and field paths", () => {
    test("the draft keeps the special tests with their photos; a draft from before the change gets no special test", () => {
        const { entered } = specialFormOf({}, ticked(special({ destructive: true, sampling_standard_slug: "kritis", sampling_reason: "Botol", total_issue_qty: "1", defects: [line("1")] })));
        expect(parseDecisionDraft(entered)).toEqual(entered);
        const { has_special_tests: _tick, special_tests: _tests, ...before } = entered;
        expect(parseDecisionDraft(before)).toEqual({ ...before, has_special_tests: false, special_tests: [] });
        expect(parseDecisionDraft({ ...entered, special_tests: [{ ...special(), total_issue_qty: 1 }] })).toBeNull();
    });

    // A check with mixed lines: the visual line 3 and the line 1 of its destructive test "Uji Bocor".
    const mixed = (slug: string, fields: Record<string, unknown>) => wireDecision(slug, {
        sample_defect_qty: 3, sampling_plan: planFields,
        defects: [{ ...wireDefect(1, 3, "Tutup bocor"), special_test_position: null }, { ...wireDefect(2, 1, "Bocor"), special_test_position: 1 }],
        special_tests: [{ position: 1, name: "Uji Bocor", destructive: true, sampling_plan: planFields, defect_qty: 1, recommendation: "HOLD", issue: null }],
        ...fields,
    });
    const visualOnly = (photos: unknown[]) => ({
        total_reject_qty: "3", defects: [{ defect_qty: "3", reason: "Tutup bocor", photos }], has_special_tests: false, special_tests: [],
    });

    test("full-inspection AC37 Cek ulang starts the next check without lines and without a special test", () => {
        expect(startDecisionValues(lotOf({ decisions: [mixed("qcd-1", { result: "RECHECK" })] })))
            .toMatchObject({ total_reject_qty: "", defects: [], has_special_tests: false, special_tests: [] });
    });

    test("BR16 Mulai Cek of a HOLD starts with the visual lines only, without a special test", () => {
        const lot = lotOf({ decisions: [mixed("qcd-1", { result: "HOLD", recommendation: "HOLD", ba_number: "BAH-1", held_qty: 987 })], quality_status: "HOLD" });
        expect(startDecisionValues(lot, true)).toMatchObject({ ...visualOnly([]), recheck: true });
    });

    test("BR16 a correction copies the visual lines and their photos, not the special test", () => {
        expect(startDecisionValues(lotOf({ decisions: [mixed("qcd-1", { result: "RELEASED", reversed: true })] })))
            .toMatchObject(visualOnly([{ slug: "photo-1", original_name: "foto-1.jpg" }]));
    });

    test("a server path reaches the field of its card, also for a file of a card", () => {
        const { mapPath } = specialFormOf({}, {
            total_reject_qty: "1", defects: [line("1", "a", [photo()])], result: "RECHECK",
            ...ticked(special(), special({ name: "Uji Tekan", total_issue_qty: "2", defects: [line("1", "b", [photo(), photo()]), line("1")] })),
        });
        expect(mapPath("decision_items.0.special_tests.1.name")).toBe("special_tests.1.name");
        expect(mapPath("decision_items.0.special_tests.1.destructive")).toBe("special_tests.1.destructive");
        expect(mapPath("decision_items.0.special_tests.1")).toBe("special_tests.1.sampling_standard_slug");
        expect(mapPath("decision_items.0.special_tests.1.sampling_plan_key")).toBe("special_tests.1.sampling_standard_slug");
        expect(mapPath("decision_items.0.special_tests.1.sampling_reason")).toBe("special_tests.1.sampling_reason");
        expect(mapPath("decision_items.0.special_tests.1.defects")).toBe("special_tests.1.total_issue_qty");
        expect(mapPath("decision_items.0.special_tests.1.defects.1.reason")).toBe("special_tests.1.defects.1.reason");
        expect(mapPath("decision_items.0.special_tests.1.defects.0.photos")).toBe("special_tests.1.defects.0.photos");
        expect(mapPath("decision_items.0.special_tests.1.defects.1.defect_qty")).toBe("special_tests.1.defects.1.defect_qty");
        // The card 0 has Total Issue 0, so its lines are not sent.
        expect(mapPath("decision_items.0.special_tests.0.defects.0.reason")).toBeNull();
        expect(mapPath("decision_items.0.special_tests.2.name")).toBeNull();
        expect(mapPath("decision_items.0.special_tests")).toBe("special_tests");
        // The request numbers the files from 0: the visual file, then the files of the card 1.
        expect(mapPath("photos.0")).toBe("defects.0.photos");
        expect(mapPath("photos.1")).toBe("special_tests.1.defects.0.photos");
        expect(mapPath("photos.2")).toBe("special_tests.1.defects.0.photos");
        expect(mapPath("photos.3")).toBe("special_tests.1.defects.1.photos");
        expect(mapPath("photos.4")).toBeNull();
    });

    test("F13 QC_DEFECT_PHOTO_LIMIT at the defects of a card reaches the photo part of that card; the sum error stays at its Total Issue", () => {
        const { entered, context } = specialFormOf({}, {
            total_reject_qty: "1", defects: [line("1", "a")], result: "HOLD",
            ...ticked(special(), special({ name: "Uji Tekan", total_issue_qty: "2", defects: [line("1", "b", [photo()]), line("1", "c", [photo()])] })),
        });
        expect(decisionPathMapper(entered, context, "QC_DEFECT_PHOTO_LIMIT")("decision_items.0.special_tests.1.defects")).toBe("special_tests.1.defects");
        expect(decisionPathMapper(entered, context, "VALIDATION_ERROR")("decision_items.0.special_tests.1.defects")).toBe("special_tests.1.total_issue_qty");
    });
});

// ─── Full inspection (Sortir 100%), docs/modules/qc/full-inspection ─────────────────────────────────────────────────
// The lot of the README: 1.000 pcs, n 80, Ac 7 / Re 8. The HOLD has 9 issues of the sample, so the rest to sort is 991.
const REASON_REQUIRED = "Alasan wajib diisi";
const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
const waitsForSort = { decisions: [{ ...wireHold([]), full_inspection: order }], sampling_plan: planFields, quality_status: "HOLD" };
const heldLot = { decisions: [wireHold([])], quality_status: "HOLD" };

describe("full-inspection: the choice Sortir 100% (BR1–BR4, BR14)", () => {
    const sort = { result: "HOLD", full_inspection: true } as const;

    test("AC1 9 issues with photos send a HOLD with full_inspection and no reason", () => {
        const form = formOf({}, { ...sort, total_reject_qty: "9", defects: [line("9")] });
        expect(form.context.full_sort).toEqual({ offered: true, order: null });
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).toEqual({
            lot_slug: "lot-0012", expected_lot_version: 2, result: "HOLD", full_inspection: true, total_reject_qty: 9, sampling_plan_key: PLAN_KEY,
            defects: [{ defect_qty: 9, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
        });
    });

    test("AC3 a line without a photo is refused at that line, as for a Hold", () => {
        expect(formOf({}, { ...sort, total_reject_qty: "9", defects: [line("5"), line("4", "Penyok", [])] }).errors).toEqual({ "defects.1.photos": "Foto wajib untuk Hold" });
    });

    test("AC4 3 issues without a reason are refused at the reason; with one the request has it", () => {
        const three = { ...sort, total_reject_qty: "3", defects: [line("3")] };
        expect(formOf({}, three).errors).toEqual({ deviation_reason: REASON_REQUIRED });
        const explained = formOf({}, { ...three, deviation_reason: " Banyak lecet " });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ result: "HOLD", full_inspection: true, deviation_reason: "Banyak lecet" });
    });

    test("AC17 a destructive test at its Re needs a reason and shows the warning; another test and a plain Hold do not", () => {
        const at = (destructive: boolean, choice: Partial<DecisionFormValues>) =>
            specialFormOf({}, { ...choice, ...ticked(special({ destructive, total_issue_qty: "1", defects: [line("1")] })) });
        const refused = at(true, sort);
        expect(refused.errors).toEqual({ deviation_reason: REASON_REQUIRED });
        expect(sortMissesDestructiveTest(refused.entered, refused.context)).toBe(true);
        const explained = at(true, { ...sort, deviation_reason: "Visual juga buruk" });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ full_inspection: true, deviation_reason: "Visual juga buruk" });
        for (const other of [at(false, sort), at(true, { result: "HOLD" })]) {
            expect(other.errors).toEqual({});
            expect(sortMissesDestructiveTest(other.entered, other.context)).toBe(false);
        }
    });

    test("BR4 a lot without a plan, a sample equal to the lot, and a check that reuses an earlier sample do not offer the sort", () => {
        const first = wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields });
        const whole = { accepted_qty: 80, received_qty: 80, hold_qty: 80 };
        const lots = [{ sampling_plan: noPlan }, whole, { good_qty: 597, reject_qty: 3, hold_qty: 400, decisions: [first] }];
        for (const lot of lots) {
            const form = formOf(lot, { ...sort, total_reject_qty: "9", deviation_reason: "Lecet", defects: [line("9")] });
            expect(form.context.full_sort.offered).toBe(false);
            // An older draft can hold the choice: it asks again and never turns into a plain Hold.
            expect(form.errors).toEqual({ result: "Pilih cek ulang, release, atau hold" });
        }
        expect(formOf({ ...whole, hold_qty: 81 }).context.full_sort.offered).toBe(true);
    });

    test("the flag counts only with Hold: a Release after a changed choice sends none", () => {
        const form = formOf({}, { result: "RELEASED", full_inspection: true, total_reject_qty: "3", defects: [line("3")] });
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).not.toHaveProperty("full_inspection");
    });
});

describe("full-inspection: the reasons of a new sample (BR15, BR16, N4)", () => {
    test("N4 an empty choice asks no reason and names no limit, below and above Re", () => {
        for (const total of ["3", "9"]) {
            const form = formOf({}, { total_reject_qty: total, defects: [line(total)] });
            expect(asksDeviationReason(form.entered, form.context)).toBe(false);
            expect(form.errors).toEqual({ result: "Pilih cek ulang, release, atau hold" });
        }
    });

    test("AC19 3 issues and Cek ulang without a reason are refused at the reason", () => {
        const form = formOf({}, { total_reject_qty: "3", result: "RECHECK", defects: [line("3")] });
        expect(asksDeviationReason(form.entered, form.context)).toBe(true);
        expect(form.errors).toEqual({ deviation_reason: REASON_REQUIRED });
    });

    test("AC18 Cek ulang is off at Re before QC chooses anything, and open at 7", () => {
        const of = (total: string) => { const form = formOf({}, { total_reject_qty: total, defects: [line(total)] }); return recheckRefusal(form.entered, form.context); };
        expect(of("8")).toBe(AT_RE);
        expect(of("7")).toBeNull();
    });

    test("AC20 a new check of a held lot needs Alasan cek lagi for each result; the request has it", () => {
        const next = { recheck: true, total_reject_qty: "9", defects: [line("9")] };
        const ends = [{ result: "HOLD" }, { result: "RELEASED", deviation_reason: "Disetujui" }, { total_reject_qty: "0", defects: [] }] as const;
        for (const end of ends) {
            const values = { ...next, ...end, defects: [..."defects" in end ? end.defects : next.defects] };
            expect(formOf(heldLot, values).errors).toEqual({ recheck_reason: REASON_REQUIRED });
            const explained = formOf(heldLot, { ...values, recheck_reason: " Diganti supplier " });
            expect(explained.errors).toEqual({});
            expect(explained.command().decision_items[0]).toMatchObject({ recheck_reason: "Diganti supplier", sampling_plan_key: PLAN_KEY });
        }
    });

    test("AC31 a new check that ends in Cek ulang needs both reasons, and sends each in its own field", () => {
        const next: Partial<DecisionFormValues> = { recheck: true, total_reject_qty: "3", defects: [line("3")], result: "RECHECK" };
        expect(formOf(heldLot, next).errors).toEqual({ deviation_reason: REASON_REQUIRED, recheck_reason: REASON_REQUIRED });
        const explained = formOf(heldLot, { ...next, recheck_reason: "Diganti supplier", deviation_reason: "Lampu kurang terang" });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ result: "RECHECK", recheck_reason: "Diganti supplier", deviation_reason: "Lampu kurang terang" });
    });

    test("a check that replaces no HOLD sends no Alasan cek lagi", () => {
        for (const form of [
            formOf({}, { total_reject_qty: "0", recheck_reason: "Lama" }),
            // Another operator corrected the HOLD since: the kept entries are an ordinary first check.
            formOf({ decisions: [{ ...wireHold([]), reversed: true }] }, { recheck: true, total_reject_qty: "0", recheck_reason: "Lama" }),
        ]) {
            expect(form.context.stage).toBe("FIRST");
            expect(form.errors).toEqual({});
            expect(form.command().decision_items[0]).not.toHaveProperty("recheck_reason");
        }
    });
});

describe("full-inspection: the result of the sort (BR6, BR7, BR9, BR10)", () => {
    test("the result starts empty: both numbers are asked, and no choice", () => {
        const form = formOf(waitsForSort);
        expect(form.context.full_sort).toMatchObject({ offered: false, order: { at_check: true } });
        expect(form.entered).toMatchObject({ checked_qty: "", total_reject_qty: "", defects: [], without_result: false });
        expect(form.errors).toEqual({ checked_qty: "Jumlah diperiksa wajib diisi", total_reject_qty: "Total issue wajib diisi" });
    });

    test("AC7 991 checked with 91 issues send a Release with checked_qty: no reason, no plan, photos optional", () => {
        const form = formOf(waitsForSort, { checked_qty: "991", total_reject_qty: "91", defects: [line("91", "Lecet", [])], deviation_reason: "Lama" });
        expect(form.errors).toEqual({});
        expect(checkedGood(form.entered, form.context)).toBe(900);
        expect(asksDeviationReason(form.entered, form.context)).toBe(false);
        expect(form.command().decision_items[0]).toEqual({
            lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", checked_qty: 991, total_reject_qty: 91, defects: [{ defect_qty: 91, reason: "Lecet", photos: [] }],
        });
    });

    test.each([["990", "Jumlah diperiksa harus 991"], ["0", "Jumlah diperiksa harus 991"], ["abc", "Isi dengan angka, misalnya 1.200"], [" ", "Jumlah diperiksa wajib diisi"]])(
        "AC8 the checked quantity %j is refused with %j", (checked_qty, message) => {
            expect(formOf(waitsForSort, { checked_qty, total_reject_qty: "91", defects: [line("91")] }).errors).toEqual({ checked_qty: message });
        });

    test("AC9 0 issues are a valid result; 992 issues are refused", () => {
        const none = formOf(waitsForSort, { checked_qty: "991", total_reject_qty: "0" });
        expect(none.errors).toEqual({});
        expect(none.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 });
        expect(formOf(waitsForSort, { checked_qty: "991", total_reject_qty: "992", defects: [line("992")] }).errors)
            .toEqual({ total_reject_qty: "Total issue melebihi jumlah lot yang belum ditolak" });
    });

    test("AC24 after a destructive test of 13 with 3 visual issues the rest is 984", () => {
        const destructive = {
            ...wireHold([]), full_inspection: order, sample_defect_qty: 3, held_qty: 987, deviation_reason: "Tetap disortir",
            defects: [wireDefect(1, 3, "Tutup bocor"), { ...wireDefect(2, 1, "Bocor"), special_test_position: 1 }],
            special_tests: [{ position: 1, name: "Uji Bocor", destructive: true, sampling_plan: planFields, defect_qty: 1, recommendation: "HOLD", issue: null }],
        };
        const lot = { ...waitsForSort, decisions: [destructive], hold_qty: 987, special_sample_qty: 13 };
        expect(formOf(lot, { checked_qty: "984", total_reject_qty: "0" }).errors).toEqual({});
        expect(formOf(lot, { checked_qty: "987", total_reject_qty: "0" }).errors).toEqual({ checked_qty: "Jumlah diperiksa harus 984" });
    });

    test("the result waits for the count, and AC30 nothing is left to sort", () => {
        const filled = { checked_qty: "991", total_reject_qty: "0" };
        expect(sortResultBlocker(formOf(waitsForSort).context)).toBeNull();
        const uncounted = formOf({ ...waitsForSort, counted_at: null }, filled);
        expect(sortResultBlocker(uncounted.context)).toBe("Selesaikan Cek Kuantitas dulu, lalu isi hasil sortir.");
        expect(uncounted.errors).toEqual({ checked_qty: "Selesaikan Cek Kuantitas dulu, lalu isi hasil sortir." });
        const empty = formOf({ ...waitsForSort, accepted_qty: 9, hold_qty: 9 }, filled);
        expect(sortResultBlocker(empty.context)).toBe("Tidak ada sisa untuk disortir. Kepala QC memutuskan tanpa hasil.");
        expect(empty.errors).toEqual({ checked_qty: "Tidak ada sisa untuk disortir. Kepala QC memutuskan tanpa hasil." });
    });

    test("AC13 no Cek lagi while the result waits, also with entries of an earlier visit", () => {
        const rowOf = (lot: Record<string, unknown>) => { const item = incomingWith([wireLot("lot-0012", lot)]).items![0]!; return { item, lot: item.lots[0]! }; };
        expect(canRecheck(rowOf(heldLot))).toBe(true);
        expect(canRecheck(rowOf(waitsForSort))).toBe(false);
        const kept = formOf(waitsForSort, { recheck: true, recheck_reason: "Diganti supplier", checked_qty: "991", total_reject_qty: "0", defects: [] });
        expect(kept.context).toMatchObject({ stage: "HOLD", replaces_hold: false });
        expect(kept.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 });
    });

    test("BR10 Putuskan tanpa hasil is the Release or the rejection of today: a reason, and no checked_qty", () => {
        const start = startDecisionValues(lotOf(waitsForSort), false, true);
        expect(start).toMatchObject({ without_result: true, total_reject_qty: "0", result: "" });
        expect(formOf(waitsForSort, start).errors).toEqual({ result: "Pilih tindakan untuk lot ini" });
        expect(formOf(waitsForSort, { ...start, result: "RELEASED" }).errors).toEqual({ deviation_reason: REASON_REQUIRED });
        const released = formOf(waitsForSort, { ...start, result: "RELEASED", deviation_reason: "Dipakai segera", checked_qty: "991" });
        expect(released.errors).toEqual({});
        expect(released.command().decision_items[0]).toEqual({
            lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Dipakai segera",
        });
        expect(formOf(waitsForSort, { ...start, result: "REJECT_LOT" }).command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "REJECT_LOT" });
        // The result form has no rejection of the lot.
        expect(formOf(waitsForSort, { result: "REJECT_LOT", checked_qty: "991", total_reject_qty: "0" }).command().decision_items[0]).toMatchObject({ result: "RELEASED", checked_qty: 991 });
    });
});

describe("full-inspection: the move, the draft, and the field paths", () => {
    test("AC29 the move needs an own sample smaller than the rest of the lot", () => {
        const offered = (lot: Record<string, unknown>) => formOf({ quality_status: "HOLD", ...lot }).context.full_sort.offered;
        expect(offered(heldLot)).toBe(true);
        expect(offered(waitsForSort)).toBe(false);
        expect(offered({ decisions: [{ ...wireHold([]), held_qty: 80 }], accepted_qty: 80, hold_qty: 80 })).toBe(false);
        const first = wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields });
        const rest = { ...wireHold([]), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], sampling_plan: undefined, held_qty: 400 };
        expect(offered({ good_qty: 600, hold_qty: 400, decisions: [first, rest] })).toBe(false);
        expect(offered({ decisions: [{ ...wireHold([]), sampling_plan: undefined }], sampling_plan: noPlan })).toBe(false);
    });

    test("BR14 the move needs a reason only when a destructive test of the HOLD is at its Re", () => {
        const tested = (destructive: boolean, defect_qty: number) => formOf({ quality_status: "HOLD", decisions: [{
            ...wireHold([]), special_tests: [{ position: 1, name: "Uji Bocor", destructive, sampling_plan: { ...planFields, sample_size: 13, ac: 0, re: 1 }, defect_qty, recommendation: "HOLD", issue: null }],
        }] }).context.hold!;
        expect(sortMoveNeedsReason(tested(true, 1))).toBe(true);
        expect(sortMoveNeedsReason(tested(true, 0))).toBe(false);
        expect(sortMoveNeedsReason(tested(false, 1))).toBe(false);
    });

    test("a draft from before this change opens with empty new fields; a new draft keeps them", () => {
        const { entered } = formOf({}, { total_reject_qty: "3", defects: [line("3")], result: "HOLD", full_inspection: true, deviation_reason: "Lecet" });
        expect(parseDecisionDraft(entered)).toEqual(entered);
        const { full_inspection: _sort, checked_qty: _checked, recheck_reason: _reason, without_result: _without, ...before } = entered;
        expect(parseDecisionDraft(before)).toEqual({ ...before, full_inspection: false, checked_qty: "", recheck_reason: "", without_result: false });
    });

    test("a server path reaches the field that the form shows, else the form message", () => {
        const check = formOf({}, { total_reject_qty: "9", defects: [line("9")], result: "HOLD", full_inspection: true }).mapPath;
        expect(check("decision_items.0.full_inspection")).toBe("result");
        expect(check("decision_items.0.recheck_reason")).toBeNull();
        expect(check("decision_items.0.checked_qty")).toBeNull();
        expect(formOf(heldLot, { recheck: true }).mapPath("decision_items.0.recheck_reason")).toBe("recheck_reason");
        const sorted = formOf(waitsForSort).mapPath;
        expect(sorted("decision_items.0.checked_qty")).toBe("checked_qty");
        // The result form has no "Kelanjutan lot" and no reason.
        expect(sorted("decision_items.0.result")).toBeNull();
        expect(sorted("decision_items.0.deviation_reason")).toBeNull();
    });
});

describe("C5 the size of the payload part (CODE review branch r1 C5, BR4, API4)", () => {
    // The API counts the UTF-8 bytes of the JSON text of the part payload, with the idempotency key (incoming-multipart.shared.ts).
    const bytesOf = (body: object) => new TextEncoder().encode(JSON.stringify(body)).length;
    /** The visual check of L1 whose notes take the JSON text to exactly `bytes`: "€" has 3 bytes in UTF-8, "a" has 1. */
    function commandOf(bytes: number) {
        const base = formOf({}, { total_reject_qty: "0", notes: "" }).command();
        const sent = (notes: string): CheckCommand => ({ ...base, decision_items: [{ ...base.decision_items[0], notes }] });
        const missing = bytes - bytesOf({ expected_version: base.expected_version, decision_items: sent("").decision_items, idempotency_key: crypto.randomUUID() });
        const command = sent("€".repeat(Math.floor(missing / 3)) + "a".repeat(missing % 3));
        expect(bytesOf({ expected_version: command.expected_version, decision_items: command.decision_items, idempotency_key: crypto.randomUUID() })).toBe(bytes);
        return command;
    }

    test("multibyte text at the limit of 256 KiB sends; one byte above it is refused before the send", () => {
        expect(QC_DECISION_MAX_PAYLOAD_BYTES).toBe(262_144);
        expect(decisionPayloadTooLarge(commandOf(QC_DECISION_MAX_PAYLOAD_BYTES))).toBe(false);
        expect(decisionPayloadTooLarge(commandOf(QC_DECISION_MAX_PAYLOAD_BYTES + 1))).toBe(true);
    });

    test("the message names the limit and tells what to do (DS-W03)", () => {
        expect(DECISION_PAYLOAD_TOO_LARGE).toBe("Isian terlalu panjang untuk satu simpan (maksimal 256 KiB). Pendekkan keterangan atau alasan, lalu simpan lagi.");
    });
});
