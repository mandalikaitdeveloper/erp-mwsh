import { useEffect, useRef, useState, type RefObject } from "react";
import { useSetAtom } from "jotai";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, PackageCheck, PackageMinus, Paperclip, FileText, PencilLine, Undo2, XCircle } from "lucide-react";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { ApiClientError } from "@/lib/api";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import type { PermissionKey } from "@/shared/permissions";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import { QueryQCIncomingSchema, type QueryQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { canCancelIncoming, useIncomingCancel, useIncomingCorrect, useIncomingReceive, useIncomingReceiveSlot } from "../use.incoming";
import { useAfterLastCount, useIncomingCountPart, type IncomingCountPart } from "../use.incoming-count";
import { isLotBatchOpen, lotSteps } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { IncomingWorkSearch } from "../incoming-work-search";
import { incomingStatusView } from "../incoming-status";
import { IncomingShipmentHint } from "./incoming-shipment-hint";
import { useIncomingDecisionRecovery } from "../use.incoming-decision-recovery";
import { useQCSession } from "../../use.qc-session";
import { AttachmentList, AttachmentUploadDialog } from "@/features/qc/attachment/components";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import { QCError, QCLoading, QCField, QCStatusBadge, QCTimeline } from "@/features/qc/components/qc-ui";
import { formatAuditTime, formatBusinessDate, formatSjDate, formatSjNumber } from "@/features/qc/qc-format";
import { IncomingLotHistory, IncomingLots } from "./incoming-lots";
import type { LotActions } from "./incoming-lot-work";
import type { IncomingCorrectionTarget, IncomingReasonCorrectionTarget } from "./incoming-history-row";
import { IncomingReceiveDialog } from "./incoming-receive-dialog";
import { IncomingCountDialogs, IncomingCountNotice } from "./incoming-count-actions";
import { CountStatusNotice } from "./count-lot-dialog";
import { isCountableLot, openCountHold } from "../incoming-count-forms";
import { decidableLots, finalLots, isHeldLot } from "../incoming-decision-forms";
import { IncomingDecisionDialogs, IncomingDecisionNotice, type IncomingDecisionPart } from "./incoming-decision-actions";
import { DecisionStatusNotice } from "./incoming-decision-status";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { IssueCreateNotice, IssueDialog } from "@/features/qc/issue/components/issue-dialog";
import { useIssueCreate, type IssueCreate } from "@/features/qc/issue/use.issue";
import { useIncomingBaUpload } from "../use.ba-upload";
import { BaUploadNotice, BaUploadProvider, useBaUpload } from "./ba-upload-provider";
import { useIncomingSupplierBatch, type SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { IncomingBatchDialog, IncomingBatchNotice } from "./incoming-batch-dialog";

type Dialog = "receive" | "batch" | "cancel" | "attach" | "issue" | "sj" | null;

type IncomingDetailViewProps = {
  incoming: ResponseQCIncomingDTO; listSearch: QueryQCIncomingDTO; decision: IncomingDecisionPart; count: IncomingCountPart;
  receive: ReturnType<typeof useIncomingReceive>;
  // True once Periksa Data found the uncertain receive landed: its dialog closes as a success (FS12-1).
  receiveLanded: boolean;
  reload: () => Promise<boolean>;
  issue: IssueCreate;
  /** "Ubah Terima Fisik": the page owns its attempt (N12). */
  batch: SupplierBatchRecovery;
  /** The step to open at once. The page keeps it, so a hidden detail does not open it again. */
  work: RefObject<IncomingWorkSearch>;
};

function IncomingDetailView({ incoming, listSearch, decision, count, receive, receiveLanded, reload, issue, batch, work }: IncomingDetailViewProps) {
  usePageTitle(incoming.incoming_number);
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [correction, setCorrection] = useState<IncomingReasonCorrectionTarget | null>(null);
  const cancel = useIncomingCancel(incoming.slug);
  const correct = useIncomingCorrect(incoming.slug);
  const status = incomingStatusView(incoming);
  const items = incoming.items ?? [];
  const lots = items.flatMap((item) => item.lots);
  const uncounted = lots.filter(isCountableLot).length;
  const ready = decidableLots(incoming).length;
  // BR34: a held lot waits for a decision, not for a check.
  const countHolds = new Set(lots.filter(openCountHold).map((lot) => lot.slug));
  const qualityHolds = decidableLots(incoming).filter(isHeldLot).map(({ lot }) => lot.slug);
  const toCount = uncounted - countHolds.size;
  const toCheck = ready - qualityHolds.length;
  const heldLots = new Set([...countHolds, ...qualityHolds]).size;
  const released = finalLots(incoming).length;
  const [tab, setTab] = useState("inspection");
  // QC keys never grant Purchase category access: actions that touch the PO also need the category key (contract §5).
  const category = incoming.po.category;
  const categoryRead = has(poPermission(category, "read"));
  const categoryReceive = has(poPermission(category, "receive"));
  const received = incoming.status !== "AWAITING_RECEIPT" && incoming.status !== "CANCELLED";
  const receiveAllowed = has(PERMISSIONS.qc.incomingReceive) && categoryRead && categoryReceive;
  const canReceive = incoming.status === "AWAITING_RECEIPT" && receiveAllowed;
  // BR41, BR44: the batch changes while a lot is open; the keys are those of Terima Fisik (BR46).
  const canEditBatch = received && receiveAllowed && lots.some(isLotBatchOpen);
  const canCancel = canCancelIncoming(incoming) && has(PERMISSIONS.qc.incomingCancel);
  // The count and its correction show the PO, so the server also asks for the category read key (ui.md → Permission matrix).
  const countKeys = [PERMISSIONS.qc.incomingCount, poPermission(category, "read"), poPermission(category, "receive")];
  const countAllowed = countKeys.every(has);
  // One unknown save at a time: the other writes of this Incoming wait for its result (ui.md → Uncertain save).
  const decisionUncertain = decision.recovery.command.attempt?.replay ?? false;
  const upload = useBaUpload();
  // An open command keeps its own button, because that button opens its attempt again.
  const locked = count.uncertain || decisionUncertain || upload.uncertain || issue.uncertain || batch.uncertain;
  const otherThan = (own: boolean) => locked && !own;
  const canCount = received && uncounted > 0 && countAllowed;
  const decisionAttempt = decision.recovery.command.attempt?.payload;
  const attempted = decisionAttempt?.kind;
  const canDecide = decision.allowed && ((received && ready > 0) || attempted === "CHECK");
  const canFinish = decision.finalAllowed && ((received && released > 0) || attempted === "FINAL");
  // Every attachment write also needs the category read key (ui.md → Permission matrix). <Can> checks both keys (FS01).
  const attachmentWriteKeys = [PERMISSIONS.qc.incomingCreate, poPermission(category, "read")];
  const attachmentWritable = incoming.status !== "CANCELLED";
  // Goods Issue starts after the count (spec A3); the API rechecks the rule per lot.
  const canIssue = received && lots.some((lot) => lot.counted_at !== null) && has(PERMISSIONS.qc.issueWrite);
  const correctable = (kind: QCIncomingCorrectionKindDTO): boolean => {
    if (kind === "COUNT") return received && !otherThan(count.uncertain) && countAllowed;
    return received && !locked && has(PERMISSIONS.qc.incomingCorrect) && (kind === "DECISION" || has(poPermission(category, "reverse")));
  };
  const correctionPermissions = (kind: QCIncomingCorrectionKindDTO): PermissionKey[] =>
    kind === "COUNT"
      ? countKeys
      : kind === "DECISION"
        ? [PERMISSIONS.qc.incomingCorrect]
        : [PERMISSIONS.qc.incomingCorrect, poPermission(category, "reverse")];

  const attachments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const sjFiles = attachments.filter((attachment) => attachment.document_type === "SURAT_JALAN");
  let inspectionTitle = status.label;
  if (canCount && toCount > 0 && canDecide && toCheck > 0) inspectionTitle = "Cek kuantitas dan kualitas tiap lot";
  else if (canCount && toCount > 0) inspectionTitle = "Cek kuantitas tiap lot";
  else if (canDecide && toCheck > 0) inspectionTitle = "Cek kualitas tiap lot";
  else if (canFinish) inspectionTitle = "Simpan keputusan akhir dan kirim barang";
  else if (canReceive) inspectionTitle = "Terima barang sesuai surat jalan";
  else if (received && toCount > 0) inspectionTitle = toCheck > 0 ? "Menunggu cek kuantitas dan kualitas" : "Menunggu cek kuantitas";
  else if (received && toCheck > 0) inspectionTitle = "Menunggu cek kualitas";
  else if (received && released > 0) inspectionTitle = "Menunggu keputusan rilis Kepala QC";
  else if (received && heldLots > 0) inspectionTitle = "Lot di-hold, menunggu keputusan rilis";

  useAfterLastCount(count, incoming, (lotSlug) => {
    const isReady = finalLots(incoming).some(({ lot }) => lot.slug === lotSlug);
    if (canFinish && isReady && dialog === null && correction === null) decision.show("FINAL", lotSlug);
  });

  // BR28: each lot has its own buttons, so the two checks do not wait for each other.
  const decisionDisabled = otherThan(decisionUncertain);
  const lotActions: LotActions = {
    count: canCount ? { start: (lotSlug) => count.open({ kind: "COUNT", lotSlug }), disabled: otherThan(count.uncertain) } : undefined,
    quality: canDecide ? { start: (lotSlug) => decision.show("QUALITY", lotSlug), disabled: decisionDisabled,
      keptLot: decisionAttempt?.kind === "CHECK" ? decisionAttempt.decision_items[0].lot_slug : undefined } : undefined,
    final: canFinish ? { start: (lotSlug) => decision.show("FINAL", lotSlug), disabled: decisionDisabled,
      keptLot: decisionAttempt?.kind === "FINAL" ? decisionAttempt.body.lot_slug : undefined } : undefined,
  };

  // "Putuskan" of Penyerahan opens its step one time, when the user can still do it.
  useEffect(() => {
    const { lot: lotSlug, step } = work.current;
    work.current = {};
    const lot = lots.find(({ slug }) => slug === lotSlug);
    if (!lot || !step) return;
    const steps = lotSteps(lot);
    if (step === "final" ? steps.final === "READY" : steps[step] !== "DONE") lotActions[step]?.start(lot.slug);
  }, []);

  const openCorrection = (target: IncomingCorrectionTarget) => {
    if (target.kind === "COUNT") count.open({ kind: "CORRECTION", sourceSlug: target.sourceSlug, lotSlug: target.lotSlug });
    else setCorrection(target);
  };
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      {dialog !== "receive" && receive.attempt?.phase === "uncertain" && (
        <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Buka Terima Fisik untuk memastikan status."
          actionLabel={receive.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} />
      )}
      <IncomingCountNotice count={count} allowed={countAllowed} reload={reload} />
      {(canDecide || canFinish) && <IncomingDecisionNotice decision={decision} />}
      <BaUploadNotice />
      <IncomingBatchNotice batch={batch} allowed={receiveAllowed} onReload={reload} open={dialog === "batch"} onOpen={() => setDialog("batch")} onClose={() => setDialog(null)} />
      {issue.uncertain && dialog !== "issue" && <IssueCreateNotice create={issue} onOpen={() => setDialog("issue")} />}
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
              {formatSjNumber(incoming.sj_number)} · {formatSjDate(incoming.sj_date)}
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
          {incoming.shipment && <IncomingShipmentHint shipment={incoming.shipment} canOpenTracking={has(PERMISSIONS.purchase.trackingRead)} />}
          {canCancel && (
            <div>
              <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => setDialog("cancel")}>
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
                {toCount > 0 && `${toCount} lot menunggu cek kuantitas. `}
                {toCheck > 0 && `${toCheck} lot menunggu cek kualitas. `}
                {heldLots > 0 && `${heldLots} lot di-hold. `}
                {released > 0 && `${released} lot menunggu keputusan rilis. `}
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
              {canEditBatch && <Button type="button" size="sm" variant="outline" disabled={otherThan(batch.uncertain)} onClick={() => setDialog("batch")}>
                <PencilLine className="mr-1.5 size-3.5" aria-hidden /> Ubah Terima Fisik
              </Button>}
            </div>
          </section>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Item dan lot</CardTitle>
              {sjFiles.length > 0 && categoryRead && <Button size="sm" variant="ghost" onClick={() => sjFiles.length === 1 ? setDialog("sj") : setTab("documents")}>
                <FileText aria-hidden /> Lihat SJ
              </Button>}
            </CardHeader>
            <CardContent><IncomingLots incoming={incoming} locked={locked} actions={lotActions} /></CardContent>
          </Card>
          {canIssue && (
            <Button type="button" size="sm" variant="outline" disabled={otherThan(issue.uncertain)} onClick={() => setDialog("issue")}>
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
                  <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => setDialog("attach")}>
                    <Paperclip className="mr-1.5 size-3.5" aria-hidden /> Tambah Lampiran
                  </Button>
                </Can>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {attachments.some((file) => file.document_type === "PACKING_LIST") && (
                <p className="text-sm text-muted-foreground">Gunakan packing list untuk mencocokkan rincian kemasan. Jumlah dokumen per item berasal dari surat jalan.</p>
              )}
              <AttachmentList attachments={attachments} ownerType="INCOMING" ownerSlug={incoming.slug} ownerVersion={incoming.version} incomingStatus={incoming.status} canDelete={attachmentWritable && !locked && has(PERMISSIONS.qc.incomingCreate) && categoryRead} deleteAllOf={attachmentWriteKeys} canDownload={categoryRead} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card className="rounded-md border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <IncomingLotHistory incoming={incoming} correctable={correctable} correctionPermissions={correctionPermissions} onCorrect={openCorrection} />
              <QCTimeline events={incoming.timeline ?? []} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {dialog === "sj" && sjFiles[0] && categoryRead && <AttachmentPreviewDialog open onOpenChange={close} attachment={sjFiles[0]} ownerType="INCOMING" ownerSlug={incoming.slug} />}
      <IncomingReceiveDialog open={dialog === "receive" && !receiveLanded} onOpenChange={close} incoming={incoming} receive={receive} reload={reload} canPreview={categoryRead} />
      {dialog === "batch" && <IncomingBatchDialog incoming={incoming} recovery={batch} onReload={reload} canPreview={categoryRead} onClose={() => setDialog(null)} />}
      <IncomingCountDialogs incoming={incoming} count={count} reload={reload} />
      <IssueDialog open={dialog === "issue"} onOpenChange={close} incomingSlug={incoming.slug} create={issue} />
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
      {correction !== null && (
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
type PageProps = { slug: string; listSearch?: QueryQCIncomingDTO; work?: IncomingWorkSearch };

export function IncomingDetailPage(props: PageProps) {
  const session = useQCSession();
  return <ScopedIncomingDetail key={JSON.stringify([props.slug, session.revision])} {...props} />;
}

function ScopedIncomingDetail({ slug, listSearch = defaultListSearch, work: start = {} }: PageProps) {
  const work = useRef(start);
  const notify = useSetAtom(notificationAtom);
  const { has } = usePermissions();
  // The receive attempt lives on this page, so it outlives the dialog (FS12-1).
  const receiveSlot = useIncomingReceiveSlot();
  const [receiveStale, setReceiveStale] = useState(false);
  const [receiveLanded, setReceiveLanded] = useState(false);
  const receive = useIncomingReceive(slug, receiveSlot, fresh => setReceiveStale(!fresh));
  // The count attempt lives on this page for the same reason (L472).
  const count = useIncomingCountPart(slug);
  const upload = useIncomingBaUpload(slug);
  const issue = useIssueCreate();
  const batch = useIncomingSupplierBatch(slug);
  const { detail, command, decision: recovery, decisionOpen, decisionLot, showDecision, hideDetail, showDetail, saved, reload } = useIncomingDecisionRecovery(slug, {
    pending: Boolean(receive.attempt || receiveStale || count.recovery.pending || upload.pending || issue.pending || batch.pending),
    // The Periksa Data reload learns whether an uncertain receive landed. A received Incoming ends the attempt as a
    // confirmed success, so no resend can commit it again (FS12-1).
    onReloaded: (incoming) => {
      setReceiveStale(false);
      count.recovery.clearSaved();
      upload.clearSaved();
      batch.clearSaved();
      const attempt = receiveSlot.get();
      if (attempt?.phase === "uncertain" && incoming.status !== "AWAITING_RECEIPT" && incoming.status !== "CANCELLED") {
        receiveSlot.release(attempt.key, true);
        // The discard resets the local outcome of the attempt, so the dialog never reads it as still uncertain.
        receive.discard();
        notify({ title: "QC Incoming", message: `Incoming ${incoming.incoming_number} diterima.` });
        setReceiveLanded(true);
      }
    },
  });
  useEffect(() => {
    if (!hideDetail) return;
    setReceiveStale(false);
    count.recovery.clearSaved();
    count.close();
    upload.clearSaved();
    upload.close();
    batch.clearSaved();
  }, [hideDetail]);
  const error = <QCError message={detail.error instanceof ApiClientError && detail.error.status === 404
    ? "Incoming tidak ditemukan atau tidak dapat diakses." : "Gagal memuat Incoming."}
    onRetry={detail.error instanceof ApiClientError && detail.error.status === 404 ? undefined : () => void reload()} />;
  const permissions = detail.data ? [PERMISSIONS.qc.incomingDecide, poPermission(detail.data.po.category, "read")] : [];
  const finalPermissions = detail.data ? [PERMISSIONS.qc.incomingRelease, poPermission(detail.data.po.category, "read")] : [];
  const decision: IncomingDecisionPart = {
    recovery, open: decisionOpen, lot: decisionLot, show: showDecision, permissions, allowed: !!detail.data && permissions.every(has),
    finalPermissions, finalAllowed: !!detail.data && finalPermissions.every(has),
  };
  let content;
  if (detail.data && showDetail) {
    content = <>
      {detail.isError && error}
      {saved === "failed" && <MutationOutcomeNotice title="Keputusan tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      {receiveStale && <MutationOutcomeNotice title="Terima fisik tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      <IncomingDetailView incoming={detail.data} listSearch={listSearch} decision={decision} count={count} receive={receive} receiveLanded={receiveLanded} reload={reload} issue={issue} batch={batch} work={work} />
    </>;
  } else if (hideDetail && count.uncertain) {
    content = <CountStatusNotice canResend={false} busy={detail.isFetching} reload={reload} />;
  } else if (hideDetail && batch.uncertain) {
    content = <IncomingBatchNotice batch={batch} allowed={false} onReload={reload} />;
  } else if (hideDetail && command.attempt?.replay) {
    content = <DecisionStatusNotice canResend={false} busy={detail.isFetching} reload={reload} />;
  } else {
    content = detail.isLoading ? <QCLoading /> : error;
  }
  return <BaUploadProvider upload={upload}>{content}
    {detail.data && <IncomingDecisionDialogs decision={decision} incoming={detail.data} visible={showDetail} />}
  </BaUploadProvider>;
}
