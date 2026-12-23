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
  test("prints no document line at its signatures (form-templates N11)", () => {
    expect(renderQualityReportPrint(sourceOf([accepted()]))).not.toContain("Tanda tangan untuk");
  });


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

  // full-inspection AC15: 9 issues in the sample of 80, then 91 in the sort of the other 991.
  describe("the result of Sortir 100% (full-inspection BR12)", () => {
    const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
    const hold = () => ({ ...wireHold(), full_inspection: order });
    const sorted = (fields = {}) => wireDecision("qcd-2", {
      result: "RELEASED", checked_qty: 991, sample_decision_slug: "qcd-hold", sampling_plan: planFields,
      defects: [wireDefect(1, 60, "Tutup bocor", "SORTING"), wireDefect(2, 31, "Penyok", "SORTING")], ...fields,
    });
    const final = wireDecision("qcd-3", { good_qty: 900, reject_qty: 100, sample_decision_slug: "qcd-hold", sampling_plan: planFields });

    test("AC15 after the release the report shows 9, 91, and 991 checked", () => {
      const source = sourceOf([hold(), sorted(), final]);
      const document = buildQualityReportDocument(source);
      expect(values(source)).toMatchObject({ "Issue sampel": "9 dari 80 unit", "Jumlah diperiksa (sortir)": "991 Pcs", "Issue sortir": "91 Pcs", GOOD: "900 Pcs", ISSUE: "100 Pcs" });
      expect(document.rows).toMatchObject([{ decision: "HOLD 16 Des 2026" }, { decision: "Hasil sortir 16 Des 2026" }, { decision: "Keputusan 16 Des 2026", good: "900 Pcs", reject: "100 Pcs" }]);
      expect(document.sections!.map(({ title, rows }) => [title, rows.map(({ source: found, defect_qty }) => [found, defect_qty])])).toEqual([
        ["Issue · HOLD 16 Des 2026", [["Sampel", "9"]]], ["Issue · Hasil sortir 16 Des 2026", [["Sortir", "60"], ["Sortir", "31"]]],
      ]);
      const html = renderQualityReportPrint(source);
      for (const text of ["9 dari 80 unit", "991 Pcs", "91 Pcs"]) expect(html).toContain(text);
    });

    test("AC9 a sort without an issue shows 0", () => {
      const source = sourceOf([hold(), sorted({ defects: [] }), { ...final, good_qty: 991, reject_qty: 9 }]);
      expect(values(source)).toMatchObject({ "Jumlah diperiksa (sortir)": "991 Pcs", "Issue sortir": "0 Pcs" });
    });

    test.each([
      ["an open Hold that waits for its result", [hold()], { hold_qty: 1000, quality_status: "HOLD" }],
      ["a corrected result", [hold(), sorted({ reversed: true })], { hold_qty: 1000, quality_status: "HOLD" }],
      ["AC21 a sort from before the change", [wireHold(), sorted({ checked_qty: undefined })], {}],
    ])("%s has no sort result", (_name, decisions, lot) => {
      const shown = values(sourceOf(decisions, lot));
      expect(shown).toMatchObject({ "Issue sampel": "9 dari 80 unit" });
      expect(shown).not.toHaveProperty("Jumlah diperiksa (sortir)");
      expect(shown).not.toHaveProperty("Issue sortir");
    });
  });

  // full-inspection BR19: 5 issues in the "Cek ulang" of Cek 1, then a check with 0 and a final decision with REJECT 5.
  describe("the issues of a Cek ulang (full-inspection BR19)", () => {
    const recheck = (fields = {}) => wireDecision("qcd-1", {
      result: "RECHECK", sample_defect_qty: 5, recommendation: "ACCEPT", deviation_reason: "Salah ambil sampel", sampling_plan: planFields,
      defects: [wireDefect(1, 3, "Tutup retak"), wireDefect(2, 2, "Label miring")], ...fields,
    });
    const check = wireDecision("qcd-2", { result: "RELEASED", sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields });
    const final = (good_qty: number, reject_qty: number) => wireDecision("qcd-3", { good_qty, reject_qty, sample_decision_slug: "qcd-2", sampling_plan: planFields });
    const sections = (source: ReturnType<typeof sourceOf>) => buildQualityReportDocument(source).sections!.map(({ title, rows }) => [title, rows.map(({ source: found, reason, defect_qty, photos }) => [found, reason, defect_qty, photos])]);

    test("AC42 the report lists the 5 issues of the Cek ulang with their reasons", () => {
      const source = sourceOf([recheck(), check, final(995, 5)]);
      expect(sections(source)).toEqual([["Issue · Cek ulang 16 Des 2026", [["Sampel", "Tutup retak", "3", 1], ["Sampel", "Label miring", "2", 1]]]]);
      expect(values(source)).toMatchObject({ GOOD: "995 Pcs", ISSUE: "5 Pcs", "Issue sampel": "0 dari 80 unit" });
      const html = renderQualityReportPrint(source);
      for (const text of ["Issue · Cek ulang 16 Des 2026", "Tutup retak", "Label miring"]) expect(html).toContain(text);
    });

    test("an open Hold after a Cek ulang lists both, from the oldest to the newest", () => {
      const source = sourceOf([recheck(), wireHold()], { hold_qty: 1000, quality_status: "HOLD" });
      expect(sections(source).map(([title]) => title)).toEqual(["Issue · Cek ulang 16 Des 2026", "Issue · HOLD 16 Des 2026"]);
    });

    test("the line of a destructive test is no issue that counts, so it stays out", () => {
      const bocor = {
        position: 1, name: "Uji Bocor", destructive: true, sampling_plan: { ...planFields, sample_size: 13, ac: 1, re: 2, was_default: true, chosen_reason: null },
        defect_qty: 1, recommendation: "ACCEPT", issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" },
      };
      const source = sourceOf([recheck({ special_tests: [bocor], defects: [wireDefect(1, 5, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }] }), check, final(982, 5)]);
      expect(sections(source).find(([title]) => title !== "Uji khusus")).toEqual(["Issue · Cek ulang 16 Des 2026", [["Sampel", "Tutup retak", "5", 1]]]);
    });

    test.each([
      ["AC41 without a reason", [recheck({ deviation_reason: null }), check, final(1000, 0)]],
      ["AC40 that a corrector reversed", [recheck({ reversed: true }), check, final(1000, 0)]],
      ["AC39 before a Hold that Cek lagi replaced", [recheck(), wireHold(), check, final(1000, 0)]],
    ])("a Cek ulang %s stays out", (_name, decisions) => {
      expect(sections(sourceOf(decisions))).toEqual([]);
    });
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

// special-test BR17, BR20 (ui.md → Laporan Kualitas): lot L1 of 1.000 Pcs. "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1; "Kritis AQL 0,65" gives
// n 20, Ac 0 / Re 1. One row per special test; the destroyed units show once per Goods Issue and never leave GOOD again.
describe("Laporan Kualitas with special tests (special-test BR17, BR20)", () => {
  const standard = (slug: string, name: string, version_number: number) => ({ slug, version_number, document_code: "STD", revision: "01", name });
  const specialPlan = (fields = {}) => ({
    ...planFields, standard: standard("uji-khusus", "Uji Khusus AQL 1,0", 3), level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1,
    was_default: true, chosen_reason: null, ...fields,
  });
  const issue = (slug: string, issue_number: string, status = "POSTED") => ({ slug, issue_number, qty: 13, status });
  const bocor = (fields = {}) => ({ position: 1, name: "Uji Bocor", destructive: true, sampling_plan: specialPlan(), defect_qty: 1, recommendation: "HOLD", issue: null, ...fields });
  const specialLine = (position: number, qty: number, reason: string) => ({ ...wireDefect(position, qty, reason), special_test_position: 1 });
  const section = (source: ReturnType<typeof sourceOf>) => buildQualityReportDocument(source).sections!.find(({ title }) => title === "Uji khusus");

  test("AC36 Laporan Kualitas still shows the stored Kritis AQL 0,65, 20 pcs, Ac 0 / Re 1 once, also through the decision that reuses the sample", () => {
    const kritis = specialPlan({ standard: standard("kritis", "Kritis AQL 0,65", 4), cell_sample_size: 20, sample_size: 20, was_default: false, chosen_reason: "Botol kaca baru" });
    const tekan = bocor({ name: "Uji Tekan", destructive: false, sampling_plan: kritis, defect_qty: 0, recommendation: "ACCEPT" });
    const release = wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup retak")], special_tests: [tekan] });
    // As the API sends a follow-up: no own tests, and sample_decision_slug names the owner of the sample (CODE review branch r1 C8).
    const final = wireDecision("qcd-2", { good_qty: 997, reject_qty: 3, sample_decision_slug: "qcd-1", sampling_plan: planFields, special_tests: [] });
    expect(section(sourceOf([release, final]))).toEqual({
      title: "Uji khusus",
      columns: [
        { key: "check", label: "Cek" }, { key: "name", label: "Uji" }, { key: "standard", label: "Standar" }, { key: "sample", label: "Unit diperiksa (n)", align: "right" },
        { key: "limits", label: "Ac / Re", align: "right" }, { key: "defects", label: "Jumlah cacat", align: "right" }, { key: "destroyed", label: "Unit rusak", align: "right" },
        { key: "issue", label: "Goods Issue" }, { key: "status", label: "Status" },
      ],
      rows: [{ check: "Release 16 Des 2026", name: "Uji Tekan", standard: "Kritis AQL 0,65", sample: "20", limits: "0 / 1", defects: "0", destroyed: null, issue: null, status: null }],
    });
  });

  test("one line per Goods Issue with its status for a replaced, a reused, and a reversed sample; Total Good subtracts only the samples of Keputusan Akhir", () => {
    // Cek ulang destroyed 13 (A). The HOLD destroyed 13 (B); Mulai Cek 2 replaced it and destroyed 13 (C), which a reversal gave back.
    // Undecided at the final decision: 1.000 − 13 − 13 = 974; issue 3 leaves GOOD 971; a sample of 10 leaves Total Good 961.
    const recheck = wireDecision("qcd-0", { result: "RECHECK", sample_defect_qty: 0, sampling_plan: planFields, special_tests: [bocor({ defect_qty: 0, recommendation: "ACCEPT", issue: issue("iss-a", "QCG-202612-00001") })] });
    const hold = wireDecision("qcd-1", {
      result: "HOLD", sample_defect_qty: 0, recommendation: "HOLD", sampling_plan: planFields, ba_number: "BA-QC-KUA-26-12-21-001", held_qty: 974,
      defects: [specialLine(1, 1, "Bocor di segel")], special_tests: [bocor({ issue: issue("iss-b", "QCG-202612-00002") })],
    });
    const second = wireDecision("qcd-2", {
      result: "RELEASED", sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup retak")],
      special_tests: [bocor({ defect_qty: 0, recommendation: "ACCEPT", issue: issue("iss-c", "QCG-202612-00003", "REVERSED") })],
    });
    const final = wireDecision("qcd-3", {
      good_qty: 971, reject_qty: 3, sample_decision_slug: "qcd-2", sampling_plan: planFields, special_tests: [],
      samples: [{ ...sample, qty: 10, purpose: "SAMPLING" }],
    });
    const source = sourceOf([recheck, hold, second, final], { special_sample_qty: 26 });
    expect(section(source)!.rows.map(({ check, destroyed, issue: number, status }) => [check, destroyed, number, status])).toEqual([
      ["Cek ulang 16 Des 2026", "13 Pcs", "QCG-202612-00001", "Diposting"],
      ["HOLD 16 Des 2026", "13 Pcs", "QCG-202612-00002", "Diposting"],
      ["Release 16 Des 2026", "13 Pcs", "QCG-202612-00003", "Dibalik"],
    ]);
    expect(values(source)).toMatchObject({ GOOD: "971 Pcs", ISSUE: "3 Pcs", "Pengambilan sampel": "10 Pcs", "Total Good": "961 Pcs", "Total Issue": "13 Pcs" });
  });

  test("a corrected check keeps its Goods Issue in the report; a test without one adds no line", () => {
    const corrected = wireDecision("qcd-0", { result: "RECHECK", reversed: true, sample_defect_qty: 0, sampling_plan: planFields, special_tests: [bocor({ issue: issue("iss-a", "QCG-202612-00001") })] });
    const aroma = wireDecision("qcd-9", { result: "RECHECK", reversed: true, sample_defect_qty: 0, sampling_plan: planFields, special_tests: [bocor({ name: "Uji Aroma", destructive: false })] });
    expect(section(sourceOf([corrected, aroma, accepted()]))!.rows).toMatchObject([{ check: "Cek ulang 16 Des 2026 (dikoreksi)", issue: "QCG-202612-00001", status: "Diposting" }]);
  });

  test("F12 F22 a replaced Cek ulang keeps a row for each of its tests, with and without a Goods Issue; GOOD reads only the active decisions", () => {
    // The lot accepts 1.000; the Cek ulang destroyed 13, so the decision splits 987 into GOOD 984 and ISSUE 3 (special-test BR17, BR22).
    const tekan = bocor({ position: 1, name: "Uji Tekan", destructive: false, defect_qty: 1, recommendation: "HOLD" });
    const leak = bocor({ position: 2, defect_qty: 0, recommendation: "ACCEPT", issue: issue("iss-a", "QCG-202612-00001") });
    const recheck = wireDecision("qcd-0", { result: "RECHECK", sample_defect_qty: 0, sampling_plan: planFields, special_tests: [tekan, leak] });
    const source = sourceOf([recheck, accepted({ slug: "qcd-1", good_qty: 984 })], { special_sample_qty: 13 });
    expect(section(source)!.rows.map(({ check, name, defects, issue: number }) => [check, name, defects, number])).toEqual([
      ["Cek ulang 16 Des 2026", "Uji Tekan", "1", null],
      ["Cek ulang 16 Des 2026", "Uji Bocor", "0", "QCG-202612-00001"],
    ]);
    expect(values(source)).toMatchObject({ GOOD: "984 Pcs", ISSUE: "3 Pcs", "Total Good": "984 Pcs" });
  });

  test("the lines of a special test name their test, and FS03 escapes its name", () => {
    const release = accepted({ defects: [wireDefect(1, 3, "Tutup retak"), specialLine(2, 1, "Bocor di segel")], special_tests: [bocor({ name: "<script>alert(1)</script>", destructive: false })] });
    const source = sourceOf([release]);
    expect(buildQualityReportDocument(source).sections![0]!.rows).toMatchObject([
      { source: "Sampel", reason: "Tutup retak" }, { source: "Uji khusus <script>alert(1)</script>", reason: "Bocor di segel", defect_qty: "1" },
    ]);
    const html = renderQualityReportPrint(source);
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("Uji khusus &lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("a lot without special tests has no such section", () => {
    expect(section(sourceOf([accepted()]))).toBeUndefined();
  });
});
