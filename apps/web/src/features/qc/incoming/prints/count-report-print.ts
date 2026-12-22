import { rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { formatBusinessDate, qty } from "../../qc-format";
import { round2 } from "../../qc-form";
import { countBoxText, releaseReason } from "../incoming-count-forms";
import type { IncomingLot } from "../incoming-decision-forms";
import { checkAction } from "../full-inspection-text";
import { BA_FINDINGS_TITLE, BA_PHOTOS_TITLE, baForm, lotSourceFields, lotSourceFieldsWithoutItem, signatureBox, type LotPrint } from "./lot-document";

export type CountPrint = LotPrint & { count: IncomingLot["counts"][number] };

/**
 * The document of one quantity check (final-decision BR6, BR7): the Laporan Kuantitas of a Release, or the Berita Acara of a Hold
 * in the layout of form FRM-QC-11. It reads the stored count only, so a later count does not change it.
 */
export function buildCountDocument({ count, ...source }: CountPrint): PrintDocumentOptions {
  const { item: { rm: { uom } }, lot } = source;
  const held = count.outcome === "HOLD";
  const missing = rejectedByCount(lot.received_qty, count.actual_qty);
  const surplus = Math.max(0, round2(count.actual_qty - lot.received_qty));
  const differing = count.box_lines.flatMap((line) => line.findings.filter((finding) => finding.effect_qty !== 0).map((finding) => ({
    kind: finding.is_remainder_box ? "Box sisa" : "Box isi", boxes: finding.box_count, good: finding.content_qty,
    content: finding.is_remainder_box && line.remainder_qty !== null ? line.remainder_qty : line.box_content_qty, effect: finding.effect_qty,
  })));
  const countFields = [
    { label: "Jumlah diterima", value: qty(lot.received_qty, uom) },
    { label: "Box fisik", value: count.box_lines.length > 0 ? countBoxText(count.box_lines) : null },
    { label: "Box dibuka", value: count.opened_box_count === null ? null : `${formatQuantity(count.opened_box_count)} dari minimal ${formatQuantity(count.minimum_opened_box_count ?? 0)}` },
    ...(count.full_count ? [{ label: "Cara hitung", value: "Hitung 100%: semua box dibuka" }] : []),
    { label: "Good", value: qty(count.actual_qty, uom) },
    { label: "Issue (barang kurang)", value: qty(missing, uom) },
    ...(surplus > 0 ? [{ label: "Barang lebih", value: qty(surplus, uom) }] : []),
  ];
  const reasonFields = [
    ...(count.opened_box_reason ? [{ label: "Alasan box dibuka kurang dari minimal", value: count.opened_box_reason }] : []),
    ...(releaseReason(count) ? [{ label: "Alasan release", value: releaseReason(count) }] : []),
    ...(count.over_receipt_reason ? [{ label: "Alasan jumlah melebihi sisa PO", value: count.over_receipt_reason }] : []),
    { label: "Diperiksa oleh", value: count.created_by },
  ];
  const boxColumns: PrintDocumentOptions["columns"] = [
    { key: "no", label: "No" }, { key: "kind", label: "Jenis" }, { key: "boxes", label: "Jumlah box", align: "right" }, { key: "content", label: "Isi seharusnya", align: "right" },
    { key: "good", label: "Good per box", align: "right" }, { key: "reject", label: "Issue", align: "right" }, { key: "more", label: "Lebih", align: "right" },
  ];
  const boxRows = differing.length > 0
    ? differing.map(({ kind, boxes, content, good, effect }, index) => ({
      no: index + 1, kind, boxes: formatQuantity(boxes), content: qty(content, uom), good: qty(good, uom),
      reject: effect < 0 ? qty(-effect, uom) : null, more: effect > 0 ? qty(effect, uom) : null,
    }))
    : [{ kind: "Tidak ada" }];
  const watermark = count.reversed ? "DIBATALKAN" : null;
  if (held) {
    // The whole received quantity waits (baCountHoldOf). The count has no photos, so the form keeps its paste boxes.
    return {
      ...baForm({ item: source.item, occurredOn: count.occurred_on, heldQty: qty(lot.received_qty, uom), note: count.note, action: checkAction(count.full_inspection, "COUNT") }),
      documentNumber: count.ba_number ?? "—",
      status: "HOLD",
      watermark,
      fields: [...lotSourceFieldsWithoutItem(source), ...countFields, ...reasonFields],
      sections: [{ title: BA_FINDINGS_TITLE, columns: boxColumns, rows: boxRows }],
      photos: { title: BA_PHOTOS_TITLE, items: [] },
    };
  }
  return {
    title: "Laporan Kuantitas",
    documentNumber: lot.lot_code,
    status: "RELEASE",
    watermark,
    fields: [
      { label: "Tanggal", value: formatBusinessDate(count.occurred_on) },
      ...lotSourceFields(source),
      ...countFields,
      { label: "Rincian selisih", value: count.note },
      ...reasonFields,
    ],
    tableTitle: "Box tidak sesuai",
    columns: boxColumns,
    rows: boxRows,
    signatures: [signatureBox("Dibuat oleh", "QC"), signatureBox("Diketahui oleh", "Kepala QC")],
  };
}

export const renderCountPrint = (data: CountPrint): string => renderDocumentPrintHtml(buildCountDocument(data));
