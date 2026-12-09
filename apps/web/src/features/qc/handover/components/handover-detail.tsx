import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, BadgeCheck, CircleX, FilePenLine, Paperclip, Printer, RotateCcw, Send, Warehouse, XCircle } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePageTitle } from "@/components/providers/page-title";
import { useAuthQuery } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryQCHandoverSchema, type ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { useHandoverCancel, useHandoverDetail, useHandoverPrintData, useHandoverReverse, useHandoverSubmit } from "../use.handover";
import { handoverActions } from "../handover-forms";
import { AttachmentList, AttachmentUploadDialog } from "@/features/qc/attachment/components";
import { HANDOVER_STATUS } from "@/features/qc/components/qc-labels";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import { QCError, QCField, QCLoading, QCStatusBadge, QCTimeline, formatAuditTime, formatBusinessDate, qty } from "@/features/qc/components/qc-ui";
import { HandoverEditor } from "./handover-editor";
import { HandoverApprovalDialog } from "./handover-approval-dialog";
import { HandoverReceiveDialog } from "./handover-receive-dialog";
import { printHandover } from "./handover-print";

type Dialog = "edit" | "approve" | "reject" | "receive" | "cancel" | "reverse" | "attach" | null;

const head = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";
const cell = "border border-border px-2 py-1.5 text-xs";

function HandoverDetailView({ handover }: { handover: ResponseQCHandoverDTO }) {
  usePageTitle(handover.handover_number);
  const { has } = usePermissions();
  const { user } = useAuthQuery();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const submit = useHandoverSubmit(handover.slug);
  const cancel = useHandoverCancel(handover.slug);
  const reverse = useHandoverReverse(handover.slug);
  const actions = handoverActions(handover, { id: user?.id ?? "", email: user?.email ?? "" }, has);
  // Print data of the current revision; it sits under the detail key, so a detail refresh refreshes it.
  const printData = useHandoverPrintData(actions.print ? handover.slug : undefined);
  const status = HANDOVER_STATUS[handover.status];
  const terminal = handover.status === "CANCELLED" || handover.status === "REVERSED";
  const attachments = (handover.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const print = () => {
    if (!printData.data) return;
    setPrintMessage(printHandover(printData.data) ? null : "Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.");
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <Link to="/qc/handover" search={QueryQCHandoverSchema.parse({})} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke daftar penyerahan
      </Link>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="font-mono text-lg font-bold">{handover.handover_number}</CardTitle>
            <p className="text-sm font-bold text-foreground">Revisi {handover.revision}</p>
            <p className="text-xs text-muted-foreground">dibuat {handover.created_by} · {formatAuditTime(handover.created_at)}</p>
          </div>
          <QCStatusBadge label={status.label} tone={status.tone} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <QCField label={handover.destination_kind === "FG" ? "Gudang QC → Gudang FG" : "Gudang QC → Gudang RM"}>{handover.source_warehouse.name} → {handover.destination_warehouse.name}</QCField>
            <QCField label="Tanggal">{formatBusinessDate(handover.occurred_on)}</QCField>
            <QCField label="Total">{qty(handover.summary.total_qty)} · {handover.summary.item_count} lot</QCField>
            <QCField label="Diterima">
              {handover.received_at ? `${handover.received_by?.name ?? "—"} · ${formatAuditTime(handover.received_at)}` : "Belum"}
              {handover.surrendered_by && <span className="block text-xs font-normal text-muted-foreground">Diserahkan {handover.surrendered_by.name}</span>}
            </QCField>
          </div>
          {handover.notes && <QCField label="Catatan">{handover.notes}</QCField>}
          {handover.cancel_reason && (
            <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Dibatalkan oleh {handover.cancelled_by ?? "—"} ({formatAuditTime(handover.cancelled_at)}): {handover.cancel_reason}
            </p>
          )}
          {handover.reverse_reason && (
            <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Dibalik oleh {handover.reversed_by?.name ?? "—"} ({formatAuditTime(handover.reversed_at)}): {handover.reverse_reason}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            {actions.print && (
              <Button type="button" size="sm" variant="outline" onClick={print} disabled={!printData.data}>
                <Printer className="mr-1.5 size-3.5" aria-hidden /> {printData.isLoading ? "Menyiapkan cetak…" : "Cetak"}
              </Button>
            )}
            {actions.cancel && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("cancel")}>
                <XCircle className="mr-1.5 size-3.5" aria-hidden /> Batalkan
              </Button>
            )}
            {actions.edit && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("edit")}>
                <FilePenLine className="mr-1.5 size-3.5" aria-hidden /> Revisi
              </Button>
            )}
            {actions.submit && (
              <ConfirmDialog
                trigger={<Button type="button" size="sm" disabled={submit.isPending}><Send className="mr-1.5 size-3.5" aria-hidden /> Ajukan Approval</Button>}
                title="Ajukan Approval"
                description="Dokumen menunggu approval Kepala QC, lalu Kepala Gudang RM."
                confirmLabel="Ajukan"
                isPending={submit.isPending}
                onConfirm={async () => {
                  await submit.mutateAsync({ expected_version: handover.version }).catch(() => undefined);
                }}
              />
            )}
            {actions.reject && (
              <Button type="button" size="sm" variant="destructive" onClick={() => setDialog("reject")}>
                <CircleX className="mr-1.5 size-3.5" aria-hidden /> Tolak
              </Button>
            )}
            {(actions.approveQc || actions.approveRm) && (
              <Button type="button" size="sm" variant="success" onClick={() => setDialog("approve")}>
                <BadgeCheck className="mr-1.5 size-3.5" aria-hidden /> Setujui ({handover.pending_stage === "QC" ? "Kepala QC" : "Kepala Gudang RM"})
              </Button>
            )}
            {actions.receive && (
              <Button type="button" size="sm" onClick={() => setDialog("receive")}>
                <Warehouse className="mr-1.5 size-3.5" aria-hidden /> Terima di Gudang RM
              </Button>
            )}
            {actions.reverse && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("reverse")}>
                <RotateCcw className="mr-1.5 size-3.5" aria-hidden /> Balik Penyerahan
              </Button>
            )}
          </div>
          {submit.error && <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">{submit.error.message}</p>}
          {(printMessage || printData.error) && (
            <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {printMessage ?? printData.error?.message}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Lot GOOD yang diserahkan</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableCaption className="sr-only">Lot pada dokumen penyerahan</TableCaption>
            <TableHeader>
              <TableRow>{["Material", "Lot", "Incoming / PO / SJ", "Jumlah"].map((label) => <TableHead key={label} className={head}>{label}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {(handover.items ?? []).map((item) => (
                <TableRow key={item.slug}>
                  <TableCell className={`${cell} font-bold`}>
                    {item.lot.rm.name}
                    {item.fg && <span className="block text-[10px] font-semibold text-info">→ FG {item.fg.code} · {item.fg.name}</span>}
                  </TableCell>
                  <TableCell className={`${cell} font-mono`}>{item.lot.lot_code}{item.lot.supplier_batch && <span className="block text-[10px] text-muted-foreground">batch {item.lot.supplier_batch}</span>}</TableCell>
                  <TableCell className={cell}>{item.lot.incoming_number} · {item.lot.po_number ?? "—"} · SJ {item.lot.sj_number}</TableCell>
                  <TableCell className={`${cell} text-right font-mono font-bold tabular-nums`}>{qty(item.qty, item.lot.rm.uom)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Histori approval</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {(handover.approvals ?? []).length === 0 && <p className="text-xs text-muted-foreground">Belum ada keputusan approval.</p>}
          {(handover.approvals ?? []).map((approval) => (
            <p key={approval.slug} className="rounded-md border border-border px-3 py-1.5 text-xs">
              Revisi {approval.revision} · {approval.stage === "QC" ? "Kepala QC" : "Kepala Gudang RM"} ·{" "}
              <span className={approval.decision === "APPROVED" ? "font-bold text-success" : "font-bold text-destructive"}>{approval.decision === "APPROVED" ? "Disetujui" : "Ditolak"}</span>
              {" "}· {approval.actor.name} ({approval.actor.email}) · {formatAuditTime(approval.created_at)}
              {approval.reason && <> · {approval.reason}</>}
              {!approval.effective && <span className="ml-1 text-muted-foreground">(revisi lama, tidak berlaku)</span>}
            </p>
          ))}
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm font-bold">Lampiran</CardTitle>
          <Can perm={PERMISSIONS.qc.handoverWrite}>
            {!terminal && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("attach")}>
                <Paperclip className="mr-1.5 size-3.5" aria-hidden /> Tambah Lampiran
              </Button>
            )}
          </Can>
        </CardHeader>
        <CardContent>
          <AttachmentList attachments={attachments} ownerType="HANDOVER" ownerSlug={handover.slug} ownerVersion={handover.version} canDelete={!terminal && has(PERMISSIONS.qc.handoverWrite)} />
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <QCTimeline events={handover.timeline ?? []} />
        </CardContent>
      </Card>

      <HandoverEditor open={dialog === "edit"} onOpenChange={close} handover={handover} />
      <HandoverApprovalDialog open={dialog === "approve"} onOpenChange={close} handover={handover} decision="approve" />
      <HandoverApprovalDialog open={dialog === "reject"} onOpenChange={close} handover={handover} decision="reject" />
      <HandoverReceiveDialog open={dialog === "receive"} onOpenChange={close} handover={handover} />
      <AttachmentUploadDialog open={dialog === "attach"} onOpenChange={close} ownerType="HANDOVER" ownerSlug={handover.slug} ownerVersion={handover.version} />
      <QCReasonDialog
        open={dialog === "cancel"}
        onOpenChange={close}
        icon={XCircle}
        title="Batalkan Penyerahan"
        description="Alokasi GOOD dilepas. Pembatalan hanya berlaku sebelum gudang RM menerima."
        confirmLabel="Batalkan Penyerahan"
        destructive
        onSubmit={(reason) => cancel.mutateAsync({ expected_version: handover.version, reason })}
      />
      <QCReasonDialog
        open={dialog === "reverse"}
        onOpenChange={close}
        icon={RotateCcw}
        title="Balik Penyerahan"
        description="GOOD kembali ke lot QC asal; dokumen menjadi REVERSED. Penyerahan ulang memakai dokumen baru."
        confirmLabel="Balik Penyerahan"
        destructive
        confirmation="Barang lot terkait sudah kembali secara fisik ke gudang QC."
        onSubmit={(reason) => reverse.mutateAsync({ expected_version: handover.version, reason, physical_return_confirmed: true })}
      />
    </div>
  );
}

export function HandoverDetailPage({ slug }: { slug: string }) {
  const { data, isLoading, isError, error, refetch } = useHandoverDetail(slug);
  if (isLoading && !data) return <QCLoading />;
  if (isError || !data) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return <QCError message={notFound ? "Dokumen penyerahan tidak ditemukan atau tidak dapat diakses." : "Gagal memuat dokumen penyerahan."} onRetry={notFound ? undefined : () => void refetch()} />;
  }
  return <HandoverDetailView handover={data} />;
}
