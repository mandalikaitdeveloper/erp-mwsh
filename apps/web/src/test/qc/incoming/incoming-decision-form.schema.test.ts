import { describe, expect, test } from "vitest";
import { decisionFormSchema, parseDecisionDraft } from "@/features/qc/incoming/incoming-decision-form.schema";
import {
    asksDeviationReason, checkedGood, decisionContext, decisionPathMapper, defectSum, entryResult, shownRecommendation, startDecisionValues, toDecisionCommand,
    type DecisionFormValues, type DefectLine, type DefectPhoto,
} from "@/features/qc/incoming/incoming-decision-forms";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { livePlan, lotOf, noPlan, planFields, PLAN_KEY, wireBaFile, wireDecision, wireDefect, wireHold } from "./decision.fixtures";

const photo = (name = "foto.jpg") => selectQCFile(new File(["x"], name, { type: "image/jpeg" }));
const line = (defect_qty: string, reason = "Tutup bocor", photos: DefectPhoto[] = [photo()]): DefectLine => ({ defect_qty, reason, photos });

/** A lot with the entries of one case: what the form shows, its errors, and the request. */
function formOf(fields: Parameters<typeof lotOf>[0] = {}, values: Partial<DecisionFormValues> = {}, uom = "Pcs") {
    const lot = lotOf(fields);
    const context = decisionContext(lot, uom, lot.sampling_plan);
    const entered = { ...startDecisionValues(lot), ...values };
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
        const errorsOf = (...defects: DefectLine[]) => formOf({}, { total_reject_qty: "1", result: "RECHECK", defects }).errors;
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

    test("Release at or above Re needs a typed reason; Hold and Cek ulang do not (final-decision BR12)", () => {
        const eight = { total_reject_qty: "8", defects: [line("8")] };
        expect(formOf({}, { ...eight, result: "RELEASED" }).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const explained = formOf({}, { ...eight, result: "RELEASED", deviation_reason: " Disetujui Kepala QC " });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ result: "RELEASED", deviation_reason: "Disetujui Kepala QC" });
        expect(formOf({}, { ...eight, result: "RECHECK" }).errors).toEqual({});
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
        const one: Partial<DecisionFormValues> = { total_reject_qty: "1", result: "RECHECK", defects: [line("1")] };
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
            expect(formOf({}, { total_reject_qty: "5", result, defects: [line("3"), line("2", "Cetakan miring", [])] }).errors).toEqual({});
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
            expect(formOf({}, { total_reject_qty: "5", result, deviation_reason: "Tunggu supplier", defects: six }).errors).toEqual({ defects: "Paling banyak 5 foto per keputusan" });
        }
    });

    test("AC71: an older draft with 6 photos is read back, and the form refuses it until a photo goes", () => {
        const draft = { ...startDecisionValues(lotOf()), total_reject_qty: "6", result: "RELEASED" as const, defects: [1, 2, 3, 4, 5, 6].map((number) => line("1", `Issue ${number}`)) };
        expect(parseDecisionDraft(draft)?.defects).toHaveLength(6);
        expect(formOf({}, draft).errors).toEqual({ defects: "Paling banyak 5 foto per keputusan" });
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
    });

    test("BR32 a Cek ulang gives its lines without its photos; the follow-up of a HOLD starts at 0, and its new check with the lines of the HOLD", () => {
        const recheck = wireDecision("qcd-1", { result: "RECHECK", sample_defect_qty: 3, defects: [wireDefect(1, 3, "Bocor")] });
        expect(startDecisionValues(lotOf({ decisions: [recheck] }))).toMatchObject({ total_reject_qty: "3", result: "", defects: [{ defect_qty: "3", reason: "Bocor", photos: [] }] });
        expect(startDecisionValues(lotOf({ decisions: [recheck, wireHold([])] }))).toMatchObject({ total_reject_qty: "0", defects: [], recheck: false });
        const again = lotOf({ decisions: [recheck, wireHold([])] });
        expect(startDecisionValues(again, true)).toMatchObject({ total_reject_qty: "9", defects: [{ defect_qty: "9", reason: "Tutup bocor", photos: [] }], recheck: true });
        // BR34: the new check stands alone, so its Release needs no reason below Re.
        expect(decisionContext(again, "Pcs", again.sampling_plan, true)).toMatchObject({ stage: "FIRST", hold: undefined, lot: { decisions: [] }, check_number: 3 });
        expect(startDecisionValues(lotOf({ decisions: [{ ...recheck, reversed: true }] }))).toMatchObject({ total_reject_qty: "", defects: [] });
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
