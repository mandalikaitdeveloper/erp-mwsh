import { describe, expect, test } from "bun:test";
import { buildInspectionForm, type InspectionFormLot } from "./inspection-form-calculation.js";
import { ResponseQCInspectionFormSchema, type ResponseQCIncomingDTO, type ResponseQCInspectionFormDTO } from "./incoming.schema.js";

// The numbers are the examples of docs/modules/qc/form-templates/README.md (AC16–AC29), computed by hand from flow.md → Results of
// the inspection form. The rows of a lot are from the oldest to the newest, as the detail read sorts them.
type Count = InspectionFormLot["counts"][number];
type Decision = InspectionFormLot["decisions"][number];
// The type check proves that a lot of the detail read goes in without a conversion.
buildInspectionForm satisfies (lot: NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number]) => ResponseQCInspectionFormDTO | null;

const PLAN = { sample_size: 315, ac: 21, re: 22 };
const SMALL_PLAN = { sample_size: 13, ac: 0, re: 1 };

const countOf = (actual_qty: number, rest: Partial<Count> = {}): Count => ({
  outcome: "RELEASED", reversed: false, actual_qty, occurred_on: "2026-12-10", reason: null, note: null, ba_number: null, opened_box_count: 32, box_lines: [], ...rest,
});
const decisionOf = (result: Decision["result"], rest: Partial<Decision> = {}): Decision => ({
  result, reversed: false, good_qty: 0, reject_qty: 0, sample_defect_qty: null, sample_decision_slug: null, recommendation: null, defects: [],
  occurred_on: "2026-12-11", deviation_reason: null, notes: null, ba_number: null, ...rest,
});
/** A quality check that takes its own sample of a lot with a plan. */
const checkOf = (result: Decision["result"], sample_defect_qty: number, rest: Partial<Decision> = {}): Decision =>
  decisionOf(result, { sample_defect_qty, sampling_plan: PLAN, special_tests: [], ...rest });
/** Keputusan Akhir: it reads the sample of the check. */
const finalOf = (good_qty: number, reject_qty: number, rest: Partial<Decision> = {}): Decision =>
  decisionOf("DECIDED", { good_qty, reject_qty, sample_decision_slug: "qcd-check", occurred_on: "2026-12-12", ...rest });

/** 52.000 received and counted, and nothing decided. */
const lotOf = (rest: Partial<InspectionFormLot> = {}): InspectionFormLot => ({
  received_qty: 52_000, hold_qty: 52_000, counted_at: "2026-12-10T03:00:00.000Z", counts: [countOf(52_000)], decisions: [], corrections: [], ...rest,
});
const uncounted = { counted_at: null, counts: [] } satisfies Partial<InspectionFormLot>;
const decided = { hold_qty: 0 } satisfies Partial<InspectionFormLot>;

const formOf = (rest: Partial<InspectionFormLot> = {}): ResponseQCInspectionFormDTO => {
  const form = buildInspectionForm(lotOf(rest));
  // Every result is a valid answer of the contract.
  return ResponseQCInspectionFormSchema.parse(form);
};

describe("the form exists (BR13)", () => {
  test("AC17: a received lot without a check has no form", () => {
    expect(buildInspectionForm(lotOf(uncounted))).toBeNull();
  });

  test("AC29: a quantity Hold whose receipt was corrected has no form", () => {
    const held = { counted_at: null, counts: [countOf(51_800, { outcome: "HOLD", ba_number: "BA-1" })] };

    expect(buildInspectionForm(lotOf({ ...held, corrections: [{ kind: "RECEIVE" }] }))).toBeNull();
    expect(formOf({ ...held, corrections: [{ kind: "COUNT" }, { kind: "DECISION" }] }).status).toBe("HOLD");
  });

  test("a Cek ulang alone is not a result, for each check", () => {
    const recount = { counted_at: null, counts: [countOf(51_900, { outcome: "RECHECK" })] };

    expect(buildInspectionForm(lotOf(recount))).toBeNull();
    expect(buildInspectionForm(lotOf({ ...uncounted, decisions: [checkOf("RECHECK", 12)] }))).toBeNull();
    expect(buildInspectionForm(lotOf({ ...recount, decisions: [checkOf("RECHECK", 12)] }))).toBeNull();
  });

  test("a Cek ulang prints as not checked when the other check has a result", () => {
    const recount = formOf({ counted_at: null, counts: [countOf(51_900, { outcome: "RECHECK" })], decisions: [checkOf("RELEASED", 0)] });
    const requality = formOf({ decisions: [checkOf("RECHECK", 12)] });

    expect(recount).toMatchObject({ quantity: null, visual_test: { result: "PASSED" }, status: "INCOMPLETE" });
    expect(requality).toMatchObject({ quantity: { result: "MATCH" }, visual_test: null, special_tests: null, status: "INCOMPLETE" });
  });

  test("only corrected checks give no form", () => {
    expect(buildInspectionForm(lotOf({ counted_at: null, counts: [countOf(52_000, { reversed: true })], decisions: [checkOf("HOLD", 25, { reversed: true })] }))).toBeNull();
  });
});

describe("Jumlah (BR15)", () => {
  test("AC18: the received quantity is a match", () => {
    expect(formOf().quantity).toEqual({ result: "MATCH", difference_qty: 0, is_hold: false });
  });

  test("AC19: 51.800 of 52.000 is short by 200", () => {
    expect(formOf({ counts: [countOf(51_800)] }).quantity).toEqual({ result: "SHORT", difference_qty: 200, is_hold: false });
  });

  test("a surplus is over", () => {
    expect(formOf({ counts: [countOf(52_150)] }).quantity).toEqual({ result: "OVER", difference_qty: 150, is_hold: false });
  });

  test("the difference has exact decimals (D07)", () => {
    expect(formOf({ received_qty: 10.3, counts: [countOf(10.1)] }).quantity?.difference_qty).toBe(0.2);
    expect(formOf({ received_qty: 0.1, counts: [countOf(0.3)] }).quantity?.difference_qty).toBe(0.2);
  });

  test("AC23: a count on Hold keeps its shortage, and its BA number is a note", () => {
    const form = formOf({ counted_at: null, counts: [countOf(51_800, { outcome: "HOLD", ba_number: "BA-1", note: "1 box kurang (-200)" })] });

    expect(form).toMatchObject({
      quantity: { result: "SHORT", difference_qty: 200, is_hold: true }, visual_test: null, special_tests: null, status: "HOLD",
      good_qty: null, issue_qty: null, ba_numbers: ["BA-1"], notes: ["1 box kurang (-200)"],
    });
  });

  test("the newest count that is not corrected gives the result (BR24)", () => {
    const held = countOf(51_800, { outcome: "HOLD", ba_number: "BA-1", note: "lama" });

    expect(formOf({ counts: [held, countOf(52_000)] })).toMatchObject({ quantity: { result: "MATCH", is_hold: false }, ba_numbers: [], notes: [] });
    expect(formOf({ counted_at: null, counts: [held, countOf(52_000, { reversed: true })] })).toMatchObject({ quantity: { result: "SHORT", is_hold: true }, ba_numbers: ["BA-1"] });
  });
});

describe("Uji Fisik/Visual and Uji Khusus (BR16–BR18)", () => {
  test("AC16: a released count without a quality check", () => {
    expect(formOf()).toMatchObject({ visual_test: null, special_tests: null, status: "INCOMPLETE", good_qty: null, issue_qty: null });
  });

  test("a quality check without a count", () => {
    expect(formOf({ ...uncounted, decisions: [checkOf("RELEASED", 0)] })).toMatchObject({ quantity: null, visual_test: { result: "PASSED", defect_qty: 0 }, special_tests: [], status: "INCOMPLETE" });
  });

  test("Re is the limit: 21 passes and 22 does not", () => {
    expect(formOf({ decisions: [checkOf("RELEASED", 21)] }).visual_test).toEqual({ result: "PASSED", defect_qty: 21, sample_size: 315, ac: 21, re: 22 });
    expect(formOf({ decisions: [checkOf("HOLD", 22)] }).visual_test).toEqual({ result: "ABOVE_LIMIT", defect_qty: 22, sample_size: 315, ac: 21, re: 22 });
  });

  test("AC22: each special test has its own plan and line", () => {
    const special_tests = [
      { name: "Uji Bocor", position: 1, destructive: false, defect_qty: 0, sampling_plan: SMALL_PLAN },
      { name: "Uji Dimensi", position: 2, destructive: true, defect_qty: 1, sampling_plan: SMALL_PLAN },
    ];

    expect(formOf({ decisions: [checkOf("HOLD", 0, { special_tests })] })).toMatchObject({
      visual_test: { result: "PASSED" },
      special_tests: [
        { name: "Uji Bocor", result: "PASSED", defect_qty: 0, sample_size: 13, ac: 0, re: 1 },
        { name: "Uji Dimensi", result: "ABOVE_LIMIT", defect_qty: 1, sample_size: 13, ac: 0, re: 1 },
      ],
    });
  });

  test("AC25: a KG lot without a plan is checked, and 0 is a result", () => {
    const form = formOf({ decisions: [checkOf("RELEASED", 0, { sampling_plan: undefined })] });

    expect(form.visual_test).toEqual({ result: "CHECKED", defect_qty: 0 });
    expect(form.special_tests).toEqual([]);
  });

  test("a later decision reuses the sample of the Hold", () => {
    const special_tests = [{ name: "Uji Bocor", position: 1, destructive: false, defect_qty: 0, sampling_plan: SMALL_PLAN }];
    const form = formOf({ decisions: [
      checkOf("HOLD", 25, { special_tests, ba_number: "BA-2" }),
      decisionOf("RELEASED", { sample_decision_slug: "qcd-hold", sampling_plan: PLAN, special_tests: [], deviation_reason: "Disetujui marketing" }),
    ] });

    expect(form).toMatchObject({
      visual_test: { result: "ABOVE_LIMIT", defect_qty: 25 }, special_tests: [{ name: "Uji Bocor", result: "PASSED" }], status: "WAITING_FINAL_DECISION",
      ba_numbers: ["BA-2"], release_reasons: ["Disetujui marketing"],
    });
  });

  test("a new sample replaces the Hold before it (BR24)", () => {
    const form = formOf({ decisions: [checkOf("HOLD", 25, { ba_number: "BA-2", notes: "lama" }), checkOf("RELEASED", 3, { notes: "baru" })] });

    expect(form).toMatchObject({ visual_test: { result: "PASSED", defect_qty: 3 }, ba_numbers: [], notes: ["baru"] });
  });

  test("the newest of two active samples gives the result", () => {
    const form = formOf({ decisions: [checkOf("DECIDED", 5, { good_qty: 1_000 }), checkOf("HOLD", 30, { ba_number: "BA-3" })] });

    expect(form.visual_test).toMatchObject({ result: "ABOVE_LIMIT", defect_qty: 30 });
  });

  test("AC26: a corrected quality check is not checked", () => {
    const form = formOf({ decisions: [checkOf("HOLD", 25, { reversed: true, ba_number: "BA-2", notes: "salah" })] });

    expect(form).toMatchObject({ quantity: { result: "MATCH" }, visual_test: null, special_tests: null, status: "INCOMPLETE", ba_numbers: [], notes: [] });
  });

  test("AC27: an old lot that was decided without a sample", () => {
    const old = (good_qty: number, reject_qty: number) => formOf({ ...decided, decisions: [decisionOf("DECIDED", { good_qty, reject_qty })] });

    expect(old(51_990, 10)).toMatchObject({ visual_test: { result: "CHECKED", defect_qty: null }, special_tests: [], status: "PARTIAL_RELEASE", good_qty: 51_990, issue_qty: 10 });
    expect(old(52_000, 0).status).toBe("RELEASE");
    expect(old(0, 52_000).status).toBe("ISSUE");
  });
});

describe("Status, Good, and Issue (BR19, BR20)", () => {
  test("AC18: 12 issues below Re are a partial release, and 0 issues are a release", () => {
    expect(formOf({ ...decided, decisions: [checkOf("RELEASED", 12), finalOf(51_988, 12)] })).toMatchObject({
      quantity: { result: "MATCH" }, visual_test: { result: "PASSED", defect_qty: 12 }, special_tests: [], status: "PARTIAL_RELEASE", good_qty: 51_988, issue_qty: 12,
    });
    expect(formOf({ ...decided, decisions: [checkOf("RELEASED", 0), finalOf(52_000, 0)] })).toMatchObject({ status: "RELEASE", good_qty: 52_000, issue_qty: 0 });
  });

  test("AC19: a shortage of the count does not make a release partial", () => {
    expect(formOf({ ...decided, counts: [countOf(51_800)], decisions: [checkOf("RELEASED", 0), finalOf(51_800, 0)] })).toMatchObject({
      quantity: { result: "SHORT", difference_qty: 200 }, status: "RELEASE", good_qty: 51_800, issue_qty: 0,
    });
  });

  test("AC20: a quality issue of 200", () => {
    expect(formOf({ ...decided, decisions: [checkOf("RELEASED", 200), finalOf(51_800, 200)] })).toMatchObject({ status: "PARTIAL_RELEASE", good_qty: 51_800, issue_qty: 200 });
  });

  test("AC21: a release above the limit keeps its reason", () => {
    expect(formOf({ ...decided, decisions: [checkOf("RELEASED", 25, { deviation_reason: "Disetujui marketing" }), finalOf(51_975, 25)] })).toMatchObject({
      visual_test: { result: "ABOVE_LIMIT", defect_qty: 25 }, status: "PARTIAL_RELEASE", good_qty: 51_975, issue_qty: 25, release_reasons: ["Disetujui marketing"],
    });
  });

  test("AC24: both checks released wait for the final decision", () => {
    expect(formOf({ decisions: [checkOf("RELEASED", 0)] })).toMatchObject({ status: "WAITING_FINAL_DECISION", good_qty: null, issue_qty: null });
  });

  test("AC24: the rejection of the whole lot is an issue", () => {
    const hold = checkOf("HOLD", 25, { ba_number: "BA-2" });

    expect(formOf({ decisions: [hold] })).toMatchObject({ status: "HOLD", good_qty: null, issue_qty: null });
    expect(formOf({ ...decided, decisions: [hold, finalOf(0, 52_000)] })).toMatchObject({ status: "ISSUE", good_qty: 0, issue_qty: 52_000 });
  });

  test("AC28: a released count of 0 is an issue without quantities, with or without a quality check", () => {
    const empty = { received_qty: 1_000, hold_qty: 0, counts: [countOf(0)] };

    for (const decisions of [[], [checkOf("RELEASED", 0)], [checkOf("HOLD", 25)]]) {
      expect(formOf({ ...empty, decisions })).toMatchObject({ quantity: { result: "SHORT", difference_qty: 1_000 }, status: "ISSUE", good_qty: null, issue_qty: null });
    }
  });

  test("an old lot with an undecided rest is incomplete, or on Hold", () => {
    const first = decisionOf("DECIDED", { good_qty: 50_000, reject_qty: 10 });

    expect(formOf({ hold_qty: 1_990, decisions: [first] })).toMatchObject({ status: "INCOMPLETE", visual_test: { result: "CHECKED", defect_qty: null }, good_qty: null, issue_qty: null });
    expect(formOf({ hold_qty: 1_990, decisions: [first, decisionOf("HOLD", { ba_number: "BA-4" })] })).toMatchObject({ status: "HOLD", ba_numbers: ["BA-4"] });
  });

  test("the final decisions add up, without a corrected one and with exact decimals", () => {
    const decisions = [decisionOf("DECIDED", { good_qty: 0.1, reject_qty: 0.1 }), decisionOf("DECIDED", { good_qty: 9, reject_qty: 1, reversed: true }), decisionOf("DECIDED", { good_qty: 0.2, reject_qty: 0.2 })];

    expect(formOf({ ...decided, decisions })).toMatchObject({ good_qty: 0.3, issue_qty: 0.3 });
  });
});

describe("Catatan (BR22)", () => {
  test("both Holds at once give both BA numbers, the count first", () => {
    const form = formOf({
      counted_at: null,
      counts: [countOf(51_800, { outcome: "HOLD", ba_number: "BA-1", note: "catatan jumlah" })],
      decisions: [checkOf("HOLD", 25, { ba_number: "BA-2", notes: "catatan kualitas", deviation_reason: "alasan menahan" })],
    });

    expect(form).toMatchObject({ status: "HOLD", ba_numbers: ["BA-1", "BA-2"], release_reasons: [], notes: ["catatan jumlah", "catatan kualitas"] });
  });

  test("the release reason of the count, without its box and PO surplus reasons", () => {
    const count = { ...countOf(52_100, { reason: "Sesuai kesepakatan" }), opened_box_reason: "box basah", over_receipt_reason: "melebihi sisa PO" };
    const form = formOf({ counts: [count], decisions: [checkOf("RELEASED", 25, { deviation_reason: "Disetujui marketing" })] });

    expect(form.release_reasons).toEqual(["Sesuai kesepakatan", "Disetujui marketing"]);
    expect(form.notes).toEqual([]);
  });

  test("the reason of a count from before the boxes is its note, and prints once", () => {
    const form = formOf({ counts: [countOf(51_800, { opened_box_count: null, reason: "2 box hilang", note: "2 box hilang" })] });

    expect(form).toMatchObject({ release_reasons: [], notes: ["2 box hilang"], opened_box_count: null });
  });

  test("the notes and the reason of Keputusan Akhir are out", () => {
    const form = formOf({ ...decided, decisions: [checkOf("RELEASED", 0, { notes: "catatan cek" }), finalOf(52_000, 0, { notes: "catatan akhir", deviation_reason: "alasan akhir" })] });

    expect(form).toMatchObject({ notes: ["catatan cek"], release_reasons: [] });
  });
});

describe("the identity values", () => {
  const packing_lines = [{ box_content_qty: 1_000, box_count: 50 }, { box_content_qty: 500, box_count: 4 }];

  test("box_count is the count, then the Packing List, then unknown", () => {
    const boxes = [{ box_count: 51 }, { box_count: 2 }];

    expect(formOf({ counts: [countOf(52_000, { box_lines: boxes })], packing_lines }).box_count).toBe(53);
    expect(formOf({ packing_lines }).box_count).toBe(54);
    expect(formOf({ ...uncounted, packing_lines, decisions: [checkOf("RELEASED", 0)] }).box_count).toBe(54);
    expect(formOf({ packing_lines: [] }).box_count).toBeNull();
    expect(formOf().box_count).toBeNull();
  });

  test("opened_box_count is the one of the count", () => {
    expect(formOf().opened_box_count).toBe(32);
    expect(formOf({ ...uncounted, decisions: [checkOf("RELEASED", 0)] }).opened_box_count).toBeNull();
  });

  test("inspected_on is the newest day of the active checks, not of the final decision", () => {
    const on = (rest: Partial<InspectionFormLot>) => formOf(rest).inspected_on;
    const late = { occurred_on: "2026-12-15" };

    expect(on({})).toBe("2026-12-10");
    expect(on({ decisions: [checkOf("HOLD", 25)] })).toBe("2026-12-11");
    expect(on({ counts: [countOf(52_000, late)], decisions: [checkOf("RELEASED", 0)] })).toBe("2026-12-15");
    expect(on({ decisions: [checkOf("HOLD", 25), decisionOf("RELEASED", { sample_decision_slug: "qcd-hold", ...late })] })).toBe("2026-12-15");
    expect(on({ ...decided, decisions: [checkOf("RELEASED", 0), finalOf(52_000, 0, late)] })).toBe("2026-12-11");
    expect(on({ ...decided, decisions: [checkOf("DECIDED", 3, { good_qty: 51_997, reject_qty: 3, ...late })] })).toBe("2026-12-15");
    expect(on({ decisions: [checkOf("HOLD", 25, { reversed: true, ...late })] })).toBe("2026-12-10");
  });

  test("inspected_on of a lot without a check is its newest decision", () => {
    const decisions = [decisionOf("DECIDED", { good_qty: 1 }), decisionOf("DECIDED", { good_qty: 1, occurred_on: "2026-12-13" })];

    expect(formOf({ ...uncounted, ...decided, decisions }).inspected_on).toBe("2026-12-13");
  });
});
