import { describe, expect, test } from "vitest";
import { buildArrivalDocument, renderArrivalPrint } from "@/features/qc/incoming/prints/arrival-print";
import { incomingWith, wireLot } from "./decision.fixtures";

const values = (document: ReturnType<typeof buildArrivalDocument>) => Object.fromEntries(document.fields.map(({ label, value }) => [label, value]));

describe("Penerimaan Barang Datang (form FRM-QC-01)", () => {
  test("prints the SJ, the boxes of the Packing List, each item with the SJ and the actual quantity, and three signatures", () => {
    const incoming = incomingWith([
      wireLot("lot-0012", { supplier_batch: "B-77", packing_lines: [{ box_content_qty: 25, box_count: 30 }, { box_content_qty: 10, box_count: 2 }] }),
      wireLot("lot-0013", { supplier_batch: "B-78", received_qty: 200, packing_lines: [{ box_content_qty: 25, box_count: 8 }] }),
    ]);
    const document = buildArrivalDocument(incoming);
    expect(document).toMatchObject({ title: "Penerimaan Barang Datang", documentNumber: "QCI-2026-0001", orientation: "portrait" });
    expect(values(document)).toEqual({
      "No. Surat Jalan": "SJ-001", "Tanggal Terbit": "16 Okt 2026", Department: "", "Total Carton": "40",
      "Nomor PO": "PO-2026-0001", Supplier: "PT Pemasok", "Gudang QC": "Gudang QC", "Tanggal tiba": "17 Okt 2026", Catatan: null,
    });
    expect(document.columns.map(({ label }) => label)).toEqual(["No", "Jenis", "Kode Barang", "Nama Barang", "Jumlah", "Keterangan", "Aktual Kedatangan"]);
    expect(document.rows).toEqual([{ no: 1, kind: null, code: "RM01", name: "Box Parfum 50 ml", qty: "1.000 Pcs", note: "Batch B-77, B-78", actual: "1.000 Pcs" }]);
    expect(document.signatures.map(({ title, role }) => [title, role])).toEqual([
      ["Dibuat Oleh", "Quality Control"], ["Diverifikasi Oleh", "Inventory Control Staff"], ["Diketahui Oleh", "FAT"],
    ]);
  });

  test("a lot without a Packing List counts its physical boxes; without boxes Total Carton stays empty", () => {
    expect(values(buildArrivalDocument(incomingWith([wireLot("lot-0012", { total_box_count: 12 })])))["Total Carton"]).toBe("12");
    expect(values(buildArrivalDocument(incomingWith([wireLot("lot-0012")])))["Total Carton"]).toBe("");
  });

  test("BR60 an internal number prints as SJ-2612-IMP-001 (Tanpa batch supplier) beside a supplier batch", () => {
    const document = buildArrivalDocument(incomingWith([wireLot("lot-0012", { supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true }), wireLot("lot-0013", { supplier_batch: "B-78" })]));
    expect(document.rows[0]).toMatchObject({ note: "Batch SJ-2612-IMP-001 (Tanpa batch supplier), B-78" });
  });

  test("BR60 CR-fe F13 an internal number X and a supplier batch literally named 'X (Tanpa batch supplier)' both stay; one batch of two lots prints once", () => {
    const document = buildArrivalDocument(incomingWith([
      wireLot("lot-0012", { supplier_batch: "X", supplier_batch_internal: true }),
      wireLot("lot-0013", { supplier_batch: "X (Tanpa batch supplier)" }),
      wireLot("lot-0014", { supplier_batch: "X", supplier_batch_internal: true }),
    ]));
    expect(document.rows[0]).toMatchObject({ note: "Batch X (Tanpa batch supplier), X (Tanpa batch supplier)" });
  });

  test("BR60 FS03 a supplier batch of <b>x</b> prints as text", () => {
    const html = renderArrivalPrint(incomingWith([wireLot("lot-0012", { supplier_batch: "<b>x</b>" })]));
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("Batch &lt;b&gt;x&lt;/b&gt;");
  });

  test("FS03 escapes typed text", () => {
    const html = renderArrivalPrint(incomingWith([wireLot("lot-0012", { supplier_batch: "<img src=x>" })], { notes: "<script>alert(1)</script>" }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("size: A4 portrait");
  });
});

// The mark of an internal SJ number on the prints (final-decision BR67, AC95).
describe("an internal SJ number on Penerimaan Barang Datang", () => {
  const sjOf = (fields: Record<string, unknown>) => values(buildArrivalDocument(incomingWith([wireLot("lot-0012")], fields)))["No. Surat Jalan"];

  test("AC95 SJ-2612-IMP-005 prints with (Nomor internal); SJ-01 without it, also when it equals an internal number; the real number after a replacement without it", () => {
    expect(sjOf({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true })).toBe("SJ-2612-IMP-005 (Nomor internal)");
    expect(sjOf({ delivery_note_number: "SJ-01", delivery_note_number_internal: false, internal_batch_number: "SJ-01" })).toBe("SJ-01");
    expect(sjOf({ delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false })).toBe("SJ/XII/778");
  });

  test("FS03 the marked number is escaped in the HTML", () => {
    const html = renderArrivalPrint(incomingWith([wireLot("lot-0012")], { delivery_note_number: "<b>SJ</b>", delivery_note_number_internal: true }));
    expect(html).toContain("&lt;b&gt;SJ&lt;/b&gt; (Nomor internal)");
    expect(html).not.toContain("<b>SJ</b>");
  });
});
