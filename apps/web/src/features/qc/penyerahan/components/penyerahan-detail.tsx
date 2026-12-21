import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import { terminalIncomingError } from "@/features/qc/incoming/incoming-errors";
import { INTERNAL_BATCH_MARK } from "@/features/qc/incoming/prints/lot-document";
import { useQCSession } from "@/features/qc/use.qc-session";
import { PENYERAHAN_STATUS } from "../../components/qc-labels";
import { QCError, QCField, QCLoading, QCQty, QCStatusBadge } from "../../components/qc-ui";
import { formatAuditTime, formatBusinessDate } from "../../qc-format";
import { hasReceipt, isTakenBack, receiverLabel } from "../penyerahan-print";
import { parsePenyerahanSearch } from "../penyerahan-search";
import { usePenyerahanDetail, usePenyerahanReceive, usePenyerahanReverse, type PenyerahanReceive, type PenyerahanReverse } from "../use.penyerahan";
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
  // I17 allows inner spaces, so the batch keeps them (BR47, FE1-06). An internal number has the muted mark beside it (final-decision BR60).
  {
    id: "batch",
    header: "Batch",
    cell: (line) => (
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="min-w-0 whitespace-pre-wrap break-words text-sm">{line.lot.supplier_batch ?? "—"}</span>
        {line.lot.supplier_batch_internal === true && <Badge variant="outline" className="text-muted-foreground">{INTERNAL_BATCH_MARK}</Badge>}
      </span>
    ),
  },
  { id: "qty", header: "Jumlah", numeric: true, cell: (line) => <QCQty value={line.qty} uom={line.rm.uom} className="text-sm font-bold" /> },
];
const RECEIVED_FIELD: RowField<Line> = {
  id: "received", header: "Diterima", numeric: true,
  cell: (line) => <QCQty value={line.received_qty ?? 0} uom={line.rm.uom} className={cn("text-sm font-bold", line.received_qty !== line.qty && "text-destructive")} />,
};

type PenyerahanDetailViewProps = { document: ResponseQCPenyerahanDTO; receive: PenyerahanReceive; reverse: PenyerahanReverse };

function PenyerahanDetailView({ document, receive, reverse }: PenyerahanDetailViewProps) {
  usePageTitle(document.handover_number);
  const lines = document.items ?? [];
  const fields = hasReceipt(document) ? [...FIELDS, RECEIVED_FIELD] : FIELDS;
  return (
    <div className="flex w-full flex-col gap-5">
      <Link to="/qc/penyerahan" search={parsePenyerahanSearch({ tab: document.status === "SENT" ? "waiting" : "history" })} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke Penyerahan
      </Link>
      {receive.uncertain && <QCCommandNotice command={receive.command} subject="penerimaan" onCheck={() => void receive.check()} />}
      {receive.saved === "failed" && <QCSavedNotice what="Penerimaan" onReload={() => void receive.check()} />}
      {reverse.uncertain && <QCCommandNotice command={reverse.command} subject="pembatalan" onCheck={() => void reverse.check()} />}
      {reverse.saved === "failed" && <QCSavedNotice what="Pembatalan" onReload={() => void reverse.check()} />}
      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-lg font-bold text-foreground">{document.handover_number}</h1>
            <QCStatusBadge {...PENYERAHAN_STATUS[document.status]} />
          </div>
          <PenyerahanActions document={document} receive={receive} reverse={reverse} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <QCField label="Tanggal">{formatBusinessDate(document.occurred_on)}</QCField>
            <QCField label="Gudang asal">{document.source_warehouse.name}</QCField>
            <QCField label="Gudang tujuan">{document.destination_warehouse.name}</QCField>
            <QCField label="Diserahkan oleh">{document.handed_over_by}</QCField>
            {document.received_by && <QCField label={receiverLabel(document)}>{document.received_by} · {formatAuditTime(document.received_at)}</QCField>}
          </div>
          {document.status === "SENT" && (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
              {document.can_receive ? "Hitung barang yang datang, lalu tekan Terima. Stok baru pindah setelah itu."
                : `Barang masih tercatat di ${document.source_warehouse.name} sampai petugas ${document.destination_warehouse.name} menerimanya. Orang yang merilis atau menyerahkan barang tidak dapat menerimanya.`}
            </p>
          )}
          {document.difference_reason && (
            <p className="break-words rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">Alasan selisih: {document.difference_reason}</p>
          )}
          {isTakenBack(document) && (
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
              <TableHeader><TableRow>{fields.map((field) => <TableHead key={field.id} className={cn(field.numeric && "text-right")}>{field.header}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {lines.map((line) => (
                  <TableRow key={line.slug}>{fields.map((field) => <TableCell key={field.id} className={cn(field.numeric && "text-right")}>{field.cell(line)}</TableCell>)}</TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <FieldBlocks label="Lot" fields={fields} rows={lines} getRowId={(line) => line.slug} />
        </CardContent>
      </Card>
    </div>
  );
}

type PenyerahanDetailPageProps = { slug: string };

export function PenyerahanDetailPage({ slug }: PenyerahanDetailPageProps) {
  const { revision } = useQCSession();
  return <ScopedPenyerahanDetail key={JSON.stringify([slug, revision])} slug={slug} />;
}

function ScopedPenyerahanDetail({ slug }: PenyerahanDetailPageProps) {
  const { data, isLoading, isError, error, refetch } = usePenyerahanDetail(slug);
  // The attempt lives on this page, so it outlives its dialog (L472).
  const receive = usePenyerahanReceive(slug);
  const reverse = usePenyerahanReverse(slug);
  if (isLoading) return <QCLoading />;
  // A temporary read failure keeps the document while a write needs an answer. A lost access never does.
  const keep = (receive.pending || reverse.pending) && !terminalIncomingError(error);
  if (!data || (isError && !keep)) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return <QCError message={notFound ? "Penyerahan tidak ditemukan atau tidak dapat diakses." : "Gagal memuat penyerahan."} onRetry={notFound ? undefined : () => void refetch()} />;
  }
  return <PenyerahanDetailView document={data} receive={receive} reverse={reverse} />;
}
