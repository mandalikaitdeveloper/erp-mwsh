import { describe, expect, test } from "vitest";
import { buildCountDocument, renderCountPrint } from "@/features/qc/incoming/prints/count-report-print";
import { incomingWith, wireCount, wireLot } from "./decision.fixtures";

function printOf(fields: Record<string, unknown> = {}, lotFields: Record<string, unknown> = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { accepted_qty: 998, counts: [wireCount("c-1", fields)], ...lotFields })]);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, count: lot.counts[0]! };
}
const values = (data: ReturnType<typeof printOf>) => Object.fromEntries(buildCountDocument(data).fields.map(({ label, value }) => [label, value]));

describe("the documents of Cek Kuantitas (final-decision BR6, BR7)", () => {
  test("the Laporan Kuantitas names the missing goods of the box", () => {
    const data = printOf();
    const document = buildCountDocument(data);
    expect(document).toMatchObject({ title: "Laporan Kuantitas", documentNumber: "LOT-0012", status: "RELEASE", watermark: null });
    expect(values(data)).toMatchObject({ "Jumlah diterima": "1.000 Pcs", "Box fisik": "40 box fisik (40 @ 25)", "Box dibuka": "8 dari minimal 8", Good: "998 Pcs", "Issue (barang kurang)": "2 Pcs" });
    expect(values(data)).not.toHaveProperty("Barang lebih");
    expect(document.rows).toEqual([{ no: 1, kind: "Box isi", boxes: "1", content: "25 Pcs", good: "23 Pcs", reject: "2 Pcs", more: null }]);
    expect(document.signatures.map(({ role }) => role)).toEqual(["QC", "Kepala QC"]);
  });

  test("a surplus is Barang lebih, not a issue", () => {
    const data = printOf({ actual_qty: 1005, over_receipt_reason: "Bonus pemasok" });
    expect(values(data)).toMatchObject({ Good: "1.005 Pcs", "Issue (barang kurang)": "0 Pcs", "Barang lebih": "5 Pcs", "Alasan jumlah melebihi sisa PO": "Bonus pemasok" });
  });

  test("a Hold prints the Berita Acara of FRM-QC-11 with its number; a corrected one has the watermark", () => {
    const data = printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001", note: "Box 3 kurang 2" });
    const document = buildCountDocument(data);
    expect(document).toMatchObject({
      title: "Berita Acara Pemeriksaan Barang", documentNumber: "BAK-202612-00001", status: "HOLD", orientation: "portrait", tableTitle: "I. Data Barang",
    });
    expect(document.intro).toMatch(/^Pada hari \w+, tanggal /);
    expect(document.rows).toEqual([{ no: 1, name: "Box Parfum 50 ml", code: "RM01", qty: "1.000 Pcs" }]);
    expect(document.sections).toEqual([expect.objectContaining({
      title: "II. Hasil Temuan", rows: [{ no: 1, kind: "Box isi", boxes: "1", content: "25 Pcs", good: "23 Pcs", reject: "2 Pcs", more: null }],
    })]);
    expect(document.photos).toEqual({ title: "III. Dokumentasi", items: [] });
    expect(values(data)).not.toHaveProperty("Rincian selisih");
    expect(values(data)).not.toHaveProperty("Item");
    expect(values(data)).toMatchObject({ Lot: "LOT-0012", "Jumlah diterima": "1.000 Pcs", Good: "998 Pcs" });
    expect(document.signatures.map(({ title, role }) => [title, role])).toEqual([["Dibuat Oleh", "Quality Control"], ["Diperiksa Oleh", "Kepala Unit QC"], ["Diketahui Oleh", ""]]);
    expect(renderCountPrint(printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001", reversed: true }))).toContain("DIBATALKAN");
  });

  // full-inspection AC10, AC15, AC16, AC21: the lot of 1.000 in 40 boxes, held at 998 and counted again at 995.
  describe("Hitung 100% (full-inspection BR8, BR12)", () => {
    const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
    const held = (fields: Record<string, unknown> = {}) => ({ outcome: "HOLD", ba_number: "KTS-202612-00001", full_inspection: order, ...fields });
    const full = (fields: Record<string, unknown> = {}) => wireCount("c-2", { actual_qty: 995, delta_qty: -5, opened_box_count: 40, minimum_opened_box_count: 8, full_count: true, ...fields });
    const actions = (data: ReturnType<typeof printOf>) => buildCountDocument(data).blocks?.[0]?.lines;
    const COUNT = [{ label: "Akar Permasalahan", text: null }, { label: "Tindakan Perbaikan", text: "Hitung 100%" }, { label: "Tindakan Pencegahan", text: null }];

    test("AC10 the Laporan Kuantitas of the result names the full count and a shortage of 5, not 7", () => {
      const data = printOf(held(), { accepted_qty: 995, counts: [wireCount("c-1", held()), full()] });
      const result = { ...data, count: data.lot.counts[1]! };
      expect(values(result)).toMatchObject({ "Cara hitung": "Hitung 100%: semua box dibuka", Good: "995 Pcs", "Issue (barang kurang)": "5 Pcs" });
      expect(renderCountPrint(result)).toContain("Hitung 100%: semua box dibuka");
    });

    test("AC21 a count of a sample of the boxes has no such line", () => {
      expect(values(printOf())).not.toHaveProperty("Cara hitung");
      expect(renderCountPrint(printOf())).not.toContain("Hitung 100%");
    });

    test("AC15 the choice of the check fills Tindakan Perbaikan of the BA", () => {
      expect(actions(printOf(held()))).toEqual(COUNT);
      expect(renderCountPrint(printOf(held()))).toContain("Hitung 100%");
    });

    test.each([
      ["a result of 995", { accepted_qty: 995, counts: [wireCount("c-1", held()), full()] }],
      ["the correction of that result", { counts: [wireCount("c-1", held()), full({ reversed: true })] }],
      ["a corrected result of 996", { accepted_qty: 996, counts: [wireCount("c-1", held()), full({ reversed: true }), full({ slug: "c-3", actual_qty: 996, delta_qty: -4 })] }],
    ])("AC15 A7 after %s the BA keeps 998, the held 1.000, its finding, and its action", (_name, lot) => {
      const data = printOf({}, lot);
      expect(values(data)).toMatchObject({ Good: "998 Pcs", "Issue (barang kurang)": "2 Pcs" });
      expect(buildCountDocument(data).rows).toMatchObject([{ qty: "1.000 Pcs" }]);
      expect(buildCountDocument(data).sections?.[0]?.rows).toMatchObject([{ good: "23 Pcs", reject: "2 Pcs" }]);
      expect(actions(data)).toEqual(COUNT);
    });

    test("AC16 a move leaves the BA as it was", () => {
      const moved = printOf(held({ full_inspection: { ...order, at_check: false, reason: "Banyak box penyok", created_by: "kepala@example.com" } }));
      expect(buildCountDocument(moved)).toEqual(buildCountDocument(printOf(held({ full_inspection: null }))));
      expect(renderCountPrint(moved)).not.toMatch(/Hitung 100%|Banyak box penyok/);
    });
  });

  test("the Laporan Kuantitas stays landscape and keeps Rincian selisih", () => {
    const data = printOf({ note: "Box 3 kurang 2" });
    expect(buildCountDocument(data).orientation).toBeUndefined();
    expect(values(data)).toMatchObject({ "Rincian selisih": "Box 3 kurang 2" });
  });

  test("the Laporan Kuantitas holds no text part and gets no watermark from a corrected receipt; only its own correction marks it (form-templates BR24)", () => {
    const corrections = [{ slug: "k-1", kind: "RECEIVE", source_event_slug: "lot-0012", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }];
    expect(buildCountDocument(printOf({}, { corrections }))).toMatchObject({ title: "Laporan Kuantitas", watermark: null });
    expect(buildCountDocument(printOf({ reversed: true }))).toMatchObject({ title: "Laporan Kuantitas", watermark: "DIBATALKAN" });
    expect(buildCountDocument(printOf()).blocks).toBeUndefined();
    expect(renderCountPrint(printOf())).not.toContain("Tanda tangan untuk");
  });

  test("a count from before the count by boxes prints without boxes", () => {
    const data = printOf({ box_lines: [], opened_box_count: null, minimum_opened_box_count: null });
    expect(values(data)).toMatchObject({ "Box fisik": null, "Box dibuka": null });
    expect(buildCountDocument(data).rows).toEqual([{ kind: "Tidak ada" }]);
  });

  test("BR60 the Laporan Kuantitas and the BA of a count Hold print an internal number as SJ-2612-IMP-001 (Tanpa batch supplier)", () => {
    const internal = { supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true };
    expect(values(printOf({}, internal))).toMatchObject({ "Batch supplier": "SJ-2612-IMP-001 (Tanpa batch supplier)" });
    expect(values(printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001" }, internal))).toMatchObject({ "Batch supplier": "SJ-2612-IMP-001 (Tanpa batch supplier)" });
    expect(values(printOf({}, { supplier_batch: "B-2413" }))).toMatchObject({ "Batch supplier": "B-2413" });
    expect(values(printOf({ outcome: "HOLD", ba_number: "BAK-202612-00001" }, { supplier_batch: "B-2413" }))).toMatchObject({ "Batch supplier": "B-2413" });
  });

  test("BR60 FS03 a supplier batch of <b>x</b> prints as text on the report and on the BA", () => {
    for (const fields of [{}, { outcome: "HOLD", ba_number: "BAK-202612-00001" }]) {
      const html = renderCountPrint(printOf(fields, { supplier_batch: "<b>x</b>" }));
      expect(html).not.toContain("<b>x</b>");
      expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    }
  });

  test("FS03 escapes typed text", () => {
    expect(renderCountPrint(printOf({ note: "<img src=x>" }))).not.toContain("<img src=x>");
  });
});
