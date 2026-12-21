import { describe, expect, test } from "vitest";
import {
  PACKING_LIST_REQUIRED_MESSAGE, buildReceiveItems, buildReceiveRequest, receiveItemLotCount, receiveLotLimitMessage, receiveProblems, receiveReferences, receiveRestLine,
  receivedQuantity, suggestBoxes, validateArrivalFile, type ReceiveItemLines, type ReceiveLine, type ReceiveRow,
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
  const units = new Map([["poi-1", "Pcs"]]);
  const row = (quantity: number, over_receipt_reason = "") => receiveRow("poi-1", [box(1, quantity)], { over_receipt_reason });
  const LIMIT = "Paling banyak 7.920 Pcs (110% dari jumlah kiriman)";

  test.each([[7200, ""], [7100, ""], [7300, "Kirim lebih"], [7920, "Kirim lebih"]] as const)("%s with the reason '%s' is accepted", (quantity, reason) => {
    expect(receiveProblems([row(quantity, reason)], references, units, {})).toEqual([]);
  });

  test("7.300 without a reason names the reason field", () => {
    expect(receiveProblems([row(7300, "  ")], references, units, {})).toEqual([{ row: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }]);
  });

  test("7.921 is above the limit, with or without a reason", () => {
    expect(receiveProblems([row(7921, "Kirim lebih")], references, units, {})).toEqual([{ row: 0, field: "boxes.0.box_count", message: LIMIT }]);
    expect(receiveProblems([row(7921)], references, units, {})).toEqual([{ row: 0, field: "boxes.0.box_count", message: LIMIT }]);
  });

  test("the batches of one item count together, and each batch needs its reason", () => {
    expect(receiveProblems([row(4000), row(3300, "Kirim lebih")], references, units, {})).toEqual([{ row: 0, field: "over_receipt_reason", message: "Alasan kelebihan terima wajib diisi" }]);
    expect(receiveProblems([row(4000, "a"), row(3921, "b")], references, units, {})).toEqual([{ row: 1, field: "boxes.0.box_count", message: LIMIT }]);
  });

  test("a sum of decimals keeps two decimals", () => {
    expect(receiveProblems([row(0.1), row(0.2)], new Map([["poi-1", 0.3]]), units, {})).toEqual([]);
  });

  test("an item without boxes is refused until it is marked as not arrived (final-decision BR22)", () => {
    const rows = [receiveRow("poi-1", [box(10, 720), box(null, null)])];
    expect(receiveProblems(rows, references, units, {})).toEqual([
      { row: 0, field: "boxes.1.box_count", message: "Jumlah box wajib diisi" },
      { row: 0, field: "boxes.1.box_content_qty", message: "Isi per box wajib diisi" },
    ]);
    expect(receiveProblems(rows, references, units, { "poi-1": true })).toEqual([]);
  });

  test("half a box and an empty box are refused at their fields", () => {
    expect(receiveProblems([receiveRow("poi-1", [box(1.5, 0)])], references, units, {}).map((problem) => problem.field)).toEqual(["boxes.0.box_count", "boxes.0.box_content_qty"]);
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
