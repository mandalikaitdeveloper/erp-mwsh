import { useState } from "react";
import { useSetAtom } from "jotai";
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
import { PurchaseOrderDetailSummary } from "./po-detail-summary";
import { PurchaseOrderTimeline } from "./po-timeline";
import { PurchaseOrderApprovalHistory } from "./po-approval-history";
import { SubmitDialog } from "./actions/submit-dialog";
import { ApproveDialog } from "./actions/approve-dialog";
import { RequestCorrectionDialog } from "./actions/request-correction-dialog";
import { AmendDialog } from "./actions/amend-dialog";
import { CancelDialog } from "./actions/cancel-dialog";
import { UnpayTermDialog } from "./actions/unpay-term-dialog";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { PurchaseOrderSubformDrawer } from "./form/po-subform-drawer";
import { ReceiptDialog } from "../receipt/components/receipt-dialog";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { printPurchaseOrder } from "./po-print";
import { formatPoNumberLabel } from "../po-number-label";
import { useActionPurchaseOrderPayTerm, useFormPurchaseOrder } from "../use.po";
import { errorAtom } from "@/shared/store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useAuthQuery } from "@/features/auth/use.auth";
import { poPermission, purchaseOrderDraftRoute, purchaseOrderLifecycleRoute } from "../po-permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";

type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
type ReceiptItem = Receipt["items"][number];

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
  const [editOpen, setEditOpen] = useState(false);
  const [subformMode, setSubformMode] = useState<"charges" | "payment_terms" | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [printBlocked, setPrintBlocked] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<{
    receipt: Receipt;
    item: ReceiptItem;
  } | null>(null);
  const { has } = usePermissions();
  const { user } = useAuthQuery();
  const { remove } = useFormPurchaseOrder();
  const { payTerm, unpayTerm } = useActionPurchaseOrderPayTerm();
  const setError = useSetAtom(errorAtom);

  // The server-derived category is a UX hint only; the backend rechecks the
  // Supplier's current classification when each mutation arrives.
  const canEdit = has(poPermission(po.category, "write"));
  const canDelete = has(poPermission(po.category, "delete"));
  const canOrder = has(poPermission(po.category, "order"));
  const canApprove = has(poPermission(po.category, "approve"));
  const canReceive = has(poPermission(po.category, "receive"));
  const canReverse = has(poPermission(po.category, "reverse"));
  const canPay = has(poPermission(po.category, "pay"));
  const editable = po.status === "DRAFT";
  const pendingApproval = po.status === "PENDING_APPROVAL";
  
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
            }}
            charges={po.charges ?? []}
          />
        </CardContent>
      </Card>

       <POPaymentTermsCard
         terms={po.payment_terms ?? []}
         currency={po.currency}
         canPay={canPay}
         isPaying={payTerm.isPending}
         isUnpaying={unpayTerm.isPending}
         onPay={(termSlug) => payTerm.mutate({ slug: po.slug, termSlug, body: { expected_version: po.version } }, { onError: (error) => setError({ message: error.message }) })}
         onUnpay={setUnpayTarget}
       />

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Receipt History</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {(po.receipts ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada penerimaan.
            </p>
          ) : (
            (po.receipts ?? []).map((receipt) => (
              <div
                key={receipt.slug}
                className="rounded-md border border-border p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-bold">
                      {receipt.receipt_number}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {receipt.warehouse.name} ·{" "}
                      {new Date(receipt.receipt_date).toLocaleDateString(
                        "id-ID",
                      )}{" "}
                      · {receipt.created_by}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">
                    {receipt.type}
                  </span>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {receipt.items.map((item) => (
                    <div
                      key={item.slug}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold">{item.rm.name}</p>
                        <p className="text-muted-foreground">
                          {item.type} · {item.qty} {item.rm.uom ?? ""} ·{" "}
                          {item.created_by}
                        </p>
                        {item.missing_qty > 0 && (
                          <p className="font-semibold text-warning">
                            {item.type === "REVERSAL" ? "Missing QTY dibalik" : "Missing QTY"}: {item.missing_qty} {item.rm.uom ?? ""}
                          </p>
                        )}
                        {item.over_receipt_reason && (
                          <p className="text-muted-foreground">
                            Over: {item.over_receipt_reason}
                          </p>
                        )}
                        {item.reversal_reason && (
                          <p className="text-muted-foreground">
                            Reversal: {item.reversal_reason}
                          </p>
                        )}
                        {item.reversal_of_item_slug && (
                          <p className="text-muted-foreground">
                            Membalik: {item.reversal_of_item_slug}
                          </p>
                        )}
                        {item.reversed_by_item_slug && (
                          <p className="text-muted-foreground">
                            Direversal oleh: {item.reversed_by_item_slug}
                          </p>
                        )}
                      </div>
                      {canReverse && item.is_reversible && (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Reverse receipt line ${item.rm.name}`}
                          onClick={() => setReversalTarget({ receipt, item })}
                        >
                          Reverse
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <PurchaseOrderApprovalHistory po={po} />

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTimeline timeline={(po.timeline ?? [])} />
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
      <AmendDialog
        open={amendOpen}
        onOpenChange={setAmendOpen}
        slug={po.slug}
        version={po.version}
        paymentTerms={po.payment_terms ?? []}
      />
      <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} po={po} />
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
