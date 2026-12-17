import { describe, expect, it } from "vitest";
import { buildPenyerahanDocument, renderPenyerahanPrint, returnedText } from "@/features/qc/penyerahan/penyerahan-print";
import { documentOf, wireLine, wireReversed, wireSent } from "./penyerahan.fixtures";

describe("print of a Penyerahan (AC18, AB9)", () => {
  it("has the number, the date, both warehouses, the lot with 982, and the boxes QC and Penerima", () => {
    const print = buildPenyerahanDocument(documentOf());
    expect(print).toMatchObject({ documentNumber: "QCH-202612-00001", status: "Diterima gudang", watermark: null });
    expect(print.fields).toEqual([
      { label: "Tanggal", value: "16 Des 2026" }, { label: "Gudang asal", value: "Gudang QC" }, { label: "Gudang tujuan", value: "Kandangan" }, { label: "Diserahkan oleh", value: "sari@example.com" },
      { label: "Diterima oleh", value: expect.stringContaining("gudang@example.com (") },
    ]);
    expect(print.rows).toEqual([{ no: 1, lot: "LOT-0012", item: "RM01 BOX PARFUM", fg: "—", po: "PO-0012", batch: "B-77", qty: "982 Pcs", received: "982 Pcs" }]);
    expect(print.columns.map(({ label }) => label)).toEqual(["No", "Lot", "Item", "PO", "Batch", "Jumlah", "Diterima"]);
    expect(print.signatures?.map(({ role }) => role)).toEqual(["QC", "Penerima"]);
    const html = renderPenyerahanPrint(documentOf());
    for (const text of ["QCH-202612-00001", "982 Pcs", "Kandangan", "Penerima"]) expect(html).toContain(text);
    expect(html).not.toContain("DIBATALKAN");
  });

  it("BR37, BR38: a document that waits has no received quantity, and a short one prints the quantity and the reason", () => {
    const waiting = buildPenyerahanDocument(documentOf(wireSent()));
    expect([waiting.status, waiting.columns.map(({ label }) => label).includes("Diterima"), waiting.fields.length]).toEqual(["Menunggu diterima gudang", false, 4]);
    const short = buildPenyerahanDocument(documentOf({ difference_reason: "Kurang satu box", items: [wireLine({ received_qty: 900 })] }));
    expect(short.rows[0]).toMatchObject({ qty: "982 Pcs", received: "900 Pcs" });
    expect(short.fields).toContainEqual({ label: "Alasan selisih", value: "Kurang satu box" });
    expect(buildPenyerahanDocument(documentOf(wireSent({ status: "CANCELLED", reversed_by: "kepala@example.com", reverse_reason: "Batal" }))).watermark).toBe("DIBATALKAN");
  });

  it("names the paired FG of an FG warehouse", () => {
    const print = buildPenyerahanDocument(documentOf({ items: [wireLine({ fg: { code: "FG01", name: "KT SAKURA" } })] }));
    expect(print.columns.map(({ label }) => label)).toContain("Menjadi FG");
    expect(print.rows[0]).toMatchObject({ fg: "FG01 KT SAKURA" });
  });

  it("marks a reversed document with DIBATALKAN, who, and why", () => {
    const html = renderPenyerahanPrint(documentOf(wireReversed()));
    for (const text of ["DIBATALKAN", "kepala@example.com", "Salah gudang"]) expect(html).toContain(text);
  });

  it("AB9 prints HTML of a name as text", () => {
    const script = "<script>alert(1)</script>";
    const html = renderPenyerahanPrint(documentOf({ handed_over_by: script, items: [wireLine({ rm: { slug: "rm-1", code: null, name: script, uom: "Pcs" } })] }));
    expect(html).not.toContain(script);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("sums what a reversal brings back per unit", () => {
    expect(returnedText(documentOf())).toBe("982 Pcs");
    const items = [wireLine(), wireLine({ slug: "b", qty: 600, received_qty: 500 }), wireLine({ slug: "c", qty: 20.5, received_qty: null, rm: { slug: "rm-3", code: "RM03", name: "Alkohol", uom: "KG" } })];
    expect(returnedText(documentOf({ items }))).toBe("1.482 Pcs dan 20,5 KG");
  });
});
