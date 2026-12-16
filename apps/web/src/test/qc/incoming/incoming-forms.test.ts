import { describe, expect, test } from "vitest";
import { SJ_FILE_REQUIRED_MESSAGE, buildReceiveItems, validateArrivalFile } from "@/features/qc/incoming/incoming-forms";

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
