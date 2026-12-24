import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { POPaymentTermsCard } from "./po-payment-terms-card";
import { PurchaseOrderLinesTable } from "./po-lines-table";
import { PoChargeBreakdownCard } from "./po-charge-breakdown-card";
import { PurchaseOrderReceiptHistory, type PurchaseOrderReceiptDTO, type PurchaseOrderReceiptItemDTO } from "./po-receipt-history";
import { PurchaseOrderDetailSummary } from "./po-detail-summary";
import { PurchaseOrderTimeline } from "./po-timeline";
import { PurchaseOrderApprovalHistory } from "./po-approval-history";
import { PurchaseOrderCorrectionsTable } from "./po-corrections-table";
import { PoCorrectionOutcomes } from "./po-correction-outcomes";
import { correctedAnchors, getPreviousOutcomes } from "../po-corrections";
import { SubmitDialog } from "./actions/submit-dialog";
import { PoFinancialsSheet } from "./actions/financials-sheet";
import { needsFinancialsForm } from "./form/po-financials";
import { ApproveDialog } from "./actions/approve-dialog";
import { RequestCorrectionDialog } from "./actions/request-correction-dialog";
import { AmendDrawer } from "./actions/amend-drawer";
import { CancelDialog } from "./actions/cancel-dialog";
import { RecordPaymentDialog } from "./payment/record-payment-dialog";
import { CancelPaymentDialog } from "./payment/cancel-payment-dialog";
import { TermDocumentUploadDialog } from "./term-documents/term-document-upload-dialog";
import type { PurchaseOrderEditorSection } from "./form/po-editor-section";
import { PoDraftRequirements } from "./po-draft-requirements";
import { PoDetailHeader, PoDetailSection, type PoDetailSectionLink } from "./po-detail-header";
import { PurchaseOrderDetailActions } from "./po-detail-actions";
import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components";
import { PoRejectFollowups } from "./po-reject-followups";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { printPurchaseOrder } from "./po-print";
import { printFailureMessage } from "@/lib/utils/print-host";
import { usePageTitle } from "@/components/providers/page-title";
import { PoTrackingLink } from "./po-tracking-link";
import { formatPoNumberLabel } from "../po-number-label";
import { useActionPurchaseOrder, useFormPurchaseOrder, usePurchaseSettings } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, purchaseOrderDraftRoute, purchaseOrderLifecycleRoute } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentResponseDTO, PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { PurchaseOrderCommand, PurchaseOrderCommandSlot, PurchaseOrderCommandTarget } from "../use.po-command";

type CommandProps = { slot?: PurchaseOrderCommandSlot; editor?: PurchaseOrderCommand["kind"] | null; onEditorChange?: (editor: PurchaseOrderCommand["kind"] | null, closing?: PurchaseOrderCommand["kind"]) => void; onRefreshResult?: (fresh: boolean) => void;
  /** Set by the page while a background read of the PO failed (not a refused read): the cancel dialog shows it with a retry (R3-F1). */
  readFailure?: { onRetry: () => void; retrying: boolean } };

/** Starts the PO print in the click task; a print that cannot start shows its message inline (AC47). */
function printDocument(po: ResponsePurchaseOrderDTO, setPrintError: (message: string | null) => void): void {
  setPrintError(null);
  printPurchaseOrder(po).catch((error: unknown) => setPrintError(printFailureMessage(error)));
}

function PurchaseOrderCancelledSummary({ po }: { po: ResponsePurchaseOrderDTO }) {
  const [printError, setPrintError] = useState<string | null>(null);
  const fields = [
    ["PO Number", formatPoNumberLabel(po)],
    ["PO Date", new Date(po.po_date).toLocaleDateString("id-ID")],
    ["Supplier", po.supplier.name],
    ["Category", po.category],
    ["Status", po.status],
    ["Cancelled At", po.cancelled_at ? new Date(po.cancelled_at).toLocaleDateString("id-ID") : "-"],
  ] as const;

  return (
    <div className="flex flex-col gap-5">
      <PoDetailHeader
        po={po}
        listRoute={purchaseOrderLifecycleRoute[po.category]}
        actions={
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <PoTrackingLink po={po} />
            <Button size="sm" variant="outline" onClick={() => printDocument(po, setPrintError)}>
              <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Cetak PDF
            </Button>
          </div>
        }
      />
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label}>
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
              <p className="text-sm font-bold text-foreground">{value}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      {printError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {printError}
        </p>
      )}
    </div>
  );
}

// The wizard has no step for charges and terms: those sections open the financials sheet (BR3, BR5).
const WIZARD_STEP_OF_SECTION: Record<"general" | "items", "supplier" | "material"> = {
  general: "supplier", items: "material",
};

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
  const { remove } = useFormPurchaseOrder();
  const settings = usePurchaseSettings(po.status === "DRAFT");
  const { refreshAfterConflict } = useActionPurchaseOrder();

  // The server-derived category is a UX hint only; the backend rechecks the
  // Supplier's current classification when each mutation arrives.
  const canEdit = hasAll(purchaseCapabilityPermissions(po.category, "draft"));
  const canDelete = has(poPermission(po.category, "delete"));
  const canOrder = has(poPermission(po.category, "order"));
  // "Ubah PO" needs the amend key, no longer `order` (BR7).
  const canAmend = has(poPermission(po.category, "amend"));
  const canApprove = has(poPermission(po.category, "approve"));
  const canReverse = has(poPermission(po.category, "reverse"));
  const paymentActionsEnabled = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"].includes(po.status);
  const pendingApproval = po.status === "PENDING_APPROVAL";
  const corrected = correctedAnchors(po);
  
  // #110: the server decides (approve key, SoD, Position hierarchy); the key check keeps a stale
  // response from showing controls after the key was removed. UX only: the endpoints decide again.
  const showApprovalControls = pendingApproval && canApprove && po.viewer_can_decide === true;

  const listRoute = (po.status === "DRAFT" || po.status === "PENDING_APPROVAL") ? purchaseOrderDraftRoute[po.category] : purchaseOrderLifecycleRoute[po.category];
  const deleteDraft = () => {
    remove.mutate(
      { slug: po.slug, expected_version: po.version },
      { onSuccess: () => void navigate({ to: listRoute }) },
    );
  };
  // The wizard replaces the editor drawer: each old section opens the step that now owns it.
  // Anchors only to sections that have content for this PO.
  const sections: PoDetailSectionLink[] = [
    { id: "po-lines", label: "Baris PO" },
    ...(po.status === "DRAFT" || po.status === "PENDING_APPROVAL" ? [] : [{ id: "po-receiving", label: "Penerimaan" }]),
    { id: "po-charges", label: "Biaya dan Termin" },
    ...((po.approvals ?? []).length > 0 ? [{ id: "po-approval", label: "Persetujuan" }] : []),
    { id: "po-history", label: "Riwayat" },
  ];
  const [financialsMode, setFinancialsMode] = useState<"submit" | "edit" | null>(null);
  // The draft that the financials save returned. The recap submits with its version, not with the version of a later refetch (review F4).
  const [recapPo, setRecapPo] = useState<ResponsePurchaseOrderDTO | null>(null);
  const openEditorWithSection = (section: PurchaseOrderEditorSection = "general") => {
    if (section === "charges" || section === "terms") {
      setFinancialsMode("edit");
      return;
    }
    void navigate({ to: "/purchase/po/$slug/edit", params: { slug: po.slug }, search: { step: WIZARD_STEP_OF_SECTION[section] } });
  };

  return (
    <div className="flex flex-col gap-5">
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
            canOrder={canOrder}
            canPublish={has(poPermission(po.category, "publish"))}
            approvalEnabled={settings.poApprovalEnabled}
            settingsReady={settings.isReady}
            settingsError={settings.isError}
            onRetrySettings={() => void settings.refetch()}
            canAmend={canAmend}
            canApprove={canApprove}
            showApprovalControls={showApprovalControls}
            onPrint={() => printDocument(po, setPrintError)}
            onOpenEditor={openEditorWithSection}
            // A buyer without the draft write keys cannot save financials (the server refuses the PATCH), so the recap opens at once.
            onOrder={() => (canEdit && needsFinancialsForm(po) ? setFinancialsMode("submit") : setEditor("submit"))}
            onApprove={() => setEditor("approve")}
            onRequestCorrection={() => setRequestCorrectionOpen(true)}
            onAmend={() => setEditor("amend")}
            onCancel={() => setEditor("cancel")}
            onDeleteDraft={deleteDraft}
            isDeletePending={remove.isPending}
            attemptKind={slot.attempt?.target.kind ?? null}
          />
        }
      />

      {pendingApproval && (
        <Alert variant="default" className="border-warning/50 bg-warning/10 text-warning">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-sm font-medium">
            PO sedang menunggu approval. Tidak dapat diubah.
          </AlertDescription>
        </Alert>
      )}

      <PoDraftRequirements po={po} canEdit={canEdit} onOpenFinancials={() => setFinancialsMode("edit")} />

      <PurchaseOrderDetailSummary po={po} />
      {remove.error && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {remove.error.message}
        </p>
      )}
      {printError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {printError}
        </p>
      )}

      <PoDetailSection id="po-lines" label="Baris PO">
      <PurchaseOrderCorrectionsTable po={po} />
      {pendingApproval && <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />}

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Baris PO</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderLinesTable
            items={po.items ?? []}
            currency={po.currency}
            totals={{
              ordered_qty: po.ordered_qty,
              net_received_qty: po.net_received_qty,
              missing_qty: po.missing_qty,
              cancelled_qty: po.cancelled_qty,
              open_qty: po.open_qty,
              total_amount: po.total_amount,
              total_amount_idr: po.total_amount_idr,
              subtotal_amount: po.subtotal_amount,
              subtotal_amount_idr: po.subtotal_amount_idr,
              supplier_payable_amount: po.supplier_payable_amount,
              supplier_payable_amount_idr: po.supplier_payable_amount_idr,
            }}
            charges={po.charges ?? []}
            corrected={corrected}
            itemExtras={po.item_extras}
          />
        </CardContent>
      </Card>

      </PoDetailSection>

      <PoDetailSection id="po-receiving" label="Penerimaan">
      <PurchaseOrderQCCoverage po={po} />
      <PoRejectFollowups po={po} onReload={() => refreshAfterConflict(po.slug)} />
      <PurchaseOrderReceiptHistory
        receipts={po.receipts ?? []}
        canReverse={canReverse}
        onReverse={setReversalTarget}
      />
      </PoDetailSection>

      <PoDetailSection id="po-charges" label="Biaya dan Termin">
      <PoChargeBreakdownCard po={po} />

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

      </PoDetailSection>

      <PoDetailSection id="po-approval" label="Persetujuan">
      <PurchaseOrderApprovalHistory po={po} />
      </PoDetailSection>

      <PoDetailSection id="po-history" label="Riwayat">
      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTimeline timeline={(po.timeline ?? [])} legacySkipped={po.timeline_legacy_skipped} currency={po.currency} publishedWithoutApproval={po.published_without_approval ?? false} />
        </CardContent>
      </Card>
      </PoDetailSection>

      {po.status === "DRAFT" && canEdit && (
        <PoFinancialsSheet
          open={financialsMode !== null}
          onOpenChange={(open) => { if (!open) setFinancialsMode(null); }}
          po={po}
          mode={financialsMode ?? "edit"}
          onSaved={(saved) => { if (financialsMode === "submit") { setRecapPo(saved); setEditor("submit"); } }}
        />
      )}
      {activeEditor === "submit" && <SubmitDialog open onOpenChange={(open) => { if (open) setEditor("submit"); else { setRecapPo(null); closeEditor("submit"); } }} po={recapPo !== null && recapPo.version >= po.version ? recapPo : po} slot={slot} onRefreshResult={onRefreshResult} />}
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
      <RecordPaymentDialog open={recordPaymentOpen} onOpenChange={setRecordPaymentOpen} po={po} onRefreshResult={onRefreshResult} onRecorded={() => setPaymentSaved(true)} />
      {cancelPaymentTarget && <CancelPaymentDialog open onOpenChange={(open) => { if (!open) setCancelPaymentTarget(null); }} po={po} payment={cancelPaymentTarget} onRefreshResult={onRefreshResult} />}
      {documentTarget && <TermDocumentUploadDialog open onOpenChange={(open) => { if (!open) setDocumentTarget(null); }} poSlug={po.slug} term={documentTarget} index={(po.payment_terms ?? []).findIndex((row) => row.slug === documentTarget.slug)} />}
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
