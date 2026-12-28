import { describe, expect, test } from "vitest";
import {
  PACKING_LIST_REQUIRED_MESSAGE, RECEIVE_SUGGESTION_FIELDS, buildReceiveRequest, itemsAboveTolerance, needsInternalNumber, receiveAbsentSjDate, receiveDocumentProblems,
  receiveItemLotCount, receiveItemsOfRequest, receiveLotLimitMessage, receiveSjFields, receiveSuggestionDate, receiveProblems, receiveReferences, receiveRestLine, receivedQuantity, sjDifferenceText, suggestBoxes, validateArrivalFile, type ReceiveItemLines, type ReceiveLine,
} from "@/features/qc/incoming/incoming-forms";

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
  const filled = { packing_list_files: [pdf("pl.pdf")], delivery_note_number: "SJ-1", delivery_note_date: "2026-12-21", sj_files: [pdf("sj.pdf")] };
  const empty = { packing_list_files: [], delivery_note_number: " ", delivery_note_date: "", sj_files: [] };
  const none = { packingList: false, sj: false };

  test("accepts a complete set of new documents", () => {
    expect(receiveDocumentProblems(filled, { delivery_note_number: null }, none)).toEqual([]);
  });

  test("names every missing document in field order", () => {
    expect(receiveDocumentProblems(empty, { delivery_note_number: null }, none)).toEqual([
      { field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE },
      { field: "delivery_note_number", message: "Nomor SJ wajib diisi" },
      { field: "delivery_note_date", message: "Tanggal SJ wajib diisi" },
      { field: "sj_files", message: "File Surat Jalan wajib diunggah" },
    ]);
  });

  test("a stored Packing List and a stored Surat Jalan file count as present", () => {
    expect(receiveDocumentProblems({ ...empty, delivery_note_number: "SJ-1", delivery_note_date: "2026-12-21" }, { delivery_note_number: null }, { packingList: true, sj: true })).toEqual([]);
  });

  test("a stored SJ number cannot be cleared", () => {
    expect(receiveDocumentProblems({ ...filled, delivery_note_number: "" }, { delivery_note_number: "SJ-OLD" }, none)).toEqual([
      { field: "delivery_note_number", message: "Nomor SJ sudah tersimpan (SJ-OLD) dan tidak bisa dikosongkan" },
    ]);
  });
});

// final-decision BR63–BR66 (change 2026-12-22): "Tidak ada nomor SJ" takes the internal number and Tanggal terima.
describe("receiveDocumentProblems with Tidak ada nomor SJ (BR66, AC91)", () => {
  const marked = { packing_list_files: [] as File[], delivery_note_number: "", delivery_note_date: "", sj_files: [] as File[], delivery_note_number_absent: true };
  const none = { packingList: false, sj: false };

  test("AC91 the Packing List and the Surat Jalan file are refused, never the SJ number or the SJ date", () => {
    expect(receiveDocumentProblems(marked, { delivery_note_number: null }, none)).toEqual([
      { field: "packing_list_files", message: "File Packing List wajib diunggah" },
      { field: "sj_files", message: "File Surat Jalan wajib diunggah" },
    ]);
  });

  test("AC89 a new or a stored Surat Jalan file is enough", () => {
    const packed = { ...marked, packing_list_files: [pdf("pl.pdf")] };
    expect(receiveDocumentProblems({ ...packed, sj_files: [pdf("sj.pdf")] }, { delivery_note_number: null }, none)).toEqual([]);
    expect(receiveDocumentProblems(packed, { delivery_note_number: null }, { packingList: false, sj: true })).toEqual([]);
  });
});

describe("receiveSjFields (BR63, BR65, AB32)", () => {
  test("AC89 the mark sends only delivery_note_number_absent: never a typed number or a date", () => {
    expect(receiveSjFields({ delivery_note_number: "SJ-TYPED", delivery_note_date: "2026-12-20", delivery_note_number_absent: true })).toEqual({ delivery_note_number_absent: true });
  });

  test("without the mark the trimmed number and the date go, and an empty field is not sent", () => {
    expect(receiveSjFields({ delivery_note_number: " SJ-01 ", delivery_note_date: "2026-12-20", delivery_note_number_absent: false })).toEqual({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-20" });
    expect(receiveSjFields({ delivery_note_number: " ", delivery_note_date: "" })).toEqual({});
  });
});

describe("receiveAbsentSjDate (BR65, AC94)", () => {
  test("AC94 a stored SJ date stays; without one the SJ date is Tanggal terima", () => {
    expect(receiveAbsentSjDate("2026-12-20", "2026-12-22")).toBe("2026-12-20");
    expect(receiveAbsentSjDate(null, "2026-12-22")).toBe("2026-12-22");
  });
});

describe("the internal number of Tidak ada nomor SJ (BR64, AC89, AC90)", () => {
  const references = new Map([["poi-1", 1000]]);
  const items = [{ po_item_slug: "poi-1", lines: [{ box_count: 40, box_content_qty: 25, supplier_batch: "B-2411", supplier_batch_absent: false }], over_receipt_reason: "" }];

  test("AC89 the mark sends the trimmed number without a marked line; without the mark no number goes", () => {
    expect(buildReceiveRequest(items, references, {}, " SJ-2612-IMP-005 ", new Set(), true).internal_batch_number).toBe("SJ-2612-IMP-005");
    expect(buildReceiveRequest(items, references, {}, "SJ-2612-IMP-005", new Set(), false).internal_batch_number).toBeUndefined();
  });

  test("the mark alone starts the suggestion for Tanggal terima; a change of the mark is a field that can start it", () => {
    expect(receiveSuggestionDate({ items, absent: {}, received_on: "2026-12-22", delivery_note_number_absent: true })).toEqual({ receivedOn: "2026-12-22" });
    expect(receiveSuggestionDate({ items, absent: {}, received_on: "2026-12-22", delivery_note_number_absent: false })).toBeNull();
    expect(RECEIVE_SUGGESTION_FIELDS.test("delivery_note_number_absent")).toBe(true);
  });

  test("the field shows while the mark or a Tidak ada batch line is checked (one number for both)", () => {
    expect(needsInternalNumber(items, {}, true)).toBe(true);
    expect(needsInternalNumber(items, {}, false)).toBe(false);
    expect(needsInternalNumber([{ ...items[0]!, lines: [{ ...items[0]!.lines[0]!, supplier_batch_absent: true }] }], {}, false)).toBe(true);
  });
});

describe("arrival file messages", () => {
  test("states the Surat Jalan required message of ui.md", () => {
    expect(PACKING_LIST_REQUIRED_MESSAGE).toBe("File Packing List wajib diunggah");
  });
});

const box = (box_count: number | null, box_content_qty: number | null) => ({ box_count, box_content_qty });

describe("receivedQuantity (final-decision BR22)", () => {
  test("10 box @ 200 and 11 box @ 100 are 3.100; a line that is not complete counts as nothing", () => {
    expect(receivedQuantity([box(10, 200), box(11, 100)])).toBe(3_100);
    expect(receivedQuantity([box(10, 200), box(11, null), box(1.5, 10)])).toBe(2_000);
  });
});

describe("receiveReferences", () => {
  const items = [{ po_item_slug: "poi-1", delivery_note_qty: 7200, allocated_qty: 6000 }];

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
  const lines = (quantities: number[], over_receipt_reason = ""): ReceiveItemLines =>
    ({ po_item_slug: "poi-1", over_receipt_reason, lines: quantities.map((quantity) => ({ ...box(1, quantity), supplier_batch: "", supplier_batch_absent: false })) });
  const REASON = { item: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" };

  test.each([[7200, ""], [7100, ""], [7300, "Kirim lebih"], [7920, "Kirim lebih"]] as const)("%s with the reason '%s' is accepted", (quantity, reason) => {
    expect(receiveProblems([lines([quantity], reason)], references, {})).toEqual([]);
  });

  test("7.300 without a reason names the reason field of the item", () => {
    expect(receiveProblems([lines([7300], "  ")], references, {})).toEqual([REASON]);
  });

  // receive-quantity-difference BR3 replaces the 110% limit error of final-decision: the dialog asks a confirmation instead.
  test("receive-quantity-difference BR3: 7.921 has no limit error; it needs only the reason", () => {
    expect(receiveProblems([lines([7921], "Kirim lebih")], references, {})).toEqual([]);
    expect(receiveProblems([lines([7921])], references, {})).toEqual([REASON]);
  });

  // final-decision BR54 (ui.md → Alasan kelebihan terima): one reason per item, sent on each lot row; it replaces the reason per batch.
  test("the lines and batches of one item count together, and the item needs one reason", () => {
    const batches = (reason: string): ReceiveItemLines =>
      ({ po_item_slug: "poi-1", over_receipt_reason: reason, lines: [line(1, 4000, { batch: "B-1" }), line(1, 3300, { batch: "B-2" })] });
    expect(receiveProblems([lines([4000, 3300])], references, {})).toEqual([REASON]);
    expect(receiveProblems([batches("")], references, {})).toEqual([REASON]);
    expect(receiveProblems([batches("Kirim lebih")], references, {})).toEqual([]);
    expect(receiveProblems([lines([4000, 3921], "a")], references, {})).toEqual([]);
  });

  test("a sum of decimals keeps two decimals", () => {
    expect(receiveProblems([lines([0.1, 0.2])], new Map([["poi-1", 0.3]]), {})).toEqual([]);
  });

  test("an item without boxes is refused until it is marked as not arrived (final-decision BR22)", () => {
    const item: ReceiveItemLines = { po_item_slug: "poi-1", over_receipt_reason: "", lines: [line(10, 720), line(null, null)] };
    expect(receiveProblems([item], references, {})).toEqual([
      { item: 0, field: "lines.1.box_count", message: "Jumlah box wajib diisi" },
      { item: 0, field: "lines.1.box_content_qty", message: "Isi per box wajib diisi" },
    ]);
    expect(receiveProblems([item], references, { "poi-1": true })).toEqual([]);
  });

  test("half a box and an empty box are refused at their fields", () => {
    const item: ReceiveItemLines = { po_item_slug: "poi-1", over_receipt_reason: "", lines: [line(1.5, 0)] };
    expect(receiveProblems([item], references, {}).map((problem) => problem.field)).toEqual(["lines.0.box_count", "lines.0.box_content_qty"]);
  });
});

describe("itemsAboveTolerance (receive-quantity-difference BR3, AC16, AC27)", () => {
  test("lists the items above 110% of their reference over all lines and batches, in reference order", () => {
    const references = new Map([["poi-1", 100], ["poi-2", 50], ["poi-3", 10]]);
    const items = [
      itemLines("poi-2", [line(56, 1)]),
      itemLines("poi-1", [line(60, 1, { batch: "B-1" }), line(51, 1, { absent: true })]),
      itemLines("poi-3", [line(11, 1)]),
    ];

    expect(itemsAboveTolerance(items, references, {})).toEqual([
      { po_item_slug: "poi-1", reference_qty: 100, received_qty: 111 },
      { po_item_slug: "poi-2", reference_qty: 50, received_qty: 56 },
    ]);
  });

  test("AB3: 1.000 against 100 is listed; exactly 110% and an absent item are not", () => {
    const references = new Map([["poi-1", 100], ["poi-2", 100]]);

    expect(itemsAboveTolerance([itemLines("poi-1", [line(1000, 1)]), itemLines("poi-2", [line(110, 1)])], references, {}))
      .toEqual([{ po_item_slug: "poi-1", reference_qty: 100, received_qty: 1000 }]);
    expect(itemsAboveTolerance([itemLines("poi-1", [line(1000, 1)])], references, { "poi-1": true })).toEqual([]);
  });
});

describe("sjDifferenceText (receive-quantity-difference AC28)", () => {
  test("names the shipment by default and the allocation without a shipment; no text at the reference", () => {
    expect(sjDifferenceText(80, 100, "kg")).toBe("Kurang 20 kg dari jumlah dikirim");
    expect(sjDifferenceText(125, 100, "kg", "dialokasikan")).toBe("Lebih 25 kg dari jumlah dialokasikan");
    expect(sjDifferenceText(100, 100, "kg")).toBeNull();
  });
});

describe("receiveItemsOfRequest (an attempt without display state)", () => {
  test("gives each row its box lines with its batch or mark, in the order of the items; an item the request did not name gets an empty line", () => {
    const rows = [
      { po_item_slug: "poi-2", received_qty: 250, supplier_batch_absent: true as const, packing_lines: [packing(10, 25)] },
      { po_item_slug: "poi-1", received_qty: 750, supplier_batch: "B-1", over_receipt_reason: "Kirim lebih", packing_lines: [packing(10, 25), packing(20, 25)] },
    ];
    expect(receiveItemsOfRequest(rows, ["poi-1", "poi-2", "poi-3"])).toEqual([
      { po_item_slug: "poi-1", over_receipt_reason: "Kirim lebih", lines: [line(10, 25, { batch: "B-1" }), line(20, 25, { batch: "B-1" })] },
      { po_item_slug: "poi-2", over_receipt_reason: "", lines: [line(10, 25, { absent: true })] },
      { po_item_slug: "poi-3", over_receipt_reason: "", lines: [line(null, null)] },
    ]);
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

// ─── Batch per box line (final-decision BR54–BR57, change 2026-12-21) ───────
type LineInput = { batch?: string; absent?: boolean; suggested?: "COUNT" | "REST" };
const line = (box_count: number | null, box_content_qty: number | null, { batch = "", absent = false, suggested }: LineInput = {}): ReceiveLine =>
  ({ box_count, box_content_qty, supplier_batch: batch, supplier_batch_absent: absent, ...(suggested ? { suggested } : {}) });
const itemLines = (po_item_slug: string, lines: ReceiveLine[], over_receipt_reason = ""): ReceiveItemLines => ({ po_item_slug, lines, over_receipt_reason });
const packing = (box_count: number, box_content_qty: number) => ({ box_count, box_content_qty });

describe("buildReceiveRequest (BR54, BR55, BR57)", () => {
  const references = new Map([["poi-1", 1000], ["poi-2", 500], ["poi-3", 250]]);

  test("AC75: two batches give two rows of 500 Pcs, each with its box line and batch", () => {
    const result = buildReceiveRequest([itemLines("poi-1", [line(20, 25, { batch: "B-2411" }), line(20, 25, { batch: "B-2412" })])], references, {}, "");

    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 500, packing_lines: [packing(20, 25)], supplier_batch: "B-2411" },
      { po_item_slug: "poi-1", received_qty: 500, packing_lines: [packing(20, 25)], supplier_batch: "B-2412" },
    ]);
    expect(result.internal_batch_number).toBeUndefined();
    expect(result.rows).toEqual([{ item: 0, lines: [0] }, { item: 0, lines: [1] }]);
  });

  test("AC76: the lines of one batch form one row in the order of its first line, and the total is 1.000", () => {
    const result = buildReceiveRequest([itemLines("poi-1", [
      line(10, 25, { batch: "B-2411" }), line(10, 25, { batch: " B-2412 " }), line(20, 25, { batch: "B-2411 " }),
    ])], references, {}, "");

    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 750, packing_lines: [packing(10, 25), packing(20, 25)], supplier_batch: "B-2411" },
      { po_item_slug: "poi-1", received_qty: 250, packing_lines: [packing(10, 25)], supplier_batch: "B-2412" },
    ]);
    expect(result.items.reduce((sum, row) => sum + row.received_qty, 0)).toBe(1000);
    expect(receiveItemLotCount(itemLines("poi-1", [line(10, 25, { batch: "B-2411" }), line(10, 25, { batch: "B-2412" }), line(20, 25, { batch: "B-2411" })]))).toBe(2);
  });

  test("AC77: two lines without a batch and without the mark give one row of 1.000 without a batch and no number", () => {
    const result = buildReceiveRequest([itemLines("poi-1", [line(20, 25), line(20, 25, { batch: "  " })])], references, {}, "SJ-2612-IMP-001");

    expect(result.items).toEqual([{ po_item_slug: "poi-1", received_qty: 1000, packing_lines: [packing(20, 25), packing(20, 25)] }]);
    expect(result.internal_batch_number).toBeUndefined();
    expect(receiveItemLotCount(itemLines("poi-1", [line(20, 25), line(20, 25)]))).toBe(1);
  });

  test("marked lines form one row per item with supplier_batch_absent, apart from the lines without a batch; the number goes with them, trimmed", () => {
    const result = buildReceiveRequest([
      itemLines("poi-1", [line(4, 25, { absent: true, batch: "typed before the mark" }), line(20, 25), line(16, 25, { absent: true })]),
      itemLines("poi-2", [line(20, 25, { absent: true })]),
    ], references, {}, " SJ-2612-IMP-001 ");

    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 500, packing_lines: [packing(4, 25), packing(16, 25)], supplier_batch_absent: true },
      { po_item_slug: "poi-1", received_qty: 500, packing_lines: [packing(20, 25)] },
      { po_item_slug: "poi-2", received_qty: 500, packing_lines: [packing(20, 25)], supplier_batch_absent: true },
    ]);
    expect(result.internal_batch_number).toBe("SJ-2612-IMP-001");
    expect(receiveItemLotCount(itemLines("poi-1", [line(4, 25, { absent: true }), line(20, 25), line(16, 25, { absent: true })]))).toBe(2);
  });

  test("a marked line of an item that did not arrive sends no number", () => {
    const result = buildReceiveRequest([itemLines("poi-1", [line(20, 25, { batch: "B-1" })]), itemLines("poi-2", [line(20, 25, { absent: true })])], references, { "poi-2": true }, "SJ-2612-IMP-001");

    expect(result.items.map((row) => row.po_item_slug)).toEqual(["poi-1"]);
    expect(result.internal_batch_number).toBeUndefined();
  });

  test("the over-receipt reason of the item goes on each row of the item, only above its reference", () => {
    const result = buildReceiveRequest([
      itemLines("poi-1", [line(30, 25, { batch: "B-1" }), line(20, 25, { batch: "B-2" })], " Kirim lebih "),
      itemLines("poi-2", [line(10, 25)], "Tidak dipakai"),
    ], references, {}, "");

    expect(result.items.map((row) => [row.supplier_batch, row.over_receipt_reason])).toEqual([["B-1", "Kirim lebih"], ["B-2", "Kirim lebih"], [undefined, undefined]]);
  });

  test("maps each (request row, packing index) to its visible line, for a nonadjacent batch and a hidden absent item", () => {
    const result = buildReceiveRequest([
      itemLines("poi-1", [line(10, 25, { batch: "B-1" }), line(4, 25, { batch: "B-2" }), line(6, 25, { batch: "B-1" })]),
      itemLines("poi-2", [line(20, 25)]),
      itemLines("poi-3", [line(5, 25), line(null, null, { batch: "B-9" }), line(5, 25, { absent: true })]),
    ], references, { "poi-2": true }, "SJ-2612-IMP-001");

    expect(result.items.map((row) => [row.po_item_slug, row.supplier_batch ?? (row.supplier_batch_absent ? "#" : "-")])).toEqual([
      ["poi-1", "B-1"], ["poi-1", "B-2"], ["poi-3", "-"], ["poi-3", "B-9"], ["poi-3", "#"],
    ]);
    // A line that cannot be read sends no packing line, so the map skips it (receiveProblems names its fields first).
    expect(result.rows).toEqual([{ item: 0, lines: [0, 2] }, { item: 0, lines: [1] }, { item: 2, lines: [0] }, { item: 2, lines: [] }, { item: 2, lines: [2] }]);
  });
});

// The buildReceiveItems cases of receive-quantity-difference, on the request of final-decision BR54 (one row per item and lot;
// the reason of the item goes on each of its rows, ui.md → Alasan kelebihan terima).
describe("buildReceiveRequest (receive-quantity-difference BR3, AC16)", () => {
  test("sends the boxes with their total, and omits an empty batch and an item that did not arrive", () => {
    const result = buildReceiveRequest([
      itemLines("poi-1", [line(10, 8, { batch: "  " }), line(2, 10, { batch: "  " }), line(1, 5, { batch: " B-2 " })], " Kirim lebih "),
      itemLines("poi-2", [line(null, null, { batch: "B-1" })]),
    ], new Map([["poi-1", 100], ["poi-2", 50]]), { "poi-2": true }, "");
    expect(result.items).toEqual([
      { po_item_slug: "poi-1", received_qty: 100, packing_lines: [packing(10, 8), packing(2, 10)], over_receipt_reason: "Kirim lebih" },
      { po_item_slug: "poi-1", received_qty: 5, packing_lines: [packing(1, 5)], supplier_batch: "B-2", over_receipt_reason: "Kirim lebih" },
    ]);
    expect(result.rows).toEqual([{ item: 0, lines: [0, 1] }, { item: 0, lines: [2] }]);
  });

  test("AC16: after \"Simpan\" every lot row of a confirmed item carries the confirmation, the marked row too; other items none", () => {
    const result = buildReceiveRequest([
      itemLines("poi-1", [line(70, 1, { batch: "B-1" }), line(50, 1, { batch: "B-2" }), line(10, 1, { absent: true })], "Kirim lebih"),
      itemLines("poi-2", [line(5, 10)]),
    ], new Map([["poi-1", 100], ["poi-2", 50]]), {}, "SJ-2612-IMP-001", new Set(["poi-1"]));
    expect(result.items.map((item) => [item.po_item_slug, item.confirm_over_tolerance])).toEqual([
      ["poi-1", true], ["poi-1", true], ["poi-1", true], ["poi-2", undefined],
    ]);
  });

  test("without a confirmation no row carries the flag", () => {
    const result = buildReceiveRequest([itemLines("poi-1", [line(130, 1)], "Kirim lebih")], new Map([["poi-1", 100]]), {}, "");
    expect(result.items[0]).not.toHaveProperty("confirm_over_tolerance");
  });

  test("leaves out an over-receipt reason when the item total is not above its shipment", () => {
    // The reason field shows only above the shipment; a value typed before the quantity went down stays hidden.
    const result = buildReceiveRequest([itemLines("poi-1", [line(6, 10, { batch: "B-1" }), line(4, 10, { batch: "B-2" })], "Kirim lebih")], new Map([["poi-1", 100]]), {}, "");
    expect(result.items.map((item) => [item.received_qty, item.over_receipt_reason])).toEqual([[60, undefined], [40, undefined]]);
  });
});

describe("receiveRestLine (BR29)", () => {
  test("the line of the rest copies the batch and the mark of the line that made it", () => {
    expect(receiveRestLine(line(29, 200, { batch: "B-2411", suggested: "COUNT" }), 152)).toEqual(line(1, 152, { batch: "B-2411", suggested: "REST" }));
    expect(receiveRestLine(line(29, 200, { absent: true }), 152)).toEqual(line(1, 152, { absent: true, suggested: "REST" }));
  });

  test("suggestBoxes keeps its rule over the lines of the item, whatever their batch", () => {
    const lines = [line(10, 200, { batch: "B-1" }), line(1, 152, { batch: "B-1", suggested: "REST" }), line(null, 100, { batch: "B-2" })];
    expect(suggestBoxes(lines, 2, "box_content_qty", 5952)).toEqual({ box_count: 39, suggested: "COUNT", rest: 52 });
  });

  test("an item has at most 20 lines: the 20th line gives no line for the rest, the 19th does", () => {
    const others = (count: number) => Array.from({ length: count }, (_, index) => line(1, 10, { batch: `B-${index}` }));
    expect(suggestBoxes([...others(19), line(null, 200)], 19, "box_content_qty", 5952).rest).toBeNull();
    expect(suggestBoxes([...others(18), line(null, 200)], 18, "box_content_qty", 5952).rest).toBe(172);
  });
});

describe("receiveLotLimitMessage (AC88)", () => {
  const items = (count: number, batches: number) => Array.from({ length: count }, (_, item) =>
    itemLines(`poi-${item}`, Array.from({ length: batches }, (_, batch) => line(1, 10, { batch: `B-${batch}` }))));

  test("102 lots (6 items with 17 batches) and 101 lots are refused before the send", () => {
    expect(receiveLotLimitMessage(items(6, 17), {})).toBe("Maksimal 100 lot per Terima Fisik");
    expect(receiveLotLimitMessage([...items(5, 20), itemLines("poi-x", [line(1, 10)])], {})).toBe("Maksimal 100 lot per Terima Fisik");
  });

  test("100 lots are accepted, and an item that did not arrive counts no lot", () => {
    expect(receiveLotLimitMessage(items(5, 20), {})).toBeNull();
    expect(receiveLotLimitMessage([...items(5, 20), itemLines("poi-x", [line(1, 10)])], { "poi-x": true })).toBeNull();
  });
});
