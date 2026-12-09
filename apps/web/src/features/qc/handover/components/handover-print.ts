import { formatWib } from "@/lib/utils";
import { renderDocumentPrintHtml, type PrintDocumentOptions, type PrintDocumentSignature } from "@/lib/utils/print-report";
import type { QC_HANDOVER_SIGNATURE_POSITIONS, QC_HANDOVER_WATERMARKS, ResponseQCHandoverPrintDataDTO } from "@erp/shared/qc/handover/handover.schema";
import { HANDOVER_STATUS } from "@/features/qc/components/qc-labels";
import { formatBusinessDate } from "@/features/qc/components/qc-ui";

type Position = (typeof QC_HANDOVER_SIGNATURE_POSITIONS)[number];
type Watermark = (typeof QC_HANDOVER_WATERMARKS)[number];

// Five signature positions (spec §11): three on the first row, two on the second row.
const SIGNATURE_LABEL: Record<Position, { title: string; role: string }> = {
  CREATED_BY: { title: "Dibuat oleh", role: "Petugas QC" },
  QC_APPROVER: { title: "Disetujui", role: "Kepala QC" },
  RM_APPROVER: { title: "Disetujui", role: "Kepala Gudang RM" },
  SURRENDERED_BY: { title: "Diserahkan oleh", role: "Petugas penyerah" },
  RECEIVED_BY: { title: "Diterima oleh", role: "Petugas gudang RM" },
};

const WATERMARK_LABEL: Record<Watermark, string> = {
  NOT_APPROVED: "BELUM DISETUJUI",
  REJECTED: "DITOLAK",
  CANCELLED: "DIBATALKAN",
  REVERSED: "REVERSED",
};

const join = (values: Array<string | null | undefined>): string => values.filter((value): value is string => Boolean(value)).join(", ");

// Server print data → document print options. Names, emails, and times come only from the server;
// the print has no signature image and no e-signature.
export function buildHandoverPrintDocument(data: ResponseQCHandoverPrintDataDTO): PrintDocumentOptions {
  const { handover } = data;
  const signatures: PrintDocumentSignature[] = data.signatures.map((signature) => ({
    ...SIGNATURE_LABEL[signature.position],
    name: signature.name,
    detail: join([signature.email, signature.signed_at ? formatWib(signature.signed_at) : null]) || null,
  }));
  return {
    // README handover-to-fg: a Kertas Tester handover is received as the paired FG stock.
    title: handover.destination_kind === "FG" ? "Dokumen Penyerahan QC ke Gudang FG" : "Dokumen Penyerahan QC ke Gudang RM",
    documentNumber: handover.handover_number,
    revision: handover.revision,
    status: HANDOVER_STATUS[handover.status].label,
    fields: [
      { label: "Tanggal", value: formatBusinessDate(handover.occurred_on) },
      { label: "Supplier", value: join(data.suppliers.map((supplier) => `${supplier.name} (${supplier.code})`)) || null },
      {
        label: "PO / Incoming / SJ",
        value: join(data.references.map((reference) => `${reference.po_number ?? "—"} / ${reference.incoming_number} / ${reference.sj_number}`)) || null,
      },
      { label: handover.destination_kind === "FG" ? "Gudang asal → tujuan (FG)" : "Gudang asal → tujuan", value: `${handover.source_warehouse.name} → ${handover.destination_warehouse.name}` },
      { label: "Catatan", value: handover.notes },
      { label: "Diterima", value: handover.received_at ? `${handover.received_by?.name ?? "—"} · ${formatWib(handover.received_at)}` : null },
    ],
    columns: [
      { key: "no", label: "No", align: "right" },
      { key: "rm", label: "Material" },
      { key: "lot", label: "Lot" },
      { key: "batch", label: "Batch supplier" },
      { key: "incoming", label: "Incoming" },
      { key: "uom", label: "Satuan" },
      { key: "qty", label: "Jumlah", align: "right" },
    ],
    rows: (handover.items ?? []).map((item, index) => ({
      no: index + 1,
      rm: [item.lot.rm.code, item.lot.rm.name].filter(Boolean).join(" · ") + (item.fg ? ` → FG ${item.fg.code} · ${item.fg.name}` : ""),
      lot: item.lot.lot_code,
      batch: item.lot.supplier_batch ?? "—",
      incoming: item.lot.incoming_number,
      uom: item.lot.rm.uom ?? "—",
      qty: item.qty,
    })),
    watermark: data.watermark ? WATERMARK_LABEL[data.watermark] : null,
    signatures,
    footnote: "Nama tercetak dan ruang TTD bukan tanda tangan elektronik. Tanda tangan dibubuhkan manual.",
    generatedAt: data.generated_at,
  };
}

export const renderHandoverPrintHtml = (data: ResponseQCHandoverPrintDataDTO): string =>
  renderDocumentPrintHtml(buildHandoverPrintDocument(data));

// Opens the print in a new window (same mechanism as the PO print). Returns false when a popup blocker stops it.
export function printHandover(data: ResponseQCHandoverPrintDataDTO): boolean {
  const win = window.open("", "_blank", "width=1200,height=800");
  if (!win) return false;
  // The print HTML has an inline script; cut its link to the app window before the write.
  win.opener = null;
  win.document.open();
  win.document.write(renderHandoverPrintHtml(data));
  win.document.close();
  return true;
}
