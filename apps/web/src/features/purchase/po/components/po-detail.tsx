import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Calculator, CalendarClock, Printer, Send, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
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
import { UnpayTermDialog } from "./actions/unpay-term-dialog";
import { PayTermDialog } from "./term-documents/pay-term-dialog";
import { TermDocumentUploadDialog } from "./term-documents/term-document-upload-dialog";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { PurchaseOrderSubformDrawer } from "./form/po-subform-drawer";
import { ReceiptDialog } from "../receipt/components/receipt-dialog";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { printPurchaseOrder } from "./po-print";
import { formatPoNumberLabel } from "../po-number-label";
import { useActionPurchaseOrderPayTerm, useFormPurchaseOrder } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { useAuthQuery } from "@/features/auth/use.auth";
import { poPermission, purchaseOrderDraftRoute, purchaseOrderLifecycleRoute } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";

function PurchaseOrderCancelledSummary({ po }: { po: ResponsePurchaseOrderDTO }) {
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
          <CardTitle className="text-lg font-bold uppercase">Purchase Order</CardTitle>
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
  const [subformMode, setSubformMode] = useState<"charges" | "payment_terms" | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [printBlocked, setPrintBlocked] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<{
    receipt: PurchaseOrderReceiptDTO;
    item: PurchaseOrderReceiptItemDTO;
  } | null>(null);
  const { has, hasAll } = usePermissions();
  const { user } = useAuthQuery();
  const { remove } = useFormPurchaseOrder();
  const { payTerm, unpayTerm } = useActionPurchaseOrderPayTerm();

  // The server-derived category is a UX hint only; the backend rechecks the
  // Supplier's current classification when each mutation arrives.
  const canEdit = hasAll(purchaseCapabilityPermissions(po.category, "draft"));
  const canDelete = has(poPermission(po.category, "delete"));
  const canOrder = has(poPermission(po.category, "order"));
  const canApprove = has(poPermission(po.category, "approve"));
  const canReceive = has(poPermission(po.category, "receive"));
  const canReverse = has(poPermission(po.category, "reverse"));
  const paymentActionsEnabled = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"].includes(po.status);
  const editable = po.status === "DRAFT";
  const pendingApproval = po.status === "PENDING_APPROVAL";
  const corrected = correctedAnchors(po);
  
  const currentUserEmail = user?.email?.toLowerCase() ?? "";
  const isCreator = po.created_by.toLowerCase() === currentUserEmail;
  const isSubmitter = po.pending_submission?.submitted_by.toLowerCase() === currentUserEmail;
  const showApprovalControls = pendingApproval && canApprove && !isCreator && !isSubmitter;

  const listRoute = (po.status === "DRAFT" || po.status === "PENDING_APPROVAL") ? purchaseOrderDraftRoute[po.category] : purchaseOrderLifecycleRoute[po.category];
  const receivable =
    (po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED") &&
    (po.items ?? []).some((item) => item.open_qty > 0);
  const deleteDraft = () => {
    remove.mutate(
      { slug: po.slug, expected_version: po.version },
      { onSuccess: () => void navigate({ to: listRoute }) },
    );
  };
  const openSubform = (mode: "charges" | "payment_terms") => {
    setEditOpen(false);
    setSubformMode(mode);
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
        <Alert variant="default" className="border-warning/50 bg-warning/10 text-warning-foreground">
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

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPrintBlocked(!printPurchaseOrder(po))}
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Cetak PDF
            </Button>
            {editable && canEdit && (
              <PurchaseOrderDrawerButton
                open={editOpen}
                onOpenChange={setEditOpen}
                initial={po}
              >
                Edit Draft
              </PurchaseOrderDrawerButton>
            )}
            {editable && canEdit && (
              <>
                <Button size="sm" variant="outline" onClick={() => openSubform("charges")}>
                  <Calculator className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Kelola Biaya
                </Button>
                <Button size="sm" variant="outline" onClick={() => openSubform("payment_terms")}>
                  <CalendarClock className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Kelola Termin
                </Button>
              </>
            )}
            {editable && canDelete && (
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="destructive" disabled={remove.isPending}>
                    Hapus Draft
                  </Button>
                }
                title="Hapus Draft"
                description="Draft purchase order ini akan dihapus dan tidak dapat dikembalikan."
                confirmLabel="Ya, Hapus Draft"
                variant="destructive"
                isPending={remove.isPending}
                onConfirm={deleteDraft}
              />
            )}
            {editable && canOrder && (
              <Button size="sm" onClick={() => setOrderOpen(true)}>
                <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Ajukan Approval
              </Button>
            )}
            {showApprovalControls && (
              <>
                <Button size="sm" variant="destructive" onClick={() => setRequestCorrectionOpen(true)}>
                  Minta Koreksi
                </Button>
                <Button size="sm" onClick={() => setApproveOpen(true)}>
                  Setujui PO
                </Button>
              </>
            )}
            {(po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED") &&
              canOrder && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAmendOpen(true)}
              >
                Amend
              </Button>
            )}
            {(po.items ?? []).some((item) => item.open_qty > 0) &&
              canOrder &&
              !editable && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel Sisa
                </Button>
              )}
            {receivable && canReceive && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setReceiptOpen(true)}
              >
                Catat Penerimaan
              </Button>
            )}
          </div>
          {remove.error && (
            <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {remove.error.message}
            </p>
          )}
          {printBlocked && (
            <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.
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
          />
        </CardContent>
      </Card>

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
      />

      <PurchaseOrderApprovalHistory po={po} />

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTimeline timeline={(po.timeline ?? [])} legacySkipped={po.timeline_legacy_skipped} currency={po.currency} />
        </CardContent>
      </Card>

      <SubmitDialog
        open={orderOpen}
        onOpenChange={setOrderOpen}
        slug={po.slug}
        version={po.version}
        destinationWarehouseSlug={po.destination_warehouse?.slug}
      />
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
      {payTarget && (
        <PayTermDialog
          open
          onOpenChange={(open) => { if (!open) setPayTarget(null); }}
          poSlug={po.slug}
          version={po.version}
          term={payTarget}
          index={(po.payment_terms ?? []).findIndex((row) => row.slug === payTarget.slug)}
          currency={po.currency}
          documentPermission={poPermission(po.category, "document")}
        />
      )}
      {documentTarget && (
        <TermDocumentUploadDialog
          open
          onOpenChange={(open) => { if (!open) setDocumentTarget(null); }}
          poSlug={po.slug}
          term={documentTarget}
          index={(po.payment_terms ?? []).findIndex((row) => row.slug === documentTarget.slug)}
        />
      )}
      {unpayTarget && (
        <UnpayTermDialog
          open
          onOpenChange={(open) => { if (!open) setUnpayTarget(null); }}
          slug={po.slug}
          version={po.version}
          term={unpayTarget}
          currency={po.currency}
        />
      )}
      <ReceiptDialog open={receiptOpen} onOpenChange={setReceiptOpen} po={po} />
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
      {editable && canEdit && subformMode && (
        <PurchaseOrderSubformDrawer
          po={po}
          mode={subformMode}
          open
          onOpenChange={(open) => {
            if (!open) setSubformMode(null);
          }}
        />
      )}
    </div>
  );
}

export function PurchaseOrderDetail({ po }: { po: ResponsePurchaseOrderDTO }) {
  return po.status === "CANCELLED" ? <PurchaseOrderCancelledSummary po={po} /> : <PurchaseOrderActiveDetail po={po} />;
}
