import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatBusinessDate, qty } from "../../components/qc-ui";
import { holdSample, type IncomingLot } from "../incoming-decision-forms";
import { defectTotal, lotSourceFields, planFields, signatureBox, type LotPrint } from "./lot-document";

export type BaHoldPrint = LotPrint & { hold: IncomingLot["decisions"][number] };

/** The Berita Acara of one HOLD (BR51). It keeps the quantity that the HOLD stored, also after a correction or a new count (BR57). */
export function buildBaHoldDocument({ hold, ...source }: BaHoldPrint): PrintDocumentOptions {
  const first = source.lot.decisions.find((decision) => decision.slug === hold.sample_decision_slug);
  const { plan, defectQty, defects } = holdSample(hold, first);
  const { uom } = source.item.rm;
  return {
    title: "Berita Acara HOLD",
    documentNumber: hold.ba_number ?? "—",
    status: "HOLD",
    watermark: hold.reversed ? "DIBATALKAN" : null,
    fields: [
      { label: "Tanggal", value: formatBusinessDate(hold.occurred_on) },
      ...lotSourceFields(source),
      { label: "Jumlah ditahan", value: qty(hold.held_qty ?? 0, uom) },
      ...planFields(plan),
      { label: "Jumlah cacat", value: defectTotal(defectQty, plan, uom) },
      { label: "Alasan menahan", value: hold.deviation_reason },
    ],
    columns: [{ key: "no", label: "No" }, { key: "reason", label: "Cacat" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
    rows: defects.length > 0
      ? defects.map((defect, index) => ({ no: index + 1, reason: defect.reason, defect_qty: qty(defect.defect_qty, plan ? null : uom), photos: defect.photos.length }))
      : [{ reason: "Tidak ada cacat" }],
    signatures: [signatureBox("Dibuat oleh", "QC"), signatureBox("Diketahui oleh", "Kepala QC"), signatureBox("Diterima oleh", "Purchasing")],
  };
}

export const renderBaHoldPrint = (data: BaHoldPrint): string => renderDocumentPrintHtml(buildBaHoldDocument(data));
