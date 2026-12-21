import { describe, expect, test } from "vitest";
import { buildQualityReportDocument, renderQualityReportPrint } from "@/features/qc/incoming/prints/quality-report-print";
import { incomingWith, planFields, wireBaFile, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

function sourceOf(decisions: Record<string, unknown>[], lot = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { hold_qty: 0, quality_status: "RELEASE", sampling_plan: planFields, total_box_count: 40, decisions, ...lot })]);
  const item = incoming.items![0]!;
  return { incoming, item, lot: item.lots[0]! };
}
const values = (source: ReturnType<typeof sourceOf>) => Object.fromEntries(buildQualityReportDocument(source).fields.map(({ label, value }) => [label, value]));
const sample = { issue_slug: "i-1", issue_number: "QCO-202612-00001", purpose: "PRODEV", recipient_name: "Tim Prodev", purpose_detail: "Uji aroma", qty: 10, reversed: false };
const accepted = (fields = {}) => wireDecision("qcd-1", {
  good_qty: 997, reject_qty: 3, sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 2, "Tutup bocor"), wireDefect(2, 1, "Cetakan miring")], ...fields,
});

describe("Laporan Kualitas (BR9)", () => {
  test("AC9 shows 3 of 80, GOOD 997, ISSUE 3, and each baris cacat", () => {
    // GOOD of the lot falls with a Goods Issue; the report keeps what was decided.
    const source = sourceOf([accepted()], { good_qty: 982, reject_qty: 3, permanent_issue_qty: 15 });
    const document = buildQualityReportDocument(source);
    expect(values(source)).toMatchObject({ "Issue sampel": "3 dari 80 unit", Rekomendasi: "Terima", GOOD: "997 Pcs", ISSUE: "3 Pcs", "Box fisik": "40", "Unit diperiksa (n)": "80", "Ac / Re": "7 / 8" });
    expect(values(source)).not.toHaveProperty("Berita Acara HOLD");
    expect(document.sections).toHaveLength(1);
    expect(document.sections![0]!.rows).toMatchObject([{ reason: "Tutup bocor", defect_qty: "2", source: "Sampel" }, { reason: "Cetakan miring", defect_qty: "1" }]);
    expect(document.signatures.map(({ role }) => role)).toEqual(["QC", "Kepala QC"]);
  });

  test("a sort after a HOLD has its own block, the BA number, and the total of both", () => {
    const sort = wireDecision("qcd-2", { good_qty: 940, reject_qty: 60, deviation_reason: "Sudah disortir", sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(1, 51, "Tutup retak", "SORTING")] });
    const source = sourceOf([wireHold([wireBaFile()]), sort]);
    const document = buildQualityReportDocument(source);
    expect(values(source)).toMatchObject({ "Issue sampel": "9 dari 80 unit", Rekomendasi: "HOLD", GOOD: "940 Pcs", ISSUE: "60 Pcs", "Berita Acara HOLD": "BAH-202612-00001" });
    expect(document.rows).toMatchObject([{ decision: "HOLD 16 Des 2026", held: "1.000 Pcs", good: null }, { decision: "Keputusan 16 Des 2026", good: "940 Pcs", reject: "60 Pcs", reason: "Sudah disortir" }]);
    expect(document.sections!.map(({ title }) => title)).toEqual(["Issue · HOLD 16 Des 2026", "Issue · Keputusan 16 Des 2026"]);
  });

  test("a corrected decision and a reversed sample stay out", () => {
    const source = sourceOf([accepted({ reversed: true, good_qty: 500, reject_qty: 500 }), accepted({ slug: "qcd-2", samples: [sample, { ...sample, issue_slug: "i-2", issue_number: "QCO-202612-00002", reversed: true }] })]);
    const document = buildQualityReportDocument(source);
    expect(values(source)).toMatchObject({ GOOD: "997 Pcs", ISSUE: "3 Pcs" });
    expect(document.rows).toHaveLength(1);
    expect(document.sections!.at(-1)).toMatchObject({ title: "Pengambilan sampel", rows: [{ number: "QCO-202612-00001", purpose: "Prodev", qty: "10 Pcs" }] });
  });

  test("BR60 the Batch supplier field prints an internal number as SJ-2612-IMP-001 (Tanpa batch supplier), and a supplier batch as before", () => {
    expect(values(sourceOf([accepted()], { supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true }))).toMatchObject({ "Batch supplier": "SJ-2612-IMP-001 (Tanpa batch supplier)" });
    expect(values(sourceOf([accepted()], { supplier_batch: "B-2413" }))).toMatchObject({ "Batch supplier": "B-2413" });
  });

  test("BR60 FS03 a supplier batch of <b>x</b> prints as text", () => {
    const html = renderQualityReportPrint(sourceOf([accepted()], { supplier_batch: "<b>x</b>" }));
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  test("AB9 the second table escapes its title and text", () => {
    const html = renderQualityReportPrint(sourceOf([accepted({ defects: [wireDefect(1, 3, "<script>alert(1)</script>")] })]));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("&lt;script&gt;alert(1)");
    expect(html).toContain("Issue · Keputusan 16 Des 2026</h2>");
  });

  test("the example of the final decision: Good 985, samples 15, Total Good 970, Total Issue 30 (final-decision BR17)", () => {
    const check = wireDecision("qcd-1", {
      result: "RELEASED", sample_defect_qty: 10, recommendation: "HOLD", deviation_reason: "Disetujui Kepala QC", sampling_plan: planFields, defects: [wireDefect(1, 10, "Bocor")],
    });
    const recheck = wireDecision("qcd-0", { result: "RECHECK", sample_defect_qty: 4, sampling_plan: planFields, defects: [wireDefect(1, 4, "Salah lihat")] });
    const final = wireDecision("qcd-2", {
      good_qty: 985, reject_qty: 10, sample_decision_slug: "qcd-1", sampling_plan: planFields,
      samples: [{ ...sample, qty: 10, purpose: "SAMPLING" }, { ...sample, issue_slug: "i-2", qty: 5, purpose: "OTHER" }],
    });
    const source = sourceOf([recheck, check, final], { received_qty: 1000, accepted_qty: 995 });
    const document = buildQualityReportDocument(source);
    expect(values(source)).toMatchObject({
      GOOD: "985 Pcs", ISSUE: "10 Pcs", "Issue kuantitas": "5 Pcs", "Pengambilan sampel": "15 Pcs", "Total Good": "970 Pcs", "Total Issue": "30 Pcs",
      "Issue sampel": "10 dari 80 unit", "Alasan release di atas batas": "Disetujui Kepala QC",
    });
    // A Cek ulang is no result of the lot, so it stays out.
    expect(document.rows).toMatchObject([{ decision: "Release 16 Des 2026", good: null, reason: "Disetujui Kepala QC" }, { decision: "Keputusan 16 Des 2026", good: "985 Pcs" }]);
    expect(document.sections!.at(-1)!.rows).toMatchObject([{ purpose: "QC" }, { purpose: "Lainnya" }]);
  });
});
