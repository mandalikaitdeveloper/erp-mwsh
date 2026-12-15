import { describe, expect, test } from "vitest";
import {
  buildCountItems,
  buildCountCorrection,
  countFinalQuantity,
  buildDecisionItems,
  buildReceiveItems,
  canMatchSJ,
  countReference,
  isCountAboveAccepted,
  countResultLabel,
  isCountableLot,
  itemQtyIssue,
  decisionGoodAfterReject,
  holdAfterDecision,
  SJ_FILE_REQUIRED_MESSAGE,
  validateCountRows,
  validateCountCorrectionReason,
  countPathMapper,
  updateDecisionReject,
  validateArrivalFile,
} from "@/features/qc/incoming/incoming-forms";

const fileOf = (name: string, size: number, type: string): File => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const MB = 1024 * 1024;
const pdf = (name: string, size = 10) => fileOf(name, size, "application/pdf");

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

describe("validateArrivalFile", () => {
  const none = { sj: [] as File[], packing_list: [] as File[] };

  test("accepts PDF, JPEG, PNG, and WebP up to 50 MB", () => {
    expect(validateArrivalFile(pdf("a.pdf", 50 * MB), none, "sj")).toBeNull();
    expect(validateArrivalFile(fileOf("a.jpg", 5, "image/jpeg"), none, "sj")).toBeNull();
    expect(validateArrivalFile(fileOf("a.png", 5, "image/png"), none, "packing_list")).toBeNull();
    expect(validateArrivalFile(fileOf("a.webp", 5, "image/webp"), none, "packing_list")).toBeNull();
  });

  test("refuses another type with the ui.md wording", () => {
    expect(validateArrivalFile(fileOf("a.html", 5, "text/html"), none, "sj")).toBe("Tipe file harus PDF, JPG, PNG, atau WebP");
  });

  test("refuses a file over 50 MB and an empty file", () => {
    expect(validateArrivalFile(pdf("big.pdf", 50 * MB + 1), none, "sj")).toBe("Ukuran file maksimal 50 MB");
    expect(validateArrivalFile(pdf("empty.pdf", 0), none, "sj")).toBe("File kosong");
  });

  test("refuses the sixth file across both areas", () => {
    const current = { sj: [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf")], packing_list: [pdf("4.pdf"), pdf("5.pdf")] };
    const message = "Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.";
    expect(validateArrivalFile(pdf("6.pdf"), current, "sj")).toBe(message);
    expect(validateArrivalFile(pdf("6.pdf"), current, "packing_list")).toBe(message);
  });

  test("accepts the fifth file", () => {
    const current = { sj: [pdf("1.pdf"), pdf("2.pdf")], packing_list: [pdf("3.pdf"), pdf("4.pdf")] };
    expect(validateArrivalFile(pdf("5.pdf"), current, "sj")).toBeNull();
  });

  test("the fifth Packing List file is accepted: one arrival area holds 5 files of both kinds (QC_ARRIVAL_MAX_FILES)", () => {
    const current = { sj: [] as File[], packing_list: [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf"), pdf("4.pdf")] };
    expect(validateArrivalFile(pdf("5.pdf"), current, "packing_list")).toBeNull();
    expect(validateArrivalFile(pdf("5.pdf"), current, "sj")).toBeNull();
  });

  test("refuses a file that brings the total over 100 MB, and accepts one that reaches exactly 100 MB", () => {
    const current = { sj: [pdf("1.pdf", 50 * MB)], packing_list: [pdf("2.pdf", 40 * MB)] };
    expect(validateArrivalFile(pdf("3.pdf", 10 * MB + 1), current, "sj")).toBe(
      "Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.",
    );
    expect(validateArrivalFile(pdf("3.pdf", 10 * MB), current, "sj")).toBeNull();
  });

  test("checks the type before the size and the count", () => {
    const current = { sj: [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf"), pdf("4.pdf"), pdf("5.pdf")], packing_list: [] as File[] };
    expect(validateArrivalFile(fileOf("a.html", 60 * MB, "text/html"), current, "sj")).toBe("Tipe file harus PDF, JPG, PNG, atau WebP");
  });
});

describe("arrival file messages", () => {
  test("states the Surat Jalan required message of ui.md", () => {
    expect(SJ_FILE_REQUIRED_MESSAGE).toBe("File Surat Jalan wajib diunggah");
  });
});

describe("buildReceiveItems", () => {
  test("drops rows without a received quantity and omits empty batch and reason", () => {
    const result = buildReceiveItems([
      { po_item_slug: "poi-1", received_qty: 100, supplier_batch: "  ", over_receipt_reason: "" },
      { po_item_slug: "poi-2", received_qty: null, supplier_batch: "B-1", over_receipt_reason: "" },
      { po_item_slug: "poi-1", received_qty: 5, supplier_batch: " B-2 ", over_receipt_reason: " Kirim lebih " },
    ], new Map([["poi-1", 100], ["poi-2", 50]]));
    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 100 },
      { po_item_slug: "poi-1", received_qty: 5, supplier_batch: "B-2", over_receipt_reason: "Kirim lebih" },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });

  test("leaves out an over-receipt reason when the item total is not above its allocation", () => {
    // The reason field shows only above the allocation; a value typed before the quantity went down stays hidden.
    const result = buildReceiveItems([
      { po_item_slug: "poi-1", received_qty: 60, supplier_batch: "", over_receipt_reason: "Kirim lebih" },
      { po_item_slug: "poi-1", received_qty: 40, supplier_batch: "", over_receipt_reason: "" },
    ], new Map([["poi-1", 100]]));
    expect(result.items).toEqual([{ po_item_slug: "poi-1", received_qty: 60 }, { po_item_slug: "poi-1", received_qty: 40 }]);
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

describe("buildDecisionItems", () => {
  const base = { expected_lot_version: 1, reason: "", notes: "" };

  test("T24.1 sends each confirmed key for lots with a GOOD or REJECT quantity; an empty field counts as zero", () => {
    const result = buildDecisionItems([
      { ...base, sampling_plan_key: "a".repeat(64), lot_slug: "lot-1", include: true, good_touched: false, good_qty: 80, reject_qty: null },
      { ...base, lot_slug: "lot-2", include: false, good_touched: false, good_qty: null, reject_qty: null },
      { ...base, sampling_plan_key: "c".repeat(64), lot_slug: "lot-3", include: true, good_touched: false, good_qty: null, reject_qty: 10, reason: " Kemasan bocor ", notes: " foto " },
    ]);
    expect(result.items).toEqual([
      { sampling_plan_key: "a".repeat(64), lot_slug: "lot-1", expected_lot_version: 1, good_qty: 80, reject_qty: 0 },
      { sampling_plan_key: "c".repeat(64), lot_slug: "lot-3", expected_lot_version: 1, good_qty: 0, reject_qty: 10, reason: "Kemasan bocor", notes: "foto" },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });
});

describe("buildDecisionItems version choice", () => {
  const row = (lot_slug: string) => ({ lot_slug, expected_lot_version: 1, include: true, good_touched: false, good_qty: 80, reject_qty: 0, reason: "", notes: "" });
  test("T18 BR12 BR13 sends each row's chosen version, trimmed reason, and plan key; a blank reason stays out", () => {
    const kritis = "d".repeat(64);
    const result = buildDecisionItems([row("lot-1"), row("lot-2"), row("lot-3")], ({ lot_slug }) => {
      if (lot_slug === "lot-1") return { sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "  Botol kaca  " };
      if (lot_slug === "lot-2") return { sampling_plan_key: "e".repeat(64) };
      return { sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "   " };
    });
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca" },
      { lot_slug: "lot-2", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: "e".repeat(64) },
      { lot_slug: "lot-3", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: kritis, sampling_standard_slug: "kritis" },
    ]);
  });
});

describe("decision form rows", () => {
  test("sends only included lots and follows max(HOLD − REJECT, 0) until GOOD is typed", () => {
    expect(decisionGoodAfterReject(10, 3)).toBe(7);
    expect(decisionGoodAfterReject(2, 5)).toBe(0);
    expect(decisionGoodAfterReject(98, -5)).toBe(98);
    const untouched = { lot_slug: "on", expected_lot_version: 1, include: true, good_touched: false, good_qty: 10, reject_qty: 0, reason: "", notes: "" };
    expect(updateDecisionReject(untouched, 10, 3).good_qty).toBe(7);
    expect(updateDecisionReject({ ...untouched, good_touched: true, good_qty: 4 }, 10, 3).good_qty).toBe(4);
    const result = buildDecisionItems([
      { lot_slug: "on", expected_lot_version: 1, include: true, good_touched: false, good_qty: 7, reject_qty: 3, reason: "", notes: "" },
      { lot_slug: "off", expected_lot_version: 1, include: false, good_touched: false, good_qty: 5, reject_qty: 0, reason: "", notes: "" },
    ]);
    expect(result.items).toEqual([{ lot_slug: "on", expected_lot_version: 1, good_qty: 7, reject_qty: 3 }]);
  });
});

describe("buildDecisionItems reason", () => {
  test("sends the reject reason only with a REJECT quantity", () => {
    const result = buildDecisionItems([
      { lot_slug: "lot-1", expected_lot_version: 1, include: true, good_touched: true, good_qty: 50, reject_qty: 0, reason: "Kemasan bocor", notes: "" },
    ]);
    expect(result.items).toEqual([{ lot_slug: "lot-1", expected_lot_version: 1, good_qty: 50, reject_qty: 0 }]);
  });
});

describe("holdAfterDecision", () => {
  test("returns the HOLD balance left after the decision, rounded to two decimals", () => {
    expect(holdAfterDecision(100, 80, 10)).toBe(10);
    expect(holdAfterDecision(0.3, 0.1, 0.1)).toBe(0.1);
    expect(holdAfterDecision(5, null, null)).toBe(5);
    expect(holdAfterDecision(5, 6, 0)).toBe(-1);
  });
});

describe("itemQtyIssue (AC16, BR15)", () => {
  const fg = (unit: string, ratio = { n: "1", d: "1" }) => ({
    item: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sku: "KTP-GOR", name: "Kertas Tester", type: "FG" as const },
    unit: { id: unit === "PCS" ? 1 : 2, name: unit }, item_unit: { id: 1, name: "PCS" }, item_unit_ratio: ratio,
  });
  test("refuses a fraction of an FG item in the item unit", () => {
    expect(itemQtyIssue(fg("PCS"), 10.5)).toBe("Jumlah harus bilangan bulat dalam PCS");
    expect(itemQtyIssue(fg("PCS"), 10)).toBeNull();
  });
  test("checks the item-unit quantity, not the line quantity", () => {
    expect(itemQtyIssue(fg("BOX", { n: "10", d: "1" }), 0.5)).toBeNull();
    expect(itemQtyIssue(fg("BOX", { n: "10", d: "1" }), 0.55)).toBe("Jumlah harus bilangan bulat dalam PCS");
  });
  test("never refuses an RM item, a blank value, or a row without item fields", () => {
    expect(itemQtyIssue({ ...fg("PCS"), item: { ...fg("PCS").item, type: "RM" as const } }, 10.5)).toBeNull();
    expect(itemQtyIssue(fg("PCS"), null)).toBeNull();
    expect(itemQtyIssue({}, 10.5)).toBeNull();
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
