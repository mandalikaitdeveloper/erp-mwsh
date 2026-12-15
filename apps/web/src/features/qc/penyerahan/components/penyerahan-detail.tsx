import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { QueryQCPenyerahanSchema, type ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Can } from "@/components/auth/can";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQuantity } from "@/lib/utils";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { QCItemName, qcQty, qcSku } from "@/features/qc/components/qc-item-display";
import { QCError, QCField, QCLoading, QCStatusBadge, formatAuditTime } from "@/features/qc/components/qc-ui";
import { WAREHOUSE_MAIN_NOT_SET_MESSAGE } from "../penyerahan-errors";
import { usePenyerahanDetail } from "../use.penyerahan";
import { PENYERAHAN_CELL, PENYERAHAN_HEAD, PenyerahanLinesForm } from "./penyerahan-lines-form";
import { PenyerahanPrintButton } from "./penyerahan-print";
import { PenyerahanReverseDialog } from "./penyerahan-reverse-dialog";

// "= 1.500 PCS" from the server's item_unit_qty, only while the line unit is not the item unit.
const postedEquivalent = (line: ResponseQCPenyerahanDTO["lines"][number]): string | null =>
  line.item_unit_qty === null || line.unit.id === line.item_unit.id ? null : `= ${formatQuantity(line.item_unit_qty)} ${line.item_unit.name}`;

// One primary action per state: "Ajukan" on a DRAFT; "Balik" and "Cetak" on a POSTED document; "Cetak" on a REVERSED one.
function PenyerahanHeader({ penyerahan, actions }: { penyerahan: ResponseQCPenyerahanDTO; actions?: ReactNode }) {
  const { has } = usePermissions();
  const status = PENYERAHAN_STATUS[penyerahan.status];
  const printable = penyerahan.status !== "DRAFT";
  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-lg font-bold">Penyerahan</CardTitle>
          <p className="text-xs text-muted-foreground">Barang GOOD dari Gudang QC ke gudang utama</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <QCStatusBadge label={status.label} tone={status.tone} />
          {printable && <Can perm={PERMISSIONS.qc.penyerahanRead}><PenyerahanPrintButton slug={penyerahan.slug} /></Can>}
          {penyerahan.status === "POSTED" && <Can perm={PERMISSIONS.qc.penyerahanReverse}><PenyerahanReverseDialog penyerahan={penyerahan} /></Can>}
          {actions}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <QCField label="Nomor"><span className="font-mono">{penyerahan.penyerahan_number ?? "Draf"}</span></QCField>
          <QCField label="QC Incoming">
            {has(PERMISSIONS.qc.incomingRead) ? (
              <Link to="/qc/incoming/$slug" params={{ slug: penyerahan.incoming.slug }} className="font-mono text-info hover:underline">
                {penyerahan.incoming.incoming_number}
              </Link>
            ) : (
              <span className="font-mono">{penyerahan.incoming.incoming_number}</span>
            )}
          </QCField>
          <QCField label="PO"><span className="font-mono">{penyerahan.po.po_number ?? "—"}</span></QCField>
          <QCField label="Dari">{penyerahan.qc_warehouse.name}</QCField>
          <QCField label="Ke">{penyerahan.destination_warehouse?.name ?? WAREHOUSE_MAIN_NOT_SET_MESSAGE}</QCField>
          {penyerahan.submitted_by && <QCField label="Diajukan oleh">{penyerahan.submitted_by}</QCField>}
          {penyerahan.submitted_at && <QCField label="Waktu diajukan">{formatAuditTime(penyerahan.submitted_at)}</QCField>}
        </div>
        {penyerahan.reverse_reason && (
          <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            Dibalik oleh {penyerahan.reversed_by ?? "—"} ({formatAuditTime(penyerahan.reversed_at)}): {penyerahan.reverse_reason}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// DRAFT without the submit key, POSTED, and REVERSED: the lines are read-only.
function PenyerahanLinesTable({ penyerahan }: { penyerahan: ResponseQCPenyerahanDTO }) {
  const draft = penyerahan.status === "DRAFT";
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <Table>
        <TableCaption className="sr-only">Baris Penyerahan</TableCaption>
        <TableHeader>
          <TableRow>
            {["SKU", "Nama", "Lot", draft ? "Sisa GOOD" : "Qty"].map((label) => (
              <TableHead key={label} className={PENYERAHAN_HEAD}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {penyerahan.lines.map((line) => {
            const equivalent = postedEquivalent(line);
            return (
              <TableRow key={line.slug}>
                <TableCell className={`${PENYERAHAN_CELL} font-mono font-bold`}>{qcSku(line)}</TableCell>
                <TableCell className={PENYERAHAN_CELL}><QCItemName row={line} className="font-bold" /></TableCell>
                <TableCell className={PENYERAHAN_CELL}>
                  <span className="block font-mono">{line.lot.lot_code}</span>
                  {line.lot.supplier_batch && <span className="block text-[10px] text-muted-foreground">{line.lot.supplier_batch}</span>}
                </TableCell>
                <TableCell className={`${PENYERAHAN_CELL} text-right font-mono tabular-nums`}>
                  <span>{qcQty(line, draft ? line.remaining_good_qty : line.qty)}</span>
                  {!draft && equivalent && <span className="block text-xs text-muted-foreground">{equivalent}</span>}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function PenyerahanDetailView({ penyerahan }: { penyerahan: ResponseQCPenyerahanDTO }) {
  const { has } = usePermissions();
  const back = (
    <Link to="/qc/penyerahan" search={QueryQCPenyerahanSchema.parse({})} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke daftar Penyerahan
    </Link>
  );
  if (penyerahan.status === "DRAFT" && has(PERMISSIONS.qc.penyerahanSubmit)) {
    return (
      <div className="flex w-full flex-col gap-5">
        {back}
        <PenyerahanLinesForm penyerahan={penyerahan} header={(action) => <PenyerahanHeader penyerahan={penyerahan} actions={action} />} />
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col gap-5">
      {back}
      <PenyerahanHeader penyerahan={penyerahan} />
      <PenyerahanLinesTable penyerahan={penyerahan} />
    </div>
  );
}

export function PenyerahanDetailPage({ slug }: { slug: string }) {
  const { data, isLoading, isError, refetch } = usePenyerahanDetail(slug);
  usePageTitle("Penyerahan");
  if (isLoading) return <QCLoading />;
  if (isError || !data) return <QCError message="Gagal memuat Penyerahan." onRetry={() => void refetch()} />;
  return <PenyerahanDetailView penyerahan={data} />;
}
