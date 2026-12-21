import { describe, expect, test } from "vitest";
import { PACKING_LIST_REQUIRED_MESSAGE, buildReceiveItems, receiveDocumentProblems, itemsAboveTolerance, receiveProblems, sjDifferenceText, receiveReferences, receivedQuantity, suggestBoxes, validateArrivalFile, type ReceiveRow } from "@/features/qc/incoming/incoming-forms";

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

describe("receiveDocumentProblems (final-decision BR24)", () => {
  const filled = { packing_list_files: [pdf("pl.pdf")], sj_number: "SJ-1", sj_date: "2026-12-21", sj_files: [pdf("sj.pdf")] };
  const empty = { packing_list_files: [], sj_number: " ", sj_date: "", sj_files: [] };
  const none = { packingList: false, sj: false };

  test("accepts a complete set of new documents", () => {
    expect(receiveDocumentProblems(filled, { sj_number: null }, none)).toEqual([]);
  });

  test("names every missing document in field order", () => {
    expect(receiveDocumentProblems(empty, { sj_number: null }, none)).toEqual([
      { field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE },
      { field: "sj_number", message: "Nomor SJ wajib diisi" },
      { field: "sj_date", message: "Tanggal SJ wajib diisi" },
      { field: "sj_files", message: "File Surat Jalan wajib diunggah" },
    ]);
  });

  test("a stored Packing List and a stored Surat Jalan file count as present", () => {
    expect(receiveDocumentProblems({ ...empty, sj_number: "SJ-1", sj_date: "2026-12-21" }, { sj_number: null }, { packingList: true, sj: true })).toEqual([]);
  });

  test("a stored SJ number cannot be cleared", () => {
    expect(receiveDocumentProblems({ ...filled, sj_number: "" }, { sj_number: "SJ-OLD" }, none)).toEqual([
      { field: "sj_number", message: "Nomor SJ sudah tersimpan (SJ-OLD) dan tidak bisa dikosongkan" },
    ]);
  });
});

describe("arrival file messages", () => {
  test("states the Surat Jalan required message of ui.md", () => {
    expect(PACKING_LIST_REQUIRED_MESSAGE).toBe("File Packing List wajib diunggah");
  });
});

const box = (box_count: number | null, box_content_qty: number | null) => ({ box_count, box_content_qty });
const receiveRow = (po_item_slug: string, boxes: ReturnType<typeof box>[], extra: Partial<ReceiveRow> = {}): ReceiveRow => ({ po_item_slug, boxes, supplier_batch: "", over_receipt_reason: "", ...extra });

describe("receivedQuantity (final-decision BR22)", () => {
  test("10 box @ 200 and 11 box @ 100 are 3.100; a line that is not complete counts as nothing", () => {
    expect(receivedQuantity(receiveRow("poi-1", [box(10, 200), box(11, 100)]))).toBe(3_100);
    expect(receivedQuantity(receiveRow("poi-1", [box(10, 200), box(11, null), box(1.5, 10)]))).toBe(2_000);
  });
});

describe("buildReceiveItems", () => {
  test("sends the boxes with their total, and omits an empty batch and reason and an item that did not arrive", () => {
    const result = buildReceiveItems([
      receiveRow("poi-1", [box(10, 8), box(2, 10)], { supplier_batch: "  " }),
      receiveRow("poi-2", [box(null, null)], { supplier_batch: "B-1" }),
      receiveRow("poi-1", [box(1, 5)], { supplier_batch: " B-2 ", over_receipt_reason: " Kirim lebih " }),
    ], new Map([["poi-1", 100], ["poi-2", 50]]), { "poi-2": true });
    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 100, packing_lines: [box(10, 8), box(2, 10)] },
      { po_item_slug: "poi-1", received_qty: 5, packing_lines: [box(1, 5)], supplier_batch: "B-2", over_receipt_reason: "Kirim lebih" },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });

  test("receive-quantity-difference AC16: after \"Simpan\" every batch row of a confirmed item carries the confirmation, other items none", () => {
    const result = buildReceiveItems([
      receiveRow("poi-1", [box(70, 1)], { over_receipt_reason: "Kirim lebih" }),
      receiveRow("poi-2", [box(5, 10)]),
      receiveRow("poi-1", [box(60, 1)], { over_receipt_reason: "Kirim lebih" }),
    ], new Map([["poi-1", 100], ["poi-2", 50]]), {}, new Set(["poi-1"]));
    expect(result.items.map((item) => [item.po_item_slug, item.confirm_over_tolerance])).toEqual([["poi-1", true], ["poi-2", undefined], ["poi-1", true]]);
  });

  test("without a confirmation no row carries the flag", () => {
    const result = buildReceiveItems([receiveRow("poi-1", [box(130, 1)], { over_receipt_reason: "Kirim lebih" })], new Map([["poi-1", 100]]), {});
    expect(result.items[0]).not.toHaveProperty("confirm_over_tolerance");
  });

  test("leaves out an over-receipt reason when the item total is not above its shipment", () => {
    // The reason field shows only above the shipment; a value typed before the quantity went down stays hidden.
    const result = buildReceiveItems([
      receiveRow("poi-1", [box(6, 10)], { over_receipt_reason: "Kirim lebih" }), receiveRow("poi-1", [box(4, 10)]),
    ], new Map([["poi-1", 100]]), {});
    expect(result.items.map((item) => [item.received_qty, item.over_receipt_reason])).toEqual([[60, undefined], [40, undefined]]);
  });
});

describe("receiveReferences", () => {
  const items = [{ po_item_slug: "poi-1", sj_qty: 7200, allocated_qty: 6000 }];

  test("an Incoming with a shipment compares with the quantity of that shipment, also when the PO remainder is lower (BR26)", () => {
    // reason: the helper reads only these fields of the Incoming.
    expect([...receiveReferences({ items, shipment: { slug: "ship-1" } } as unknown as Parameters<typeof receiveReferences>[0])]).toEqual([["poi-1", 7200]]);
  });

  test("an Incoming without a shipment compares with its allocation", () => {
    // reason: the helper reads only these fields of the Incoming.
    expect([...receiveReferences({ items, shipment: null } as unknown as Parameters<typeof receiveReferences>[0])]).toEqual([["poi-1", 6000]]);
  });
});

describe("receiveProblems (AC28, AC29)", () => {
  const references = new Map([["poi-1", 7200]]);
  const row = (quantity: number, over_receipt_reason = "") => receiveRow("poi-1", [box(1, quantity)], { over_receipt_reason });

  test.each([[7200, ""], [7100, ""], [7300, "Kirim lebih"], [7920, "Kirim lebih"]] as const)("%s with the reason '%s' is accepted", (quantity, reason) => {
    expect(receiveProblems([row(quantity, reason)], references, {})).toEqual([]);
  });

  test("7.300 without a reason names the reason field", () => {
    expect(receiveProblems([row(7300, "  ")], references, {})).toEqual([{ row: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }]);
  });

  test("receive-quantity-difference BR3: 7.921 has no limit error; it needs only the reason", () => {
    expect(receiveProblems([row(7921, "Kirim lebih")], references, {})).toEqual([]);
    expect(receiveProblems([row(7921)], references, {})).toEqual([{ row: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }]);
  });

  test("the batches of one item count together, and each batch needs its reason", () => {
    expect(receiveProblems([row(4000), row(3300, "Kirim lebih")], references, {})).toEqual([{ row: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }]);
    expect(receiveProblems([row(4000, "a"), row(3921, "b")], references, {})).toEqual([]);
  });

  test("a sum of decimals keeps two decimals", () => {
    expect(receiveProblems([row(0.1), row(0.2)], new Map([["poi-1", 0.3]]), {})).toEqual([]);
  });

  test("an item without boxes is refused until it is marked as not arrived (final-decision BR22)", () => {
    const rows = [receiveRow("poi-1", [box(10, 720), box(null, null)])];
    expect(receiveProblems(rows, references, {})).toEqual([
      { row: 0, field: "boxes.1.box_count", message: "Jumlah box wajib diisi" },
      { row: 0, field: "boxes.1.box_content_qty", message: "Isi per box wajib diisi" },
    ]);
    expect(receiveProblems(rows, references, { "poi-1": true })).toEqual([]);
  });

  test("half a box and an empty box are refused at their fields", () => {
    expect(receiveProblems([receiveRow("poi-1", [box(1.5, 0)])], references, {}).map((problem) => problem.field)).toEqual(["boxes.0.box_count", "boxes.0.box_content_qty"]);
  });
});

describe("itemsAboveTolerance (receive-quantity-difference BR3, AC16, AC27)", () => {
  test("lists the items above 110% of their reference over all batches, in reference order", () => {
    const references = new Map([["poi-1", 100], ["poi-2", 50], ["poi-3", 10]]);
    const rows = [receiveRow("poi-2", [box(56, 1)]), receiveRow("poi-1", [box(60, 1)]), receiveRow("poi-1", [box(51, 1)]), receiveRow("poi-3", [box(11, 1)])];

    expect(itemsAboveTolerance(rows, references, {})).toEqual([
      { po_item_slug: "poi-1", reference_qty: 100, received_qty: 111 },
      { po_item_slug: "poi-2", reference_qty: 50, received_qty: 56 },
    ]);
  });

  test("AB3: 1.000 against 100 is listed; exactly 110% and an absent item are not", () => {
    const references = new Map([["poi-1", 100], ["poi-2", 100]]);

    expect(itemsAboveTolerance([receiveRow("poi-1", [box(1000, 1)]), receiveRow("poi-2", [box(110, 1)])], references, {}))
      .toEqual([{ po_item_slug: "poi-1", reference_qty: 100, received_qty: 1000 }]);
    expect(itemsAboveTolerance([receiveRow("poi-1", [box(1000, 1)])], references, { "poi-1": true })).toEqual([]);
  });
});

describe("sjDifferenceText (receive-quantity-difference AC28)", () => {
  test("names the shipment by default and the allocation without a shipment; no text at the reference", () => {
    expect(sjDifferenceText(80, 100, "kg")).toBe("Kurang 20 kg dari jumlah dikirim");
    expect(sjDifferenceText(125, 100, "kg", "dialokasikan")).toBe("Lebih 25 kg dari jumlah dialokasikan");
    expect(sjDifferenceText(100, 100, "kg")).toBeNull();
  });
});

describe("suggestBoxes (final-decision BR29)", () => {
  const blank = { box_count: null, box_content_qty: null };

  test("AC39: 5.952 sent with 200 per box gives 29 boxes and a rest of 152", () => {
    expect(suggestBoxes([{ ...blank, box_content_qty: 200 }], 0, "box_content_qty", 5952)).toEqual({ box_count: 29, suggested: "COUNT", rest: 152 });
  });

  test("an even division has no rest, and decimals stay exact", () => {
    expect(suggestBoxes([{ ...blank, box_content_qty: 100 }], 0, "box_content_qty", 300)).toEqual({ box_count: 3, suggested: "COUNT", rest: null });
    expect(suggestBoxes([{ ...blank, box_content_qty: 0.1 }], 0, "box_content_qty", 0.35)).toEqual({ box_count: 3, suggested: "COUNT", rest: 0.05 });
  });

  test("a typed count stays, and a suggested one follows the contents", () => {
    expect(suggestBoxes([{ box_count: 10, box_content_qty: 200 }], 0, "box_content_qty", 5952)).toEqual({ box_count: 10, suggested: undefined, rest: null });
    expect(suggestBoxes([{ box_count: 29, box_content_qty: 100, suggested: "COUNT" }], 0, "box_content_qty", 5952)).toEqual({ box_count: 59, suggested: "COUNT", rest: 52 });
  });

  test("the next line takes what the other lines leave, without the old line of the rest", () => {
    const boxes = [{ box_count: 10, box_content_qty: 200 }, { box_count: 1, box_content_qty: 152, suggested: "REST" as const }, { ...blank, box_content_qty: 100 }];
    expect(suggestBoxes(boxes, 2, "box_content_qty", 5952)).toEqual({ box_count: 39, suggested: "COUNT", rest: 52 });
  });

  test("contents above the sent quantity, or empty contents, give no count", () => {
    expect(suggestBoxes([{ ...blank, box_content_qty: 6000 }], 0, "box_content_qty", 5952)).toEqual({ box_count: null, suggested: "COUNT", rest: null });
    expect(suggestBoxes([{ box_count: 29, box_content_qty: null, suggested: "COUNT" }], 0, "box_content_qty", 5952)).toEqual({ box_count: null, suggested: "COUNT", rest: null });
  });
});
