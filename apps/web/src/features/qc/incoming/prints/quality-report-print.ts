import { renderDocumentPrintHtml, type PrintDocumentField, type PrintDocumentOptions, type PrintDocumentSection } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import { carriedRechecks, rejectDefects } from "@erp/shared/qc/incoming/decision-calculation";
import { ISSUE_STATUS, SAMPLE_PURPOSE } from "@/features/qc/components/qc-labels";
import { formatBusinessDate, qty } from "@/features/qc/qc-format";
import { round2 } from "@/features/qc/qc-form";
import type { IncomingLot } from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import { activeDecisions, defectTotal, lotSourceFields, planFields, signatureBox, type LotPrint } from "./lot-document";

type Decision = IncomingLot["decisions"][number];
type SpecialTest = NonNullable<Decision["special_tests"]>[number];

const DECISION_NAME: Record<Decision["result"], string> = { DECIDED: "Keputusan", HOLD: "HOLD", RELEASED: "Release", RECHECK: "Cek ulang" };
/** The result of "Sortir 100%": it stores the quantity that QC checked (full-inspection BR6). */
const isSortResult = (decision: Decision): boolean => (decision.checked_qty ?? null) !== null;
const decisionName = (decision: Decision) => `${isSortResult(decision) ? "Hasil sortir" : DECISION_NAME[decision.result]} ${formatBusinessDate(decision.occurred_on)}`;

/** The checked quantity and the issues of the sort, apart from the ones of the sample (full-inspection BR12, AC15). */
function sortFields(sort: Decision | undefined, uom: string | null): PrintDocumentField[] {
  if (!sort) return [];
  const found = round2(sort.defects.reduce((sum, defect) => sum + (defect.source === "SORTING" ? defect.defect_qty : 0), 0));
  return [{ label: "Jumlah diperiksa (sortir)", value: qty(sort.checked_qty ?? 0, uom) }, { label: "Issue sortir", value: qty(found, uom) }];
}

const decisionRow = (decision: Decision, uom: string | null) => ({
  decision: decisionName(decision),
  good: decision.result === "DECIDED" ? qty(decision.good_qty, uom) : null,
  reject: decision.result === "DECIDED" ? qty(decision.reject_qty, uom) : null,
  held: decision.result === "HOLD" ? qty(decision.held_qty ?? 0, uom) : null,
  reason: [decision.deviation_reason ?? decision.reason, decision.notes].filter(Boolean).join(" · ") || null,
  by: decision.created_by,
});

/** Where a line was found: the sort, the visual sample, or a special test, which the line names (special-test BR20). */
function lineSource(decision: Decision, defect: Decision["defects"][number]): string {
  if (defect.source === "SORTING") return "Sortir";
  const test = decision.special_tests?.find(({ position }) => position === defect.special_test_position);
  return test ? `Uji khusus ${test.name}` : "Sampel";
}

const defectSection = (decision: Decision, defects: Decision["defects"], uom: string | null): PrintDocumentSection => ({
  title: `Issue · ${decisionName(decision)}`,
  columns: [{ key: "no", label: "No" }, { key: "source", label: "Ditemukan di" }, { key: "reason", label: "Keterangan" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
  rows: defects.map((defect, index) => ({
    no: index + 1, source: lineSource(decision, defect), reason: defect.reason,
    defect_qty: qty(defect.defect_qty, decision.sampling_plan ? null : uom), photos: defect.photos.length,
  })),
});

/**
 * One block per check with baris cacat, from the oldest to the newest: each active decision, and each "Cek ulang" whose issues count
 * (full-inspection BR19). That "Cek ulang" shows only the lines that make up ISSUE; "Uji khusus" shows its destructive tests.
 */
function defectSections(lot: IncomingLot, uom: string | null): PrintDocumentSection[] {
  const active = new Set(activeDecisions(lot));
  const carried = new Set(carriedRechecks(lot.decisions));
  return lot.decisions.flatMap((decision) => {
    const counted = new Set<unknown>(carried.has(decision) ? rejectDefects(decision) : active.has(decision) ? decision.defects : []);
    const defects = decision.defects.filter((defect) => counted.has(defect));
    return defects.length > 0 ? [defectSection(decision, defects, uom)] : [];
  });
}

/**
 * special-test BR17, BR20, ui.md → Laporan Kualitas: one row per stored special test of the check that took its sample, also of a
 * check that a later one replaced (Cek ulang, a replaced HOLD). A corrected check keeps a row only for its Goods Issue, because its
 * destroyed units stay out. A later decision that reuses the sample carries the same tests, so it adds none: each Goods Issue shows
 * once. The units never leave GOOD here, and GOOD reads only the active decisions.
 */
function specialTestSection(lot: IncomingLot, uom: string | null): PrintDocumentSection[] {
  const shownIssues = new Set<string>();
  const shows = (decision: Decision, { issue }: SpecialTest): boolean => {
    if (!issue) return !decision.reversed;
    if (shownIssues.has(issue.slug)) return false;
    shownIssues.add(issue.slug);
    return true;
  };
  const rows = lot.decisions.filter((decision) => decision.sample_decision_slug === null).flatMap((decision) => (decision.special_tests ?? [])
    .filter((test) => shows(decision, test))
    .map(({ name, sampling_plan: plan, defect_qty, issue }) => ({
      check: `${decisionName(decision)}${decision.reversed ? " (dikoreksi)" : ""}`, name, standard: samplingVersionName(plan.standard),
      sample: formatQuantity(plan.sample_size), limits: `${formatQuantity(plan.ac)} / ${formatQuantity(plan.re)}`, defects: formatQuantity(defect_qty),
      destroyed: issue ? qty(issue.qty, uom) : null, issue: issue?.issue_number ?? null, status: issue ? ISSUE_STATUS[issue.status].label : null,
    })));
  return rows.length === 0 ? [] : [{
    title: "Uji khusus",
    columns: [
      { key: "check", label: "Cek" }, { key: "name", label: "Uji" }, { key: "standard", label: "Standar" }, { key: "sample", label: "Unit diperiksa (n)", align: "right" },
      { key: "limits", label: "Ac / Re", align: "right" }, { key: "defects", label: "Jumlah cacat", align: "right" }, { key: "destroyed", label: "Unit rusak", align: "right" },
      { key: "issue", label: "Goods Issue" }, { key: "status", label: "Status" },
    ],
    rows,
  }];
}

/** The Laporan Kualitas of a RELEASE lot, or the result so far of a lot on HOLD (BR9). Corrected decisions and reversed samples are not a result, so they stay out. */
export function buildQualityReportDocument(source: LotPrint): PrintDocumentOptions {
  const { item, lot } = source;
  const uom = item.unit.name;
  const decisions = activeDecisions(lot);
  const sampled = decisions.find((decision) => decision.sample_defect_qty !== null);
  const plan = sampled?.sampling_plan ?? null;
  // A lot on HOLD without a decided part has no GOOD and ISSUE yet.
  const held = lot.quality_status === "HOLD";
  const decided = !held || decisions.some((decision) => decision.result === "DECIDED");
  const total = (key: "good_qty" | "reject_qty") => round2(decisions.reduce((sum, decision) => sum + decision[key], 0));
  const count = lot.counts.filter((entry) => !entry.reversed && entry.outcome === "RELEASED").at(-1);
  const samples = decisions.flatMap((decision) => decision.samples).filter((sample) => !sample.reversed);
  // final-decision BR17: the samples leave Good, and Total Reject counts them with both rejects.
  const sampled_qty = round2(samples.reduce((sum, sample) => sum + sample.qty, 0));
  const missing = rejectedByCount(lot.received_qty, lot.accepted_qty);
  const reason = decisions.filter((decision) => decision.result === "RELEASED").at(-1)?.deviation_reason;
  const bas = decisions.flatMap((decision) => decision.ba_number ?? []);
  return {
    title: "Laporan Kualitas",
    documentNumber: lot.lot_code,
    status: held ? "HOLD" : "RELEASE",
    fields: [
      ...lotSourceFields(source),
      { label: "Jumlah diterima", value: qty(lot.received_qty, uom) },
      { label: "Hasil hitung", value: lot.counted_at === null ? "Belum selesai dihitung" : qty(lot.accepted_qty, uom) },
      { label: "Box fisik", value: formatOptional(lot.total_box_count) },
      { label: "Box dibuka", value: formatOptional(count?.opened_box_count) },
      ...planFields(plan),
      { label: "Issue sampel", value: defectTotal(sampled?.sample_defect_qty ?? null, plan, uom) },
      ...sortFields(decisions.filter(isSortResult).at(-1), uom),
      { label: "Rekomendasi", value: sampled?.recommendation ? (sampled.recommendation === "HOLD" ? "HOLD" : "Terima") : null },
      ...(decided ? [{ label: "GOOD", value: qty(total("good_qty"), uom) }, { label: "ISSUE", value: qty(total("reject_qty"), uom) }] : []),
      { label: "Issue kuantitas", value: qty(missing, uom) },
      ...(decided ? [
        { label: "Pengambilan sampel", value: qty(sampled_qty, uom) },
        { label: "Total Good", value: qty(round2(total("good_qty") - sampled_qty), uom) },
        { label: "Total Issue", value: qty(round2(missing + total("reject_qty") + sampled_qty), uom) },
      ] : []),
      ...(reason ? [{ label: bas.length > 0 ? "Alasan release sesudah Hold" : "Alasan release di atas batas", value: reason }] : []),
      ...(bas.length > 0 ? [{ label: "Berita Acara HOLD", value: bas.join(", ") }] : []),
    ],
    tableTitle: "Keputusan",
    columns: [
      { key: "decision", label: "Keputusan" }, { key: "good", label: "GOOD", align: "right" }, { key: "reject", label: "ISSUE", align: "right" },
      { key: "held", label: "Ditahan", align: "right" }, { key: "reason", label: "Alasan dan catatan" }, { key: "by", label: "Oleh" },
    ],
    rows: decisions.map((decision) => decisionRow(decision, uom)),
    sections: [
      ...defectSections(lot, uom),
      ...specialTestSection(lot, uom),
      ...(samples.length > 0 ? [{
        title: "Pengambilan sampel",
        columns: [{ key: "number", label: "Nomor" }, { key: "purpose", label: "Peminta" }, { key: "recipient", label: "Penerima" }, { key: "detail", label: "Keperluan" }, { key: "qty", label: "Jumlah", align: "right" as const }],
        rows: samples.map((sample) => ({ number: sample.issue_number, purpose: SAMPLE_PURPOSE[sample.purpose], recipient: sample.recipient_name, detail: sample.purpose_detail, qty: qty(sample.qty, uom) })),
      }] : []),
    ],
    signatures: [signatureBox("Dibuat oleh", "QC"), signatureBox("Diketahui oleh", "Kepala QC")],
  };
}

const formatOptional = (value: number | null | undefined) => (value === null || value === undefined ? null : formatQuantity(value));

export const renderQualityReportPrint = (source: LotPrint): string => renderDocumentPrintHtml(buildQualityReportDocument(source));
