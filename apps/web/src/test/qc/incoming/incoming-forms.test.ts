import { describe, expect, test } from "vitest";
import {
  arrivalRoom,
  buildArrivalItems,
  buildCountItems,
  buildDecisionItems,
  buildReceiveItems,
  canMatchSJ,
  holdAfterDecision,
  initialArrivalRow,
  selectArrivalFile,
  SJ_FILE_REQUIRED_MESSAGE,
  validateArrivalFile,
} from "@/features/qc/incoming/incoming-forms";

describe("buildArrivalItems", () => {
  test("sends only PO items that the SJ lists", () => {
    const result = buildArrivalItems([
      { po_item_slug: "poi-1", sj_qty: 60 },
      { po_item_slug: "poi-2", sj_qty: null },
      { po_item_slug: "poi-3", sj_qty: 0 },
    ]);
    expect(result.items).toEqual([{ po_item_slug: "poi-1", sj_qty: 60 }]);
    expect(result.wireRows).toEqual([0]);
  });
});

describe("initialArrivalRow", () => {
  const qc = { received_qc_qty: 0, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 0, legacy_settled_missing_qty: 0 };

  test("AC7: Qty SJ starts at the arrival room (PO 100, active 60 → 40)", () => {
    const item = { slug: "poi-1", open_qty: 100, qc: { ...qc, supplier_open_qty: 100, active_incoming_qty: 60 } };
    expect(initialArrivalRow(item)).toEqual({ po_item_slug: "poi-1", sj_qty: 40 });
  });

  test("uses open_qty when the PO item has no QC summary", () => {
    expect(initialArrivalRow({ slug: "poi-2", open_qty: 7.5 })).toEqual({ po_item_slug: "poi-2", sj_qty: 7.5 });
  });

  test("a row with the default quantity goes to the wire; a cleared one stays out (AC8, AC9)", () => {
    const rows = [
      initialArrivalRow({ slug: "poi-1", open_qty: 40 }),
      { ...initialArrivalRow({ slug: "poi-2", open_qty: 10 }), sj_qty: null },
    ];
    expect(buildArrivalItems(rows).items).toEqual([{ po_item_slug: "poi-1", sj_qty: 40 }]);
  });
});

const fileOf = (name: string, size: number, type: string): File => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const MB = 1024 * 1024;
const pdf = (name: string, size = 10) => fileOf(name, size, "application/pdf");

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
    const message = "Maksimal 5 file per simpan. Tambah file lain di halaman kedatangan.";
    expect(validateArrivalFile(pdf("6.pdf"), current, "sj")).toBe(message);
    expect(validateArrivalFile(pdf("6.pdf"), current, "packing_list")).toBe(message);
  });

  test("accepts the fifth file", () => {
    const current = { sj: [pdf("1.pdf"), pdf("2.pdf")], packing_list: [pdf("3.pdf"), pdf("4.pdf")] };
    expect(validateArrivalFile(pdf("5.pdf"), current, "sj")).toBeNull();
  });

  test("keeps one place for the Surat Jalan: Packing List holds at most 4 files", () => {
    const current = { sj: [] as File[], packing_list: [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf"), pdf("4.pdf")] };
    expect(validateArrivalFile(pdf("5.pdf"), current, "packing_list")).toBe(
      "Maksimal 5 file per simpan. Tambah file lain di halaman kedatangan.",
    );
    expect(validateArrivalFile(pdf("5.pdf"), current, "sj")).toBeNull();
  });

  test("refuses a file that brings the total over 100 MB, and accepts one that reaches exactly 100 MB", () => {
    const current = { sj: [pdf("1.pdf", 50 * MB)], packing_list: [pdf("2.pdf", 40 * MB)] };
    expect(validateArrivalFile(pdf("3.pdf", 10 * MB + 1), current, "sj")).toBe(
      "Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman kedatangan.",
    );
    expect(validateArrivalFile(pdf("3.pdf", 10 * MB), current, "sj")).toBeNull();
  });

  test("checks the type before the size and the count", () => {
    const current = { sj: [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf"), pdf("4.pdf"), pdf("5.pdf")], packing_list: [] as File[] };
    expect(validateArrivalFile(fileOf("a.html", 60 * MB, "text/html"), current, "sj")).toBe("Tipe file harus PDF, JPG, PNG, atau WebP");
  });
});

describe("arrival file selection (N5)", () => {
  test("gives every chosen file its own random selection id", () => {
    const file = pdf("sj.pdf");
    const first = selectArrivalFile(file);
    const second = selectArrivalFile(file);
    expect(first.file).toBe(file);
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second.id).not.toBe(first.id);
  });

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
  const base = { expected_lot_version: 2, actual_qty: null, reason: "", over_receipt_reason: "" };
  const accepted = new Map([["lot-1", 100], ["lot-2", 100], ["lot-3", 100]]);

  test("sends an over-receipt reason only when the actual quantity is above the accepted quantity", () => {
    const result = buildCountItems([
      { ...base, lot_slug: "lot-1", include: true, matches_sj: false, actual_qty: 101, reason: "Lebih", over_receipt_reason: "Bonus" },
      { ...base, lot_slug: "lot-2", include: true, matches_sj: false, actual_qty: 99, reason: "Kurang", over_receipt_reason: "Bonus" },
    ], accepted);
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 101, reason: "Lebih", over_receipt_reason: "Bonus" },
      { lot_slug: "lot-2", expected_lot_version: 2, matches_sj: false, actual_qty: 99, reason: "Kurang" },
    ]);
  });

  test("a lot that matches the SJ sends no actual quantity or reason", () => {
    const result = buildCountItems([{ ...base, lot_slug: "lot-1", include: true, matches_sj: true, actual_qty: 99, reason: "x" }], accepted);
    expect(result.items).toEqual([{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: true }]);
  });

  test("a difference sends the actual quantity (zero allowed) and the trimmed reason", () => {
    const result = buildCountItems([
      { ...base, lot_slug: "lot-1", include: false, matches_sj: false },
      { ...base, lot_slug: "lot-2", include: true, matches_sj: false, actual_qty: 98, reason: " Kurang 2 " },
      { ...base, lot_slug: "lot-3", include: true, matches_sj: false, actual_qty: 0, reason: "Rusak", over_receipt_reason: " " },
    ], accepted);
    expect(result.items).toEqual([
      { lot_slug: "lot-2", expected_lot_version: 2, matches_sj: false, actual_qty: 98, reason: "Kurang 2" },
      { lot_slug: "lot-3", expected_lot_version: 2, matches_sj: false, actual_qty: 0, reason: "Rusak" },
    ]);
    expect(result.wireRows).toEqual([1, 2]);
  });

  test("a difference without an actual quantity leaves it out, so the contract rejects it", () => {
    const result = buildCountItems([{ ...base, lot_slug: "lot-1", include: true, matches_sj: false, reason: "Selisih" }], accepted);
    expect(result.items).toEqual([{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, reason: "Selisih" }]);
  });
});

describe("buildDecisionItems", () => {
  const base = { expected_lot_version: 1, reason: "", notes: "" };

  test("sends lots with a GOOD or REJECT quantity; an empty field counts as zero", () => {
    const result = buildDecisionItems([
      { ...base, lot_slug: "lot-1", good_qty: 80, reject_qty: null },
      { ...base, lot_slug: "lot-2", good_qty: null, reject_qty: null },
      { ...base, lot_slug: "lot-3", good_qty: null, reject_qty: 10, reason: " Kemasan bocor ", notes: " foto " },
    ]);
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 1, good_qty: 80, reject_qty: 0 },
      { lot_slug: "lot-3", expected_lot_version: 1, good_qty: 0, reject_qty: 10, reason: "Kemasan bocor", notes: "foto" },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });
});

describe("buildDecisionItems reason", () => {
  test("sends the reject reason only with a REJECT quantity", () => {
    const result = buildDecisionItems([
      { lot_slug: "lot-1", expected_lot_version: 1, good_qty: 50, reject_qty: 0, reason: "Kemasan bocor", notes: "" },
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

describe("arrivalRoom", () => {
  const qc = { received_qc_qty: 0, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 0, legacy_settled_missing_qty: 0 };

  test("supplier open quantity minus quantity already allocated to active arrivals", () => {
    expect(arrivalRoom({ open_qty: 100, qc: { ...qc, supplier_open_qty: 100, active_incoming_qty: 60 } })).toBe(40);
  });

  test("a count shortage reopens supplier quantity (PO 100, count 98 → room 2)", () => {
    expect(arrivalRoom({ open_qty: 0, qc: { ...qc, supplier_open_qty: 2, active_incoming_qty: 0 } })).toBe(2);
  });

  test("never negative, and uses open_qty when the PO has no QC summary", () => {
    expect(arrivalRoom({ open_qty: 10, qc: { ...qc, supplier_open_qty: 5, active_incoming_qty: 8 } })).toBe(0);
    expect(arrivalRoom({ open_qty: 7.5 })).toBe(7.5);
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
