import { describe, expect, test } from "bun:test";
import { RequestQCIncomingCountCorrectionSchema, RequestQCIncomingCountSchema } from "./incoming-count.schema.js";

const line = (box_content_qty: number, box_count: number, has_remainder_box = false) => ({ box_content_qty, box_count, has_remainder_box });
const finding = (box_count: number, content_qty: number, line_position = 1) => ({ line_position, box_count, content_qty });
const weight = (weight_qty: number, is_remainder_box = false, line_position = 1) => ({ line_position, weight_qty, is_remainder_box });
// The lot of AC1: 300 box @ 30, 19 opened.
const item = { lot_slug: "lot-a", expected_lot_version: 1, box_lines: [line(30, 300)], opened_box_count: 19 };
const body = (...items: unknown[]) => ({
  expected_version: 2, expected_po_version: 3, idempotency_key: "6f1d2c3b-0000-4000-8000-000000000001", count_items: items,
});
const pathsOf = (value: unknown): string[] => {
  const result = RequestQCIncomingCountSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
};

describe("RequestQCIncomingCountSchema", () => {
  test("accepts the box entry of AC1, AC2, AC4, and AC6", () => {
    expect(pathsOf(body(item))).toEqual([]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 100), line(50, 20)], findings: [finding(1, 48, 2)] }))).toEqual([]);
    expect(pathsOf(body({ ...item, findings: [finding(1, 28), finding(1, 31)] }))).toEqual([]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 34, true)], opened_box_count: 7 }))).toEqual([]);
  });

  test("accepts the weights of a KG lot, the reasons, and the confirmation", () => {
    expect(pathsOf(body({
      ...item, box_lines: [line(25, 1, true)], opened_box_count: 1, weights: [weight(9.9, true)],
      over_receipt_reason: "Bonus supplier", confirm_over_tolerance: true,
    }))).toEqual([]);
  });

  test("accepts a lot without a physical box", () => {
    expect(pathsOf(body({ ...item, box_lines: [line(30, 0)], opened_box_count: 0 }))).toEqual([]);
  });

  test("needs the number of opened boxes (AC3, BR2)", () => {
    const { opened_box_count: _opened, ...without } = item;
    expect(pathsOf(body(without))).toEqual(["count_items.0.opened_box_count"]);
  });

  test("refuses a finding with the contents of Isi per box (AC5, BR3)", () => {
    expect(pathsOf(body({ ...item, findings: [finding(1, 30)] }))).toEqual(["count_items.0.findings.0.content_qty"]);
  });

  test("refuses more finding boxes than opened or physical boxes (BR8)", () => {
    expect(pathsOf(body({ ...item, opened_box_count: 2, findings: [finding(3, 28)] }))).toEqual(["count_items.0.opened_box_count"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 2), line(50, 20)], findings: [finding(3, 28)] }))).toEqual(["count_items.0.findings.0.box_count"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 2, true)], opened_box_count: 2, findings: [finding(2, 28)] }))).toEqual(["count_items.0.findings.0.box_count"]);
  });

  test("refuses more opened boxes than physical boxes", () => {
    expect(pathsOf(body({ ...item, opened_box_count: 301 }))).toEqual(["count_items.0.opened_box_count"]);
  });

  test("takes a box sisa only with one baris isi that has a box (BR5)", () => {
    expect(pathsOf(body({ ...item, box_lines: [line(30, 100, true), line(50, 20)] }))).toEqual(["count_items.0.box_lines.0.has_remainder_box"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 0, true)], opened_box_count: 0 }))).toEqual(["count_items.0.box_lines.0.has_remainder_box"]);
  });

  test("refuses a position without a baris isi", () => {
    expect(pathsOf(body({ ...item, findings: [finding(1, 28, 2)] }))).toEqual(["count_items.0.findings.0.line_position"]);
    expect(pathsOf(body({ ...item, weights: [weight(28, false, 2)] }))).toEqual(["count_items.0.weights.0.line_position"]);
  });

  test("takes one weighed box sisa, and only when the box sisa exists", () => {
    expect(pathsOf(body({ ...item, weights: [weight(9.9, true)] }))).toEqual(["count_items.0.weights.0.is_remainder_box"]);
    expect(pathsOf(body({ ...item, box_lines: [line(25, 5, true)], opened_box_count: 2, weights: [weight(9.9, true), weight(9.8, true)] })))
      .toEqual(["count_items.0.weights.1.is_remainder_box"]);
    expect(pathsOf(body({ ...item, box_lines: [line(25, 1)], opened_box_count: 1, weights: [weight(25), weight(25)] }))).toEqual(["count_items.0.weights.1.weight_qty"]);
  });

  test.each([
    ["matches_delivery_note", true], ["actual_qty", 9_000], ["reason", "Kurang 2"], ["counted_qty", 9_000], ["difference_qty", 0],
    ["minimum_opened_box_count", 19], ["note", "1 box kurang"],
  ])("refuses the typed or computed value %s (AC12, AB1)", (key, value) => {
    expect(RequestQCIncomingCountSchema.safeParse(body({ ...item, [key]: value })).success).toBe(false);
  });

  test("refuses a computed value in a baris isi, a finding, or a weight (AB1)", () => {
    expect(RequestQCIncomingCountSchema.safeParse(body({ ...item, box_lines: [{ ...line(30, 300), remainder_qty: 10 }] })).success).toBe(false);
    expect(RequestQCIncomingCountSchema.safeParse(body({ ...item, findings: [{ ...finding(1, 28), effect_qty: -2 }] })).success).toBe(false);
    expect(RequestQCIncomingCountSchema.safeParse(body({ ...item, weights: [{ ...weight(25), tolerance_qty: 1 }] })).success).toBe(false);
  });

  test("takes exactly one lot (DEC22)", () => {
    expect(pathsOf(body())).toEqual(["count_items"]);
    expect(pathsOf(body(item, { ...item, lot_slug: "lot-b" }))).toEqual(["count_items"]);
  });

  test("bounds the rows and the boxes", () => {
    expect(pathsOf(body({ ...item, box_lines: [], opened_box_count: 0 }))).toEqual(["count_items.0.box_lines"]);
    expect(pathsOf(body({ ...item, box_lines: Array.from({ length: 20 }, () => line(30, 1)) }))).toEqual([]);
    expect(pathsOf(body({ ...item, box_lines: Array.from({ length: 21 }, () => line(30, 1)) }))).toEqual(["count_items.0.box_lines"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 100_001)] }))).toEqual(["count_items.0.box_lines.0.box_count"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 100_000)], opened_box_count: 501, findings: Array.from({ length: 501 }, () => finding(1, 28)) })))
      .toEqual(["count_items.0.findings"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 100_000)], opened_box_count: 501, weights: Array.from({ length: 501 }, () => weight(30)) })))
      .toEqual(["count_items.0.weights"]);
  });

  test("bounds the decimals and the reasons", () => {
    expect(pathsOf(body({ ...item, box_lines: [line(30.001, 300)] }))).toEqual(["count_items.0.box_lines.0.box_content_qty"]);
    expect(pathsOf(body({ ...item, box_lines: [line(30, 300.5)] }))).toEqual(["count_items.0.box_lines.0.box_count"]);
    expect(pathsOf(body({ ...item, over_receipt_reason: " " }))).toEqual(["count_items.0.over_receipt_reason"]);
    expect(pathsOf(body({ ...item, over_receipt_reason: "x".repeat(501) }))).toEqual(["count_items.0.over_receipt_reason"]);
    expect(pathsOf(body({ ...item, over_receipt_reason: "a\u0000b" }))).toEqual(["count_items.0.over_receipt_reason"]);
  });
});

describe("RequestQCIncomingCountCorrectionSchema", () => {
  const correction = { ...body(item), correction_kind: "COUNT", source_event_slug: "qcc-a", reason: "Salah hitung" };

  test("carries the new box entry, and may only reverse the count", () => {
    expect(RequestQCIncomingCountCorrectionSchema.safeParse(correction).success).toBe(true);
    const { count_items: _items, ...reversal } = correction;
    expect(RequestQCIncomingCountCorrectionSchema.safeParse(reversal).success).toBe(true);
  });

  test("needs the reason, the kind COUNT, and the PO version", () => {
    for (const change of [{ reason: undefined }, { reason: " " }, { correction_kind: "DECISION" }, { expected_po_version: undefined }]) {
      expect(RequestQCIncomingCountCorrectionSchema.safeParse({ ...correction, ...change }).success).toBe(false);
    }
  });

  test("refuses a second lot and a typed quantity", () => {
    expect(RequestQCIncomingCountCorrectionSchema.safeParse({ ...correction, count_items: [item, { ...item, lot_slug: "lot-b" }] }).success).toBe(false);
    expect(RequestQCIncomingCountCorrectionSchema.safeParse({ ...correction, count_items: [{ ...item, actual_qty: 9_000 }] }).success).toBe(false);
  });
});

describe("hold_action of a count (form-templates BR2, BR6, AC3, AC20)", () => {
  const texts = { root_cause: " Segel box rusak ", corrective_action: null, preventive_action: "" };

  test("a Hold takes it, and it is optional; a blank text becomes null", () => {
    const parsed = RequestQCIncomingCountSchema.safeParse(body({ ...item, outcome: "HOLD", hold_action: texts }));
    expect(parsed.data?.count_items[0]?.hold_action).toEqual({ root_cause: "Segel box rusak", corrective_action: null, preventive_action: null });
    expect(pathsOf(body({ ...item, outcome: "HOLD" }))).toEqual([]);
    expect(pathsOf(body({ ...item, outcome: "HOLD", hold_action: {} }))).toEqual([]);
  });

  test.each([{ outcome: "RELEASED" }, { outcome: "RECHECK" }, {}])("another outcome refuses it: %p", (outcome) => {
    expect(pathsOf(body({ ...item, ...outcome, hold_action: texts }))).toEqual(["count_items.0.hold_action"]);
  });

  test("a text above 2.000 characters, a NUL character, and an unknown key are refused at their field", () => {
    const hold = (hold_action: unknown) => pathsOf(body({ ...item, outcome: "HOLD", hold_action }));
    expect(hold({ root_cause: "a".repeat(2_001) })).toEqual(["count_items.0.hold_action.root_cause"]);
    expect(hold({ preventive_action: `a${String.fromCharCode(0)}` })).toEqual(["count_items.0.hold_action.preventive_action"]);
    expect(hold({ revision: 2 })).toEqual(["count_items.0.hold_action"]);
  });

  test("a count correction takes it with its new count (AC6)", () => {
    const correction = {
      ...body({ ...item, outcome: "HOLD", hold_action: texts }), correction_kind: "COUNT", source_event_slug: "count-a", reason: "Salah hitung",
    };
    expect(RequestQCIncomingCountCorrectionSchema.safeParse(correction).success).toBe(true);
  });
});
