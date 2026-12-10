import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ClipboardCheck, PackageCheck, PackageMinus, Paperclip, Warehouse, FileText, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { terminalIncomingError } from "../incoming-errors";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import { QueryQCIncomingSchema, type QueryQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCancel, useIncomingCorrect, useIncomingDecide, useIncomingDetail, useIncomingReceive, useIncomingReceiveSlot } from "../use.incoming";
import { useQCSession } from "../../use.qc-session";
import { AttachmentList, AttachmentUploadDialog } from "@/features/qc/attachment/components";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import {
  QCError,
  QCLoading,
  QCField,
  QCQty,
  QCStatusBadge,
  QCTimeline,
  formatAuditTime,
  formatBusinessDate, formatSjDate, formatSjNumber,
} from "@/features/qc/components/qc-ui";
import { IncomingLotHistory, IncomingLots, type IncomingCorrectionTarget } from "./incoming-lots";
import { IncomingReceiveDialog } from "./incoming-receive-dialog";
import { IncomingCountDialog } from "./incoming-count-dialog";
import { IncomingCountCorrectionDialog } from "./incoming-count-correction-dialog";
import { isCountableLot } from "../incoming-forms";
import { DecisionStatusNotice, IncomingDecisionDialog, type DecisionRecovery } from "./incoming-decision-dialog";
import { QueryQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { HandoverEditor } from "@/features/qc/handover/components/handover-editor";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { IssueDialog } from "@/features/qc/issue/components/issue-dialog";

type Dialog = "receive" | "count" | "cancel" | "attach" | "issue" | "handover" | "sj" | null;

function IncomingDetailView({ incoming, listSearch, recovery, receive, receiveLanded, decisionOpen, allowDecision, openDecision, resend }: {
  incoming: ResponseQCIncomingDTO; listSearch: QueryQCIncomingDTO; recovery: DecisionRecovery;
  receive: ReturnType<typeof useIncomingReceive>;
  // True once Periksa Data found the uncertain receive landed: its dialog closes as a success (FS12-1).
  receiveLanded: boolean;
  decisionOpen: boolean; allowDecision: boolean; openDecision: () => void; resend: () => void;
}) {
  usePageTitle(incoming.incoming_number);
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<Dialog>(null);
  useEffect(() => {
    if (receiveLanded) setDialog(current => (current === "receive" ? null : current));
  }, [receiveLanded]);
  const [correction, setCorrection] = useState<IncomingCorrectionTarget | null>(null);
  const cancel = useIncomingCancel(incoming.slug);
  const correct = useIncomingCorrect(incoming.slug);
  const status = INCOMING_STATUS[incoming.status];
  const items = incoming.items ?? [];
  const lots = items.flatMap((item) => item.lots);
  const uncounted = lots.filter(isCountableLot).length;
  const ready = lots.filter((lot) => lot.hold_qty > 0 && lot.counted_at !== null).length;
  const freeItems = items.map((item) => ({ item, free: item.lots.reduce((total, lot) => total + lot.free_good_qty, 0) })).filter(({ free }) => free > 0);
  const [tab, setTab] = useState("inspection");
  // QC keys never grant Purchase category access: actions that touch the PO also need the category key (contract §5).
  const category = incoming.po.category;
  const categoryReadKey = poPermission(category, "read");
  const categoryRead = has(categoryReadKey);
  const categoryReceive = has(poPermission(category, "receive"));
  const received = incoming.status !== "AWAITING_RECEIPT" && incoming.status !== "CANCELLED";
  const canReceive = incoming.status === "AWAITING_RECEIPT" && has(PERMISSIONS.qc.incomingReceive) && categoryReceive;
  const canCancel = incoming.status === "AWAITING_RECEIPT" && has(PERMISSIONS.qc.incomingCancel);
  const canCount = received && uncounted > 0 && has(PERMISSIONS.qc.incomingCount) && categoryReceive;
  const canDecide = allowDecision && ((received && ready > 0) || Boolean(recovery.command.attempt));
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
  const sjFiles = attachments.filter((attachment) => attachment.document_type === "SURAT_JALAN");
  const handoverRead = has(PERMISSIONS.qc.handoverRead);
  const hasHandover = lots.some((lot) => lot.allocated_good_qty > 0 || lot.handed_over_qty > 0);
  const canDraft = received && freeItems.length > 0 && handoverRead && has(PERMISSIONS.qc.handoverWrite);
  let inspectionTitle = status.label;
  if (canCount) inspectionTitle = "Cocokkan jumlah fisik per lot";
  else if (canDecide) inspectionTitle = "Tentukan jumlah GOOD dan REJECT";
  else if (canReceive) inspectionTitle = "Terima barang sesuai surat jalan";
  else if (received && uncounted > 0) inspectionTitle = "Menunggu penghitungan fisik";
  else if (received && ready > 0) inspectionTitle = "Menunggu keputusan kualitas";

  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      {dialog !== "receive" && receive.attempt?.phase === "uncertain" && (
        <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Buka Terima Fisik untuk memastikan status."
          actionLabel={receive.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void recovery.reload()} />
      )}
      {recovery.command.attempt?.replay && !decisionOpen && canDecide && <div className="flex flex-wrap items-center gap-2">
        <DecisionStatusNotice canResend={recovery.command.canResend} busy={recovery.command.isSaving} reload={recovery.reload} />
        {recovery.command.canResend && <Can allOf={[PERMISSIONS.qc.incomingDecide, categoryReadKey]}>
          <Button size="sm" variant="outline" disabled={recovery.command.isSaving} onClick={resend}>Kirim Ulang</Button>
        </Can>}
      </div>}
      <Link to="/qc/incoming" search={listSearch} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke daftar Incoming
      </Link>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{incoming.incoming_number}</h1>
            <p className="text-sm font-bold text-foreground">{incoming.supplier.name}</p>
            <p className="text-xs text-muted-foreground">{incoming.supplier.code} · dibuat {incoming.created_by} · {formatAuditTime(incoming.created_at)}</p>
          </div>
          <QCStatusBadge label={status.label} tone={status.tone} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <QCField label="Surat Jalan">
              {formatSjNumber(incoming.sj_number)} · {formatSjDate(incoming.sj_date)}{(!incoming.sj_number || !incoming.sj_date) && <span className="block text-[11px] text-muted-foreground">Diisi gudang saat Terima Fisik</span>}
            </QCField>
            <QCField label="PO">
              {categoryRead ? (
                <Link to="/purchase/po/$slug" params={{ slug: incoming.po.slug }} className="font-mono text-info hover:underline">
                  {incoming.po.po_number ?? incoming.po.slug}
                </Link>
              ) : (
                <span className="font-mono">{incoming.po.po_number ?? "—"}</span>
              )}
            </QCField>
            <QCField label="Gudang QC">
              {incoming.qc_warehouse.name}
              {incoming.destination_warehouse && <span className="block text-xs text-muted-foreground">Tujuan {incoming.destination_warehouse.name}</span>}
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
          {canCancel && (
            <div>
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog("cancel")}>
                <XCircle className="mr-1.5 size-3.5" aria-hidden /> Batalkan
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList aria-label="Bagian Incoming" className="max-w-full">
          <TabsTrigger value="inspection">Pemeriksaan</TabsTrigger>
          <TabsTrigger value="documents">Dokumen ({attachments.length})</TabsTrigger>
          <TabsTrigger value="history">Riwayat</TabsTrigger>
        </TabsList>
        <TabsContent value="inspection" className="space-y-4">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-primary bg-muted/60 px-4 py-3">
            <div aria-live="polite">
              <h2 className="font-semibold">{inspectionTitle}</h2>
              {received && <p className="text-sm text-muted-foreground">
                {uncounted > 0 && `${uncounted} lot belum dihitung. `}
                {ready > 0 && `${ready} lot siap dinilai. `}
                {incoming.summary.outstanding_loan_qty > 0 && "Masih ada pinjaman yang perlu diselesaikan."}
              </p>}
              {incoming.status === "AWAITING_RECEIPT" && !canReceive && (
                <p className="text-sm text-muted-foreground">Menunggu petugas penerimaan mencatat barang yang tiba.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {canReceive && (
                <Button type="button" size="sm" onClick={() => setDialog("receive")}>
                  <PackageCheck className="mr-1.5 size-3.5" aria-hidden /> Terima Fisik
                </Button>
              )}
              {canCount && (
                <Button type="button" size="sm" onClick={() => setDialog("count")}>
                  <ClipboardCheck className="mr-1.5 size-3.5" aria-hidden /> Hitung Kuantitas
                </Button>
              )}
              {canDecide && (
                <Button type="button" size="sm" variant={canCount ? "outline" : "default"} onClick={openDecision}>
                  <ShieldCheck className="mr-1.5 size-3.5" aria-hidden /> Keputusan Kualitas
                </Button>
              )}
            </div>
          </section>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Item dan lot</CardTitle>
              {sjFiles.length > 0 && categoryRead && <Button size="sm" variant="ghost" onClick={() => sjFiles.length === 1 ? setDialog("sj") : setTab("documents")}>
                <FileText aria-hidden /> Lihat SJ
              </Button>}
            </CardHeader>
            <CardContent><IncomingLots items={items} /></CardContent>
          </Card>
          {received && (freeItems.length > 0 || hasHandover) && (
            <Card>
              <CardHeader><CardTitle>Penyerahan ke gudang</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 text-sm">
                  {freeItems.length === 0 && <p>Seluruh jumlah GOOD sudah dialokasikan atau diserahkan.</p>}
                  {freeItems.length > 0 && (
                    <ul>
                      {freeItems.map(({ item, free }) => (
                        <li key={item.slug}>{item.rm.name} · <strong><QCQty value={free} uom={item.rm.uom} /> GOOD bebas</strong></li>
                      ))}
                    </ul>
                  )}
                </div>
                {canDraft ? (
                  <Can allOf={[PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite]}>
                    <Button size="sm" variant={canCount || canDecide ? "outline" : "default"} onClick={() => setDialog("handover")}>
                      <Warehouse aria-hidden /> Buat draft penyerahan
                    </Button>
                  </Can>
                ) : handoverRead && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/qc/handover" search={QueryQCHandoverSchema.parse({})}>Lihat daftar penyerahan</Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          {canIssue && (
            <Button type="button" size="sm" variant="outline" onClick={() => setDialog("issue")}>
              <PackageMinus className="mr-1.5 size-3.5" aria-hidden /> Keluarkan Barang
            </Button>
          )}
        </TabsContent>
        <TabsContent value="documents">
          <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-bold">Dokumen kiriman</CardTitle>
              {attachmentWritable && (
                <Can allOf={attachmentWriteKeys}>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDialog("attach")}>
                    <Paperclip className="mr-1.5 size-3.5" aria-hidden /> Tambah Lampiran
                  </Button>
                </Can>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {attachments.some((file) => file.document_type === "PACKING_LIST") && (
                <p className="text-sm text-muted-foreground">Gunakan packing list untuk mencocokkan rincian kemasan. Jumlah dokumen per item berasal dari surat jalan.</p>
              )}
              <AttachmentList attachments={attachments} ownerType="INCOMING" ownerSlug={incoming.slug} ownerVersion={incoming.version} incomingStatus={incoming.status} canDelete={attachmentWritable && has(PERMISSIONS.qc.incomingCreate) && categoryRead} deleteAllOf={attachmentWriteKeys} canDownload={categoryRead} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card className="rounded-md border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <IncomingLotHistory items={items} correctable={correctable} correctionPermissions={correctionPermissions} onCorrect={setCorrection} />
              <QCTimeline events={incoming.timeline ?? []} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {dialog === "sj" && sjFiles[0] && categoryRead && <AttachmentPreviewDialog open onOpenChange={close} attachment={sjFiles[0]} ownerType="INCOMING" ownerSlug={incoming.slug} />}
      {dialog === "handover" && has(PERMISSIONS.qc.handoverWrite) && handoverRead && <HandoverEditor open onOpenChange={close} sourceIncoming={incoming} />}
      <IncomingReceiveDialog open={dialog === "receive"} onOpenChange={close} incoming={incoming} receive={receive} reload={recovery.reload} canPreview={categoryRead} />
      <IncomingCountDialog open={dialog === "count"} onOpenChange={close} incoming={incoming} />
      {correction?.kind === "COUNT" && (
        <IncomingCountCorrectionDialog open onOpenChange={(open) => { if (!open) setCorrection(null); }} incoming={incoming} target={correction} />
      )}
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
      {correction !== null && correction.kind !== "COUNT" && (
        <QCReasonDialog
          open
          onOpenChange={(open) => {
            if (!open) setCorrection(null);
          }}
          icon={Undo2}
          title="Koreksi Transaksi Lot"
          description={`Membalik ${correction.label}. Transaksi turunan aktif harus diselesaikan dahulu.`}
          confirmLabel="Simpan Koreksi"
          destructive
          onSubmit={(reason) => correct.mutateAsync({
            expected_version: incoming.version,
            expected_po_version: correction.kind === "DECISION" ? undefined : incoming.po.version,
            correction_kind: correction.kind,
            source_event_slug: correction.sourceSlug,
            reason,
          })}
        />
      )}
    </div>
  );
}

const defaultListSearch = QueryQCIncomingSchema.parse({});
type PageProps = { slug: string; listSearch?: QueryQCIncomingDTO };

export function IncomingDetailPage(props: PageProps) {
  const session = useQCSession();
  return <ScopedIncomingDetail key={JSON.stringify([props.slug, session.revision])} {...props} />;
}

function ScopedIncomingDetail({ slug, listSearch = defaultListSearch }: PageProps) {
  const detail = useIncomingDetail(slug);
  const notify = useSetAtom(notificationAtom);
  const { has } = usePermissions();
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [planChanged, setPlanChanged] = useState(false);
  const [waitingForPlans, setWaitingForPlans] = useState(false);
  const [saved, setSaved] = useState<"refreshing" | "failed" | null>(null);
  // The receive attempt lives on this page, so it outlives the dialog (FS12-1).
  const receiveSlot = useIncomingReceiveSlot();
  const [receiveStale, setReceiveStale] = useState(false);
  const receive = useIncomingReceive(slug, receiveSlot, fresh => setReceiveStale(!fresh));
  const terminal = detail.isError && terminalIncomingError(detail.error);
  // A temporary retry failure cannot restore data hidden by an earlier access refusal.
  const [accessEnded, setAccessEnded] = useState(false);
  const hideDetail = terminal || (accessEnded && !detail.isSuccess);
  const command = useIncomingDecide(slug, fresh => setSaved(fresh ? null : "failed"), () => {
    notify({ title: "Keputusan tersimpan", message: "" });
    setSaved("refreshing");
  });

  // A received Incoming answers an uncertain receive: the attempt ends as a confirmed success, so no resend can commit it again.
  const landed = detail.data !== undefined && detail.data.status !== "AWAITING_RECEIPT" && detail.data.status !== "CANCELLED";
  const incomingNumber = detail.data?.incoming_number;
  const [receiveLanded, setReceiveLanded] = useState(false);
  useEffect(() => {
    if (!landed || receiveSlot.attempt?.phase !== "uncertain") return;
    receiveSlot.release(receiveSlot.attempt.key, true);
    // The discard resets the local outcome of the attempt, so the dialog never reads it as still uncertain.
    receive.discard();
    notify({ title: "QC Incoming", message: `Incoming ${incomingNumber} diterima.` });
    setReceiveLanded(true);
  }, [landed, incomingNumber, receiveSlot.attempt, receiveSlot.release, receive.discard, notify]);

  useEffect(() => {
    if (hideDetail) {
      setAccessEnded(true);
      setDecisionOpen(false);
      setPlanChanged(false);
      setSaved(null);
      setReceiveStale(false);
    } else if (detail.isSuccess) {
      setAccessEnded(false);
    }
  }, [hideDetail, detail.isSuccess, saved]);
  const reload = async () => {
    const result = await detail.refetch();
    if (result.isSuccess) {
      setSaved(null);
      setReceiveStale(false);
    }
    return result.isSuccess;
  };
  const planRefused = async () => {
    setPlanChanged(true);
    setWaitingForPlans(true);
    try { await reload(); } finally { setWaitingForPlans(false); }
  };
  const recovery = Boolean(command.attempt || planChanged || saved || receive.attempt || receiveStale);
  const error = <QCError message={detail.error instanceof ApiClientError && detail.error.status === 404
    ? "Incoming tidak ditemukan atau tidak dapat diakses." : "Gagal memuat Incoming."}
    onRetry={detail.error instanceof ApiClientError && detail.error.status === 404 ? undefined : () => void reload()} />;
  const recoveryProps = {
    command, planChanged, reloadReady: !waitingForPlans && !detail.isFetching && !detail.isError, reload,
    onPlanChanged: () => void planRefused(), onAccept: () => setPlanChanged(false),
  };
  const decisionKeys = detail.data ? [PERMISSIONS.qc.incomingDecide, poPermission(detail.data.po.category, "read")] : [];
  const allowDecision = !!detail.data && decisionKeys.every(has);
  const showDetail = !!detail.data && !hideDetail && (!detail.isError || recovery);
  let content;
  if (detail.data && showDetail) {
    content = <>
      {detail.isError && error}
      {saved === "failed" && <MutationOutcomeNotice title="Keputusan tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      {receiveStale && <MutationOutcomeNotice title="Terima fisik tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      <IncomingDetailView incoming={detail.data} listSearch={listSearch} recovery={recoveryProps} receive={receive} receiveLanded={receiveLanded} decisionOpen={decisionOpen}
        allowDecision={allowDecision} openDecision={() => setDecisionOpen(true)} resend={() => {
          setDecisionOpen(true);
          void command.resend().then(result => { if (result.sent) setDecisionOpen(false); }).catch(() => undefined);
        }} />
    </>;
  } else if (hideDetail && command.attempt?.replay) {
    content = <DecisionStatusNotice canResend={false} busy={detail.isFetching} reload={reload} />;
  } else {
    content = detail.isLoading ? <QCLoading /> : error;
  }
  return <>{content}
    {detail.data && <Can allOf={decisionKeys}><IncomingDecisionDialog {...recoveryProps} incoming={detail.data}
      onOpenChange={setDecisionOpen} open={decisionOpen && showDetail && allowDecision} /></Can>}
  </>;
}
