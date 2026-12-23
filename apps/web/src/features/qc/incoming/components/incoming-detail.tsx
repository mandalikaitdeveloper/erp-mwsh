import { useEffect, useRef } from "react";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError } from "@/lib/api";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryQCIncomingSchema, type QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCountPart } from "../use.incoming-count";
import type { IncomingWorkSearch } from "../incoming-work-search";
import { useIncomingDecisionRecovery } from "../use.incoming-decision-recovery";
import { useQCSession } from "../../use.qc-session";
import { QCError, QCLoading } from "@/features/qc/components/qc-ui";
import { useIncomingReceivePart } from "./incoming-receive-part";
import { CountStatusNotice } from "./count-lot-dialog";
import { IncomingDecisionDialogs, type IncomingDecisionPart } from "./incoming-decision-actions";
import { DecisionStatusNotice } from "./incoming-decision-status";
import { useIssueCreate } from "@/features/qc/issue/use.issue";
import { useIncomingBaUpload } from "../use.ba-upload";
import { useIncomingHoldAction } from "../use.incoming-hold-action";
import { BaUploadProvider } from "./ba-upload-provider";
import { FullInspectionMoveNotice, useFullInspectionMovePart } from "./full-inspection-move-card";
import { HoldActionProvider } from "./hold-action-provider";
import { IncomingBatchPart, useBatchEditable, useIncomingBatchPart } from "./incoming-batch-part";
import { IncomingDetailView } from "./incoming-detail-view";

const defaultListSearch = QueryQCIncomingSchema.parse({});
type PageProps = { slug: string; listSearch?: QueryQCIncomingDTO; work?: IncomingWorkSearch };

export function IncomingDetailPage(props: PageProps) {
  const session = useQCSession();
  return <ScopedIncomingDetail key={JSON.stringify([props.slug, session.revision])} {...props} />;
}

function ScopedIncomingDetail({ slug, listSearch = defaultListSearch, work: start = {} }: PageProps) {
  const work = useRef(start);
  const { has } = usePermissions();
  const receive = useIncomingReceivePart(slug);
  // The count attempt lives on this page for the same reason (L472).
  const count = useIncomingCountPart(slug);
  const detailShown = useRef(true);
  const upload = useIncomingBaUpload(slug, detailShown);
  const holdAction = useIncomingHoldAction(slug, detailShown);
  const issue = useIssueCreate();
  const batch = useIncomingBatchPart(slug);
  const move = useFullInspectionMovePart(slug);
  const { detail, command, decision: recovery, decisionOpen, decisionLot, showDecision, hideDetail, showDetail, saved, reload } = useIncomingDecisionRecovery(slug, {
    pending: Boolean(receive.pending || count.recovery.pending || upload.pending || holdAction.pending || issue.pending || batch.pending || move.pending),
    onReloaded: (incoming) => {
      count.recovery.clearSaved();
      move.move.clearSaved();
      upload.clearSaved();
      holdAction.clearSaved();
      receive.onReloaded(incoming);
    },
  });
  // A late answer reads it: its toast names no HOLD while the page hides the detail (FS12).
  detailShown.current = showDetail;
  useEffect(() => {
    if (!hideDetail) return;
    receive.clear();
    count.recovery.clearSaved();
    count.close();
    move.move.clearSaved();
    move.close();
  }, [hideDetail]);
  // A running send keeps its opening, so each one closes again after its answer (L472). The providers hide them until then.
  useEffect(() => {
    if (!hideDetail) return;
    upload.clearSaved();
    upload.close();
    holdAction.clearSaved();
    holdAction.close();
  }, [hideDetail, upload.busy, upload.saved, holdAction.command.isSaving, holdAction.saved]);
  const error = <QCError message={detail.error instanceof ApiClientError && detail.error.status === 404
    ? "Incoming tidak ditemukan atau tidak dapat diakses." : "Gagal memuat Incoming."}
    onRetry={detail.error instanceof ApiClientError && detail.error.status === 404 ? undefined : () => void reload()} />;
  const permissions = detail.data ? [PERMISSIONS.qc.incomingDecide, poPermission(detail.data.po.category, "read")] : [];
  const finalPermissions = detail.data ? [PERMISSIONS.qc.incomingRelease, poPermission(detail.data.po.category, "read")] : [];
  const decision: IncomingDecisionPart = {
    recovery, open: decisionOpen, lot: decisionLot, show: showDecision, permissions, allowed: !!detail.data && permissions.every(has),
    finalPermissions, finalAllowed: !!detail.data && finalPermissions.every(has),
  };
  const batchEditable = useBatchEditable(detail.data);
  // One unknown save at a time (ui.md → Uncertain save): another write with an unknown result keeps "Ubah Terima Fisik" closed.
  const otherUncertain = count.uncertain || upload.uncertain || holdAction.uncertain || issue.uncertain || move.move.uncertain;
  const editBatch = batchEditable && !otherUncertain ? () => batch.setDialogOpen(true) : undefined;
  let content;
  if (detail.data && showDetail) {
    content = <>
      {detail.isError && error}
      {saved === "failed" && <MutationOutcomeNotice title="Keputusan tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      {receive.stale && <MutationOutcomeNotice title="Terima fisik tersimpan. Data terbaru gagal dimuat."
        actionLabel="Muat Ulang" onAction={() => void reload()} disabled={detail.isFetching} />}
      <IncomingDetailView incoming={detail.data} listSearch={listSearch} decision={decision} count={count} receive={receive} move={move} reload={reload} issue={issue} batch={batch} work={work} />
    </>;
  } else if (hideDetail && (count.uncertain || upload.uncertain || upload.busy || holdAction.uncertain || holdAction.command.isSaving)) {
    // A send that still runs has no known result either. The status says nothing about the lot, and the page can only read its access again.
    content = <CountStatusNotice canResend={false} busy={detail.isFetching} reload={reload} />;
  } else if (hideDetail && command.attempt?.replay) {
    content = <DecisionStatusNotice canResend={false} busy={detail.isFetching} reload={reload} />;
  } else if (hideDetail && move.move.uncertain) {
    content = <FullInspectionMoveNotice part={move} onCheck={() => void reload()} />;
  } else {
    content = detail.isLoading ? <QCLoading /> : error;
  }
  return <BaUploadProvider upload={upload} visible={showDetail}><HoldActionProvider holdAction={holdAction} visible={showDetail}>
    <IncomingBatchPart batch={batch} incoming={showDetail ? detail.data : undefined} readAt={detail.dataUpdatedAt} onReload={reload} />{content}
    {detail.data && <IncomingDecisionDialogs decision={decision} incoming={detail.data} visible={showDetail} onEditBatch={editBatch} />}
  </HoldActionProvider></BaUploadProvider>;
}
