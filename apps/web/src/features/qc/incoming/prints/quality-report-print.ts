import { renderDocumentPrintHtml, type PrintDocumentOptions, type PrintDocumentSection } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import { SAMPLE_PURPOSE } from "@/features/qc/components/qc-labels";
import { formatBusinessDate, qty } from "@/features/qc/qc-format";
import { round2 } from "@/features/qc/qc-form";
import type { IncomingLot } from "../incoming-decision-forms";
import { activeDecisions, defectTotal, lotSourceFields, planFields, signatureBox, type LotPrint } from "./lot-document";

type Decision = IncomingLot["decisions"][number];

const DECISION_NAME: Record<Decision["result"], string> = { DECIDED: "Keputusan", HOLD: "HOLD", RELEASED: "Release", RECHECK: "Cek ulang" };
const decisionName = (decision: Decision) => `${DECISION_NAME[decision.result]} ${formatBusinessDate(decision.occurred_on)}`;

const decisionRow = (decision: Decision, uom: string | null) => ({
  decision: decisionName(decision),
  good: decision.result === "DECIDED" ? qty(decision.good_qty, uom) : null,
  reject: decision.result === "DECIDED" ? qty(decision.reject_qty, uom) : null,
  held: decision.result === "HOLD" ? qty(decision.held_qty ?? 0, uom) : null,
  reason: [decision.deviation_reason ?? decision.reason, decision.notes].filter(Boolean).join(" · ") || null,
  by: decision.created_by,
});

/** One block per decision with baris cacat. */
const defectSection = (decision: Decision, uom: string | null): PrintDocumentSection => ({
  title: `Issue · ${decisionName(decision)}`,
  columns: [{ key: "no", label: "No" }, { key: "source", label: "Ditemukan di" }, { key: "reason", label: "Keterangan" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
  rows: decision.defects.map((defect, index) => ({
    no: index + 1, source: defect.source === "SORTING" ? "Sortir" : "Sampel", reason: defect.reason,
    defect_qty: qty(defect.defect_qty, decision.sampling_plan ? null : uom), photos: defect.photos.length,
  })),
});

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
      ...decisions.filter((decision) => decision.defects.length > 0).map((decision) => defectSection(decision, uom)),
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
