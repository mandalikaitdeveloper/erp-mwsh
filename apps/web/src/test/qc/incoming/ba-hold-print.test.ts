import { describe, expect, test } from "vitest";
import { baHoldPhotoSlugs, buildBaHoldDocument, renderBaHoldPrint } from "@/features/qc/incoming/prints/ba-hold-print";
import { lotSourceFields } from "@/features/qc/incoming/prints/lot-document";
import { incomingWith, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

function printOf(lotFields: Record<string, unknown>, fields = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { supplier_batch: "B-77", sampling_plan: planFields, ...lotFields })], fields);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, hold: lot.decisions.find((decision) => decision.result === "HOLD")! };
}
const links = new Map([["photo-1", "https://files.example.com/photo-1.jpg"], ["photo-2", "https://files.example.com/photo-2.jpg"]]);
const values = (data: ReturnType<typeof printOf>) => Object.fromEntries(buildBaHoldDocument(data).fields.map(({ label, value }) => [label, value]));

describe("BA HOLD print (BR51, form FRM-QC-11)", () => {
  test("AC61 follows FRM-QC-11: the day, the item table, each baris cacat, the photos, and three signatures with an empty third role", () => {
    const data = printOf({ decisions: [{ ...wireHold(), defects: [wireDefect(1, 6, "Tutup bocor"), wireDefect(2, 3, "Cetakan miring")] }] });
    const document = buildBaHoldDocument({ ...data, photoLinks: links });
    expect(document).toMatchObject({
      title: "Berita Acara Pemeriksaan Barang", documentNumber: "BAH-202612-00001", status: "HOLD", watermark: null, orientation: "portrait",
      intro: "Pada hari Rabu, tanggal 16 Desember 2026, telah dilakukan pemeriksaan oleh Quality Control terhadap barang berikut dan ditemukan ketidaksesuaian dengan rincian sebagai berikut:",
      tableTitle: "I. Data Barang",
      statement: "Demikian Berita Acara ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.",
    });
    expect(values(data)).toEqual({
      "Nomor PO": "PO-2026-0001", Supplier: "PT Pemasok", "Surat Jalan": "SJ-001 (16 Okt 2026)", Lot: "LOT-0012",
      "Batch supplier": "B-77", "Unit diperiksa (n)": "80", "Ac / Re": "7 / 8", "Jumlah cacat": "9 dari 80 unit", "Alasan menahan": null,
    });
    expect(document.rows).toEqual([{ no: 1, name: "Box Parfum 50 ml", code: "RM01", qty: "1.000 Pcs" }]);
    expect(document.sections).toEqual([expect.objectContaining({
      title: "II. Hasil Temuan",
      rows: [{ no: 1, reason: "Tutup bocor", defect_qty: "6", photos: 1 }, { no: 2, reason: "Cetakan miring", defect_qty: "3", photos: 1 }],
    })]);
    expect(document.photos).toEqual({ title: "III. Dokumentasi", items: [
      { src: "https://files.example.com/photo-1.jpg", caption: "Foto 1. Tutup bocor" },
      { src: "https://files.example.com/photo-2.jpg", caption: "Foto 2. Cetakan miring" },
    ] });
    expect(document.signatures.map(({ title, role }) => [title, role])).toEqual([["Dibuat Oleh", "Quality Control"], ["Diperiksa Oleh", "Kepala Unit QC"], ["Diketahui Oleh", ""]]);
  });

  test("the Catatan of the HOLD is Akar Masalah dan Kesimpulan; Tindakan Perbaikan and Pencegahan stay empty lines", () => {
    const document = buildBaHoldDocument(printOf({ decisions: [{ ...wireHold(), notes: "Supplier salah cetak" }] }));
    expect(document.blocks).toEqual([
      { title: "IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan)", lines: [{ label: "Tindakan Perbaikan", text: null }, { label: "Tindakan Pencegahan", text: null }] },
      { title: "V. Akar Masalah dan Kesimpulan", lines: [{ text: "Supplier salah cetak" }] },
    ]);
    const empty = buildBaHoldDocument(printOf({ decisions: [{ ...wireHold(), notes: null }] }));
    expect(empty.blocks?.[1]?.lines).toEqual([{ text: null }, { text: null }]);
  });

  // full-inspection BR12: the action of the check goes on its line. Nothing after the check changes the BA (A7).
  describe("Tindakan Perbaikan of Sortir 100% (full-inspection AC15, AC16)", () => {
    const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
    const ordered = (fields = {}) => ({ ...wireHold(), full_inspection: order, ...fields });
    const sorted = (fields = {}) => wireDecision("qcd-2", {
      result: "RELEASED", checked_qty: 991, sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(1, 91, "Penyok", "SORTING")], ...fields,
    });
    const actions = (data: ReturnType<typeof printOf>) => buildBaHoldDocument(data).blocks?.[0]?.lines;
    const SORT = [{ label: "Tindakan Perbaikan", text: "Sortir 100%" }, { label: "Tindakan Pencegahan", text: null }];

    test("AC15 the choice of the check fills the line, and only that line of the BA changes", () => {
      const data = printOf({ decisions: [ordered()] });
      expect(actions(data)).toEqual(SORT);
      const [action, ...rest] = buildBaHoldDocument(data).blocks!;
      const [, ...plainRest] = buildBaHoldDocument(printOf({ decisions: [wireHold()] })).blocks!;
      expect(action!.title).toBe("IV. Tindakan Koreksi dan Pencegahan (diisi bila diperlukan)");
      expect(rest).toEqual(plainRest);
      expect(renderBaHoldPrint(data)).toContain("Sortir 100%");
    });

    test.each([
      ["the result", [ordered(), sorted()]],
      ["the correction of the result", [ordered(), sorted({ reversed: true })]],
      ["the final decision", [ordered(), sorted(), wireDecision("qcd-3", { good_qty: 900, reject_qty: 100, sample_decision_slug: "qcd-hold", sampling_plan: planFields })]],
      ["its own correction", [ordered({ reversed: true })]],
    ])("AC15 after %s the BA keeps the action, the held 1.000, and the 9 issues", (_name, decisions) => {
      const data = printOf({ decisions });
      const document = buildBaHoldDocument(data);
      expect(document.blocks?.[0]?.lines).toEqual(SORT);
      expect(document.rows).toMatchObject([{ qty: "1.000 Pcs" }]);
      expect(document.sections?.[0]?.rows).toMatchObject([{ reason: "Tutup bocor", defect_qty: "9" }]);
      expect(values(data)).toMatchObject({ "Jumlah cacat": "9 dari 80 unit" });
    });

    test("AC16 a move leaves the BA as it was: its lines stay empty and its number stays", () => {
      const moved = printOf({ decisions: [ordered({ full_inspection: { ...order, at_check: false, reason: "Visual juga buruk", created_by: "kepala@example.com" } })] });
      expect(buildBaHoldDocument(moved)).toEqual(buildBaHoldDocument(printOf({ decisions: [wireHold()] })));
      expect(renderBaHoldPrint(moved)).not.toMatch(/Sortir 100%|Visual juga buruk/);
    });
  });

  test("baHoldPhotoSlugs lists the photos that the BA prints", () => {
    const data = printOf({ decisions: [{ ...wireHold(), defects: [wireDefect(1, 6, "Tutup bocor"), wireDefect(2, 3, "Cetakan miring")] }] });
    expect(baHoldPhotoSlugs(data)).toEqual(["photo-1", "photo-2"]);
  });

  test("AC65 a corrected HOLD keeps 1.000 after a new count of 990 and has the watermark", () => {
    const data = printOf({ accepted_qty: 990, hold_qty: 990, decisions: [{ ...wireHold(), reversed: true }] });
    expect(buildBaHoldDocument(data).rows).toMatchObject([{ qty: "1.000 Pcs" }]);
    expect(renderBaHoldPrint(data)).toContain("DIBATALKAN");
  });

  test("AC66 the held rest shows 400, the sample of the first decision, and the typed reason", () => {
    const first = wireDecision("qcd-1", { good_qty: 600, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup bocor")] });
    const hold = { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400, deviation_reason: "Cetakan pudar" };
    const data = printOf({ good_qty: 600, hold_qty: 400, decisions: [first, hold] });
    expect(values(data)).toMatchObject({ "Jumlah cacat": "3 dari 80 unit", "Alasan menahan": "Cetakan pudar" });
    expect(buildBaHoldDocument(data).rows).toMatchObject([{ qty: "400 Pcs" }]);
    expect(buildBaHoldDocument(data).sections?.[0]?.rows).toHaveLength(1);
  });

  test("the held rest with sorted lines of its own still shows the 3 rejects of the first sample", () => {
    const first = wireDecision("qcd-1", { good_qty: 600, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup bocor")] });
    const sorted = { ...wireDefect(1, 2, "Penyok"), source: "SORTING" };
    const hold = { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [sorted], held_qty: 397 };
    const document = buildBaHoldDocument(printOf({ good_qty: 600, hold_qty: 397, decisions: [first, hold] }));
    expect(document.sections?.[0]?.rows).toMatchObject([{ reason: "Tutup bocor", defect_qty: "3" }]);
  });

  test("a KG lot without a plan has units on its numbers, and no n unit or Ac / Re", () => {
    const hold = { ...wireHold(), sampling_plan: undefined, recommendation: null, sample_defect_qty: 5.5, held_qty: 100, defects: [wireDefect(1, 5.5, "Bau")] };
    const data = printOf({ sampling_plan: undefined, decisions: [hold] }, { uom: "KG" });
    expect(values(data)).toMatchObject({ "Unit diperiksa (n)": null, "Ac / Re": null, "Jumlah cacat": "5,5 KG" });
    expect(buildBaHoldDocument(data).rows[0]).toMatchObject({ qty: "100 KG" });
    expect(buildBaHoldDocument(data).sections?.[0]?.rows[0]).toMatchObject({ defect_qty: "5,5 KG" });
  });

  test("a HOLD without a baris cacat says so and prints two empty photo boxes", () => {
    const document = buildBaHoldDocument(printOf({ decisions: [{ ...wireHold(), defects: [], sample_defect_qty: 0 }] }));
    expect(document.sections?.[0]?.rows).toEqual([{ reason: "Tidak ada cacat" }]);
    expect(document.photos?.items).toEqual([]);
  });

  test("BR60 an internal number prints as SJ-2612-IMP-001 (Tanpa batch supplier)", () => {
    expect(values(printOf({ ...{ supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true }, decisions: [wireHold()] }))).toMatchObject({ "Batch supplier": "SJ-2612-IMP-001 (Tanpa batch supplier)" });
  });

  test("BR60 FS03 a supplier batch of <b>x</b> prints as text", () => {
    const html = renderBaHoldPrint(printOf({ supplier_batch: "<b>x</b>", decisions: [wireHold()] }));
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  test("FS03 escapes typed text", () => {
    const html = renderBaHoldPrint(printOf({ decisions: [{ ...wireHold(), deviation_reason: "<script>alert(1)</script>", defects: [wireDefect(1, 9, "<img src=x>")] }] }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });
});

// special-test BR18 (ui.md → BA print): the HOLD of AC32 on lot L1 of 1.000 Pcs. Visual baris issue 3 and the destructive "Uji Bocor"
// (Uji Khusus AQL 1,0: 13 pcs, Ac 0 / Re 1) with baris issue 1, each with a photo. The test destroyed 13, so 1.000 − 13 = 987 is held.
describe("BA HOLD print with special tests (special-test BR18)", () => {
  const ujiKhusus = { ...planFields, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0" },
    level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, was_default: true, chosen_reason: null };
  const bocor = (fields = {}) => ({
    position: 1, name: "Uji Bocor", destructive: true, sampling_plan: ujiKhusus, defect_qty: 1, recommendation: "HOLD",
    issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" }, ...fields,
  });
  const hold = (fields = {}) => ({
    ...wireHold(), sample_defect_qty: 3, held_qty: 987,
    defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }], special_tests: [bocor()], ...fields,
  });
  const l1 = (decisions: Record<string, unknown>[], fields = {}) => printOf({ hold_qty: 987, special_sample_qty: 13, quality_status: "HOLD", decisions, ...fields });

  test("AC34 holds 987, names Unit rusak karena uji 13 Pcs, and has one table and the photos per test", () => {
    const data = l1([hold()]);
    const document = buildBaHoldDocument({ ...data, photoLinks: links });
    expect(document.rows).toEqual([{ no: 1, name: "Box Parfum 50 ml", code: "RM01", qty: "987 Pcs" }, { no: "", name: "Unit rusak karena uji", code: "", qty: "13 Pcs" }]);
    expect(values(data)).toMatchObject({ "Unit diperiksa (n)": "80", "Ac / Re": "7 / 8", "Jumlah cacat": "3 dari 80 unit" });
    expect(document.sections).toEqual([
      expect.objectContaining({ title: "II. Hasil Temuan — Uji Visual", rows: [{ no: 1, reason: "Tutup retak", defect_qty: "3", photos: 1 }] }),
      expect.objectContaining({
        title: "Uji Khusus — Uji Bocor · Uji Khusus AQL 1,0 · Unit diperiksa 13 · Ac 0 / Re 1 · Jumlah cacat 1",
        rows: [{ no: 1, reason: "Bocor di segel", defect_qty: "1", photos: 1 }],
      }),
    ]);
    expect(document.photos?.items).toEqual([
      { src: "https://files.example.com/photo-1.jpg", caption: "Foto 1. Uji Visual: Tutup retak" },
      { src: "https://files.example.com/photo-2.jpg", caption: "Foto 2. Uji Bocor: Bocor di segel" },
    ]);
    expect(baHoldPhotoSlugs(data)).toEqual(["photo-1", "photo-2"]);
    const html = renderBaHoldPrint(data);
    expect(html).toContain("Unit rusak karena uji");
    expect(html).toContain("Uji Khusus — Uji Bocor");
  });

  test("AC41 after Tolak seluruh lot the BA of the HOLD still names Unit rusak karena uji 13 Pcs", () => {
    const rejected = wireDecision("qcd-2", { result: "DECIDED", reject_qty: 987, sample_decision_slug: "qcd-hold", sampling_plan: planFields });
    const data = l1([hold(), rejected], { hold_qty: 0, reject_qty: 987, quality_status: "REJECT" });
    expect(buildBaHoldDocument(data).rows).toContainEqual({ no: "", name: "Unit rusak karena uji", code: "", qty: "13 Pcs" });
  });

  test("a reversed Goods Issue and a test that is not destructive destroy nothing: no Unit rusak row, the tables stay", () => {
    const reversed = bocor({ issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "REVERSED" } });
    const aroma = bocor({ position: 2, name: "Uji Aroma", destructive: false, defect_qty: 0, recommendation: "ACCEPT", issue: null });
    const document = buildBaHoldDocument(l1([hold({ special_tests: [reversed, aroma] })], { special_sample_qty: 0 }));
    expect(document.rows).toHaveLength(1);
    expect(document.sections?.map(({ title }) => title)).toEqual([
      "II. Hasil Temuan — Uji Visual",
      "Uji Khusus — Uji Bocor · Uji Khusus AQL 1,0 · Unit diperiksa 13 · Ac 0 / Re 1 · Jumlah cacat 1",
      "Uji Khusus — Uji Aroma · Uji Khusus AQL 1,0 · Unit diperiksa 13 · Ac 0 / Re 1 · Jumlah cacat 0",
    ]);
    expect(document.sections?.[2]?.rows).toEqual([{ reason: "Tidak ada cacat" }]);
  });

  test("the held rest shows the special tests of the first decision", () => {
    const first = wireDecision("qcd-1", {
      result: "RELEASED", sample_defect_qty: 3, recommendation: "HOLD", sampling_plan: planFields,
      defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }], special_tests: [bocor()],
    });
    // As the API sends it (special-test api.md → Stored result): the held rest has an empty special_tests, and sample_decision_slug names the owner.
    const rest = hold({ sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], special_tests: [], held_qty: 400 });
    const data = l1([first, rest]);
    expect(buildBaHoldDocument(data).sections?.map(({ rows }) => rows)).toEqual([
      [{ no: 1, reason: "Tutup retak", defect_qty: "3", photos: 1 }], [{ no: 1, reason: "Bocor di segel", defect_qty: "1", photos: 1 }],
    ]);
    expect(baHoldPhotoSlugs(data)).toEqual(["photo-1", "photo-2"]);
  });

  test("FS03 escapes the name of a special test", () => {
    const html = renderBaHoldPrint(l1([hold({ special_tests: [bocor({ name: "<img src=x onerror=alert(1)>" })] })]));
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("Uji Khusus — &lt;img src=x onerror=alert(1)&gt;");
  });
});

// The lot documents print the mark of an internal SJ number (final-decision BR67, AC95).
describe("an internal SJ number on the lot documents", () => {
  const suratJalan = (fields: Record<string, unknown>) => lotSourceFields(printOf({}, fields)).find(({ label }) => label === "Surat Jalan")?.value;

  test("AC95 the Surat Jalan field has (Nomor internal) for an internal number, none for SJ-01, none after a replacement", () => {
    expect(suratJalan({ sj_number: "SJ-2612-IMP-005", sj_date: "2026-12-22", sj_number_internal: true })).toBe("SJ-2612-IMP-005 (Nomor internal) (22 Des 2026)");
    expect(suratJalan({ sj_number: "SJ-01", sj_number_internal: false, internal_batch_number: "SJ-01" })).toBe("SJ-01 (16 Okt 2026)");
    expect(suratJalan({ sj_number: "SJ/XII/778", sj_date: "2026-12-21", sj_number_internal: false })).toBe("SJ/XII/778 (21 Des 2026)");
  });
});
