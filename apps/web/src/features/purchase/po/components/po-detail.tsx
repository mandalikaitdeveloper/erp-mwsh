import { useState } from "react";
import { useAtomValue } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { useNavigate } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { POPaymentTermsCard } from "./po-payment-terms-card";
import { PoDetailItems } from "./po-detail-items";
import { PoDetailCosts } from "./po-detail-costs";
import { PurchaseOrderReceiptHistory, type PurchaseOrderReceiptDTO, type PurchaseOrderReceiptItemDTO } from "./po-receipt-history";
import { PurchaseOrderTimeline } from "./po-timeline";
import { PoHistorySection } from "./po-history-section";
import { PoSupplierChangesSection } from "./po-supplier-changes-section";
import { PoSplitAbFamily } from "./po-split-ab-family";
import { SignedDocumentCard } from "../signed-document/components/signed-document-card";
import { ApprovalProgressSection } from "../signed-document/components/approval-progress-section";
import { lineItemName, lineSku } from "../po-item-display";
import { PurchaseOrderApprovalHistory } from "./po-approval-history";
import { PurchaseOrderCorrectionsTable } from "./po-corrections-table";
import { PoCorrectionOutcomes } from "./po-correction-outcomes";
import { correctedAnchors, getPreviousOutcomes } from "../po-corrections";
import { SubmitDialog } from "./actions/submit-dialog";
import { ApproveDialog } from "./actions/approve-dialog";
import { RequestCorrectionDialog } from "./actions/request-correction-dialog";
import { AmendDrawer } from "./actions/amend-drawer";
import { CancelDialog } from "./actions/cancel-dialog";
import { RecordPaymentDialog } from "./payment/record-payment-dialog";
import { CancelPaymentDialog } from "./payment/cancel-payment-dialog";
import { TermDocumentPanel } from "./term-documents/term-document-panel";
import { PoDraftRequirements } from "./po-draft-requirements";
import { PoDetailHeader, PoDetailSection, type PoDetailSectionLink } from "./po-detail-header";
import { PurchaseOrderCancelledSummary, printDocument } from "./po-cancelled-summary";
import { PurchaseOrderDetailActions } from "./po-detail-actions";
import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components";
import { PoRejectFollowups } from "./po-reject-followups";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { RevisionBanner } from "../revision/components/revision-banner";
import { RevisionSection } from "../revision/components/revision-section";
import { PoRevisionDialogs, type PoRevisionDialogKind } from "./po-revision-dialogs";
import { useRevision, useRevisions } from "../revision/use.revision";
import { WorkOrderReturnDialog } from "../work-order-return/components/work-order-return-dialog";
import { usePageTitle } from "@/components/providers/page-title";
import { useActionPurchaseOrder, usePurchaseSettings } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, purchaseOrderDraftRoute, purchaseOrderLifecycleRoute } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentResponseDTO, PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { PurchaseOrderCommand, PurchaseOrderCommandSlot, PurchaseOrderCommandTarget } from "../use.po-command";

type CommandProps = { slot?: PurchaseOrderCommandSlot; editor?: PurchaseOrderCommand["kind"] | null; onEditorChange?: (editor: PurchaseOrderCommand["kind"] | null, closing?: PurchaseOrderCommand["kind"]) => void; onRefreshResult?: (fresh: boolean) => void;
  /** Set by the page while a background read of the PO failed (not a refused read): the cancel dialog shows it with a retry (R3-F1, R4-F1). */
  readFailure?: boolean };

type EditorChange = NonNullable<CommandProps["onEditorChange"]>;

function PurchaseOrderActiveDetail({ po, slot, editor, onEditorChange, onRefreshResult, readFailure }: { po: ResponsePurchaseOrderDTO; onEditorChange: EditorChange } & Required<Pick<CommandProps, "slot">> & CommandProps) {
  const navigate = useNavigate();
  const [requestCorrectionOpen, setRequestCorrectionOpen] = useState(false);
  const activeEditor = editor ?? null;
  const setEditor = (kind: PurchaseOrderCommand["kind"]) => onEditorChange(kind);
  const closeEditor = (kind: PurchaseOrderCommand["kind"]) => onEditorChange(null, kind);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  // BR29: page state of this visit. A reload or a new visit does not show the banner.
  const [paymentSaved, setPaymentSaved] = useState(false);
  const [cancelPaymentTarget, setCancelPaymentTarget] = useState<PurchaseOrderPaymentResponseDTO | null>(null);
  const [documentTarget, setDocumentTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [reversalTarget, setReversalTarget] = useState<{
    receipt: PurchaseOrderReceiptDTO;
    item: PurchaseOrderReceiptItemDTO;
  } | null>(null);
  const { has, hasAll } = usePermissions();
  const settings = usePurchaseSettings(po.status === "DRAFT");
  const { refreshAfterConflict } = useActionPurchaseOrder();
  // PU3 (BR21, BR29): the waiting revision, its decision dialogs, the compare panel of one row, and the WO return dialog.
  const [revisionDialog, setRevisionDialog] = useState<PoRevisionDialogKind | null>(null);
  const [compareSlug, setCompareSlug] = useState<string | null>(null);
  const [returnWorkOrdersOpen, setReturnWorkOrdersOpen] = useState(false);
  const pendingRevision = po.pending_revision ?? null;
  // ui.md → PO detail: the section shows when `revision_no` >= 1 or a revision exists. A returned or withdrawn revision leaves
  // `revision_no` at 0 and no `pending_revision`, so an ordered PO reads the list; a draft or waiting PO cannot hold one (BB43).
  const revisionNumbered = (po.revision_no ?? 0) >= 1 || pendingRevision !== null;
  const revisions = useRevisions(po.slug, revisionNumbered || (po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL"));
  const hasRevisions = revisionNumbered || (revisions.data?.items.length ?? 0) > 0;
  const decisionRead = useRevision(po.slug, pendingRevision?.slug ?? null, pendingRevision?.viewer_can_decide === true);
  const compareRead = useRevision(po.slug, compareSlug, compareSlug !== null);
  const reloadRevision = () => { refreshAfterConflict(po.slug); void decisionRead.refetch(); };

  // The server-derived category is a UX hint only; the backend rechecks the
  // Supplier's current classification when each mutation arrives.
  const canEdit = hasAll(purchaseCapabilityPermissions(po.category, "draft"));
  const canDelete = has(poPermission(po.category, "delete"));
  // BR9: the backend checks the delete key and the write key of the category (draft-action.locks.shared.ts); a missing key hides the item.
  const canReturnWorkOrders = canDelete && has(poPermission(po.category, "write"));
  const canOrder = has(poPermission(po.category, "order"));
  const actAs = useAtomValue(isActAsAtom);
  // "Ubah PO" needs the amend key, no longer `order` (BR7).
  const canAmend = has(poPermission(po.category, "amend"));
  const canApprove = has(poPermission(po.category, "approve"));
  const canReverse = has(poPermission(po.category, "reverse"));
  const paymentActionsEnabled = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"].includes(po.status);
  const pendingApproval = po.status === "PENDING_APPROVAL";
  const corrected = correctedAnchors(po);
  
  // #110: the server decides (approve key, SoD, Position hierarchy); the key check keeps a stale
  // response from showing controls after the key was removed. UX only: the endpoints decide again.
  // The API refuses a decision under act-as (403 ACT_AS_BLOCKED, BB18), so the controls hide there.
  const showApprovalControls = pendingApproval && canApprove && po.viewer_can_decide === true && !actAs;

  const listRoute = (po.status === "DRAFT" || po.status === "PENDING_APPROVAL") ? purchaseOrderDraftRoute[po.category] : purchaseOrderLifecycleRoute[po.category];
  // Anchors only to sections that have content for this PO.
  const receiving = po.status !== "DRAFT" && !pendingApproval;
  const sections: PoDetailSectionLink[] = [
    { id: "po-lines", label: `Item PO (${po.items?.length ?? 0})` },
    { id: "po-charges", label: "Biaya dan Termin" },
    ...(receiving ? [{ id: "po-receiving", label: "Penerimaan" }] : []),
    { id: "po-signed-document", label: "Dokumen" },
    { id: "po-approval-progress", label: "Persetujuan" },
    ...((po.approvals ?? []).length > 0 ? [{ id: "po-approval", label: "Riwayat Persetujuan" }] : []),
    ...(hasRevisions ? [{ id: "po-revisions", label: "Revisi PO" }] : []),
    { id: "po-history", label: "Riwayat" },
  ];
  // The edit page holds all five sections, charges and terms included (BR7, N7): the detail has no financials sheet.
  const openEditor = () => void navigate({ to: "/purchase/po/$slug/edit", params: { slug: po.slug }, replace: true });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PoDetailHeader
        po={po}
        listRoute={listRoute}
        sections={sections}
        onEditNumber={canAmend && po.status === "ORDERED" && po.number_change_block === null && po.number_series != null && (slot.attempt === null || slot.attempt.target.kind === "amend") ? () => setEditor("amend") : undefined}
        actions={
          <PurchaseOrderDetailActions
            po={po}
            canEdit={canEdit}
            canDelete={canDelete}
            // The API refuses a submit under act-as (403 ACT_AS_BLOCKED): hide "Ajukan Persetujuan" of a DRAFT there (ui.md, BR12).
            canOrder={canOrder && !(actAs && po.status === "DRAFT")}
            canPublish={has(poPermission(po.category, "publish"))}
            approvalEnabled={settings.poApprovalEnabled}
            settingsReady={settings.isReady}
            settingsError={settings.isError}
            onRetrySettings={() => void settings.refetch()}
            canAmend={canAmend}
            canApprove={canApprove}
            showApprovalControls={showApprovalControls}
            onPrint={() => printDocument(po, setPrintError)}
            onOpenEditor={openEditor}
            onOrder={() => setEditor("submit")}
            onApprove={() => setEditor("approve")}
            onRequestCorrection={() => setRequestCorrectionOpen(true)}
            onAmend={() => setEditor("amend")}
            onCancel={() => setEditor("cancel")}
            onDeleted={() => void navigate({ to: listRoute })}
            attemptKind={slot.attempt?.target.kind ?? null}
            onApproveRevision={() => setRevisionDialog("approve")}
            onReturnRevision={() => setRevisionDialog("return")}
            canReturnWorkOrders={canReturnWorkOrders}
            onReturnWorkOrders={() => setReturnWorkOrdersOpen(true)}
          />
        }
      />

      {/* BR21, U6: the waiting revision sits under the header; "#revisi" of the approval inbox lands here. */}
      <PoDetailSection id="revisi" label="Revisi menunggu persetujuan">
        {pendingRevision !== null && (
          <RevisionBanner pending={pendingRevision} onViewCompare={() => setCompareSlug(pendingRevision.slug)} onWithdraw={() => setRevisionDialog("withdraw")} />
        )}
      </PoDetailSection>

      <PoDraftRequirements po={po} canEdit={canEdit}
        canSubmit={canOrder && !actAs && settings.isReady && settings.poApprovalEnabled && slot.attempt === null} />

      {printError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {printError}
        </p>
      )}

      {/* BR21, AC31: the supplier changes sit above the lines in every status while the PO has such a row. */}
      <PoSupplierChangesSection changes={po.supplier_changes} />

      <PoDetailSection id="po-lines" label="Item PO">
        <PurchaseOrderCorrectionsTable po={po} />
        {pendingApproval && <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />}

        <PoDetailItems key={po.slug} po={po} corrected={corrected} />
      </PoDetailSection>

      <PoDetailSection id="po-charges" label="Biaya dan Termin">
        <PoDetailCosts po={po} canEdit={canEdit} corrected={corrected.chargeIndexes}>
          <POPaymentTermsCard
            po={po}
            paymentActionsEnabled={paymentActionsEnabled}
            documentActionsEnabled={paymentActionsEnabled}
            paymentPermission={poPermission(po.category, "pay")}
            documentPermission={poPermission(po.category, "document")}
            onRecordPayment={() => setRecordPaymentOpen(true)}
            onCancelPayment={(payment) => { setPaymentSaved(false); setCancelPaymentTarget(payment); }}
            onAddDocument={setDocumentTarget}
            correctedIndexes={corrected.termIndexes}
            paymentSaved={paymentSaved}
            onCloseSavedBanner={() => setPaymentSaved(false)}
          />
        </PoDetailCosts>
      </PoDetailSection>

      {receiving && <PoDetailSection id="po-receiving" label="Penerimaan">
        <PurchaseOrderQCCoverage po={po} />
        <PoRejectFollowups po={po} onReload={() => refreshAfterConflict(po.slug)} />
        <PurchaseOrderReceiptHistory
          receipts={po.receipts ?? []}
          canReverse={canReverse}
          onReverse={setReversalTarget}
        />
      </PoDetailSection>}

      {/* BR4, AC12: the active signed PO document; the line "PO Split A/B" names the other POs of a split family (BR26). */}
      <PoDetailSection id="po-signed-document" label="Dokumen PO TTD CSCO">
        <SignedDocumentCard poSlug={po.slug} document={po.signed_document} />
        <PoSplitAbFamily split={po.split} currentSlug={po.slug} />
      </PoDetailSection>

      <PoDetailSection id="po-approval-progress" label="Progres Persetujuan">
        <ApprovalProgressSection slug={po.slug} />
      </PoDetailSection>

      <PoDetailSection id="po-approval" label="Persetujuan">
        <PurchaseOrderApprovalHistory po={po} />
      </PoDetailSection>

      <PoDetailSection id="po-revisions" label="Revisi PO">
      {hasRevisions && (
        <RevisionSection
          rows={revisions.data?.items}
          isLoading={revisions.isLoading}
          isError={revisions.isError}
          onRetry={() => void revisions.refetch()}
          onView={setCompareSlug}
        />
      )}
      </PoDetailSection>

      <PoDetailSection id="po-history" label="Riwayat">
      <Card className="gap-0 py-0 shadow-none">
        <CardHeader className="flex min-h-14 flex-row items-center justify-between border-b border-muted md:px-5 [.border-b]:pb-0">
          <CardTitle className="text-base md:text-lg"><h2>Riwayat</h2></CardTitle>
          <span className="text-xs text-muted-foreground">Versi data {po.version}</span>
        </CardHeader>
        <CardContent className="py-4 md:px-5">
          {po.status === "DRAFT" || po.status === "PENDING_APPROVAL"
            ? <PoHistorySection slug={po.slug} currency={po.currency} lineLabels={Object.fromEntries((po.items ?? []).map((line) => [line.slug, `${lineSku(line)} · ${lineItemName(line)}`]))} />
            : <PurchaseOrderTimeline timeline={(po.timeline ?? [])} legacySkipped={po.timeline_legacy_skipped} currency={po.currency} publishedWithoutApproval={po.published_without_approval ?? false} />}
        </CardContent>
      </Card>
      </PoDetailSection>

      {activeEditor === "submit" && <SubmitDialog open onOpenChange={(open) => { if (open) setEditor("submit"); else closeEditor("submit"); }} po={po} slot={slot} onRefreshResult={onRefreshResult} />}
      {activeEditor === "approve" && <ApproveDialog
        open
        onOpenChange={(open) => open ? setEditor("approve") : closeEditor("approve")}
        po={po}
        slot={slot} onRefreshResult={onRefreshResult}
      />}
      <RequestCorrectionDialog
        open={requestCorrectionOpen}
        onOpenChange={setRequestCorrectionOpen}
        po={po}
      />
      {activeEditor === "amend" && <AmendDrawer open onOpenChange={(open) => open ? setEditor("amend") : closeEditor("amend")} po={po} slot={slot} onRefreshResult={onRefreshResult} />}
      {activeEditor === "cancel" && <CancelDialog open onOpenChange={(open) => open ? setEditor("cancel") : closeEditor("cancel")} po={po} slot={slot} onRefreshResult={onRefreshResult} readFailure={readFailure} />}
      <PoRevisionDialogs
        po={po}
        dialog={revisionDialog}
        onDialogChange={setRevisionDialog}
        compareSlug={compareSlug}
        onCompareChange={setCompareSlug}
        decisionRead={decisionRead}
        compareRead={compareRead}
        onRefreshResult={onRefreshResult}
        onReload={reloadRevision}
      />
      {returnWorkOrdersOpen && <WorkOrderReturnDialog po={po} open onOpenChange={setReturnWorkOrdersOpen} />}
      <RecordPaymentDialog open={recordPaymentOpen} onOpenChange={setRecordPaymentOpen} po={po} onRefreshResult={onRefreshResult} onRecorded={() => setPaymentSaved(true)} />
      {cancelPaymentTarget && <CancelPaymentDialog open onOpenChange={(open) => { if (!open) setCancelPaymentTarget(null); }} po={po} payment={cancelPaymentTarget} onRefreshResult={onRefreshResult} />}
      {documentTarget && <TermDocumentPanel open onOpenChange={(open) => { if (!open) setDocumentTarget(null); }} poSlug={po.slug} term={documentTarget} index={(po.payment_terms ?? []).findIndex((row) => row.slug === documentTarget.slug)} />}
      {reversalTarget && (
        <ReversalDialog
          open
          onOpenChange={(open) => {
            if (!open) setReversalTarget(null);
          }}
          poSlug={po.slug}
          receipt={reversalTarget.receipt}
          item={reversalTarget.item}
          expectedVersion={po.version}
        />
      )}
    </div>
  );
}

export function PurchaseOrderDetail({ po, slot: suppliedSlot, editor, onEditorChange, onRefreshResult, readFailure }: { po: ResponsePurchaseOrderDTO } & CommandProps) {
  usePageTitle("Pesanan Pembelian (PO)");
  const localSlot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
  const slot = suppliedSlot ?? localSlot;
  // Without a page owner the editor lives here, above the swap to the summary, so an open cancel dialog survives it.
  const [localEditor, setLocalEditor] = useState<PurchaseOrderCommand["kind"] | null>(null);
  const activeEditor = onEditorChange ? editor ?? null : localEditor;
  const changeEditor: EditorChange = onEditorChange ?? ((next, closing) => setLocalEditor((current) => next !== null ? next : closing === undefined || current === closing ? null : current));
  // AC34: the cancel dialog keeps the active detail while it is open, also when the reloaded PO is CANCELLED.
  return po.status === "CANCELLED" && slot.attempt === null && activeEditor !== "cancel"
    ? <PurchaseOrderCancelledSummary po={po} />
    : <PurchaseOrderActiveDetail po={po} slot={slot} editor={activeEditor} onEditorChange={changeEditor} onRefreshResult={onRefreshResult} readFailure={readFailure} />;
}
