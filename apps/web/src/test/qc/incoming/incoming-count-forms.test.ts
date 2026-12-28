import { describe, expect, test } from "vitest";
import { correctionNeedsRelease, countBoxText, countColumns, countLots, countResultText, isCountableLot, openedBoxFormula } from "@/features/qc/incoming/incoming-count-forms";
import { formatSignedQuantity } from "@/lib/utils";
import { incomingWith, lotOf, wireCount, wireLot } from "./decision.fixtures";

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

describe("countColumns", () => {
  const found = (box_count: number, content_qty: number, effect_qty: number, is_remainder_box = false) => ({ box_count, content_qty, effect_qty, is_remainder_box });

  test("a box that misses pcs is a issue box, and a weight within T is a normal box (BR4, BR18, final-decision BR2)", () => {
    expect(countColumns([
      { box_content_qty: 25, normal_box_count: 18, remainder_qty: 10, findings: [found(1, 24.7, -0.3), found(1, 24.9, 0)] },
      { box_content_qty: 50, normal_box_count: 0, remainder_qty: null, findings: [found(2, 48, -4), found(1, 51, 1)] },
    ], -3.3)).toEqual({
      good_boxes: 20, reject_boxes: 3, reject_content_qty: 120.7, box_difference_qty: 0, good_rows: [
        { box_count: 18, content_qty: 25, quantity: 450 }, { box_count: 1, content_qty: 24.7, quantity: 24.7 }, { box_count: 1, content_qty: 10, quantity: 10 },
        { box_count: 2, content_qty: 48, quantity: 96 }, { box_count: 1, content_qty: 51, quantity: 51 },
      ],
    });
  });

  test("a box sisa with other contents replaces the expected one, and a missing box has its own difference", () => {
    expect(countColumns([{ box_content_qty: 25, normal_box_count: 19, remainder_qty: 15, findings: [found(1, 14, -1, true)] }], -26))
      .toMatchObject({ good_boxes: 19, reject_boxes: 1, box_difference_qty: -25, good_rows: [{ content_qty: 25 }, { content_qty: 14 }] });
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

describe("final-decision: Good, Issue, the box formula, and the checks of a lot", () => {
  test("a box of 25 that holds 23 gives a issue of 2 pcs only (BR3)", () => {
    expect(countResultText(1_000, 998, "Pcs")).toBe("Good 998 Pcs · Issue 2 Pcs");
    expect(countResultText(1_000, 1_000, "Pcs")).toBe("Good 1.000 Pcs · Issue 0 Pcs");
    expect(countResultText(1_000, 1_005, "Pcs")).toBe("Good 1.005 Pcs · Lebih 5 Pcs");
  });

  test.each([
    [36, 7, 7, "√36 + 1 = 7 box"], [40, 8, 8, "√40 + 1 = 8 box, dibulatkan ke atas"], [1, 1, 1, "Semua box dibuka: 1 box"], [21, 6, 8, "Naik dari 6 box karena 8 box tidak sesuai"],
  ])("%i box shows how the number is made (BR1)", (boxes, minimum, opened, expected) => {
    expect(openedBoxFormula(boxes, minimum, opened)).toBe(expected);
  });

  const count = (slug: string, outcome: string, fields = {}) => wireCount(slug, { outcome, ...fields });
  const lotsOf = (counts: ReturnType<typeof count>[], corrected?: string) => countLots(incomingWith([wireLot("lot-1", { counted_at: null, hold_qty: 0, counts })]), corrected);

  test("each Cek ulang takes one of the 3, and the count after a HOLD knows its quantity (BR5, BR35)", () => {
    expect(lotsOf([])[0]).toMatchObject({ check_number: 1, rechecks_left: 3, held_qty: undefined });
    expect(lotsOf([count("c-1", "RECHECK"), count("c-2", "RECHECK")])[0]).toMatchObject({ check_number: 3, rechecks_left: 1, held_qty: undefined });
    const held = lotsOf([count("c-1", "RECHECK"), count("c-2", "HOLD", { ba_number: "BAK-202612-00001" })])[0];
    expect(held).toMatchObject({ held_qty: 998, hold: { slug: "c-2", ba_number: "BAK-202612-00001" } });
    // "Koreksi Hitung" of the Release after a HOLD opens that HOLD again, so the same quantity needs its reason again.
    expect(lotsOf([count("c-1", "HOLD"), count("c-2", "RELEASED")], "c-2")[0]).toMatchObject({ held_qty: 998, hold: undefined });
    expect(lotsOf([count("c-1", "RELEASED")], "c-1")[0]).toMatchObject({ held_qty: undefined });
    expect(lotsOf([count("c-1", "RECHECK", { reversed: true })])[0]).toMatchObject({ check_number: 1, rechecks_left: 3 });
  });

  test("full-inspection BR8: a full count shows that every box is opened", () => {
    expect(openedBoxFormula(40, 40, 40)).toBe("Semua box dibuka: 40 box");
  });

  const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };

  test("full-inspection: a HOLD with an order waits for its full count, and a plain HOLD can move to one (BR5, BR13, AC29)", () => {
    expect(lotsOf([])[0]).toMatchObject({ full_count: false, can_order_full_count: false });
    expect(lotsOf([count("c-1", "HOLD")])[0]).toMatchObject({ full_count: false, can_order_full_count: true });
    expect(lotsOf([count("c-1", "HOLD", { opened_box_count: 40 })])[0]).toMatchObject({ full_count: false, can_order_full_count: false });
    expect(lotsOf([count("c-1", "HOLD", { full_inspection: order })])[0]).toMatchObject({ full_count: true, can_order_full_count: false, hold: { slug: "c-1" } });
    expect(lotsOf([count("c-1", "HOLD", { full_inspection: order, reversed: true })])[0]).toMatchObject({ full_count: false, can_order_full_count: false });
  });

  test("full-inspection AC26: the replacement is a full count for a full count, and when the correction opens an order again", () => {
    const held = count("c-1", "HOLD", { full_inspection: order });
    expect(lotsOf([held, count("c-2", "RELEASED", { full_count: true, opened_box_count: 40 })], "c-2")[0]).toMatchObject({ full_count: true, hold: undefined, can_order_full_count: false });
    // FE-r1 F5: the Release without a result answered the order, so its correction makes the lot wait for the full count again.
    expect(lotsOf([held, count("c-2", "RELEASED")], "c-2")[0]).toMatchObject({ full_count: true, hold: undefined, can_order_full_count: false });
    expect(lotsOf([count("c-1", "HOLD"), count("c-2", "RELEASED")], "c-2")[0]).toMatchObject({ full_count: false });
    expect(lotsOf([count("c-1", "HOLD", { full_inspection: order, reversed: true }), count("c-2", "RELEASED")], "c-2")[0]).toMatchObject({ full_count: false });
  });

  test("full-inspection BR18: only the newest active count that waits for its full count needs the release key to be corrected", () => {
    /** The slugs of the counts whose correction needs the key. */
    const guarded = (counts: ReturnType<typeof count>[]) => {
      const lot = lotOf({ counted_at: null, counts });
      return lot.counts.filter((entry) => correctionNeedsRelease(lot, entry)).map((entry) => entry.slug);
    };
    const held = count("c-1", "HOLD", { full_inspection: order });
    expect(guarded([held])).toEqual(["c-1"]);
    expect(guarded([count("c-0", "RECHECK"), { ...held, full_inspection: { ...order, at_check: false } }])).toEqual(["c-1"]);
    expect(guarded([count("c-1", "HOLD")])).toEqual([]);
    expect(guarded([held, count("c-2", "RELEASED", { full_count: true })])).toEqual([]);
    expect(guarded([held, count("c-2", "RELEASED")])).toEqual([]);
    // The correction of the result opens the order again.
    expect(guarded([held, count("c-2", "RELEASED", { reversed: true })])).toEqual(["c-1"]);
    expect(guarded([{ ...held, reversed: true }, count("c-2", "HOLD")])).toEqual([]);
  });
});
