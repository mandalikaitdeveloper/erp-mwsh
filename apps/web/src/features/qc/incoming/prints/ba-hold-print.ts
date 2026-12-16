import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { formatBusinessDate, formatSjDate, formatSjNumber, qty } from "../../components/qc-ui";
import { holdSample, type DecisionLotRow, type IncomingLot } from "../incoming-decision-forms";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

export type BaHoldPrint = DecisionLotRow & { incoming: ResponseQCIncomingDTO; hold: IncomingLot["decisions"][number] };

/** The Berita Acara of one HOLD (BR51). It keeps the quantity that the HOLD stored, also after a correction or a new count (BR57). */
export function buildBaHoldDocument({ incoming, item, lot, hold }: BaHoldPrint): PrintDocumentOptions {
  const first = lot.decisions.find((decision) => decision.slug === hold.sample_decision_slug);
  const { plan, defectQty, defects } = holdSample(hold, first);
  const { uom } = item.rm;
  const signature = (title: string, role: string) => ({ title, role, name: null, detail: null });
  return {
    title: "Berita Acara HOLD",
    documentNumber: hold.ba_number ?? "—",
    status: "HOLD",
    watermark: hold.reversed ? "DIBATALKAN" : null,
    fields: [
      { label: "Tanggal", value: formatBusinessDate(hold.occurred_on) },
      { label: "Nomor PO", value: incoming.po.po_number },
      { label: "Supplier", value: incoming.supplier.name },
      { label: "Surat Jalan", value: incoming.sj_number ? `${formatSjNumber(incoming.sj_number)} (${formatSjDate(incoming.sj_date)})` : null },
      { label: "Item", value: `${item.rm.code} ${item.rm.name}` },
      { label: "Lot", value: lot.lot_code },
      { label: "Batch supplier", value: lot.supplier_batch },
      { label: "Jumlah ditahan", value: qty(hold.held_qty ?? 0, uom) },
      { label: "Unit diperiksa (n)", value: plan ? formatQuantity(plan.sample_size) : null },
      { label: "Ac / Re", value: plan ? `${formatQuantity(plan.ac)} / ${formatQuantity(plan.re)}` : null },
      { label: "Jumlah cacat", value: defectQty === null ? null : plan ? `${formatQuantity(defectQty)} dari ${formatQuantity(plan.sample_size)} unit` : qty(defectQty, uom) },
      { label: "Alasan menahan", value: hold.deviation_reason },
    ],
    columns: [{ key: "no", label: "No" }, { key: "reason", label: "Cacat" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
    rows: defects.length > 0
      ? defects.map((defect, index) => ({ no: index + 1, reason: defect.reason, defect_qty: qty(defect.defect_qty, plan ? null : uom), photos: defect.photos.length }))
      : [{ reason: "Tidak ada cacat" }],
    signatures: [signature("Dibuat oleh", "QC"), signature("Diketahui oleh", "Kepala QC"), signature("Diterima oleh", "Purchasing")],
  };
}

export const renderBaHoldPrint = (data: BaHoldPrint): string => renderDocumentPrintHtml(buildBaHoldDocument(data));
