import { describe, expect, test } from "vitest";
import { goodBoxCount, withGoodBoxes,
  blankCountValues, confirmedCount, countEntriesFor, CountFormFieldsSchema, countFormPath, countFormSchema, countOriginOf, countStartOf, countStartValues, growWeights, isPackingEntry, nextCheckValues, packingStartValues, parseCountDraft, readCountForm, removeBoxLine,
  type CountFormLot, type CountFormValues,
} from "@/features/qc/incoming/incoming-count-form.schema";
import { QCCountItemInputSchema } from "@erp/shared/qc/incoming/incoming-count.schema";

const lot = (received_qty: number, overrides: Partial<CountFormLot> = {}): CountFormLot => ({
  slug: "lot-1", version: 2, unit: "PCS", received_qty, surplus_remainder_qty: 10_000, rechecks_left: 3, ...overrides,
});
const line = (box_content_qty: string, box_count: string, has_remainder_box = true) => ({ box_content_qty, box_count, has_remainder_box });
const entry = (overrides: Partial<CountFormValues>): CountFormValues => ({ ...blankCountValues(), ...overrides });
const finding = (box_count: string, content_qty: string, line_position = 1, is_surplus = false) => ({ line_position, box_count, content_qty, is_surplus });
const weight = (weight_qty: string, is_remainder_box = false, line_position = 1) => ({ line_position, weight_qty, is_remainder_box });
const errorsOf = (values: CountFormValues, of: CountFormLot) => {
  const result = countFormSchema(of).safeParse(values);
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message]));
};

describe("readCountForm: lot that is not weighed", () => {
  const ac1 = entry({ box_lines: [line("30", "300")] });

  test("AC1: 300 box @ 30 sends the boxes, never the quantity, and gives 9.000", () => {
    const reading = readCountForm(ac1, lot(9_000));
    expect(reading.item).toEqual({
      lot_slug: "lot-1", expected_lot_version: 2, opened_box_count: 19, findings: [],
      box_lines: [{ box_content_qty: 30, box_count: 300, has_remainder_box: false }],
    });
    expect(reading.summary).toMatchObject({ counted_qty: 9_000, difference_qty: 0 });
    expect(reading.issues).toEqual([]);
    expect(QCCountItemInputSchema.safeParse(reading.item).success).toBe(true);
  });

  test("AC2: two baris isi, and the finding belongs to the second one", () => {
    const { summary, findingRows } = readCountForm(entry({
      box_lines: [line("30", "100"), line("50", "20")], findings: [finding("1", "48", 2)],
    }), lot(4_000));
    expect(summary).toMatchObject({ counted_qty: 3_998, difference_qty: -2 });
    expect(findingRows[0]?.effect_qty).toBe(-2);
  });

  test("AC30: the opened boxes follow √n + 1 and rise with the issue boxes (final-decision BR1)", () => {
    const boxes = (findings: CountFormValues["findings"]) => readCountForm(entry({ box_lines: [line("100", "21")], findings, outcome: "RELEASED" }), lot(2_100));
    expect(boxes([])).toMatchObject({ minimum: 6, opened: 6, issues: [], item: { opened_box_count: 6 } });
    expect(boxes([finding("5", "90")])).toMatchObject({ opened: 6, issues: [], item: { opened_box_count: 6 } });
    expect(boxes([finding("5", "90"), finding("3", "80")])).toMatchObject({ minimum: 6, opened: 8, issues: [], item: { opened_box_count: 8 } });
    expect(readCountForm(entry({ box_lines: [line("100", "")] }), lot(2_100))).toMatchObject({ minimum: null, opened: null, item: null });
  });

  test("more differing boxes than boxes shows its error at the line, and nothing is sent", () => {
    const errors = errorsOf(entry({ box_lines: [line("100", "4")], findings: [finding("5", "90")], outcome: "RELEASED" }), lot(400));
    expect(Object.keys(errors)).toEqual(["findings.0.box_count"]);
  });

  test("the boxes of the Packing List stay until QC changes one of them (final-decision BR23)", () => {
    const lines = [{ box_content_qty: 200, box_count: 10 }, { box_content_qty: 1_000.5, box_count: 11 }];
    const { box_lines } = packingStartValues(lines);
    expect(isPackingEntry(box_lines, lines)).toBe(true);
    expect(isPackingEntry([{ ...box_lines[0]!, box_count: "9" }, box_lines[1]!], lines)).toBe(false);
    expect(isPackingEntry([box_lines[0]!], lines)).toBe(false);
    expect(isPackingEntry(blankCountValues().box_lines, [])).toBe(false);
  });

  describe("the result of a count (final-decision BR3 to BR7)", () => {
    const short = (outcome: CountFormValues["outcome"]) => entry({ box_lines: [line("25", "40")], findings: [finding("1", "23")], outcome });

    test("a box of 25 that holds 23 asks for Cek ulang, Release, or Hold", () => {
      expect(readCountForm(short(""), lot(1_000))).toMatchObject({ asksOutcome: true, summary: { counted_qty: 998, difference_qty: -2 } });
      expect(errorsOf(short(""), lot(1_000))).toEqual({ outcome: "Pilih cek ulang, hold, atau release" });
      for (const outcome of ["RECHECK", "HOLD", "RELEASED"] as const) {
        expect(errorsOf(short(outcome), lot(1_000))).toEqual({});
        expect(readCountForm(short(outcome), lot(1_000)).item).toMatchObject({ outcome });
      }
    });

    test("a count that matches sends no choice, also when an earlier one is still in the form", () => {
      const reading = readCountForm({ ...short("HOLD"), findings: [] }, lot(1_000));
      expect(reading).toMatchObject({ asksOutcome: false, issues: [] });
      expect(reading.item).not.toHaveProperty("outcome");
    });

    test("no Cek ulang is left after 3", () => {
      expect(errorsOf(short("RECHECK"), lot(1_000, { rechecks_left: 0 }))).toEqual({ outcome: "Cek ulang sudah 3 kali" });
      expect(errorsOf(short("HOLD"), lot(1_000, { rechecks_left: 0 }))).toEqual({});
    });

    test("BR35 a Release with the 998 of the HOLD needs a reason; another quantity, a Hold, and a Cek ulang do not", () => {
      expect(errorsOf(short("RELEASED"), lot(1_000, { held_qty: 998 }))).toEqual({ release_reason: "Alasan release wajib diisi" });
      expect(readCountForm({ ...short("RELEASED"), release_reason: " Kurang 2 " }, lot(1_000, { held_qty: 998 }))).toMatchObject({ issues: [], item: { outcome: "RELEASED", release_reason: "Kurang 2" } });
      expect(errorsOf(short("RELEASED"), lot(1_000, { held_qty: 997 }))).toEqual({});
      for (const outcome of ["HOLD", "RECHECK"] as const) expect(errorsOf(short(outcome), lot(1_000, { held_qty: 998 }))).toEqual({});
    });

    test("only a Release asks why the count is above the PO", () => {
      const more = (outcome: CountFormValues["outcome"]) => readCountForm(entry({ box_lines: [line("25", "41", false)], outcome }), lot(1_000, { surplus_remainder_qty: 0 }));
      expect(more("HOLD").needsSurplusReason).toBe(false);
      expect(more("RELEASED").needsSurplusReason).toBe(true);
    });
  });

  test("AC4, AC5, BR72: findings change the quantity; contents equal to Isi per Box are an error at the line", () => {
    const found = entry({ ...ac1, findings: [finding("1", "28"), finding("1", "31", 1, true)] });
    expect(readCountForm(found, lot(9_000)).summary).toMatchObject({ counted_qty: 8_999, difference_qty: -1, lines: [{ normal_box_count: 298 }] });
    expect(errorsOf(entry({ ...ac1, outcome: "RECHECK", findings: [finding("1", "28"), finding("1", "30")] }), lot(9_000)))
      .toEqual({ "findings.1.content_qty": "Isi harus kurang dari 30. Isi lebih dicatat di Box isi lebih." });
  });

  test("AC6 and AC7: a remainder adds the box sisa until QC removes it", () => {
    const withSisa = entry({ box_lines: [line("30", "34")] });
    expect(readCountForm(withSisa, lot(1_000))).toMatchObject({ remainderQty: 10, summary: { difference_qty: 0, lines: [{ normal_box_count: 33, remainder_qty: 10 }] } });
    expect(readCountForm(entry({ ...withSisa, box_lines: [line("30", "33")] }), lot(1_000)).summary).toMatchObject({ counted_qty: 970, difference_qty: -30 });
    expect(readCountForm(entry({ ...withSisa, box_lines: [line("30", "33", false)] }), lot(1_000)).summary).toMatchObject({ counted_qty: 990, difference_qty: -10 });
  });

  test("AC24, AC25, and AC58: only a Selisih above the PO remainder needs the reason", () => {
    const surplus = entry({ box_lines: [line("30", "62")], over_receipt_reason: "Bonus", outcome: "RELEASED" });
    expect(readCountForm(surplus, lot(1_800, { surplus_remainder_qty: 60 })).item).not.toHaveProperty("over_receipt_reason");
    expect(readCountForm(surplus, lot(1_800, { surplus_remainder_qty: 0 })).item).toMatchObject({ over_receipt_reason: "Bonus" });
    expect(errorsOf({ ...surplus, over_receipt_reason: " " }, lot(1_800, { surplus_remainder_qty: 0 })))
      .toEqual({ over_receipt_reason: "Alasan jumlah melebihi sisa PO wajib diisi" });
    expect(readCountForm(surplus, lot(1_800, { surplus_reason_required: true })).item).toMatchObject({ over_receipt_reason: "Bonus" });
  });

  test("AC26: the confirmation is part of the body, so it is another request (N6)", () => {
    const typo = entry({ box_lines: [line("30", "2.400")] });
    expect(readCountForm(typo, lot(7_200, { surplus_remainder_qty: 100_000 })).item).not.toHaveProperty("confirm_over_tolerance");
    const { item, summary } = readCountForm(typo, lot(7_200, { surplus_remainder_qty: 100_000 }));
    expect(summary).toMatchObject({ counted_qty: 72_000 });
    const body = { expected_version: 3, count_items: [item!] };
    expect(confirmedCount(body)).toEqual({ expected_version: 3, count_items: [{ ...item, confirm_over_tolerance: true }] });
    expect(body.count_items[0]).not.toHaveProperty("confirm_over_tolerance");
  });

  test("a number that cannot be read shows its error with the errors of the other rows, and the result waits", () => {
    const values = entry({ box_lines: [line("30", "300")], findings: [finding("1.2", "28"), finding("1", "30", 1, true), finding("", "x"), finding("1", "31"), finding("", "")] });
    expect(errorsOf(values, lot(9_000))).toEqual({
      "findings.0.box_count": "Isi dengan angka, misalnya 1.200",
      "findings.1.content_qty": "Isi harus lebih dari 30",
      "findings.2.box_count": "Jumlah box wajib diisi",
      "findings.2.content_qty": "Isi dengan angka, misalnya 1.200",
      "findings.3.content_qty": "Isi harus kurang dari 30. Isi lebih dicatat di Box isi lebih.",
    });
    expect(readCountForm(entry({ box_lines: [line("", "300")] }), lot(9_000))).toMatchObject({ item: null, lines: null, summary: null });
    expect(errorsOf(entry({ box_lines: [line("9".repeat(30), "1")] }), lot(9_000))).toEqual({ "box_lines.0.box_content_qty": "Angka terlalu besar" });
  });
});

describe("readCountForm: KG lot", () => {
  test("more opened boxes than weight fields shows its limit at the number of boxes, not at a hidden list", () => {
    // √249.001 + 1 is 500 boxes, and one box more needs 501.
    const errors = (last: number) => errorsOf(entry({
      box_lines: [line("1", "100.000"), line("2", "100.000"), line("3", String(last))], weights: Array.from({ length: 500 }, () => weight("1")),
    }), lot(300_000 + 3 * last, { unit: "KG" }));
    expect(errors(49_002)).toEqual({ "box_lines.0.box_count": "Box terlalu banyak: paling banyak 500 box dibuka untuk lot dengan satuan KG" });
    expect(errors(49_001)).toEqual({});
  });

  const kg = (received_qty: number) => lot(received_qty, { unit: "kg" });
  const boxes = (weights: CountFormValues["weights"]) =>
    entry({ box_lines: [line("25", "20")], weights, findings: [finding("1", "20")] });
  const six = (last: string) => [...Array.from({ length: 5 }, () => weight("25")), weight(last)];

  test("AC17: every opened box needs its weight, and no finding is sent", () => {
    expect(errorsOf(boxes([weight("25"), weight(""), weight("25"), weight("25"), weight("24,7.5"), weight("25")]), kg(500))).toEqual({
      "weights.1.weight_qty": "Berat bersih wajib diisi",
      "weights.4.weight_qty": "Isi dengan angka, misalnya 1.200",
    });
    expect(readCountForm(boxes(six("25")), kg(500)).item).toMatchObject({ opened_box_count: 6, weights: { length: 6 } });
    expect(readCountForm(boxes(six("25")), kg(500)).item).not.toHaveProperty("findings");
  });

  test("a lower number of opened boxes keeps the hidden weights out of the request", () => {
    const values = boxes(six("24,40"));
    // √16 + 1 = 5 boxes.
    expect(readCountForm({ ...values, box_lines: [line("25", "16")] }, kg(400)).item?.weights).toHaveLength(5);
    expect(growWeights(values.weights, 3)).toBe(values.weights);
    expect(growWeights(values.weights, null)).toBe(values.weights);
    expect(growWeights(values.weights, 8)).toHaveLength(8);
    expect(growWeights([], 9_999)).toHaveLength(500);
  });

  test("AC19 to AC22: T, the strong warning, and the average stay with their weight", () => {
    const result = (last: string) => readCountForm(boxes(six(last)), kg(500));
    expect(result("24,75").summary).toMatchObject({ counted_qty: 500, difference_qty: 0 });
    expect(result("24,70").summary).toMatchObject({ counted_qty: 499.7 });
    expect(result("25,40").summary).toMatchObject({ counted_qty: 500.4 });
    expect(result("24,40").weightRows.map((row) => row?.is_strong_shortage)).toEqual([false, false, false, false, false, true]);
    expect(result("24,50").weightRows[5]?.is_strong_shortage).toBe(false);
    const light = ["24,80", "24,80", "24,90", "25,00", "25,00", "24,80"].map((value) => weight(value));
    expect(readCountForm(boxes(light), kg(500)).summary).toMatchObject({ counted_qty: 500, lines: [{ average_weight_qty: 24.88, is_average_below: true }] });
  });

  test("AC57: the only box is the box sisa, so its weight needs no choice", () => {
    const { item, summary, kinds } = readCountForm(entry({ box_lines: [line("25", "1")], weights: [weight("9,9")] }), kg(10));
    expect(kinds).toEqual([{ line_position: 1, is_remainder_box: true, content_qty: 10 }]);
    expect(item?.weights).toEqual([{ line_position: 1, weight_qty: 9.9, is_remainder_box: true }]);
    expect(summary).toMatchObject({ counted_qty: 10, difference_qty: 0 });
  });

  test("A11: a weight of a removed baris isi waits for a new choice", () => {
    const values = entry({
      box_lines: [line("25", "10"), line("20", "5"), line("10", "5")],
      weights: [weight("25"), weight("20", false, 2), weight("10", false, 3), weight("25"), weight("25")], findings: [finding("1", "1", 2), finding("1", "2", 3)],
    });
    const removed = removeBoxLine(values, 1);
    expect(removed.box_lines).toEqual([line("25", "10"), line("10", "5")]);
    expect(removed.findings).toEqual([finding("1", "2", 2)]);
    expect(removed.weights.map((row) => row.line_position)).toEqual([1, 0, 2, 1, 1]);
    expect(errorsOf(removed, kg(300))).toEqual({ "weights.1.line_position": "Pilih jenis box" });
  });
});

describe("Koreksi Hitung", () => {
  const count = {
    over_receipt_reason: "Bonus",
    box_lines: [{ position: 1, box_content_qty: 30, box_count: 1_300, remainder_qty: null, normal_box_count: 1_299, average_weight_qty: null, is_average_below: false, findings: [
      { position: 1, box_count: 1, content_qty: 28.5, tolerance_qty: null, is_remainder_box: false, counted_content_qty: 28.5, effect_qty: -1.5, is_strong_shortage: false },
    ] }],
  };

  test("starts with the last count and an empty reason, and reads back to the same boxes (AC15, D4)", () => {
    const start = countStartValues(count, "PCS");
    expect(start).toEqual(entry({
      box_lines: [line("30", "1.300", false)], findings: [finding("1", "28,5")], over_receipt_reason: "Bonus",
    }));
    expect(readCountForm(start, lot(39_000)).summary).toMatchObject({ counted_qty: 38_998.5 });
    expect(errorsOf(start, lot(39_000, { is_correction: true }))).toMatchObject({ reason: "Alasan koreksi wajib diisi" });
  });

  test("BR32 the next check starts with the last check; the first one starts with the Packing List", () => {
    const packing_lines = [{ box_content_qty: 30, box_count: 1_300 }];
    expect(nextCheckValues({ checks: [], packing_lines, unit: "PCS" })).toEqual(packingStartValues(packing_lines));
    expect(nextCheckValues({ checks: [count], packing_lines, unit: "PCS" })).toEqual(entry({ box_lines: [line("30", "1.300", false)], findings: [finding("1", "28,5")] }));
    expect(nextCheckValues({ checks: [count], packing_lines, unit: "KG" })).toMatchObject({ weights: [], findings: [finding("", "")] });
  });

  test("a KG count starts with its weights, and a count without lines starts empty (BR43)", () => {
    expect(countStartValues(count, "KG")).toMatchObject({ findings: [finding("", "")], weights: [weight("28,5")] });
    expect(countStartValues({ box_lines: [], over_receipt_reason: null }, "PCS")).toEqual(blankCountValues());
  });
});

// docs/modules/qc/full-inspection: 1.000 pcs in 40 boxes of 25, of which the count opens 8.
describe("full-inspection: Hitung 100%", () => {
  const short = (overrides: Partial<CountFormValues> = {}) => entry({ box_lines: [line("25", "40")], findings: [finding("1", "23")], ...overrides });
  const full = (overrides: Partial<CountFormLot> = {}) => lot(1_000, { full_count: true, held_qty: 998, ...overrides });

  test("AC2 the choice sends a HOLD with full_inspection; a plain Hold and another choice send no flag", () => {
    const reading = readCountForm(short({ outcome: "HOLD", full_inspection: true }), lot(1_000));
    expect(reading).toMatchObject({ offersFullCount: true, fullCount: false, issues: [], item: { outcome: "HOLD", full_inspection: true, opened_box_count: 8 } });
    expect(QCCountItemInputSchema.safeParse(reading.item).success).toBe(true);
    for (const other of [short({ outcome: "HOLD", full_inspection: false }), short({ outcome: "RELEASED", full_inspection: true }), short({ findings: [], outcome: "HOLD", full_inspection: true })]) {
      const { item, issues } = readCountForm(other, lot(1_000));
      expect(issues).toEqual([]);
      expect(item).not.toHaveProperty("full_inspection");
      expect(item).not.toHaveProperty("full_count");
    }
  });

  test("AC5 a count that opened every box offers no Hitung 100%, and an older choice asks again", () => {
    const three = entry({ box_lines: [line("25", "3")], findings: [finding("1", "23")], outcome: "HOLD", full_inspection: true });
    expect(readCountForm(three, lot(75)).offersFullCount).toBe(false);
    expect(errorsOf(three, lot(75))).toEqual({ outcome: "Pilih cek ulang, hold, atau release" });
  });

  test("A3 a KG lot offers it up to 500 boxes", () => {
    const offered = (boxes: number) => readCountForm(entry({ box_lines: [line("1", String(boxes))] }), lot(boxes, { unit: "KG" })).offersFullCount;
    expect(offered(500)).toBe(true);
    expect(offered(501)).toBe(false);
  });

  test("AC10 and AC11 a full count opens all 40 boxes and sends full_count; the choice does not show", () => {
    const reading = readCountForm(short({ findings: [finding("1", "23"), finding("1", "22")] }), full());
    expect(reading).toMatchObject({
      minimum: 40, opened: 40, fullCount: true, asksOutcome: false, offersOutcome: false, offersFullCount: false, issues: [],
      summary: { counted_qty: 995, difference_qty: -5 }, item: { opened_box_count: 40, full_count: true, outcome: "RELEASED" },
    });
    expect(QCCountItemInputSchema.safeParse(reading.item).success).toBe(true);
    const match = readCountForm(short({ findings: [] }), full());
    expect(match).toMatchObject({ issues: [], item: { opened_box_count: 40, full_count: true } });
    expect(match.item).not.toHaveProperty("outcome");
  });

  test("AC12 a full count of the held 998 needs no release reason and sends none, also with choices of an earlier visit", () => {
    const reading = readCountForm(short({ outcome: "HOLD", full_inspection: true, recheck: true, release_reason: "Lama" }), full());
    expect(reading).toMatchObject({ needsReleaseReason: false, issues: [], item: { outcome: "RELEASED", full_count: true } });
    expect(reading.item).not.toHaveProperty("release_reason");
    expect(reading.item).not.toHaveProperty("full_inspection");
  });

  test("a full count above the PO still needs its reason", () => {
    const more = entry({ box_lines: [line("25", "41", false)] });
    expect(errorsOf(more, full({ surplus_remainder_qty: 0 }))).toEqual({ over_receipt_reason: "Alasan jumlah melebihi sisa PO wajib diisi" });
  });

  test("a KG full count weighs every box", () => {
    const kg = full({ unit: "KG", received_qty: 500, held_qty: undefined });
    const weighed = (boxes: number) => entry({ box_lines: [line("25", "20")], weights: Array.from({ length: boxes }, () => weight("25")) });
    expect(readCountForm(weighed(20), kg)).toMatchObject({ opened: 20, issues: [], item: { opened_box_count: 20, full_count: true, weights: { length: 20 } } });
    expect(errorsOf(weighed(6), kg)).toEqual({ weights: "Berat bersih wajib diisi untuk setiap box yang dibuka" });
  });

  test("AC25 Putuskan tanpa hasil is the Release of today: 8 boxes, a reason, and no full_count", () => {
    const values = short({ outcome: "RELEASED", without_result: true });
    expect(errorsOf(values, full())).toEqual({ release_reason: "Alasan release wajib diisi" });
    const { item, fullCount } = readCountForm({ ...values, release_reason: "Dipakai segera" }, full());
    expect(fullCount).toBe(false);
    expect(item).toMatchObject({ outcome: "RELEASED", opened_box_count: 8, release_reason: "Dipakai segera" });
    expect(item).not.toHaveProperty("full_count");
  });

  test("the start of the full count keeps the boxes and the issues of the HOLD, weighs again, and has no choice", () => {
    const hold = {
      over_receipt_reason: null,
      box_lines: [{ position: 1, box_content_qty: 25, box_count: 40, remainder_qty: null, normal_box_count: 39, average_weight_qty: null, is_average_below: false, findings: [
        { position: 1, box_count: 1, content_qty: 23, tolerance_qty: null, is_remainder_box: false, counted_content_qty: 23, effect_qty: -2, is_strong_shortage: false },
      ] }],
    };
    const held = { hold, checks: [hold], packing_lines: [], unit: "PCS" };
    const boxes = { box_lines: [line("25", "40", false)], findings: [finding("1", "23")] };
    expect(countStartOf({ ...held, full_count: true })).toEqual(entry(boxes));
    expect(countStartOf({ ...held, unit: "KG", full_count: true })).toMatchObject({ weights: [], outcome: "" });
    expect(countStartOf({ ...held, full_count: true }, true)).toEqual(entry({ ...boxes, outcome: "RELEASED", without_result: true }));
    // A HOLD without the order keeps its follow-up of today.
    expect(countStartOf(held)).toEqual(entry({ ...boxes, outcome: "RELEASED" }));
  });

  describe("countEntriesFor: the entries on the lot as it is now (final-decision BR32, full-inspection BR13)", () => {
    const weighed = { position: 1, box_count: 1, tolerance_qty: 0.25, is_remainder_box: false, counted_content_qty: 24, effect_qty: 0, is_strong_shortage: false };
    const hold = {
      slug: "c-1", over_receipt_reason: null,
      box_lines: [{ position: 1, box_content_qty: 25, box_count: 20, remainder_qty: null, normal_box_count: 20, average_weight_qty: 24.5, is_average_below: true, findings: [
        { ...weighed, content_qty: 24 }, { ...weighed, position: 2, content_qty: 25 },
      ] }],
    };
    const held = { slug: "a", hold, checks: [hold], packing_lines: [], unit: "KG" };
    const ordered = { ...held, full_count: true };
    const open = { slug: "a", hold: undefined, checks: [], packing_lines: [], unit: "KG" };
    const otherHold = { ...held, hold: { ...hold, slug: "c-9" } };
    const started = (values: CountFormValues, on: Parameters<typeof countOriginOf>[1]) => ({ ...values, origin: countOriginOf(values, on) });
    const followUp = started(countStartOf(held), held);
    const fullStart = started(countStartOf(ordered), ordered);

    test("names the lot, the stage, and the HOLD of the entries", () => {
      expect(started(countStartOf(open), open).origin).toEqual({ lot: "a", stage: "CHECK", hold: null });
      expect(followUp.origin).toEqual({ lot: "a", stage: "FOLLOW_UP", hold: "c-1" });
      expect(fullStart.origin).toEqual({ lot: "a", stage: "RESULT", hold: "c-1" });
      expect(started(countStartOf(ordered, true), ordered).origin).toEqual({ lot: "a", stage: "FOLLOW_UP", hold: "c-1" });
      expect(started({ ...nextCheckValues(held), recheck: true }, held).origin).toEqual({ lot: "a", stage: "CHECK", hold: "c-1" });
    });

    test("FE-r2 F1 entries of another lot fit nothing, also in the same stage", () => {
      const firstCheck = started(entry({ box_lines: [line("25", "20")] }), open);
      expect(countEntriesFor(firstCheck, { ...open, slug: "b" })).toBeNull();
    });

    test("a move takes nothing of a follow-up, whatever its weights are: the full count starts without weights", () => {
      expect(followUp.weights).toEqual([weight("24"), weight("25")]);
      for (const weights of [followUp.weights, growWeights(followUp.weights, 20), [weight("24"), weight("24,5")]]) {
        expect(countEntriesFor({ ...followUp, weights }, ordered)).toBeNull();
      }
      expect(fullStart.weights).toEqual([]);
    });

    test("keeps the weights that QC typed in Cek lagi or in the full count", () => {
      const nextCheck = started({ ...nextCheckValues(held), recheck: true, outcome: "RELEASED", weights: [weight("24"), weight("25")] }, held);
      expect(countEntriesFor(nextCheck, held)).toEqual(nextCheck);
      expect(countEntriesFor(nextCheck, ordered)).toEqual({ ...nextCheck, origin: fullStart.origin });
      const result = { ...fullStart, weights: [weight("24"), weight("25")] };
      expect(countEntriesFor(result, ordered)).toEqual(result);
    });

    test("a follow-up keeps only its typed reasons, with the boxes of the HOLD", () => {
      const typed = { ...followUp, release_reason: "Dipakai segera", outcome: "HOLD" as const, box_lines: [line("25", "9")], weights: [] };
      expect(countEntriesFor(typed, held)).toEqual({ ...followUp, release_reason: "Dipakai segera" });
      const withoutResult = started({ ...countStartOf(ordered, true), release_reason: "Dipakai segera" }, ordered);
      expect(countEntriesFor(withoutResult, ordered)).toEqual(withoutResult);
    });

    test("entries of another HOLD fit nothing, and a check outlives the HOLD that it replaced", () => {
      const firstCheck = started(entry({ box_lines: [line("25", "20")] }), open);
      const nextCheck = started({ ...nextCheckValues(held), recheck: true, weights: [weight("24")] }, held);
      for (const values of [followUp, fullStart, nextCheck, firstCheck]) expect(countEntriesFor(values, otherHold)).toBeNull();
      expect(countEntriesFor(firstCheck, ordered)).toBeNull();
      expect(countEntriesFor(firstCheck, open)).toEqual(firstCheck);
      expect(countEntriesFor(nextCheck, open)).toEqual({ ...nextCheck, recheck: false, origin: { lot: "a", stage: "CHECK", hold: null } });
      for (const values of [followUp, fullStart]) expect(countEntriesFor(values, open)).toBeNull();
    });

    test("FE-r2 F2 a draft that names no origin returns without its choice and without a reason for a HOLD", () => {
      const before = entry({ box_lines: [line("25", "20")], outcome: "RELEASED", release_reason: "Dipakai segera", over_receipt_reason: "Bonus" });
      expect(countEntriesFor(before, open)).toEqual({ ...before, outcome: "", release_reason: "", origin: { lot: "a", stage: "CHECK", hold: null } });
      const nextCheck = { ...before, recheck: true };
      expect(countEntriesFor(nextCheck, held)).toEqual({ ...nextCheck, outcome: "", origin: { lot: "a", stage: "CHECK", hold: "c-1" } });
      expect(countEntriesFor(nextCheck, ordered)).toBeNull();
    });

    test("a draft from before the origin was kept fits a first check only", () => {
      const before = entry({ box_lines: [line("25", "20")] });
      expect(countEntriesFor(before, open)).toEqual({ ...before, origin: { lot: "a", stage: "CHECK", hold: null } });
      expect(countEntriesFor(before, held)).toBeNull();
      expect(countEntriesFor(before, ordered)).toBeNull();
      expect(countEntriesFor({ ...before, recheck: true }, open)).toBeNull();
      expect(countEntriesFor({ ...before, without_result: true }, open)).toBeNull();
    });
  });

  test("a draft from before this change opens, and a new draft keeps the choice", () => {
    const before = short({ outcome: "HOLD" });
    expect(before).not.toHaveProperty("full_inspection");
    expect(CountFormFieldsSchema.parse(before)).toEqual(before);
    for (const chosen of [{ full_inspection: true }, { full_inspection: false }, { without_result: true }]) {
      expect(CountFormFieldsSchema.parse({ ...before, ...chosen })).toEqual({ ...before, ...chosen });
    }
  });
});

describe("the actual contents of a box (final-decision BR72)", () => {
  test("AC103: a box of 25 with 23 sends 23, and its difference is −2", () => {
    const { item, summary, findingRows } = readCountForm(entry({ box_lines: [line("25", "40")], findings: [finding("1", "23")], outcome: "RELEASED" }), lot(1_000));
    expect(item).toMatchObject({ findings: [{ line_position: 1, box_count: 1, content_qty: 23 }] });
    expect(summary).toMatchObject({ counted_qty: 998, difference_qty: -2 });
    expect(findingRows[0]?.effect_qty).toBe(-2);
  });

  test("AC104: an empty box has 0, and a box with 27 is a surplus of 2", () => {
    const of = (row: CountFormValues["findings"][number]) => readCountForm(entry({ box_lines: [line("25", "40")], findings: [row], outcome: "RECHECK" }), lot(1_000));
    expect(of(finding("1", "0"))).toMatchObject({ issues: [], summary: { difference_qty: -25 } });
    expect(of(finding("1", "27", 1, true))).toMatchObject({ issues: [], summary: { difference_qty: 2 } });
  });

  test("a draft from before this change held the missing or extra pcs: it opens with the actual contents", () => {
    const old = (box_count: string, reject_qty: string, is_surplus = false, line_position = 1) => ({ line_position, box_count, reject_qty, is_surplus });
    const { findings: _findings, ...rest } = entry({ box_lines: [line("25", "40"), line("1.000,5", "2")] });
    const opened = parseCountDraft({ ...rest, findings: [old("1", "2"), old("1", "3", true), old("1", "0,5", false, 2), old("1", ""), old("", ""), old("1", "x"), old("1", "26"), old("1", "2", false, 9)] });
    expect(opened?.findings).toEqual([
      finding("1", "23"), finding("1", "28", 1, true), finding("1", "1.000", 2), finding("1", ""), finding("", ""), finding("1", ""), finding("1", ""), finding("1", "", 9),
    ]);
    const now = entry({ findings: [finding("1", "2")] });
    expect(parseCountDraft(now)).toEqual(now);
    expect(parseCountDraft({ findings: "x" })).toBeNull();
    expect(parseCountDraft(null)).toBeNull();
  });
});

describe("countFormPath", () => {
  test.each([
    ["count_items.0.full_inspection", "outcome"],
    ["count_items.0.full_count", null],
    ["count_items.0.findings.1.content_qty", "findings.1.content_qty"],
    ["count_items.0.over_receipt_reason", "over_receipt_reason"],
    // QC has no field for the opened boxes.
    ["count_items.0.opened_box_count", null],
    ["count_items.0.box_lines.0.box_count", "box_lines.0.box_count"],
    // No field shows an error of a whole list, so it becomes a form message.
    ["count_items.0.box_lines", null],
    ["count_items.0.findings", null],
    ["count_items.0.weights", null],
    ["reason", "reason"],
    ["count_items.0.lot_slug", null],
    ["qty", null],
  ])("maps %s to %s (FF06)", (path, field) => {
    expect(countFormPath(path)).toBe(field);
  });
});

describe("withGoodBoxes (final-decision BR31)", () => {
  const row = (box_count: string, content_qty = "23", line_position = 1) => ({ line_position, box_count, content_qty, is_surplus: false });

  test("the other opened boxes go to the last issue row, and a surplus row stays", () => {
    const more = { ...row("1"), is_surplus: true };
    expect(withGoodBoxes([row("1"), row("1", "5", 2), more], 8, 4)).toEqual([more, row("1"), row("3", "5", 2)]);
    expect(withGoodBoxes([row("2"), row("1", "5")], 8, 7)).toEqual([row("1")]);
  });

  test("all opened boxes good leaves one empty row, and an empty row takes the first issue", () => {
    expect(withGoodBoxes([row("4")], 5, 5)).toEqual([row("", "")]);
    expect(withGoodBoxes([row("", "")], 5, 4)).toEqual([row("1", "")]);
    expect(goodBoxCount([row("1"), row("1", "1", 2), { ...row("1"), is_surplus: true }], 5)).toBe(3);
  });
});
