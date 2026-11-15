import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, AlertCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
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
import { ApproveDialog } from "./actions/approve-dialog";
import { RequestCorrectionDialog } from "./actions/request-correction-dialog";
import { AmendDrawer } from "./actions/amend-drawer";
import { CancelDialog } from "./actions/cancel-dialog";
import { PoTermDialogs } from "./po-term-dialogs";
import { PurchaseOrderEditorDrawer, type PurchaseOrderEditorSection } from "./form/po-editor-drawer";
import { PurchaseOrderDetailActions } from "./po-detail-actions";
import { IncomingCreateDialog, PurchaseOrderQCCoverage } from "@/features/qc/incoming/components";
import { arrivalRoom } from "@/features/qc/incoming/incoming-forms";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { GeneralReceiveDialog } from "../receipt/components/general-receive-dialog";
import { GeneralReversalDialog } from "../receipt/components/general-reversal-dialog";
import { canReceiveGeneral, roleLines } from "../po-general-lines";
import { printPurchaseOrder } from "./po-print";
import { printFailureMessage } from "@/lib/utils/print-host";
import { formatPoNumberLabel } from "../po-number-label";
import { useActionPurchaseOrderPayTerm, useFormPurchaseOrder, usePurchaseSettings } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, purchaseOrderDraftRoute, purchaseOrderLifecycleRoute, qcIncomingCreatePermissions } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";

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
      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-lg font-bold uppercase">Pesanan Pembelian (PO)</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label}>
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
              <p className="text-sm font-bold text-foreground">{value}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        <Button size="sm" variant="outline" onClick={() => printDocument(po, setPrintError)}>
          <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Cetak PDF
        </Button>
      </div>
      {printError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {printError}
        </p>
      )}
    </div>
  );
}

function PurchaseOrderActiveDetail({ po }: { po: ResponsePurchaseOrderDTO }) {
  const navigate = useNavigate();
  const [orderOpen, setOrderOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [requestCorrectionOpen, setRequestCorrectionOpen] = useState(false);
  const [amendOpen, setAmendOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [unpayTarget, setUnpayTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const [payTarget, setPayTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const [documentTarget, setDocumentTarget] = useState<PurchaseOrderPaymentTermResponseDTO | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editorSection, setEditorSection] = useState<PurchaseOrderEditorSection | undefined>(undefined);
  const [arrivalOpen, setArrivalOpen] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [reversalTarget, setReversalTarget] = useState<{
    receipt: PurchaseOrderReceiptDTO;
    item: PurchaseOrderReceiptItemDTO;
  } | null>(null);
  // IM25: a general line is received without QC. The dialog opens for a line or for the whole PO.
  const [generalReceive, setGeneralReceive] = useState<{ open: boolean; presetItemSlug?: string }>({ open: false });
  const [generalReversalTarget, setGeneralReversalTarget] = useState<PurchaseOrderReceiptDTO | null>(null);
  const { has, hasAll } = usePermissions();
  const { remove } = useFormPurchaseOrder();
  const settings = usePurchaseSettings(po.status === "DRAFT");
  const { payTerm, unpayTerm } = useActionPurchaseOrderPayTerm();

  // The server-derived category is a UX hint only; the backend rechecks the
  // Supplier's current classification when each mutation arrives.
  const canEdit = hasAll(purchaseCapabilityPermissions(po.category, "draft"));
  const canDelete = has(poPermission(po.category, "delete"));
  const canOrder = has(poPermission(po.category, "order"));
  // "Ubah PO" needs the amend key, no longer `order` (BR7).
  const canAmend = has(poPermission(po.category, "amend"));
  const canApprove = has(poPermission(po.category, "approve"));
  const canRecordArrival = hasAll(qcIncomingCreatePermissions(po.category));
  const canReverse = has(poPermission(po.category, "reverse"));
  const paymentActionsEnabled = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"].includes(po.status);
  const editable = po.status === "DRAFT";
  const pendingApproval = po.status === "PENDING_APPROVAL";
  const corrected = correctedAnchors(po);
  
  // #110: the server decides (approve key, SoD, Position hierarchy); the key check keeps a stale
  // response from showing controls after the key was removed. UX only: the endpoints decide again.
  const showApprovalControls = pendingApproval && canApprove && po.viewer_can_decide === true;

  const listRoute = (po.status === "DRAFT" || po.status === "PENDING_APPROVAL") ? purchaseOrderDraftRoute[po.category] : purchaseOrderLifecycleRoute[po.category];
  // New receipts go through QC Incoming; an arrival can take the supplier remainder not yet allocated.
  // General lines never go through QC Incoming, so they do not count here (IM25).
  const qcLines = useMemo(() => roleLines(po.items ?? []), [po.items]);
  const qcPo = useMemo(() => ({ ...po, items: qcLines }), [po, qcLines]);
  const receivable =
    (po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED") &&
    qcLines.some((item) => arrivalRoom(item) > 0);
  const canReceiveGeneralLines = has(poPermission(po.category, "receive")) && canReceiveGeneral(po.status, po.items ?? []);
  const deleteDraft = () => {
    remove.mutate(
      { slug: po.slug, expected_version: po.version },
      { onSuccess: () => void navigate({ to: listRoute }) },
    );
  };
  const openEditorWithSection = (section?: PurchaseOrderEditorSection) => {
    setEditorSection(section);
    setEditOpen(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <Link
        to={listRoute}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground w-fit"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Daftar
      </Link>

      {pendingApproval && (
        <Alert variant="default" className="border-warning/50 bg-warning/10 text-warning">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-sm font-medium">
            PO sedang menunggu approval. Tidak dapat diubah.
          </AlertDescription>
        </Alert>
      )}

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold uppercase">
              {formatPoNumberLabel(po)}
            </CardTitle>
            <p className="text-sm font-bold text-foreground">
              {po.supplier.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {po.supplier.code} ·{" "}
              {new Date(po.po_date).toLocaleDateString("id-ID")}
            </p>
          </div>
           <div className="flex flex-wrap gap-2"><PurchaseOrderStatusBadge status={po.status} /><PurchaseOrderPaymentStatusBadge status={po.payment_status} /></div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <PurchaseOrderDetailSummary po={po} />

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
            canRecordArrival={canRecordArrival}
            receivable={receivable}
            onPrint={() => printDocument(po, setPrintError)}
            onOpenEditor={openEditorWithSection}
            onOrder={() => setOrderOpen(true)}
            onApprove={() => setApproveOpen(true)}
            onRequestCorrection={() => setRequestCorrectionOpen(true)}
            onAmend={() => setAmendOpen(true)}
            onArrival={() => setArrivalOpen(true)}
            onCancel={() => setCancelOpen(true)}
            onDeleteDraft={deleteDraft}
            isDeletePending={remove.isPending}
          />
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
        </CardContent>
      </Card>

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
            onReceiveGeneral={canReceiveGeneralLines ? (item) => setGeneralReceive({ open: true, presetItemSlug: item.slug }) : undefined}
          />
        </CardContent>
      </Card>

      <PurchaseOrderQCCoverage po={po} />

      <PoChargeBreakdownCard po={po} />

       <POPaymentTermsCard
         poSlug={po.slug}
         terms={po.payment_terms ?? []}
         currency={po.currency}
         paymentActionsEnabled={paymentActionsEnabled}
         documentActionsEnabled={paymentActionsEnabled}
         paymentPermission={poPermission(po.category, "pay")}
         documentPermission={poPermission(po.category, "document")}
         isPaying={payTerm.isPending}
         isUnpaying={unpayTerm.isPending}
         onPay={setPayTarget}
         onUnpay={setUnpayTarget}
         onAddDocument={setDocumentTarget}
         correctedIndexes={corrected.termIndexes}
       />

      <PurchaseOrderReceiptHistory
        receipts={po.receipts ?? []}
        canReverse={canReverse}
        onReverse={setReversalTarget}
        poItems={po.items ?? []}
        onReverseGeneral={setGeneralReversalTarget}
      />

      <PurchaseOrderApprovalHistory po={po} />

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTimeline timeline={(po.timeline ?? [])} legacySkipped={po.timeline_legacy_skipped} currency={po.currency} publishedWithoutApproval={po.published_without_approval ?? false} />
        </CardContent>
      </Card>

      <SubmitDialog open={orderOpen} onOpenChange={setOrderOpen} po={po} />
      <ApproveDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        po={po}
      />
      <RequestCorrectionDialog
        open={requestCorrectionOpen}
        onOpenChange={setRequestCorrectionOpen}
        po={po}
      />
      <AmendDrawer open={amendOpen} onOpenChange={setAmendOpen} po={po} />
      <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} po={po} />
      <PoTermDialogs
        po={po}
        payTarget={payTarget}
        onPayTargetChange={setPayTarget}
        documentTarget={documentTarget}
        onDocumentTargetChange={setDocumentTarget}
        unpayTarget={unpayTarget}
        onUnpayTargetChange={setUnpayTarget}
      />
      <IncomingCreateDialog open={arrivalOpen} onOpenChange={setArrivalOpen} po={qcPo} />
      <GeneralReceiveDialog
        open={generalReceive.open}
        onOpenChange={(open) => setGeneralReceive((current) => ({ ...current, open }))}
        po={po}
        presetItemSlug={generalReceive.presetItemSlug}
      />
      {generalReversalTarget && (
        <GeneralReversalDialog
          open
          onOpenChange={(open) => {
            if (!open) setGeneralReversalTarget(null);
          }}
          poSlug={po.slug}
          receipt={generalReversalTarget}
        />
      )}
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
      {editable && canEdit && (
        <PurchaseOrderEditorDrawer
          open={editOpen}
          onOpenChange={(open) => {
            setEditOpen(open);
            if (!open) setEditorSection(undefined);
          }}
          initial={po}
          section={editorSection}
        />
      )}
    </div>
  );
}

export function PurchaseOrderDetail({ po }: { po: ResponsePurchaseOrderDTO }) {
  return po.status === "CANCELLED" ? <PurchaseOrderCancelledSummary po={po} /> : <PurchaseOrderActiveDetail po={po} />;
}
