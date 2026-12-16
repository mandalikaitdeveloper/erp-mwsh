import { describe, expect, test } from "vitest";
import { countBoxText, countBreakdown, isCountableLot } from "@/features/qc/incoming/incoming-count-forms";
import { formatSignedQuantity } from "@/lib/utils";

describe("isCountableLot", () => {
  const lot = {
    slug: "lot-1",
    counted_at: null,
    corrections: [],
  };

  test("accepts an uncounted lot without a RECEIVE correction", () => {
    expect(isCountableLot(lot)).toBe(true);
  });

  test("rejects a lot with a matching RECEIVE correction", () => {
    expect(isCountableLot({
      ...lot,
      corrections: [{
        kind: "RECEIVE",
        source_event_slug: "lot-1",
      }],
    })).toBe(false);
  });

  test("rejects a lot counted or corrected for another event", () => {
    expect(isCountableLot({ ...lot, counted_at: new Date("2026-10-17T11:00:00.000Z") })).toBe(false);
    expect(isCountableLot({
      ...lot,
      corrections: [{ kind: "RECEIVE", source_event_slug: "other-lot" }],
    })).toBe(true);
  });
});

describe("countBreakdown", () => {
  const found = (box_count: number, content_qty: number, effect_qty: number, is_remainder_box = false) => ({ box_count, content_qty, effect_qty, is_remainder_box });

  test("lists the normal boxes, the boxes that change the quantity, and the box sisa once (BR4, BR5, BR18)", () => {
    expect(countBreakdown([
      { box_content_qty: 25, normal_box_count: 18, remainder_qty: 10, findings: [found(1, 24.7, -0.3), found(1, 24.9, 0)] },
      { box_content_qty: 50, normal_box_count: 0, remainder_qty: null, findings: [found(2, 48, -4)] },
    ])).toEqual([
      { kind: "Box normal", box_count: 18, content_qty: 25, quantity: 450 }, { kind: "Temuan", box_count: 1, content_qty: 24.7, quantity: 24.7 },
      { kind: "Box sisa", box_count: 1, content_qty: 10, quantity: 10 }, { kind: "Temuan", box_count: 2, content_qty: 48, quantity: 96 },
    ]);
  });

  test("a box sisa with other contents replaces the expected one", () => {
    expect(countBreakdown([{ box_content_qty: 25, normal_box_count: 19, remainder_qty: 15, findings: [found(1, 14, -1, true)] }]).map((row) => [row.kind, row.content_qty]))
      .toEqual([["Box normal", 25], ["Box sisa", 14]]);
  });
});

describe("formatSignedQuantity", () => {
  test.each([[60, "+60 PCS"], [-2, "−2 PCS"], [0, "0 PCS"]])("%s reads %s", (value, expected) => {
    expect(formatSignedQuantity(value, "PCS")).toBe(expected);
  });
});

describe("countBoxText", () => {
  test("names the boxes of one baris isi", () => {
    expect(countBoxText([{ box_content_qty: 30, box_count: 300, remainder_qty: null }])).toBe("300 box fisik (300 @ 30)");
  });

  test("counts the box sisa as one of the physical boxes", () => {
    expect(countBoxText([{ box_content_qty: 30, box_count: 34, remainder_qty: 10 }])).toBe("34 box fisik (34 @ 30, box sisa 10)");
  });

  test("adds the boxes of each baris isi", () => {
    expect(countBoxText([
      { box_content_qty: 50, box_count: 60, remainder_qty: null }, { box_content_qty: 40, box_count: 20, remainder_qty: null },
    ])).toBe("80 box fisik (60 @ 50, 20 @ 40)");
  });
});
