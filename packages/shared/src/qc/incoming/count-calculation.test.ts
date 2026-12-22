import { describe, expect, test } from "bun:test";
import {
  boxLinesQuantity, findCountBoxIssues,
  findCountOutcomeIssue, isAboveTolerance, isWeighedCountUnit, minimumOpenedBoxes, offersFullCount, openedBoxes, needsSurplusReason, remainderBoxContent,
  resolveCountBoxLines, summarizeCountBoxes, surplusRemainder, tolerableDeficiency, toleranceLimit, type CountBoxEntry,
} from "./count-calculation.js";

const line = (box_content_qty: number, box_count: number, has_remainder_box = false) => ({ box_content_qty, box_count, has_remainder_box });
const finding = (box_count: number, content_qty: number, line_position = 1) => ({ line_position, box_count, content_qty });
const weighed = (...weights: number[]) => weights.map((weight_qty) => ({ line_position: 1, weight_qty, is_remainder_box: false }));
const summarize = (received: number, entry: Omit<CountBoxEntry, "opened_box_count">) =>
  summarizeCountBoxes(resolveCountBoxLines({ opened_box_count: 0, ...entry }, received), received);

describe("count from boxes (BR1 to BR8)", () => {
  test("AC1: equal boxes without a finding", () => {
    expect(summarize(9_000, { box_lines: [line(30, 300)] })).toMatchObject({
      total_box_count: 300, minimum_opened_box_count: 19, counted_qty: 9_000, difference_qty: 0, note: null,
    });
  });

  test("AC2: two baris isi with a finding in the second one", () => {
    const result = summarize(4_000, { box_lines: [line(30, 100), line(50, 20)], findings: [finding(1, 48, 2)] });
    expect(result).toMatchObject({ total_box_count: 120, counted_qty: 3_998, difference_qty: -2, note: "1 box (@ 48, −2)" });
    expect(result.lines.map((item) => item.normal_box_count)).toEqual([100, 19]);
  });

  test("AC4, AC8, AC13: two findings change only their own boxes, and the note names both", () => {
    const result = summarize(9_000, { box_lines: [line(30, 300)], findings: [finding(1, 28), finding(1, 31)] });
    expect(result).toMatchObject({ counted_qty: 8_999, difference_qty: -1, note: "1 box (@ 28, −2); 1 box (@ 31, +1)" });
    expect(result.lines[0]?.normal_box_count).toBe(298);
    expect(result.lines[0]?.findings.map((item) => item.effect_qty)).toEqual([-2, 1]);
  });

  test("AC6: the box sisa is the remainder of Jumlah diterima", () => {
    expect(remainderBoxContent(1_000, 30)).toBe(10);
    expect(remainderBoxContent(1_800, 30)).toBe(0);
    const result = summarize(1_000, { box_lines: [line(30, 34, true)] });
    expect(result).toMatchObject({ counted_qty: 1_000, difference_qty: 0, note: null });
    expect(result.lines[0]).toMatchObject({ remainder_qty: 10, normal_box_count: 33 });
  });

  test("AC7: 33 boxes without and with the box sisa", () => {
    expect(summarize(1_000, { box_lines: [line(30, 33)] })).toMatchObject({ counted_qty: 990, difference_qty: -10, note: "box sisa tidak ada (−10)" });
    const withRemainder = summarize(1_000, { box_lines: [line(30, 33, true)] });
    expect(withRemainder).toMatchObject({ counted_qty: 970, difference_qty: -30, note: "1 box kurang (−30)" });
    expect(withRemainder.lines[0]?.normal_box_count).toBe(32);
  });

  test("a finding with several boxes counts each box", () => {
    const result = summarize(9_000, { box_lines: [line(30, 300)], findings: [finding(3, 25)] });
    expect(result).toMatchObject({ counted_qty: 8_985, difference_qty: -15, note: "3 box (@ 25, −15)" });
    expect(result.lines[0]?.normal_box_count).toBe(297);
  });

  test("no physical box gives 0", () => {
    expect(summarize(60, { box_lines: [line(30, 0)] })).toMatchObject({
      total_box_count: 0, minimum_opened_box_count: 0, counted_qty: 0, difference_qty: -60, note: "2 box kurang (−60)",
    });
  });

  test("decimal contents stay exact (D07)", () => {
    expect(summarize(0.3, { box_lines: [line(0.1, 3)] })).toMatchObject({ counted_qty: 0.3, difference_qty: 0, note: null });
    expect(summarize(4.35, { box_lines: [line(1.45, 3)], findings: [finding(1, 1.4)] })).toMatchObject({ counted_qty: 4.3, difference_qty: -0.05 });
  });
});

describe("automatic note (BR12)", () => {
  test("AC13: one missing box, and extra boxes", () => {
    expect(summarize(9_000, { box_lines: [line(30, 299)] }).note).toBe("1 box kurang (−30)");
    expect(summarize(1_800, { box_lines: [line(30, 62)] })).toMatchObject({ difference_qty: 60, note: "2 box lebih (+60)" });
  });

  test("AC13: with two baris isi, all boxes together have one effect, then each finding", () => {
    expect(summarize(4_000, { box_lines: [line(30, 99), line(50, 20)], findings: [finding(1, 48, 2)] })).toMatchObject({
      counted_qty: 3_968, difference_qty: -32, note: "Selisih jumlah box (−30); 1 box (@ 48, −2)",
    });
  });

  test("the causes of one baris isi come in order: boxes, box sisa, findings", () => {
    expect(summarize(1_000, { box_lines: [line(30, 32)], findings: [finding(1, 28)] })).toMatchObject({
      difference_qty: -42, note: "1 box kurang (−30); box sisa tidak ada (−10); 1 box (@ 28, −2)",
    });
  });

  test("large and decimal quantities use the Indonesian format", () => {
    expect(summarize(7_200, { box_lines: [line(30, 2_400)] }).note).toBe("2.160 box lebih (+64.800)");
    expect(summarize(25, { box_lines: [line(12.5, 2)], findings: [finding(1, 12.05)] }).note).toBe("1 box (@ 12,05, −0,45)");
  });
});

describe("minimumOpenedBoxes (BR9)", () => {
  test.each([
    [1, 1], [2, 2], [3, 3], [4, 3], [20, 6], [60, 9], [240, 17], [300, 19], [1_000_000, 1_001], [1_000_001, 1_002],
  ])("AC10: %p boxes need %p", (total, expected) => expect(minimumOpenedBoxes(total)).toBe(expected));
});

describe("tolerableDeficiency (BR17)", () => {
  test.each([[5, 0.075], [12, 0.15], [25, 0.25]])("AC18: %p KG gives %p KG", (content, expected) => expect(tolerableDeficiency(content)).toBe(expected));

  // The nine steps of OIML R 87:2016 Table 1, at and just above each limit.
  test.each([
    [0.05, 0.0045], [0.06, 0.0045], [0.1, 0.0045], [0.11, 0.005], [0.2, 0.009], [0.21, 0.009], [0.3, 0.009], [0.31, 0.0093],
    [0.5, 0.015], [0.51, 0.015], [1, 0.015], [1.01, 0.016], [10, 0.15], [10.01, 0.15], [15, 0.15], [15.01, 0.151], [50, 0.5],
  ])("the steps: %p KG gives %p KG", (content, expected) => expect(tolerableDeficiency(content)).toBe(expected));

  test.each([[0.17, 0.0077], [1.23, 0.019], [15.05, 0.151]])("rounds up: %p KG gives %p KG", (content, expected) =>
    expect(tolerableDeficiency(content)).toBe(expected));
});

describe("weighed boxes (BR16 to BR21)", () => {
  const lot = (...weights: number[]) => summarize(500, { box_lines: [line(25, 20)], weights: weighed(...weights) });

  test("the unit decides, in any case", () => {
    for (const unit of ["KG", "kg", " Kg "]) expect(isWeighedCountUnit(unit)).toBe(true);
    for (const unit of ["PCS", "G", "", null, undefined]) expect(isWeighedCountUnit(unit)).toBe(false);
  });

  test("AC19: a weight within T counts as Isi per box, also at T itself", () => {
    const result = lot(24.75, 25, 25, 25, 25, 25);
    expect(result).toMatchObject({ counted_qty: 500, difference_qty: 0, note: null });
    expect(result.lines[0]).toMatchObject({ normal_box_count: 20 });
    expect(result.lines[0]?.findings[0]).toMatchObject({ tolerance_qty: 0.25, counted_content_qty: 25, effect_qty: 0 });
  });

  test("AC20: a weight beyond T counts in full, short or over", () => {
    expect(lot(24.7, 25, 25, 25, 25, 25)).toMatchObject({ counted_qty: 499.7, difference_qty: -0.3, note: "1 box (@ 24,7, −0,3)" });
    const over = lot(25.4, 25, 25, 25, 25, 25);
    expect(over).toMatchObject({ counted_qty: 500.4, difference_qty: 0.4 });
    expect(over.lines[0]).toMatchObject({ normal_box_count: 19, is_average_below: false });
  });

  test("AC21: the strong warning starts above 2 x T", () => {
    const short = lot(24.4, 25, 25, 25, 25, 25);
    expect(short.counted_qty).toBe(499.4);
    expect(short.lines[0]?.findings[0]?.is_strong_shortage).toBe(true);
    const limit = lot(24.5, 25, 25, 25, 25, 25);
    expect(limit.counted_qty).toBe(499.5);
    expect(limit.lines[0]?.findings[0]?.is_strong_shortage).toBe(false);
    expect(lot(25.6).lines[0]?.findings[0]?.is_strong_shortage).toBe(false);
  });

  test("AC22: the average warns and does not change the quantity", () => {
    const result = lot(24.8, 24.8, 24.9, 25, 25, 24.8);
    expect(result.counted_qty).toBe(500);
    expect(result.lines[0]).toMatchObject({ average_weight_qty: 24.88, is_average_below: true });
  });

  test("no weight gives no average and no warning", () => {
    expect(lot().lines[0]).toMatchObject({ average_weight_qty: null, is_average_below: false });
  });

  test("AC57: a weighed box sisa has its own reference and T, and stays out of the average", () => {
    const result = summarize(10, { box_lines: [line(25, 1, true)], weights: [{ line_position: 1, weight_qty: 9.9, is_remainder_box: true }] });
    expect(result).toMatchObject({ counted_qty: 10, difference_qty: 0, note: null });
    expect(result.lines[0]).toMatchObject({ remainder_qty: 10, normal_box_count: 0, average_weight_qty: null, is_average_below: false });
    expect(result.lines[0]?.findings[0]).toMatchObject({ is_remainder_box: true, tolerance_qty: 0.15 });
    expect(summarize(10, { box_lines: [line(25, 1, true)], weights: [{ line_position: 1, weight_qty: 9.5, is_remainder_box: true }] }))
      .toMatchObject({ counted_qty: 9.5, difference_qty: -0.5, note: "1 box sisa (@ 9,5, −0,5)" });
  });
});

describe("openedBoxes (final-decision BR1)", () => {
  test.each([
    ["the formula", 21, 0, 6], ["fewer differing boxes than the formula", 21, 5, 6], ["more differing boxes than the formula", 21, 8, 8],
    ["never more than the boxes", 21, 30, 21], ["one box", 1, 0, 1], ["no box", 0, 0, 0],
  ])("%s", (_name, total, findings, expected) => {
    expect(openedBoxes(total, findings)).toBe(expected);
  });
});

describe("findCountBoxIssues", () => {
  const pcs = { unit: "PCS", received_qty: 1_800 };
  const pathsOf = (entry: CountBoxEntry, lot: Parameters<typeof findCountBoxIssues>[1]) => findCountBoxIssues(entry, lot).map((issue) => issue.path.join("."));

  test("final-decision BR1: fewer opened boxes than the minimum are refused", () => {
    expect(pathsOf({ box_lines: [line(30, 60)], opened_box_count: 9 }, pcs)).toEqual([]);
    expect(findCountBoxIssues({ box_lines: [line(30, 60)], opened_box_count: 8 }, pcs)).toEqual([{ path: ["opened_box_count"], message: "Minimal 9 box dibuka" }]);
  });

  test("final-decision BR1: more opened boxes than the formula are refused, except for the boxes with other contents", () => {
    expect(findCountBoxIssues({ box_lines: [line(30, 60)], opened_box_count: 10 }, pcs)).toEqual([{ path: ["opened_box_count"], message: "Jumlah box dibuka harus 9" }]);
    expect(pathsOf({ box_lines: [line(30, 60)], opened_box_count: 12, findings: [finding(12, 29)] }, pcs)).toEqual([]);
    expect(pathsOf({ box_lines: [line(25, 20)], opened_box_count: 7, weights: weighed(25, 25, 25, 25, 25, 25, 24) }, { unit: "KG", received_qty: 500 })).toEqual(["opened_box_count"]);
  });

  test("BR5: no box sisa when Jumlah diterima divides evenly", () => {
    expect(pathsOf({ box_lines: [line(30, 60, true)], opened_box_count: 9 }, pcs)).toEqual(["box_lines.0.has_remainder_box"]);
  });

  test("BR16: a KG lot has one weight per opened box and no finding, another unit has no weight", () => {
    const kg = { unit: "kg", received_qty: 100 };
    expect(pathsOf({ box_lines: [line(25, 4)], opened_box_count: 3, weights: weighed(25, 25, 25) }, kg)).toEqual([]);
    expect(pathsOf({ box_lines: [line(25, 4)], opened_box_count: 3, weights: weighed(25, 25) }, kg)).toEqual(["weights"]);
    expect(pathsOf({ box_lines: [line(25, 4)], opened_box_count: 3, weights: weighed(25, 25, 25), findings: [finding(1, 24)] }, kg)).toEqual(["findings"]);
    expect(pathsOf({ box_lines: [line(30, 60)], opened_box_count: 9, weights: weighed(30) }, pcs)).toEqual(["weights"]);
  });
});

describe("110% and the PO remainder (BR23 to BR25)", () => {
  test("AC26: above 110% of Jumlah diterima", () => {
    expect(toleranceLimit(7_200)).toBe(7_920);
    expect(toleranceLimit(0.15)).toBe(0.16);
    expect(isAboveTolerance(7_920, 7_200)).toBe(false);
    expect(isAboveTolerance(7_950, 7_200)).toBe(true);
    expect(isAboveTolerance(72_000, 7_200)).toBe(true);
    expect(isAboveTolerance(1.1, 1)).toBe(false);
  });

  const item = { net_ordered_qty: 9_000, received_qty: 1_800, settled_missing_qty: 0, waiting_incoming_qty: 0, uncounted_received_qty: 0, own_difference_qty: 0 };

  test("quantities that other shipments hold leave no remainder", () => {
    const waiting = surplusRemainder({ ...item, waiting_incoming_qty: 7_200 });
    expect(waiting).toBe(0);
    expect(needsSurplusReason(60, waiting)).toBe(true);
    expect(surplusRemainder({ ...item, uncounted_received_qty: 7_200 })).toBe(0);
    expect(surplusRemainder({ ...item, received_qty: 9_100 })).toBe(0);
  });

  test("a surplus within the remainder needs no typed reason", () => {
    const remainder = surplusRemainder(item);
    expect(remainder).toBe(7_200);
    expect(needsSurplusReason(60, remainder)).toBe(false);
    expect(needsSurplusReason(0, 0)).toBe(false);
    expect(needsSurplusReason(-2, 0)).toBe(false);
  });

  test("AC58: a quantity closed as missing in the old flow leaves no remainder", () => {
    const remainder = surplusRemainder({ ...item, net_ordered_qty: 1_000, received_qty: 800, settled_missing_qty: 200 });
    expect(remainder).toBe(0);
    expect(needsSurplusReason(10, remainder)).toBe(true);
  });

  test("a correction does not count its own Selisih twice", () => {
    const remainder = surplusRemainder({ ...item, received_qty: 1_860, waiting_incoming_qty: 7_140, own_difference_qty: 60 });
    expect(remainder).toBe(60);
    expect(needsSurplusReason(60, remainder)).toBe(false);
    expect(needsSurplusReason(61, remainder)).toBe(true);
  });
});

test("a difference needs an outcome, and a count without one is a Release (final-decision BR4, AC3)", () => {
  expect(findCountOutcomeIssue(undefined, -2)?.path).toEqual(["outcome"]);
  expect(findCountOutcomeIssue(undefined, 2)?.path).toEqual(["outcome"]);
  for (const outcome of ["RECHECK", "HOLD", "RELEASED"] as const) expect(findCountOutcomeIssue(outcome, -2)).toBeNull();
  expect(findCountOutcomeIssue(undefined, 0)).toBeNull();
  expect(findCountOutcomeIssue("RELEASED", 0)).toBeNull();
  for (const outcome of ["RECHECK", "HOLD"] as const) expect(findCountOutcomeIssue(outcome, 0)?.path).toEqual(["outcome"]);
});

describe("boxLinesQuantity (final-decision BR22)", () => {
  test("10 box @ 200 and 11 box @ 100 are 3.100", () => {
    expect(boxLinesQuantity([{ box_content_qty: 200, box_count: 10 }, { box_content_qty: 100, box_count: 11 }])).toBe(3_100);
  });

  test("decimals add up without a float error, and no line is 0", () => {
    expect(boxLinesQuantity([{ box_content_qty: 0.1, box_count: 3 }, { box_content_qty: 24.75, box_count: 2 }])).toBe(49.8);
    expect(boxLinesQuantity([])).toBe(0);
  });
});

describe("full count (full-inspection BR4, BR8, A3)", () => {
  const lot = { unit: "PCS", received_qty: 1_000 };
  const boxes = { box_lines: [line(25, 40)] };

  test("AC10: 40 opened boxes that hold 995 give a shortage of 5; AC26: 996 give 4", () => {
    const full = { ...boxes, opened_box_count: 40, full_count: true, findings: [finding(1, 20)] };
    expect(findCountBoxIssues(full, lot)).toEqual([]);
    expect(summarize(1_000, full)).toMatchObject({ counted_qty: 995, difference_qty: -5 });
    expect(summarize(1_000, { ...boxes, findings: [finding(1, 21)] })).toMatchObject({ counted_qty: 996, difference_qty: -4 });
  });

  test("AC11: a full count opens every box; without the flag the formula stays", () => {
    expect(findCountBoxIssues({ ...boxes, opened_box_count: 8, full_count: true }, lot)).toEqual([{ path: ["opened_box_count"], message: "Semua 40 box harus dibuka" }]);
    expect(findCountBoxIssues({ ...boxes, opened_box_count: 8 }, lot)).toEqual([]);
    expect(findCountBoxIssues({ ...boxes, opened_box_count: 40 }, lot).map((issue) => issue.path.join("."))).toEqual(["opened_box_count"]);
    expect(findCountBoxIssues({ box_lines: [line(25, 0)], opened_box_count: 0, full_count: true }, lot)).toEqual([]);
  });

  test("a full count of a KG lot weighs every box", () => {
    const full = { box_lines: [line(25, 4)], opened_box_count: 4, full_count: true };
    expect(findCountBoxIssues({ ...full, weights: weighed(25, 25, 25, 25) }, { unit: "KG", received_qty: 100 })).toEqual([]);
    expect(findCountBoxIssues({ ...full, weights: weighed(25, 25, 25) }, { unit: "KG", received_qty: 100 }).map((issue) => issue.path[0])).toEqual(["weights"]);
  });

  test("AC5, AC29 (BR4, A3): the offer needs a closed box, and at most 500 boxes of a KG lot", () => {
    expect(offersFullCount({ total_box_count: 3, opened_box_count: 3, unit: "PCS" })).toBe(false);
    expect(offersFullCount({ total_box_count: 40, opened_box_count: 8, unit: "PCS" })).toBe(true);
    expect(offersFullCount({ total_box_count: 40, opened_box_count: 40, unit: "PCS" })).toBe(false);
    expect(offersFullCount({ total_box_count: 500, opened_box_count: 24, unit: "kg" })).toBe(true);
    expect(offersFullCount({ total_box_count: 501, opened_box_count: 24, unit: "KG" })).toBe(false);
    expect(offersFullCount({ total_box_count: 501, opened_box_count: 24, unit: null })).toBe(true);
    // A count from before lot-inspection has no opened boxes, so nothing proves a closed one.
    expect(offersFullCount({ total_box_count: 40, opened_box_count: null, unit: "PCS" })).toBe(false);
  });
});
