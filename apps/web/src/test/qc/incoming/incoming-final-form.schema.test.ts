import { describe, expect, test } from "vitest";
import {
    blankFinalValues, blankSampleLine, finalFormSchema, finalPathMapper, finalSummary, parseFinalDraft, toFinalContent, type FinalFormValues,
} from "@/features/qc/incoming/incoming-final-form.schema";
import { finalLots } from "@/features/qc/incoming/incoming-decision-forms";
import { incomingWith, planFields, wireDecision, wireDefect, wireLot } from "./decision.fixtures";

/** The example of the requirement: 1.000 received, 5 short at the count, 10 issue at the quality check. */
const released = wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 10, recommendation: "HOLD", deviation_reason: "Disetujui", sampling_plan: planFields, defects: [wireDefect(1, 10, "Bocor")] });
const rowOf = (fields = {}, uom = "Pcs") =>
    finalLots(incomingWith([wireLot("lot-0012", { accepted_qty: 995, hold_qty: 995, decisions: [released], sampling_plan: planFields, ...fields })], { uom }))[0]!;

const withSamples = (qc: string, prodev: string, more: FinalFormValues["samples"] = []): FinalFormValues => {
    const [first] = blankFinalValues().samples;
    return { notes: "", destination: "wh-rm", samples: [{ ...first!, qty: qc, purpose_detail: qc && " Uji segel " }, { ...blankSampleLine(), recipient_name: prodev && "Prodev", qty: prodev, purpose_detail: prodev && "Uji aroma" }, ...more] };
};
const errorsOf = (values: FinalFormValues, canSample = true, row = rowOf()) =>
    Object.fromEntries((finalFormSchema(row, canSample).safeParse(values).error?.issues ?? []).map((issue) => [issue.path.join("."), issue.message]));

describe("Keputusan Akhir (final-decision BR15 to BR18)", () => {
    test("Card 1 has Good and both rejects before a sample is typed", () => {
        expect(finalSummary(blankFinalValues(), rowOf(), true)).toMatchObject({ good_qty: 985, reject_quantity_qty: 5, reject_quality_qty: 10, total_good_qty: 985, total_reject_qty: 15 });
        expect(errorsOf(blankFinalValues("wh-rm"))).toEqual({});
        expect(toFinalContent(blankFinalValues(), true)).toEqual({});
    });

    test("samples of 10 and 5 leave Total Good and join Total Issue; together they are the received quantity", () => {
        const values = withSamples("10", "5");
        const summary = finalSummary(values, rowOf(), true);
        expect(summary).toMatchObject({ good_qty: 985, total_good_qty: 970, total_reject_qty: 30 });
        expect(summary.total_good_qty + summary.total_reject_qty).toBe(1000);
        expect(errorsOf(values)).toEqual({});
        expect(toFinalContent({ ...values, notes: " Simpan sejuk " }, true)).toEqual({
            notes: "Simpan sejuk",
            samples: [
                { purpose: "SAMPLING", recipient_name: "QC", qty: 10, purpose_detail: "Uji segel" },
                { purpose: "OTHER", recipient_name: "Prodev", qty: 5, purpose_detail: "Uji aroma" },
            ],
        });
    });

    test("an added line needs its peminta, jumlah, and keterangan; an untouched one is no sample", () => {
        expect(errorsOf(withSamples("", "", [blankSampleLine()]))).toEqual({});
        const started = withSamples("", "", [{ ...blankSampleLine(), recipient_name: "Marketing" }]);
        expect(Object.keys(errorsOf(started)).sort()).toEqual(["samples.2.purpose_detail", "samples.2.qty"]);
        expect(Object.keys(errorsOf(withSamples("", "", [{ ...blankSampleLine(), qty: "2" }]))).sort()).toEqual(["samples.2.purpose_detail", "samples.2.recipient_name"]);
        expect(toFinalContent(withSamples("", "", [{ purpose: "OTHER", recipient_name: " Marketing ", qty: "2", purpose_detail: "Foto" }]), true).samples)
            .toEqual([{ purpose: "OTHER", recipient_name: "Marketing", qty: 2, purpose_detail: "Foto" }]);
    });

    test("the first sample that does not fit names what is left of Good", () => {
        expect(errorsOf(withSamples("986", ""))).toEqual({ "samples.0.qty": "Paling banyak 985 Pcs" });
        expect(errorsOf(withSamples("10", "976"))).toEqual({ "samples.1.qty": "Paling banyak 975 Pcs" });
        expect(errorsOf(withSamples("985", ""))).toEqual({});
    });

    test.each([["abc", "Isi dengan angka, misalnya 1.200"], ["1".padEnd(22, "0"), "Angka terlalu besar"], ["0", expect.any(String)]])("the quantity %j is an error at its field", (qty, message) => {
        expect(errorsOf(withSamples(qty, ""))).toEqual({ "samples.0.qty": message });
    });

    test("without the right to post a Goods Issue no sample counts and none is sent", () => {
        const values = withSamples("10", "5");
        expect(finalSummary(values, rowOf(), false)).toMatchObject({ total_good_qty: 985, total_reject_qty: 15 });
        expect(toFinalContent(values, false)).toEqual({});
        expect(errorsOf(values, false)).toEqual({});
    });

    test("a Release whose sorted rejects take the rest has Good 0, so no sample fits", () => {
        const reject = wireDecision("qcd-2", { result: "RELEASED", sample_decision_slug: "qcd-1", defects: [wireDefect(1, 985, "Retak", "SORTING")] });
        const row = rowOf({ decisions: [released, reject] });
        expect(finalSummary(blankFinalValues(), row, true)).toMatchObject({ good_qty: 0, reject_quality_qty: 995, total_reject_qty: 1000 });
        expect(errorsOf(withSamples("1", ""), true, row)).toEqual({ "samples.0.qty": "Paling banyak 0 Pcs" });
    });

    test("AC35 goods that move need a warehouse, and the save names it only then (final-decision BR26)", () => {
        expect(errorsOf(blankFinalValues())).toEqual({ destination: "Gudang tujuan wajib dipilih" });
        expect(errorsOf({ ...withSamples("985", ""), destination: "" })).toEqual({});
        expect(errorsOf(blankFinalValues(), true, rowOf({ stock_place: "DESTINATION" }))).toEqual({});
        expect(toFinalContent(blankFinalValues("wh-b"), true, true)).toEqual({ destination_warehouse_slug: "wh-b" });
        expect(toFinalContent(blankFinalValues("wh-b"), true, false)).toEqual({});
        expect(finalPathMapper(blankFinalValues("wh-b"), true)("destination_warehouse_slug")).toBe("destination");
    });

    test("a server path reaches the line that the user sees, also when an earlier line is empty", () => {
        const mapPath = finalPathMapper(withSamples("", "5"), true);
        expect(mapPath("samples.0.qty")).toBe("samples.1.qty");
        expect(mapPath("samples.0.purpose_detail")).toBe("samples.1.purpose_detail");
        expect(mapPath("samples")).toBe("samples.1.qty");
        expect(mapPath("samples.1.qty")).toBeNull();
        expect(mapPath("expected_version")).toBeNull();
        expect(mapPath("notes")).toBe("notes");
    });

    test("stored entries come back; another shape is refused (final-decision BR21)", () => {
        const values = withSamples("10", "5");
        expect(parseFinalDraft(values)).toEqual(values);
        expect(parseFinalDraft({ ...values, samples: [] })).toBeNull();
        expect(parseFinalDraft(null)).toBeNull();
    });

    test("BR16 only the QC line stands ready", () => {
        expect(blankFinalValues().samples).toEqual([{ purpose: "SAMPLING", recipient_name: "QC", qty: "", purpose_detail: "" }]);
    });

    test("older entries lose an untouched Prodev line; a typed one becomes a line for Lainnya", () => {
        const old = (qty: string, purpose_detail: string) => ({ ...blankFinalValues("wh-rm"), samples: [...blankFinalValues().samples, { purpose: "PRODEV", recipient_name: "Prodev", qty, purpose_detail }] });
        expect(parseFinalDraft(old("", ""))).toEqual(blankFinalValues("wh-rm"));
        expect(parseFinalDraft(old("5", "Uji aroma"))?.samples[1]).toEqual({ purpose: "OTHER", recipient_name: "Prodev", qty: "5", purpose_detail: "Uji aroma" });
    });
});

// special-test BR13, BR17: lot L1 of 1.000 Pcs. The special test "Uji Bocor" of 13 pcs has its own baris issue.
describe("Keputusan Akhir after special tests (special-test BR13, BR17)", () => {
    const ujiKhusus = { ...planFields, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0" },
        level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, was_default: true, chosen_reason: null };
    const special = (destructive: boolean, defect_qty: number) => ({
        position: 1, name: "Uji Bocor", destructive, sampling_plan: ujiKhusus, defect_qty, recommendation: "HOLD",
        issue: destructive ? { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" } : null,
    });
    const releasedWith = (destructive: boolean, specialIssue: number) => wireDecision("qcd-1", {
        result: "RELEASED", sample_defect_qty: 3, recommendation: "HOLD", deviation_reason: "Disetujui", sampling_plan: planFields,
        defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, specialIssue, "Bocor di segel"), special_test_position: 1 }], special_tests: [special(destructive, specialIssue)],
    });

    test("AC30 visual 3 and a special test that is not destructive with 2: Issue Kualitas 5", () => {
        const row = rowOf({ accepted_qty: 1000, hold_qty: 1000, decisions: [releasedWith(false, 2)] });
        expect(finalSummary(blankFinalValues(), row, true)).toEqual({
            good_qty: 995, reject_quantity_qty: 0, reject_quality_qty: 5, sample_qty: 0, total_good_qty: 995, total_reject_qty: 5,
        });
    });

    test("AC31 a destructive test of 13 with 1: Issue Kualitas 3, Issue Kuantitas 0, Good 984; a sample of 10 lowers Total Good once", () => {
        const row = rowOf({ accepted_qty: 1000, hold_qty: 987, special_sample_qty: 13, decisions: [releasedWith(true, 1)] });
        expect(finalSummary(blankFinalValues(), row, true)).toMatchObject({ good_qty: 984, reject_quantity_qty: 0, reject_quality_qty: 3, total_good_qty: 984, total_reject_qty: 3 });
        expect(finalSummary(withSamples("10", ""), row, true)).toMatchObject({ total_good_qty: 974, total_reject_qty: 13 });
        expect(errorsOf(withSamples("985", ""), true, row)).toEqual({ "samples.0.qty": "Paling banyak 984 Pcs" });
    });
});
