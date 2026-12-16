import { describe, expect, test } from "vitest";
import {
  buildCountCorrection, buildCountItems, canMatchSJ, countBreakdown, countFinalQuantity, countPathMapper, countReference, countResultLabel, isCountableLot,
  isCountAboveAccepted, signedQty, validateCountCorrectionReason, validateCountRows,
} from "@/features/qc/incoming/incoming-count-forms";

describe("countResultLabel", () => {
  test("labels matches_sj counts as sesuai SJ", () => {
    expect(countResultLabel({ matches_sj: true, actual_qty: 98, expected_qty: 100 })).toBe("sesuai SJ");
  });

  test("labels no-difference received counts as sesuai diterima", () => {
    expect(countResultLabel({ matches_sj: false, actual_qty: 30, expected_qty: 30 })).toBe("sesuai diterima");
  });

  test("labels other non-matches as selisih", () => {
    expect(countResultLabel({ matches_sj: false, actual_qty: 29, expected_qty: 30 })).toBe("selisih");
  });
});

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

describe("buildCountItems", () => {
  const base = { expected_lot_version: 2, choice: null as "sj" | "received" | "difference" | null, short_qty: 0, over_qty: 0, reason: "", over_receipt_reason: "" };
  const accepted = new Map([["lot-1", 100], ["lot-2", 100], ["lot-3", 100]]);

  test("sends an over-receipt reason only when the final quantity is above accepted quantity", () => {
    const result = buildCountItems([
      { ...base, lot_slug: "lot-1", choice: "difference", short_qty: 0, over_qty: 1, reason: "Lebih", over_receipt_reason: "Bonus" },
      { ...base, lot_slug: "lot-2", choice: "difference", short_qty: 1, over_qty: 0, reason: "Kurang", over_receipt_reason: "Bonus" },
    ], new Map([["lot-1", 100], ["lot-2", 100]]), accepted);
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 101, reason: "Lebih", over_receipt_reason: "Bonus" },
      { lot_slug: "lot-2", expected_lot_version: 2, matches_sj: false, actual_qty: 99, reason: "Kurang" },
    ]);
  });

  test("drops an unchosen lot", () => {
    const result = buildCountItems([{ ...base, lot_slug: "lot-1" }], new Map(), accepted);
    expect(result.items).toEqual([]);
  });

  test("a difference sends the computed quantity and trimmed reason", () => {
    const result = buildCountItems([
      { ...base, lot_slug: "lot-1" },
      { ...base, lot_slug: "lot-2", choice: "difference", short_qty: 2, reason: " Kurang 2 " },
      { ...base, lot_slug: "lot-3", choice: "difference", short_qty: 100, reason: "Rusak", over_receipt_reason: " " },
    ], new Map([["lot-2", 100], ["lot-3", 100]]), accepted);
    expect(result.items).toEqual([
      { lot_slug: "lot-2", expected_lot_version: 2, matches_sj: false, actual_qty: 98, reason: "Kurang 2" },
      { lot_slug: "lot-3", expected_lot_version: 2, matches_sj: false, actual_qty: 0, reason: "Rusak" },
    ]);
    expect(result.wireRows).toEqual([1, 2]);
  });
});

describe("count decision form mapping", () => {
  const refs = new Map([["sj-lot", 100], ["received-lot", 98], ["diff-lot", 98]]);
  const accepted = new Map([["sj-lot", 98], ["received-lot", 98], ["diff-lot", 98]]);
  const blank = { expected_lot_version: 3, choice: null as "sj" | "received" | "difference" | null, short_qty: 0, over_qty: 0, reason: "", over_receipt_reason: "" };

  test("maps the three choices and rounds the final quantity to two decimals", () => {
    const result = buildCountItems([
      { ...blank, lot_slug: "sj-lot", choice: "sj", over_receipt_reason: "Alokasi" },
      { ...blank, lot_slug: "received-lot", choice: "received" },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: 1.11, over_qty: 0.22, reason: "Selisih", over_receipt_reason: "Alokasi" },
    ], refs, accepted);
    expect(result.items).toEqual([
      { lot_slug: "sj-lot", expected_lot_version: 3, matches_sj: true, over_receipt_reason: "Alokasi" },
      { lot_slug: "received-lot", expected_lot_version: 3, matches_sj: false, actual_qty: 98 },
      { lot_slug: "diff-lot", expected_lot_version: 3, matches_sj: false, actual_qty: 97.11, reason: "Selisih" },
    ]);
  });

  test("does not send an unchosen lot", () => {
    expect(buildCountItems([{ ...blank, lot_slug: "sj-lot" }], refs, accepted).items).toEqual([]);
  });

  test("validates required choice, exclusive nonzero differences, negative values, upper bounds, and reason", () => {
    const errors = validateCountRows([
      { ...blank, lot_slug: "sj-lot" },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: 1, over_qty: 1, reason: "x" },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: 0, over_qty: 0 },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: -1, reason: "x" },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: 99, reason: "x" },
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: 1 },
      { ...blank, lot_slug: "diff-lot", choice: "difference", over_qty: -1, reason: "x" },
    ], refs);
    expect(errors).toEqual([
      { row: 1, field: "short_qty", message: "Isi Kurang atau Lebih, tidak keduanya" },
      { row: 2, field: "short_qty", message: "Isi Kurang atau Lebih" },
      { row: 2, field: "reason", message: "Alasan selisih wajib diisi" },
      { row: 3, field: "short_qty", message: "Jumlah tidak boleh negatif" },
      { row: 4, field: "short_qty", message: "Kurang maksimal 98" },
      { row: 5, field: "reason", message: "Alasan selisih wajib diisi" },
      { row: 6, field: "over_qty", message: "Jumlah tidak boleh negatif" },
    ]);
    expect(validateCountRows([{ ...blank, lot_slug: "sj-lot" }], refs)).toEqual([
      { row: null, field: "root", message: "Pilih Sesuai atau Ada Selisih pada minimal satu lot" },
    ]);
  });

  test("reports both negative quantities and the missing difference reason", () => {
    expect(validateCountRows([
      { ...blank, lot_slug: "diff-lot", choice: "difference", short_qty: -1, over_qty: -2 },
    ], refs)).toEqual([
      { row: 0, field: "short_qty", message: "Jumlah tidak boleh negatif" },
      { row: 0, field: "over_qty", message: "Jumlah tidak boleh negatif" },
      { row: 0, field: "reason", message: "Alasan selisih wajib diisi" },
    ]);
  });

  test("shares final quantity calculation with the dialog and request mapping", () => {
    expect(countFinalQuantity({ ...blank, lot_slug: "lot-1", choice: "difference", short_qty: 1.11, over_qty: 0.22 }, 100)).toBe(99.11);
    expect(countFinalQuantity({ ...blank, lot_slug: "lot-1", choice: "received" }, 98)).toBe(98);
  });
});

describe("count correction form mapping", () => {
  const row = {
    lot_slug: "lot-1",
    expected_lot_version: 4,
    choice: "difference" as const,
    short_qty: 2,
    over_qty: 0,
    reason: "",
    correction_reason: "  Hitung ulang setelah pemeriksaan  ",
    over_receipt_reason: "Sisa PO disetujui",
  };

  test("builds one replacement count and reuses the correction reason when quantity differs", () => {
    expect(buildCountCorrection(row, 30, 27)).toEqual({
      items: [{
        lot_slug: "lot-1",
        expected_lot_version: 4,
        matches_sj: false,
        actual_qty: 28,
        reason: "Hitung ulang setelah pemeriksaan",
        over_receipt_reason: "Sisa PO disetujui",
      }],
      wireRows: [0],
    });
  });

  test("does not send a replacement reason when the result matches the reference", () => {
    expect(buildCountCorrection({ ...row, short_qty: 0 }, 30, 27).items[0]).toEqual({
      lot_slug: "lot-1", expected_lot_version: 4, matches_sj: false, actual_qty: 30, over_receipt_reason: "Sisa PO disetujui",
    });
  });

  test("uses the quantity before the source count as the over-receipt bound", () => {
    expect(isCountAboveAccepted({ ...row, short_qty: 2 }, 30, 30)).toBe(false);
    expect(isCountAboveAccepted({ ...row, short_qty: 0, over_qty: 1 }, 30, 30)).toBe(true);
    expect(buildCountCorrection({ ...row, short_qty: 0, over_qty: 1 }, 30, 30).items[0]).toEqual({
      lot_slug: "lot-1", expected_lot_version: 4, matches_sj: false, actual_qty: 31,
      reason: "Hitung ulang setelah pemeriksaan", over_receipt_reason: "Sisa PO disetujui",
    });
  });

  test("sends an over-receipt reason when the field was revealed by a server error", () => {
    const countRow = { ...row, choice: "received" as const, over_receipt_reason: "PO remainder accepted" };
    expect(buildCountItems([countRow], new Map([[row.lot_slug, 30]]), new Map([[row.lot_slug, 30]]), new Set([row.lot_slug])).items[0]).toEqual({
      lot_slug: row.lot_slug,
      expected_lot_version: row.expected_lot_version,
      matches_sj: false,
      actual_qty: 30,
      over_receipt_reason: "PO remainder accepted",
    });
  });

  test("uses the shared reference mapping from the item and lot", () => {
    expect(countReference({ lots: [{}], sj_qty: 30 }, { received_qty: 28 })).toBe(30);
    expect(countReference({ lots: [{}, {}], sj_qty: 30 }, { received_qty: 28 })).toBe(28);
  });

  test("requires one correction reason", () => {
    expect(validateCountCorrectionReason("  ")).toEqual({
      field: "correction_reason", message: "Alasan koreksi wajib diisi",
    });
    expect(validateCountCorrectionReason("Pemeriksaan ulang")).toBeNull();
  });

  test.each(["count_items.0.over_receipt_reason", ["count_items", 0, "over_receipt_reason"]])(
    "maps a 422 over-receipt path to the visible field in both count dialogs",
    (path) => {
      const countMapper = countPathMapper([0], [row]);
      const correctionMapper = countPathMapper([0], [row], true);
      expect(countMapper(path as string)).toBe("rows.0.over_receipt_reason");
      expect(correctionMapper(path as string)).toBe("rows.0.over_receipt_reason");
    },
  );

  test.each(["reason", ["reason"]])("maps the top-level correction reason 422 path to the correction reason field only when correcting", (path) => {
    expect(countPathMapper([0], [row], true)(path as string)).toBe("rows.0.correction_reason");
    expect(countPathMapper([0], [row])(path as string)).toBeNull();
  });
});

describe("canMatchSJ", () => {
  // The SJ quantity belongs to the Incoming item; the API refuses matches_sj for an item with several lots.
  test("allows sesuai SJ only for an item with one lot", () => {
    expect(canMatchSJ({ lots: [{ slug: "lot-1" }] })).toBe(true);
    expect(canMatchSJ({ lots: [{ slug: "lot-1" }, { slug: "lot-2" }] })).toBe(false);
    expect(canMatchSJ({ lots: [] })).toBe(false);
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

describe("signedQty", () => {
  test.each([[60, "+60 PCS"], [-2, "−2 PCS"], [0, "0 PCS"]])("%s reads %s", (value, expected) => {
    expect(signedQty(value, "PCS")).toBe(expected);
  });
});
