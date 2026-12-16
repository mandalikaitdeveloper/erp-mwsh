import { describe, expect, test } from "vitest";
import { decisionFormSchema } from "@/features/qc/incoming/incoming-decision-form.schema";
import {
    decisionContext, decisionPathMapper, entryResult, showsSorting, shownQuantities, startDecisionValues, toDecisionCommand,
    type DecisionFormValues, type DefectLine,
} from "@/features/qc/incoming/incoming-decision-forms";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { livePlan, lotOf, noPlan, planFields, PLAN_KEY, wireBaFile, wireDecision, wireDefect, wireHold } from "./decision.fixtures";

const photo = (name = "foto.jpg") => selectQCFile(new File(["x"], name, { type: "image/jpeg" }));
const line = (defect_qty: string, reason = "Tutup bocor", photos = [photo()]): DefectLine => ({ defect_qty, reason, photos });

/** A lot with the entries of one case: what the form shows, its errors, and the request. */
function formOf(fields: Parameters<typeof lotOf>[0] = {}, values: Partial<DecisionFormValues> = {}, uom = "Pcs") {
    const lot = lotOf(fields);
    const context = decisionContext(lot, uom, lot.sampling_plan);
    const entered = { ...startDecisionValues(lot), ...values };
    const errors = Object.fromEntries((decisionFormSchema(context, entered.standard !== "").safeParse(entered).error?.issues ?? [])
        .map((issue) => [issue.path.join("."), issue.message]));
    const command = () => toDecisionCommand(entered, context,
        { lot_slug: lot.slug, lot_code: lot.lot_code, expected_lot_version: lot.version, expected_version: 3 }, { sampling_plan_key: PLAN_KEY });
    return { context, entered, errors, command, shown: shownQuantities(entered, context), result: entryResult(entered, context), mapPath: decisionPathMapper(entered, context) };
}

describe("first decision of a lot with a plan", () => {
    test("AC42 no baris cacat and no tick, or a sum of 81, is an error of the section", () => {
        expect(formOf().errors).toMatchObject({ no_defects: "Isi cacat sampel atau pilih tidak ada cacat" });
        expect(formOf({}, { defects: [line("81")] }).errors).toMatchObject({ no_defects: "Jumlah cacat melebihi 80 unit yang diperiksa" });
    });

    test("a number that is too large for the rules shows at its field, and nothing calculates with it", () => {
        const huge = "1".padEnd(22, "0");
        expect(formOf({}, { defects: [line(huge)] }).errors).toMatchObject({ "defects.0.defect_qty": "Angka terlalu besar" });
        expect(formOf({}, { no_defects: true, good_qty: huge, good_touched: true }).errors).toMatchObject({ good_qty: "Angka terlalu besar" });
    });

    test("AC43 AC52 7 of 80 stays a decision, 8 of 80 can only be a HOLD", () => {
        expect(formOf({}, { defects: [line("4"), line("3")] }).result).toBe("DECIDED");
        expect(formOf({}, { defects: [line("6", "Bocor"), line("1", "Bocor dan miring")] }).result).toBe("DECIDED");
        expect(formOf({}, { defects: [line("4"), line("4")] }).result).toBe("HOLD");
    });

    test("AC44 2 and 1 fill REJECT 3 and GOOD 997, and need no other reason", () => {
        const tutup = photo("tutup.jpg");
        const cetakan = photo("cetakan.jpg");
        const form = formOf({}, { defects: [line("2", " Tutup bocor ", [tutup]), line("1", "Cetakan miring", [cetakan])] });

        expect(form.shown).toEqual({ good_qty: "997", reject_qty: "3" });
        expect(form.errors).toEqual({});
        expect(form.command()).toEqual({
            lot_code: "LOT-0012", expected_version: 3, photos: [tutup, cetakan],
            decision_items: [{
                lot_slug: "lot-0012", expected_lot_version: 2, result: "DECIDED", good_qty: 997, reject_qty: 3, sampling_plan_key: PLAN_KEY,
                defects: [
                    { source: "SAMPLE", defect_qty: 2, reason: "Tutup bocor", photos: [{ file_position: 1 }] },
                    { source: "SAMPLE", defect_qty: 1, reason: "Cetakan miring", photos: [{ file_position: 2 }] },
                ],
            }],
        });
    });

    test("AC45 9 of 80 sends a HOLD without quantities, samples, or a reason", () => {
        const form = formOf({}, {
            defects: [line("9")], good_qty: "10", good_touched: true, deviation_reason: "Tidak perlu",
            samples: [{ purpose: "SAMPLING", recipient_name: "Rina", qty: "5", purpose_detail: "Uji" }],
        });
        expect(form.errors).toEqual({});
        const [item] = form.command().decision_items;
        expect(item).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "HOLD", sampling_plan_key: PLAN_KEY, defects: [expect.objectContaining({ defect_qty: 9 })] });
    });

    test("AC46 GOOD 1.000 with 3 cacat sampel needs the typed reason, and the reason is sent only then", () => {
        const against = { defects: [line("3")], good_qty: "1.000", good_touched: true, reject_qty: "0", reject_touched: true };
        expect(formOf({}, against).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const explained = formOf({}, { ...against, deviation_reason: " Cacat ringan " });
        expect(explained.errors).toEqual({});
        expect(explained.command().decision_items[0]).toMatchObject({ good_qty: 1000, reject_qty: 0, deviation_reason: "Cacat ringan" });
        expect(formOf({}, { defects: [line("3")], deviation_reason: "Lama" }).command().decision_items[0]).not.toHaveProperty("deviation_reason");
    });

    test("AC50 the tick fills GOOD 1.000 and REJECT 0; the tick with a line is refused", () => {
        const ticked = formOf({}, { no_defects: true });
        expect(ticked.shown).toEqual({ good_qty: "1.000", reject_qty: "0" });
        expect(ticked.command().decision_items[0]).toMatchObject({ no_defects: true, good_qty: 1000, reject_qty: 0 });
        expect(formOf({}, { no_defects: true, defects: [line("1")] }).errors).toMatchObject({ no_defects: "Pilih tidak ada cacat atau isi baris cacat" });
    });

    test("AC51 a line with 0, without a reason, or without a photo has an error at that field", () => {
        expect(Object.keys(formOf({}, { defects: [line("0")] }).errors)).toContain("defects.0.defect_qty");
        expect(Object.keys(formOf({}, { defects: [line("1"), line("1", " ")] }).errors)).toContain("defects.1.reason");
        expect(formOf({}, { defects: [line("1", "Bocor", [])] }).errors).toEqual({ "defects.0.photos": "Minimal 1 foto" });
        expect(formOf({}, { defects: [line("1,5")] }).errors).toMatchObject({ "defects.0.defect_qty": "Jumlah cacat harus bilangan bulat" });
    });

    test.each(["", "1.2", "abc", "-3"])("DS-O04 the number %j is refused with the example", (text) => {
        expect(formOf({}, { defects: [line(text)] }).errors).toMatchObject({ "defects.0.defect_qty": "Isi dengan angka, misalnya 1.200" });
    });

    test("GOOD follows a typed REJECT until GOOD is typed, and both together stay within the undecided quantity", () => {
        const typed = { defects: [line("5")], reject_qty: "4", reject_touched: true };
        expect(formOf({}, typed).shown).toEqual({ good_qty: "996", reject_qty: "4" });
        expect(formOf({}, { ...typed, good_qty: "600", good_touched: true }).shown).toEqual({ good_qty: "600", reject_qty: "4" });
        expect(formOf({}, { ...typed, good_qty: "999", good_touched: true }).errors).toMatchObject({ good_qty: "GOOD dan REJECT paling banyak 1.000 Pcs" });
    });

    test("BR47 a REJECT above the baris cacat is an error, also for a first decision", () => {
        expect(formOf({}, { defects: [line("3")], reject_qty: "4", reject_touched: true }).errors)
            .toEqual({ reject_qty: "Jumlah REJECT melebihi cacat yang dicatat. Tambah cacat sortir" });
    });

    test("BR13 a chosen version needs its reason", () => {
        expect(formOf({}, { no_defects: true, standard: "kritis" }).errors).toEqual({ standard_reason: "Alasan wajib diisi" });
    });
});

describe("a lot without a plan", () => {
    const kg = { sampling_plan: noPlan, accepted_qty: 100, hold_qty: 100 };
    test("AC48 5 \"Basah\" fills REJECT 5 and GOOD 95, without a recommendation", () => {
        const form = formOf(kg, { defects: [line("5", "Basah")] }, "KG");
        expect(form.shown).toEqual({ good_qty: "95", reject_qty: "5" });
        expect(form.errors).toEqual({});
        expect(formOf(kg, { defects: [line("0,75", "Basah")] }, "KG").shown).toEqual({ good_qty: "99,25", reject_qty: "0,75" });
    });

    test("AC59 a HOLD needs a typed reason", () => {
        expect(formOf(kg, { result: "HOLD", no_defects: true }, "KG").errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const held = formOf(kg, { result: "HOLD", no_defects: true, deviation_reason: "Bau berbeda" }, "KG");
        expect(held.errors).toEqual({});
        expect(held.command().decision_items[0]).toMatchObject({ result: "HOLD", deviation_reason: "Bau berbeda" });
    });
});

describe("a later decision", () => {
    const first = wireDecision("qcd-1", { good_qty: 597, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Bocor")], sampling_plan: planFields });
    const rest = { good_qty: 597, reject_qty: 3, hold_qty: 400, decisions: [first], sampling_plan: planFields };
    test("AC49 starts with GOOD 400 and REJECT 0, sends no cacat sampel and no plan, and needs no reason", () => {
        const form = formOf(rest);
        expect(form.context.stage).toBe("LATER");
        expect(form.shown).toEqual({ good_qty: "400", reject_qty: "0" });
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "DECIDED", good_qty: 400, reject_qty: 0 });
    });

    test("a HOLD of the rest always needs the typed reason", () => {
        expect(formOf(rest, { result: "HOLD" }).errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
    });
});

describe("a lot on HOLD", () => {
    const held = { decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, quality_status: "HOLD" };
    test("an action is required", () => {
        expect(formOf(held).context.stage).toBe("HOLD");
        expect(formOf(held).errors).toEqual({ action: "Pilih tindakan untuk lot ini" });
    });

    test("AC45 Tolak seluruh lot fills GOOD 0 and REJECT 1.000 without cacat sortir", () => {
        const form = formOf(held, { action: "REJECT_ALL" });
        expect(form.shown).toEqual({ good_qty: "0", reject_qty: "1.000" });
        expect(showsSorting(form.entered, form.context)).toBe(false);
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0]).toEqual({ lot_slug: "lot-0012", expected_lot_version: 2, result: "DECIDED", good_qty: 0, reject_qty: 1000 });
    });

    test("AC46 AC53 Sortir lot starts empty; the cacat sortir 51 fill REJECT 60 and GOOD 940, and GOOD needs the reason", () => {
        expect(formOf(held, { action: "SORT" }).shown).toEqual({ good_qty: "", reject_qty: "" });
        expect(formOf(held, { action: "SORT" }).errors).toMatchObject({ good_qty: "Jumlah GOOD wajib diisi", reject_qty: "Jumlah REJECT wajib diisi" });
        const sorted = formOf(held, { action: "SORT", sorting: [line("51")] });
        expect(sorted.shown).toEqual({ good_qty: "940", reject_qty: "60" });
        expect(sorted.errors).toEqual({ deviation_reason: "Alasan wajib diisi" });
        const saved = formOf(held, { action: "SORT", sorting: [line("51")], deviation_reason: "Sudah disortir" });
        expect(saved.errors).toEqual({});
        expect(saved.command().decision_items[0]).toMatchObject({ good_qty: 940, reject_qty: 60, defects: [{ source: "SORTING", defect_qty: 51 }] });
    });

    test("AC53 REJECT 60 without the cacat sortir is refused", () => {
        expect(formOf(held, { action: "SORT", good_qty: "940", good_touched: true, reject_qty: "60", reject_touched: true, deviation_reason: "Sudah disortir" }).errors)
            .toEqual({ reject_qty: "Jumlah REJECT melebihi cacat yang dicatat. Tambah cacat sortir" });
    });

    test("AC56 REJECT 9 with GOOD 0 needs no cacat sortir and no reason", () => {
        expect(formOf(held, { action: "SORT", good_qty: "0", good_touched: true, reject_qty: "9", reject_touched: true }).errors).toEqual({});
    });

    test("AC66 Tolak sisa lot opens the cacat sortir and needs them", () => {
        const first = wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields });
        const hold = { ...wireHold([wireBaFile()]), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400 };
        const rest = { good_qty: 600, hold_qty: 400, decisions: [first, hold], sampling_plan: planFields };
        const empty = formOf(rest, { action: "REJECT_ALL" });
        expect(empty.shown).toEqual({ good_qty: "0", reject_qty: "400" });
        expect(showsSorting(empty.entered, empty.context)).toBe(true);
        expect(Object.keys(empty.errors)).toEqual(["reject_qty"]);
        expect(formOf(rest, { action: "REJECT_ALL", sorting: [line("400")] }).errors).not.toHaveProperty("reject_qty");
    });
});

describe("samples", () => {
    const sample = (qty: string) => ({ purpose: "PRODEV" as const, recipient_name: " Rina ", qty, purpose_detail: " Uji aroma " });
    const decided = { defects: [line("2"), line("1")] };
    test("AC63 samples of 5 and 10 are sent; 998 names the most that is left", () => {
        const form = formOf({}, { ...decided, samples: [{ ...sample("5"), purpose: "SAMPLING" }, sample("10")] });
        expect(form.errors).toEqual({});
        expect(form.command().decision_items[0].samples).toEqual([
            { purpose: "SAMPLING", recipient_name: "Rina", qty: 5, purpose_detail: "Uji aroma" },
            { purpose: "PRODEV", recipient_name: "Rina", qty: 10, purpose_detail: "Uji aroma" },
        ]);
        expect(formOf({}, { ...decided, samples: [sample("998")] }).errors).toEqual({ "samples.0.qty": "Paling banyak 997 Pcs" });
        expect(formOf({}, { ...decided, samples: [sample("5"), sample("993")] }).errors).toEqual({ "samples.1.qty": "Paling banyak 992 Pcs" });
    });
});

describe("start values and field paths", () => {
    test("AB11 a corrected first decision gives its lines and earlier photos; the quantities and reasons start empty", () => {
        const corrected = wireDecision("qcd-1", {
            reversed: true, good_qty: 997, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", deviation_reason: "Lama", defects: [wireDefect(1, 3, "Bocor")],
        });
        const form = formOf({ decisions: [corrected] });
        expect(form.entered).toMatchObject({ defects: [{ defect_qty: "3", reason: "Bocor", photos: [{ slug: "photo-1", original_name: "foto-1.jpg" }] }], good_qty: "", deviation_reason: "" });
        expect(form.command()).toMatchObject({ photos: [], decision_items: [{ defects: [{ photos: [{ photo_slug: "photo-1" }] }] }] });
    });

    test("a server path reaches the line that the user sees, also for a file of the request", () => {
        const { mapPath } = formOf({}, { defects: [line("1", "a", [photo(), photo()])], sorting: [line("1"), line("2")] });
        expect(mapPath("decision_items.0.defects.0.defect_qty")).toBe("defects.0.defect_qty");
        expect(mapPath("decision_items.0.defects.2.reason")).toBe("sorting.1.reason");
        expect(mapPath("decision_items.0.defects.1.photos.0")).toBe("sorting.0.photos");
        expect(mapPath("photos.1")).toBe("defects.0.photos");
        expect(mapPath("photos.3")).toBe("sorting.1.photos");
        expect(mapPath("photos.4")).toBeNull();
        expect(mapPath("decision_items.0.result")).toBe("result");
        expect(mapPath("decision_items.0.defects")).toBe("no_defects");
        expect(mapPath("decision_items.0.sampling_standard_slug")).toBe("standard_reason");
        expect(mapPath("decision_items.0.sampling_plan_key")).toBeNull();
    });

    test("another photo makes another payload for the key layer", () => {
        const shared = line("1", "Bocor", []);
        const commandOf = (entry: DefectLine["photos"][number]) => JSON.stringify(formOf({ sampling_plan: livePlan }, { defects: [{ ...shared, photos: [entry] }] }).command());
        const same = photo();
        expect(commandOf(same)).toBe(commandOf(same));
        expect(commandOf(photo())).not.toBe(commandOf(photo()));
    });
});
