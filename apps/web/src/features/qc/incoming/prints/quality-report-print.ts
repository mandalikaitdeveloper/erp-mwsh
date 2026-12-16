import { renderDocumentPrintHtml, type PrintDocumentOptions, type PrintDocumentSection } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { formatBusinessDate, qty } from "../../components/qc-ui";
import { round2 } from "../../qc-form";
import type { IncomingLot } from "../incoming-decision-forms";
import { activeDecisions, defectTotal, lotSourceFields, planFields, signatureBox, type LotPrint } from "./lot-document";

type Decision = IncomingLot["decisions"][number];

const decisionName = (decision: Decision) => `${decision.result === "HOLD" ? "HOLD" : "Keputusan"} ${formatBusinessDate(decision.occurred_on)}`;

const decisionRow = (decision: Decision, uom: string | null) => ({
  decision: decisionName(decision),
  good: decision.result === "HOLD" ? null : qty(decision.good_qty, uom),
  reject: decision.result === "HOLD" ? null : qty(decision.reject_qty, uom),
  held: decision.result === "HOLD" ? qty(decision.held_qty ?? 0, uom) : null,
  reason: [decision.deviation_reason ?? decision.reason, decision.notes].filter(Boolean).join(" · ") || null,
  by: decision.created_by,
});

/** One block per decision with baris cacat. */
const defectSection = (decision: Decision, uom: string | null): PrintDocumentSection => ({
  title: `Cacat · ${decisionName(decision)}`,
  columns: [{ key: "no", label: "No" }, { key: "source", label: "Ditemukan di" }, { key: "reason", label: "Cacat" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
  rows: (decision.defects ?? []).map((defect, index) => ({
    no: index + 1, source: defect.source === "SORTING" ? "Sortir" : "Sampel", reason: defect.reason,
    defect_qty: qty(defect.defect_qty, decision.sampling_plan ? null : uom), photos: defect.photos.length,
  })),
});

/** The Laporan Kualitas of a RELEASE lot (BR9). Corrected decisions and reversed samples are not a result, so they stay out. */
export function buildQualityReportDocument(source: LotPrint): PrintDocumentOptions {
  const { item: { rm: { uom } }, lot } = source;
  const decisions = activeDecisions(lot);
  const sampled = decisions.find((decision) => (decision.sample_defect_qty ?? null) !== null);
  const plan = sampled?.sampling_plan ?? null;
  const total = (key: "good_qty" | "reject_qty") => round2(decisions.reduce((sum, decision) => sum + decision[key], 0));
  const count = lot.counts.filter((entry) => !entry.reversed).at(-1);
  const samples = decisions.flatMap((decision) => decision.samples ?? []).filter((sample) => !sample.reversed);
  const bas = decisions.flatMap((decision) => decision.ba_number ?? []);
  return {
    title: "Laporan Kualitas",
    documentNumber: lot.lot_code,
    status: "RELEASE",
    fields: [
      ...lotSourceFields(source),
      { label: "Jumlah diterima", value: qty(lot.received_qty, uom) },
      { label: "Hasil hitung", value: qty(lot.accepted_qty, uom) },
      { label: "Box fisik", value: formatOptional(lot.total_box_count) },
      { label: "Box dibuka", value: formatOptional(count?.opened_box_count) },
      ...planFields(plan),
      { label: "Jumlah cacat", value: defectTotal(sampled?.sample_defect_qty ?? null, plan, uom) },
      { label: "Rekomendasi", value: sampled?.recommendation ? (sampled.recommendation === "HOLD" ? "HOLD" : "Terima") : null },
      { label: "GOOD", value: qty(total("good_qty"), uom) },
      { label: "REJECT", value: qty(total("reject_qty"), uom) },
      ...(bas.length > 0 ? [{ label: "Berita Acara HOLD", value: bas.join(", ") }] : []),
    ],
    tableTitle: "Keputusan",
    columns: [
      { key: "decision", label: "Keputusan" }, { key: "good", label: "GOOD", align: "right" }, { key: "reject", label: "REJECT", align: "right" },
      { key: "held", label: "Ditahan", align: "right" }, { key: "reason", label: "Alasan dan catatan" }, { key: "by", label: "Oleh" },
    ],
    rows: decisions.map((decision) => decisionRow(decision, uom)),
    sections: [
      ...decisions.filter((decision) => (decision.defects ?? []).length > 0).map((decision) => defectSection(decision, uom)),
      ...(samples.length > 0 ? [{
        title: "Permintaan sampel",
        columns: [{ key: "number", label: "Nomor" }, { key: "purpose", label: "Peminta" }, { key: "recipient", label: "Penerima" }, { key: "detail", label: "Keperluan" }, { key: "qty", label: "Jumlah", align: "right" as const }],
        rows: samples.map((sample) => ({ number: sample.issue_number, purpose: sample.purpose === "PRODEV" ? "Prodev" : "QC", recipient: sample.recipient_name, detail: sample.purpose_detail, qty: qty(sample.qty, uom) })),
      }] : []),
    ],
    signatures: [signatureBox("Dibuat oleh", "QC"), signatureBox("Diketahui oleh", "Kepala QC")],
  };
}

const formatOptional = (value: number | null | undefined) => (value === null || value === undefined ? null : formatQuantity(value));

export const renderQualityReportPrint = (source: LotPrint): string => renderDocumentPrintHtml(buildQualityReportDocument(source));
