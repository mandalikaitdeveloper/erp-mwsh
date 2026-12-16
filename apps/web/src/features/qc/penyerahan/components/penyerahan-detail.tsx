import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PENYERAHAN_STATUS } from "../../components/qc-labels";
import { QCError, QCField, QCLoading, QCQty, QCStatusBadge, formatAuditTime, formatBusinessDate } from "../../components/qc-ui";
import { parsePenyerahanSearch } from "../penyerahan-search";
import { usePenyerahanDetail } from "../use.penyerahan";
import { PenyerahanActions } from "./penyerahan-actions";
import { FieldBlocks, LotCode, type RowField } from "./penyerahan-fields";

type Line = NonNullable<ResponseQCPenyerahanDTO["items"]>[number];

const FIELDS: RowField<Line>[] = [
  {
    id: "lot",
    header: "Lot / Item",
    cell: (line) => (
      <div className="flex min-w-0 flex-col">
        <LotCode code={line.lot.lot_code} incomingSlug={line.incoming_slug} />
        <span className="text-xs text-foreground">{line.rm.name}</span>
        {line.fg && <span className="text-xs text-muted-foreground">Menjadi FG: {line.fg.name}</span>}
      </div>
    ),
  },
  { id: "po", header: "PO", cell: (line) => <span className="font-mono text-sm">{line.po.po_number ?? "—"}</span> },
  { id: "batch", header: "Batch", cell: (line) => <span className="text-sm">{line.lot.supplier_batch ?? "—"}</span> },
  { id: "qty", header: "Jumlah", numeric: true, cell: (line) => <QCQty value={line.qty} uom={line.rm.uom} className="text-sm font-bold" /> },
];

function PenyerahanDetailView({ document }: { document: ResponseQCPenyerahanDTO }) {
  usePageTitle(document.handover_number);
  const lines = document.items ?? [];
  return (
    <div className="flex w-full flex-col gap-5">
      <Link to="/qc/penyerahan" search={parsePenyerahanSearch({ tab: "history" })} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke Penyerahan
      </Link>
      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-lg font-bold text-foreground">{document.handover_number}</h1>
            <QCStatusBadge {...PENYERAHAN_STATUS[document.status]} />
          </div>
          <PenyerahanActions document={document} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <QCField label="Tanggal">{formatBusinessDate(document.occurred_on)}</QCField>
            <QCField label="Gudang asal">{document.source_warehouse.name}</QCField>
            <QCField label="Gudang tujuan">{document.destination_warehouse.name}</QCField>
            <QCField label="Diserahkan oleh">{document.handed_over_by}</QCField>
          </div>
          {document.status === "REVERSED" && (
            <p className="break-words rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Dibatalkan oleh {document.reversed_by ?? "—"} ({formatAuditTime(document.reversed_at)}): {document.reverse_reason ?? "—"}
            </p>
          )}
        </CardContent>
      </Card>
      <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle className="text-sm font-bold">Lot</CardTitle></CardHeader>
        <CardContent>
          <div className="hidden overflow-x-auto rounded-md border border-border sm:block">
            <Table>
              <TableCaption className="sr-only">Lot pada penyerahan</TableCaption>
              <TableHeader><TableRow>{FIELDS.map((field) => <TableHead key={field.id} className={cn(field.numeric && "text-right")}>{field.header}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {lines.map((line) => (
                  <TableRow key={line.slug}>{FIELDS.map((field) => <TableCell key={field.id} className={cn(field.numeric && "text-right")}>{field.cell(line)}</TableCell>)}</TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <FieldBlocks label="Lot" fields={FIELDS} rows={lines} getRowId={(line) => line.slug} />
        </CardContent>
      </Card>
    </div>
  );
}

export function PenyerahanDetailPage({ slug }: { slug: string }) {
  const { data, isLoading, isError, error, refetch } = usePenyerahanDetail(slug);
  if (isLoading) return <QCLoading />;
  if (isError || !data) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return <QCError message={notFound ? "Penyerahan tidak ditemukan atau tidak dapat diakses." : "Gagal memuat penyerahan."} onRetry={notFound ? undefined : () => void refetch()} />;
  }
  return <PenyerahanDetailView document={data} />;
}
