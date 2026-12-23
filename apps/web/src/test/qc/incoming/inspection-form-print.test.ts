import { describe, expect, test } from "vitest";
import { buildInspectionForm } from "@erp/shared/qc/incoming/inspection-form-calculation";
import type { ResponseQCInspectionFormDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { renderCountPrint } from "@/features/qc/incoming/prints/count-report-print";
import { renderInspectionFormPrint } from "@/features/qc/incoming/prints/inspection-form-print";
import { incomingWith, planFields, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";

// "Pemeriksaan Barang Datang" (docs/modules/qc/form-templates/ui.md → Prints), on the printed words. The values of the form come from
// the function of the server, so each case starts at the stored checks of the lot. AC18 to AC23 use its lot of 52.000 Pcs.
type Wire = Record<string, unknown>;
const PLAN = { ...planFields, lot_qty: 52_000, cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, re: 22 };
const SMALL_PLAN = { ...planFields, cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1 };
const countOf = (actual_qty: number, fields: Wire = {}): Wire =>
  wireCount("c-1", { expected_qty: 52_000, previous_qty: 52_000, actual_qty, delta_qty: actual_qty - 52_000, note: null, box_lines: [], opened_box_count: 32, ...fields });
const checkOf = (result: "HOLD" | "RELEASED", sample_defect_qty: number, fields: Wire = {}): Wire =>
  wireDecision("qcd-check", { result, sample_defect_qty, sampling_plan: PLAN, special_tests: [], ...(result === "HOLD" ? { ba_number: "BAH-202612-00001", held_qty: 52_000 } : {}), ...fields });
const finalOf = (good_qty: number, reject_qty: number, fields: Wire = {}): Wire =>
  wireDecision("qcd-final", { good_qty, reject_qty, sample_decision_slug: "qcd-check", sampling_plan: PLAN, special_tests: [], ...fields });
const specialTest = (position: number, name: string, defect_qty: number): Wire =>
  ({ position, name, destructive: false, sampling_plan: SMALL_PLAN, defect_qty, recommendation: defect_qty > 0 ? "HOLD" : "ACCEPT", issue: null });

/** The lot of AC18: 52.000 Pcs received and counted, without a quality check. */
function sourceOf(lotFields: Wire = {}, incomingFields: Wire & { uom?: string } = {}, form: Partial<ResponseQCInspectionFormDTO> = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { received_qty: 52_000, accepted_qty: 52_000, hold_qty: 52_000, counts: [countOf(52_000)], ...lotFields })], incomingFields);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  const computed = buildInspectionForm(lot);
  if (!computed) throw new Error("the lot has no inspection form");
  return { incoming, item, lot, form: { ...computed, ...form } };
}
const DECIDED = { hold_qty: 0 };

/** The words of the print: the head, the identity, the one row, the lines of Catatan (null is a ruled line), and the signature boxes. */
function read(html: string) {
  const all = (pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match.slice(1));
  const [code, name, quantity, special, visual, status] = all(/<td[^>]*>([^<]*)<\/td>/g).map(([cell]) => cell!.split("\n"));
  return {
    header: all(/<p class="doc-status">Status: ([^<]*)</g)[0]?.[0],
    fields: Object.fromEntries(all(/"meta-label">([^<]*)<\/span><span class="meta-value[^"]*">([^<]*)</g)),
    columns: all(/<th[^>]*>([^<]*)<\/th>/g).flat(),
    code, name, quantity, special, visual, status,
    remarks: all(/<p class="block-line[^"]*">(.*?)<\/p>/gs).map(([line]) => (line!.includes("block-blank") ? null : /"block-text">([^<]*)/.exec(line!)?.[1])),
    signatures: all(/<p class="sig-title">([^<]*)<\/p>\s*<div class="sig-space"><\/div>\s*<p class="sig-name">([^<]*)<\/p>\s*<div class="sig-line"><\/div>\s*<p class="sig-role">([^<]*)<\/p>\s*<p class="sig-detail">([^<]*)</g),
  };
}
const print = (...args: Parameters<typeof sourceOf>) => read(renderInspectionFormPrint(sourceOf(...args)));

describe("Pemeriksaan Barang Datang: the identity and the layout (BR12, BR14, BR23)", () => {
  test("prints the identity, the six columns, and three boxes without a role or a name (AC26)", () => {
    const boxes = [{ position: 1, box_content_qty: 1_000, box_count: 52, remainder_qty: null, normal_box_count: 52, average_weight_qty: null, is_average_below: false, findings: [] }];
    const html = renderInspectionFormPrint(sourceOf({ supplier_batch: "B-77", counts: [countOf(52_000, { box_lines: boxes })] }));
    const printed = read(html);

    expect(html).toContain("<h1>Pemeriksaan Barang Datang</h1>");
    expect(html).toContain('<p class="doc-number">LOT-0012</p>');
    expect(html).toContain("size: A4 portrait");
    expect(printed.fields).toEqual({
      "Tanggal Kedatangan": "17 Okt 2026", "Tanggal Pemeriksaan": "16 Des 2026", "Nomor PO": "PO-2026-0001", Supplier: "PT Pemasok", "Surat Jalan": "SJ-001 (16 Okt 2026)",
      Lot: "LOT-0012", "Batch supplier": "B-77", "Jumlah Barang": "52.000 Pcs (52 box)", "Box dibuka": "32",
    });
    expect(printed.columns).toEqual(["Kode Barang", "Nama Barang", "Jumlah", "Uji Khusus", "Uji Fisik/Visual", "Status"]);
    expect([printed.code, printed.name]).toEqual([["RM01"], ["Box Parfum 50 ml"]]);
    expect(printed.signatures).toEqual([["Dibuat oleh", "", "", ""], ["Disetujui oleh", "", "", ""], ["Diverifikasi oleh", "", "", ""]]);
  });

  test("the signatures name the form and its lot", () => {
    expect(renderInspectionFormPrint(sourceOf())).toContain('<div class="signature-area"><p class="sig-document">Tanda tangan untuk Pemeriksaan Barang Datang LOT-0012</p>');
  });

  test("each empty field has its fallback", () => {
    const printed = print({ supplier_batch: null, counts: [], counted_at: null, decisions: [checkOf("RELEASED", 0)] }, { delivery_note_number: null, delivery_note_date: null, received_on: null });

    expect(printed.fields).toMatchObject({ "Tanggal Kedatangan": "—", "Surat Jalan": "—", "Batch supplier": "—", "Jumlah Barang": "52.000 Pcs", "Box dibuka": "—" });
    expect(printed.remarks).toEqual([null, null]);
  });

  test("AC15 the form of one of two lots holds only that lot, its batch, and its numbers", () => {
    const incoming = incomingWith([
      wireLot("lot-0012", { supplier_batch: "B-77", received_qty: 52_000, counts: [countOf(51_800)] }),
      wireLot("lot-0013", { supplier_batch: "B-78", received_qty: 700, counts: [countOf(690, { note: "Catatan lot 13" })] }),
    ]);
    const item = incoming.items![0]!;
    const lot = item.lots[1]!;
    const html = renderInspectionFormPrint({ incoming, item, lot, form: buildInspectionForm(lot)! });

    expect(read(html)).toMatchObject({ fields: { Lot: "LOT-0013", "Batch supplier": "B-78", "Jumlah Barang": "700 Pcs" }, quantity: ["Kurang 10 Pcs"], remarks: ["Catatan: Catatan lot 13"] });
    for (const other of ["LOT-0012", "B-77", "52.000", "200 Pcs"]) expect(html).not.toContain(other);
  });

  test("BR14 BR21 no mark, no legend, and no REJECT on any status", () => {
    const issue = renderInspectionFormPrint(sourceOf({ ...DECIDED, decisions: [checkOf("HOLD", 25), finalOf(0, 52_000)] }));
    const partial = renderInspectionFormPrint(sourceOf({ ...DECIDED, decisions: [checkOf("RELEASED", 12), finalOf(51_988, 12)] }));
    for (const html of [issue, partial]) expect(html).not.toMatch(/√|✓|✗|REJECT|Reject|Keterangan/);
  });
});

describe("Jumlah and the tests (BR15 to BR18)", () => {
  test("AC16 a released count without a quality check: both tests Belum diperiksa, Status BELUM SELESAI", () => {
    expect(print()).toMatchObject({ header: "BELUM SELESAI", quantity: ["Sesuai"], special: ["Belum diperiksa"], visual: ["Belum diperiksa"], status: ["BELUM SELESAI"] });
  });

  test("a quality check without a count: Jumlah is Belum diperiksa", () => {
    expect(print({ counts: [], counted_at: null, decisions: [checkOf("RELEASED", 0)] })).toMatchObject({ quantity: ["Belum diperiksa"], visual: ["Lolos", "Cacat 0, n 315, Ac 21 / Re 22"], status: ["BELUM SELESAI"] });
  });

  test("BR15 a surplus is Lebih 20 Pcs", () => {
    expect(print({ counts: [countOf(52_020)] }).quantity).toEqual(["Lebih 20 Pcs"]);
  });

  test("AC22 each special test has its own lines, its name first", () => {
    const printed = print({ decisions: [checkOf("HOLD", 0, { special_tests: [specialTest(1, "Uji Bocor", 0), specialTest(2, "Uji Dimensi", 1)] })] });
    expect(printed.special).toEqual(["Uji Bocor: Lolos", "Cacat 0, n 13, Ac 0 / Re 1", "Uji Dimensi: Melebihi batas", "Cacat 1, n 13, Ac 0 / Re 1"]);
    expect(printed.visual).toEqual(["Lolos", "Cacat 0, n 315, Ac 21 / Re 22"]);
  });

  test("the lines of a cell stay apart in the print", () => {
    const html = renderInspectionFormPrint(sourceOf({ decisions: [checkOf("RELEASED", 12)] }));
    expect(html).toContain('<td class="keep-spaces">Lolos\nCacat 12, n 315, Ac 21 / Re 22</td>');
  });

  test("AC25 a KG lot without a plan: Diperiksa and 0, without Ac and Re", () => {
    const printed = print({ decisions: [checkOf("RELEASED", 0, { sampling_plan: undefined })] }, { uom: "KG" });
    expect(printed).toMatchObject({ visual: ["Diperiksa", "Cacat 0 KG"], special: ["-"] });
  });

  test("AC26 a corrected quality check is Belum diperiksa, and the Laporan Kuantitas prints as before", () => {
    const source = sourceOf({ decisions: [checkOf("HOLD", 25, { reversed: true, notes: "Salah lot" })] });
    expect(read(renderInspectionFormPrint(source))).toMatchObject({ visual: ["Belum diperiksa"], special: ["Belum diperiksa"], status: ["BELUM SELESAI"], remarks: [null, null] });
    const report = (lot: typeof source.lot) => renderCountPrint({ ...source, lot, count: lot.counts[0]! }).replace(/Tanggal cetak: [^<]*/, "");
    expect(report({ ...source.lot, inspection_form: source.form })).toBe(report(source.lot));
  });

  test("AC27 an old lot without a stored sample: Diperiksa without numbers, and Status follows Good and Issue", () => {
    const old = (good: number, issue: number) => print({ ...DECIDED, decisions: [wireDecision("qcd-old", { good_qty: good, reject_qty: issue })] });
    expect(old(51_990, 10)).toMatchObject({ visual: ["Diperiksa"], special: ["-"], status: ["RELEASE SEBAGIAN", "Good 51.990 Pcs", "Issue 10 Pcs"] });
    expect(old(52_000, 0).status).toEqual(["RELEASE"]);
  });
});

describe("Status (BR19, BR20)", () => {
  test("AC18 12 issues below Re after the final decision are a RELEASE SEBAGIAN; 0 issues are a RELEASE without quantities", () => {
    expect(print({ ...DECIDED, decisions: [checkOf("RELEASED", 12), finalOf(51_988, 12)] })).toMatchObject({
      header: "RELEASE SEBAGIAN", quantity: ["Sesuai"], visual: ["Lolos", "Cacat 12, n 315, Ac 21 / Re 22"], special: ["-"], status: ["RELEASE SEBAGIAN", "Good 51.988 Pcs", "Issue 12 Pcs"],
    });
    expect(print({ ...DECIDED, decisions: [checkOf("RELEASED", 0), finalOf(52_000, 0)] })).toMatchObject({ header: "RELEASE", status: ["RELEASE"] });
  });

  test("AC19 a shortage of 200 without a quality issue stays a RELEASE", () => {
    expect(print({ ...DECIDED, counts: [countOf(51_800)], decisions: [checkOf("RELEASED", 0), finalOf(51_800, 0)] })).toMatchObject({ quantity: ["Kurang 200 Pcs"], status: ["RELEASE"] });
  });

  test("AC20 a quality issue of 200 is a RELEASE SEBAGIAN", () => {
    expect(print({ ...DECIDED, decisions: [checkOf("RELEASED", 12), finalOf(51_800, 200)] }).status).toEqual(["RELEASE SEBAGIAN", "Good 51.800 Pcs", "Issue 200 Pcs"]);
  });

  test("AC21 a release above the limit shows Melebihi batas, Issue 25, and its reason", () => {
    expect(print({ ...DECIDED, decisions: [checkOf("RELEASED", 25, { deviation_reason: "Disetujui marketing" }), finalOf(51_975, 25)] })).toMatchObject({
      visual: ["Melebihi batas", "Cacat 25, n 315, Ac 21 / Re 22"], status: ["RELEASE SEBAGIAN", "Good 51.975 Pcs", "Issue 25 Pcs"], remarks: ["Alasan release: Disetujui marketing"],
    });
  });

  test("AC23 a count on Hold shows Kurang 200 and HOLD, Status HOLD, and its BA number", () => {
    expect(print({ counted_at: null, counts: [countOf(51_800, { outcome: "HOLD", ba_number: "BAK-202612-00001" })] })).toMatchObject({
      header: "HOLD", quantity: ["Kurang 200 Pcs", "HOLD"], status: ["HOLD"], remarks: ["BA: BAK-202612-00001"],
    });
  });

  test("AC24 both checks released wait for the final decision; Tolak seluruh lot is an ISSUE", () => {
    expect(print({ decisions: [checkOf("RELEASED", 0)] })).toMatchObject({ header: "MENUNGGU KEPUTUSAN RILIS", status: ["MENUNGGU KEPUTUSAN RILIS"] });
    expect(print({ ...DECIDED, decisions: [checkOf("HOLD", 25), finalOf(0, 52_000)] })).toMatchObject({ header: "ISSUE", status: ["ISSUE", "Good 0 Pcs", "Issue 52.000 Pcs"] });
  });

  test.each([["without a quality check", []], ["with a quality check", [checkOf("RELEASED", 0)]]])("AC28 a released count of 0 %s is an ISSUE without quantities", (_case, decisions) => {
    expect(print({ received_qty: 1_000, accepted_qty: 0, hold_qty: 0, counts: [countOf(0)], decisions })).toMatchObject({ quantity: ["Kurang 1.000 Pcs"], status: ["ISSUE"] });
  });
});

describe("Catatan (BR22)", () => {
  test("prints both BA numbers, then the release reasons, then the notes, one line per entry", () => {
    expect(print({
      counted_at: null, counts: [countOf(51_800, { outcome: "HOLD", ba_number: "BAK-202612-00001", note: "Box 3 kurang" })], decisions: [checkOf("HOLD", 25, { notes: "Menunggu supplier" })],
    }).remarks).toEqual(["BA: BAK-202612-00001", "BA: BAH-202612-00001", "Catatan: Box 3 kurang", "Catatan: Menunggu supplier"]);
    expect(print({
      counts: [countOf(51_800, { reason: "Sesuai kesepakatan", note: "Box 3 kurang" })], decisions: [checkOf("RELEASED", 25, { deviation_reason: "Disetujui marketing" })],
    }).remarks).toEqual(["Alasan release: Sesuai kesepakatan", "Alasan release: Disetujui marketing", "Catatan: Box 3 kurang"]);
  });

  test("the four texts of the Berita Acara are not on the form (AB5 a)", () => {
    const hold_action = { root_cause: "<script>akar</script>", corrective_action: "Sortir ulang", preventive_action: "Ganti lakban", conclusion: "Barang diretur" };
    const html = renderInspectionFormPrint(sourceOf({ decisions: [{ ...wireHold(), hold_action }] }));
    expect(html).toContain("BA: BAH-202612-00001");
    for (const text of ["akar", "Sortir ulang", "Ganti lakban", "Barang diretur", "Akar Permasalahan"]) expect(html).not.toContain(text);
  });

  test("AB5 b <script> in a note, a reason, and a test name prints as text", () => {
    const evil = "<script>alert(1)</script>";
    const html = renderInspectionFormPrint(sourceOf({
      counts: [countOf(52_000, { reason: evil, note: evil })], decisions: [checkOf("RELEASED", 0, { special_tests: [specialTest(1, evil, 0)] })],
    }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html.match(/&lt;script&gt;alert\(1\)&lt;\/script&gt;/g)).toHaveLength(3);
  });

  test("a long note keeps its line breaks and wraps a long word", () => {
    const html = renderInspectionFormPrint(sourceOf({ counts: [countOf(52_000, { note: `Baris 1\n${"X".repeat(300)}` })] }));
    expect(html).toContain(`<p class="block-line long-text"><span class="block-text">Catatan: Baris 1\n${"X".repeat(300)}</span></p>`);
  });
});
