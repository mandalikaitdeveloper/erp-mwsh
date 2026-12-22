import { describe, expect, it } from "vitest";
import { buildPenyerahanDocument, renderPenyerahanPrint, returnedText } from "@/features/qc/penyerahan/penyerahan-print";
import { wireItemFields } from "../qc.fixtures";
import { documentOf, wireLine, wireReversed, wireSent } from "./penyerahan.fixtures";

describe("print of a Penyerahan (AC18, AB9)", () => {
  it("follows FRM-QC-10: Hari / Tanggal, Dari, Kepada, Perihal, the form columns, the statement, and the two boxes", () => {
    const print = buildPenyerahanDocument(documentOf());
    expect(print).toMatchObject({ title: "Serah Terima Barang QC", documentNumber: "QCH-202612-00001", status: "Diterima gudang", watermark: null, orientation: "portrait" });
    expect(print.fields).toEqual([
      { label: "Hari / Tanggal", value: "Rabu, 16 Desember 2026" }, { label: "Dari", value: "QC Incoming" }, { label: "Kepada", value: "Kandangan" },
      { label: "Perihal", value: "Release (lolos QC)" }, { label: "Gudang asal", value: "Gudang QC" }, { label: "Diserahkan oleh", value: "sari@example.com" },
      { label: "Diterima oleh", value: expect.stringContaining("gudang@example.com (") },
    ]);
    expect(print.columns.map(({ label }) => label)).toEqual(["No", "Kode Barang", "Nama Produk", "Ukuran", "Jumlah", "Satuan", "Keterangan", "Diterima"]);
    expect(print.rows).toEqual([{ no: 1, code: "RM01", name: "BOX PARFUM", size: null, qty: "982", uom: "Pcs", note: "Lot LOT-0012 · Batch B-77 · PO PO-0012", received: "982" }]);
    expect(print.statement).toBe("Barang tersebut telah diperiksa bersama dan diterima oleh pihak penerima dalam jumlah sesuai rincian di atas untuk diproses lebih lanjut. Demikian form serah terima ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.");
    expect(print.signatures?.map(({ title, role, detail }) => [title, role, detail])).toEqual([
      ["Yang Menyerahkan,", "QC", "sari@example.com"], ["Yang Menerima,", "Divisi: ........................", "gudang@example.com"],
    ]);
    const html = renderPenyerahanPrint(documentOf());
    for (const text of ["QCH-202612-00001", "982", "Kandangan", "Yang Menerima", "size: A4 portrait"]) expect(html).toContain(text);
    expect(html).not.toContain("DIBATALKAN");
  });

  it("BR37, BR38: a document that waits has no received quantity, and a short one prints the quantity and the reason", () => {
    const waiting = buildPenyerahanDocument(documentOf(wireSent()));
    expect([waiting.status, waiting.columns.map(({ label }) => label).includes("Diterima"), waiting.fields.length]).toEqual(["Menunggu diterima gudang", false, 6]);
    expect(waiting.signatures?.[1]?.detail).toBeNull();
    const short = buildPenyerahanDocument(documentOf({ difference_reason: "Kurang satu box", items: [wireLine({ received_qty: 900 })] }));
    expect(short.rows[0]).toMatchObject({ qty: "982", uom: "Pcs", received: "900" });
    expect(short.fields).toContainEqual({ label: "Alasan selisih", value: "Kurang satu box" });
    expect(buildPenyerahanDocument(documentOf(wireSent({ status: "CANCELLED", reversed_by: "kepala@example.com", reverse_reason: "Batal" }))).watermark).toBe("DIBATALKAN");
  });

  it("BR60 an internal number prints as SJ-2612-IMP-001 (Tanpa batch supplier); a supplier batch prints as before", () => {
    const internal = wireLine({ lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true } });
    expect(buildPenyerahanDocument(documentOf({ items: [internal] })).rows[0]).toMatchObject({ note: "Lot LOT-0012 · Batch SJ-2612-IMP-001 (Tanpa batch supplier) · PO PO-0012" });
    const plain = wireLine({ lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "B-2413", supplier_batch_internal: false } });
    expect(buildPenyerahanDocument(documentOf({ items: [plain] })).rows[0]).toMatchObject({ note: "Lot LOT-0012 · Batch B-2413 · PO PO-0012" });
  });

  it("BR60 FS03 a supplier batch of <b>x</b> prints as text", () => {
    const html = renderPenyerahanPrint(documentOf({ items: [wireLine({ lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "<b>x</b>" } })] }));
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("Batch &lt;b&gt;x&lt;/b&gt;");
  });

  it("prints the FG item itself for an FG warehouse, with no FG pair column (BR13)", () => {
    const print = buildPenyerahanDocument(documentOf({ items: [wireLine({ ...wireItemFields({ sku: "FG01", name: "KT SAKURA", type: "FG", unit: "Pcs" }) })] }));
    expect(print.columns.map(({ label }) => label)).not.toContain("Menjadi FG");
    expect(print.rows[0]).toMatchObject({ code: "FG01", name: "KT SAKURA", uom: "Pcs" });
  });

  it("marks a reversed document with DIBATALKAN, who, and why", () => {
    const html = renderPenyerahanPrint(documentOf(wireReversed()));
    for (const text of ["DIBATALKAN", "kepala@example.com", "Salah gudang"]) expect(html).toContain(text);
  });

  it("AB9 prints HTML of a name as text", () => {
    const script = "<script>alert(1)</script>";
    const html = renderPenyerahanPrint(documentOf({ handed_over_by: script, items: [wireLine({ ...wireItemFields({ sku: "RM01", name: script, unit: "Pcs" }) })] }));
    expect(html).not.toContain(script);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("sums what a reversal brings back per unit", () => {
    expect(returnedText(documentOf())).toBe("982 Pcs");
    const items = [wireLine(), wireLine({ slug: "b", qty: 600, received_qty: 500 }), wireLine({ slug: "c", qty: 20.5, received_qty: null, ...wireItemFields({ sku: "RM03", name: "Alkohol", unit: "KG" }) })];
    expect(returnedText(documentOf({ items }))).toBe("1.482 Pcs dan 20,5 KG");
  });
});
