import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ClipboardCheck, PackageCheck, PackageMinus, Paperclip, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import { QueryQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCancel, useIncomingCorrect, useIncomingDetail } from "../use.incoming";
import { AttachmentList, AttachmentUploadDialog } from "@/features/qc/attachment/components";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import {
  QCError,
  QCField,
  QCLoading,
  QCStat,
  QCStatusBadge,
  QCTimeline,
  formatAuditTime,
  formatBusinessDate,
} from "@/features/qc/components/qc-ui";
import { IncomingLots, type IncomingCorrectionTarget } from "./incoming-lots";
import { IncomingReceiveDialog } from "./incoming-receive-dialog";
import { IncomingCountDialog } from "./incoming-count-dialog";
import { IncomingCountCorrectionDialog } from "./incoming-count-correction-dialog";
import { isCountableLot } from "../incoming-forms";
import { IncomingDecisionDialog } from "./incoming-decision-dialog";
import { IssueDialog } from "@/features/qc/issue/components/issue-dialog";

type Dialog = "receive" | "count" | "decide" | "cancel" | "attach" | "issue" | null;

function IncomingSummary({ summary }: { summary: ResponseQCIncomingDTO["summary"] }) {
  // Condition stock, consumption, loans, handover, and supplier coverage stay separate (spec §12).
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <QCStat label="Qty SJ" value={summary.sj_qty} />
      <QCStat label="Terverifikasi" value={summary.accepted_qty} hint={`Terima awal ${summary.received_qty} · koreksi hitung ${summary.count_adjustment_qty}`} />
      <QCStat label="HOLD" value={summary.hold_qty} tone="text-warning" />
      <QCStat label="GOOD" value={summary.good_qty} tone="text-success" hint={`Teralokasi penyerahan ${summary.allocated_good_qty}`} />
      <QCStat label="REJECT" value={summary.reject_qty} tone="text-destructive" />
      <QCStat label="Pemakaian permanen" value={summary.permanent_issue_qty} />
      <QCStat label="Pinjaman outstanding" value={summary.outstanding_loan_qty} />
      <QCStat label="Diserahkan ke RM" value={summary.handed_over_qty} />
      <QCStat label="Sisa supplier PO" value={summary.supplier_open_qty} tone="text-info" />
      <QCStat label="Lot dihitung" value={summary.counted_lot_count} hint={`dari ${summary.lot_count} lot`} />
    </div>
  );
}

function IncomingDetailView({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  usePageTitle(incoming.incoming_number);
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [correction, setCorrection] = useState<IncomingCorrectionTarget | null>(null);
  const cancel = useIncomingCancel(incoming.slug);
  const correct = useIncomingCorrect(incoming.slug);
  const status = INCOMING_STATUS[incoming.status];
  const lots = (incoming.items ?? []).flatMap((item) => item.lots);

  // QC keys never grant Purchase category access: actions that touch the PO also need the category key (contract §5).
  const category = incoming.po.category;
  const categoryRead = has(poPermission(category, "read"));
  const categoryReceive = has(poPermission(category, "receive"));
  const received = incoming.status !== "AWAITING_RECEIPT" && incoming.status !== "CANCELLED";
  const canReceive = incoming.status === "AWAITING_RECEIPT" && has(PERMISSIONS.qc.incomingReceive) && categoryReceive;
  const canCancel = incoming.status === "AWAITING_RECEIPT" && has(PERMISSIONS.qc.incomingCancel);
  const canCount = received && lots.some(isCountableLot) && has(PERMISSIONS.qc.incomingCount) && categoryReceive;
  const canDecide = received && lots.some((lot) => lot.hold_qty > 0 && lot.counted_at !== null)
    && has(PERMISSIONS.qc.incomingDecide) && categoryRead;
  // Every attachment write also needs the category read key (ui.md → Permission matrix). <Can> checks both keys (FS01).
  const attachmentWriteKeys = [PERMISSIONS.qc.incomingCreate, poPermission(category, "read")];
  const attachmentWritable = incoming.status !== "CANCELLED";
  // Goods Issue starts after the count (spec A3); the API rechecks the rule per lot.
  const canIssue = received && lots.some((lot) => lot.counted_at !== null) && has(PERMISSIONS.qc.issueWrite);
  const correctable = (kind: QCIncomingCorrectionKindDTO): boolean => {
    if (kind === "COUNT") return received && has(PERMISSIONS.qc.incomingCount) && categoryReceive;
    return received && has(PERMISSIONS.qc.incomingCorrect) && (kind === "DECISION" || has(poPermission(category, "reverse")));
  };
  const correctionPermissions = (kind: QCIncomingCorrectionKindDTO): PermissionKey[] =>
    kind === "COUNT"
      ? [PERMISSIONS.qc.incomingCount, poPermission(category, "receive")]
      : kind === "DECISION"
        ? [PERMISSIONS.qc.incomingCorrect]
        : [PERMISSIONS.qc.incomingCorrect, poPermission(category, "reverse")];

  const attachments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <Link to="/qc/incoming" search={QueryQCIncomingSchema.parse({})} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke daftar Incoming
      </Link>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="font-mono text-lg font-bold">{incoming.incoming_number}</CardTitle>
            <p className="text-sm font-bold text-foreground">{incoming.supplier.name}</p>
            <p className="text-xs text-muted-foreground">{incoming.supplier.code} · dibuat {incoming.created_by} · {formatAuditTime(incoming.created_at)}</p>
          </div>
          <QCStatusBadge label={status.label} tone={status.tone} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <QCField label="PO">
              {categoryRead ? (
                <Link to="/purchase/po/$slug" params={{ slug: incoming.po.slug }} className="font-mono text-info hover:underline">
                  {incoming.po.po_number ?? incoming.po.slug}
                </Link>
              ) : (
                <span className="font-mono">{incoming.po.po_number ?? "—"}</span>
              )}
            </QCField>
            <QCField label="Surat Jalan">
              {incoming.sj_number} · {formatBusinessDate(incoming.sj_date)}
            </QCField>
            <QCField label="Gudang QC → Tujuan RM">
              {incoming.qc_warehouse.name} → {incoming.destination_warehouse?.name ?? "—"}
            </QCField>
            <QCField label="Terima fisik">
              {incoming.received_on ? formatBusinessDate(incoming.received_on) : "Belum diterima"}
              {incoming.receipt && <span className="block font-mono text-xs text-muted-foreground">{incoming.receipt.receipt_number}</span>}
            </QCField>
          </div>
          {incoming.notes && <QCField label="Catatan">{incoming.notes}</QCField>}
          {incoming.cancel_reason && (
            <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Dibatalkan oleh {incoming.cancelled_by ?? "—"} ({formatAuditTime(incoming.cancelled_at)}): {incoming.cancel_reason}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            {canCancel && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("cancel")}>
                <XCircle className="mr-1.5 size-3.5" aria-hidden /> Batalkan
              </Button>
            )}
            {canReceive && (
              <Button type="button" size="sm" onClick={() => setDialog("receive")}>
                <PackageCheck className="mr-1.5 size-3.5" aria-hidden /> Terima Fisik
              </Button>
            )}
            {canCount && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("count")}>
                <ClipboardCheck className="mr-1.5 size-3.5" aria-hidden /> Hitung Kuantitas
              </Button>
            )}
            {canIssue && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("issue")}>
                <PackageMinus className="mr-1.5 size-3.5" aria-hidden /> Keluarkan Barang
              </Button>
            )}
            {canDecide && (
              <Button type="button" size="sm" onClick={() => setDialog("decide")}>
                <ShieldCheck className="mr-1.5 size-3.5" aria-hidden /> Keputusan Kualitas
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <IncomingSummary summary={incoming.summary} />

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Item dan Lot</CardTitle>
        </CardHeader>
        <CardContent>
          <IncomingLots items={incoming.items ?? []} correctable={correctable} correctionPermissions={correctionPermissions} onCorrect={setCorrection} />
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm font-bold">Lampiran</CardTitle>
          {attachmentWritable && (
            <Can allOf={attachmentWriteKeys}>
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("attach")}>
                <Paperclip className="mr-1.5 size-3.5" aria-hidden /> Tambah Lampiran
              </Button>
            </Can>
          )}
        </CardHeader>
        <CardContent>
          <AttachmentList attachments={attachments} ownerType="INCOMING" ownerSlug={incoming.slug} ownerVersion={incoming.version} incomingStatus={incoming.status} canDelete={attachmentWritable && has(PERMISSIONS.qc.incomingCreate) && categoryRead} deleteAllOf={attachmentWriteKeys} canDownload={categoryRead} />
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <QCTimeline events={incoming.timeline ?? []} />
        </CardContent>
      </Card>

      <IncomingReceiveDialog open={dialog === "receive"} onOpenChange={close} incoming={incoming} />
      <IncomingCountDialog open={dialog === "count"} onOpenChange={close} incoming={incoming} />
      {correction?.kind === "COUNT" && (
        <IncomingCountCorrectionDialog open onOpenChange={(open) => { if (!open) setCorrection(null); }} incoming={incoming} target={correction} />
      )}
      <IncomingDecisionDialog open={dialog === "decide"} onOpenChange={close} incoming={incoming} />
      <IssueDialog open={dialog === "issue"} onOpenChange={close} incomingSlug={incoming.slug} />
      <AttachmentUploadDialog open={dialog === "attach"} onOpenChange={close} ownerType="INCOMING" ownerSlug={incoming.slug} ownerVersion={incoming.version} />
      <QCReasonDialog
        open={dialog === "cancel"}
        onOpenChange={close}
        icon={XCircle}
        title="Batalkan Kedatangan"
        description="Alokasi sisa PO dilepas. Pembatalan hanya berlaku sebelum barang diterima fisik."
        confirmLabel="Batalkan Kedatangan"
        destructive
        onSubmit={(reason) => cancel.mutateAsync({ expected_version: incoming.version, reason })}
      />
      <QCReasonDialog
        open={correction !== null && correction.kind !== "COUNT"}
        onOpenChange={(open) => {
          if (!open) setCorrection(null);
        }}
        icon={Undo2}
        title="Koreksi Transaksi Lot"
        description={correction && correction.kind !== "COUNT" ? `Membalik ${correction.label}. Transaksi turunan aktif harus diselesaikan dahulu.` : ""}
        confirmLabel="Simpan Koreksi"
        destructive
        onSubmit={(reason) => {
          if (!correction || correction.kind === "COUNT") return Promise.resolve();
          return correct.mutateAsync({
            expected_version: incoming.version,
            expected_po_version: correction.kind === "DECISION" ? undefined : incoming.po.version,
            correction_kind: correction.kind,
            source_event_slug: correction.sourceSlug,
            reason,
          });
        }}
      />
    </div>
  );
}

export function IncomingDetailPage({ slug }: { slug: string }) {
  const { data, isLoading, isError, error, refetch } = useIncomingDetail(slug);
  if (isLoading && !data) return <QCLoading />;
  if (isError || !data) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return <QCError message={notFound ? "Incoming tidak ditemukan atau tidak dapat diakses." : "Gagal memuat Incoming."} onRetry={notFound ? undefined : () => void refetch()} />;
  }
  return <IncomingDetailView incoming={data} />;
}
