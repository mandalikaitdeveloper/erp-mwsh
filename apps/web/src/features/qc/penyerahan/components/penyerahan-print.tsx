import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Printer } from "lucide-react";
import type { ResponseQCPenyerahanPrintDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { formatQuantity, formatWib } from "@/lib/utils";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { errorAtom } from "@/shared/store";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { penyerahanQueries } from "../penyerahan.queries";

// "= 1.500 PCS" only while the line unit is not the item unit; the server sends item_unit_qty (BR8, AC67).
const equivalent = (line: ResponseQCPenyerahanPrintDTO["lines"][number]): string =>
  line.unit.id === line.item_unit.id ? "" : `= ${formatQuantity(line.item_unit_qty)} ${line.item_unit.name}`;

export function buildPenyerahanPrintDocument(data: ResponseQCPenyerahanPrintDTO): PrintDocumentOptions {
  return {
    title: "Penyerahan QC",
    documentNumber: data.penyerahan_number,
    status: PENYERAHAN_STATUS[data.status].label,
    fields: [
      { label: "Dari", value: data.qc_warehouse.name },
      { label: "Ke", value: data.destination_warehouse.name },
      { label: "QC Incoming", value: data.incoming.incoming_number },
      { label: "PO", value: data.po.po_number },
      { label: "Supplier", value: data.supplier.name },
      { label: "Diajukan oleh", value: data.submitted_by },
      { label: "Tanggal diajukan", value: formatWib(data.submitted_at) },
    ],
    columns: [
      { key: "lot", label: "Lot" },
      { key: "sku", label: "SKU" },
      { key: "name", label: "Nama" },
      { key: "qty", label: "Qty", align: "right" },
      { key: "equivalent", label: "Setara", align: "right" },
    ],
    rows: data.lines.map((line) => ({
      lot: line.lot_code,
      sku: line.item.sku,
      name: line.item.name,
      qty: `${formatQuantity(line.qty)} ${line.unit.name}`,
      equivalent: equivalent(line),
    })),
    signatures: [
      { title: "QC", role: "Petugas QC", name: data.submitted_by, detail: formatWib(data.submitted_at) },
      { title: "Penerima", role: "Petugas gudang utama", name: null, detail: null },
    ],
  };
}

export const renderPenyerahanPrintHtml = (data: ResponseQCPenyerahanPrintDTO): string =>
  renderDocumentPrintHtml(buildPenyerahanPrintDocument(data));

// "Cetak" of a POSTED or REVERSED document. The host tab opens in the click; the data loads after it (print-report skill).
export function PenyerahanPrintButton({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const notifyError = useSetAtom(errorAtom);
  const print = () => {
    void printHtmlInHost(async () => renderPenyerahanPrintHtml(await queryClient.fetchQuery(penyerahanQueries.printData(slug)))).catch((error: unknown) => {
      notifyError({ message: error instanceof Error ? error.message : "Gagal menyiapkan cetak. Coba lagi." });
    });
  };
  return (
    <Button type="button" size="sm" variant="outline" onClick={print}>
      <Printer className="mr-1.5 size-3.5" aria-hidden /> Cetak
    </Button>
  );
}
