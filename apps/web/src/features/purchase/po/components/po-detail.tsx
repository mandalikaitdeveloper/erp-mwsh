import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PurchaseOrderLinesTable } from "./po-lines-table";
import { PurchaseOrderTimeline } from "./po-timeline";
import { OrderDialog } from "./actions/order-dialog";
import { AmendDialog } from "./actions/amend-dialog";
import { CancelDialog } from "./actions/cancel-dialog";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { ReceiptDialog } from "../receipt/components/receipt-dialog";
import { ReversalDialog } from "../receipt/components/reversal-dialog";
import { useFormPurchaseOrder } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
type ReceiptItem = Receipt["items"][number];

const formatAmount = (
  amount: number,
  currency: ResponsePurchaseOrderDTO["currency"],
): string =>
  currency === "IDR"
    ? `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
    : `${currency} ${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

const formatIdr = (amount: number): string =>
  `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;

export function PurchaseOrderDetail({ po }: { po: ResponsePurchaseOrderDTO }) {
  const navigate = useNavigate();
  const [orderOpen, setOrderOpen] = useState(false);
  const [amendOpen, setAmendOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<{
    receipt: Receipt;
    item: ReceiptItem;
  } | null>(null);
  const { has } = usePermissions();
  const { remove } = useFormPurchaseOrder();

  const canEdit = has(PERMISSIONS.purchase.poCreate);
  const canDelete = has(PERMISSIONS.purchase.poDelete);
  const canOrder = has(PERMISSIONS.purchase.poOrder);
  const canReceive = has(PERMISSIONS.purchase.receiptCreate);
  const canReverse = has(PERMISSIONS.purchase.receiptReverse);
  const editable = po.status === "DRAFT";
  const listRoute = po.status === "DRAFT" ? "/purchase/draft" : "/purchase/po";
  const receivable =
    (po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED") &&
    (po.items ?? []).some((item) => item.open_qty > 0);
  const deleteDraft = () => {
    remove.mutate(
      { slug: po.slug, expected_version: po.version },
      { onSuccess: () => void navigate({ to: listRoute }) },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <Link
        to={listRoute}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground w-fit"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Daftar
      </Link>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold uppercase">
              {po.po_number ?? `Draft ${po.slug}`}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {po.supplier.name} · {po.currency} · v{po.version}
            </p>
          </div>
          <PurchaseOrderStatusBadge status={po.status} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <p className="text-muted-foreground">Tanggal PO</p>
              <p className="font-mono">
                {new Date(po.po_date).toLocaleDateString("id-ID")}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Currency</p>
              <p className="font-mono">{po.currency}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Kurs ke IDR</p>
              <p className="font-mono">
                {po.currency === "IDR" ? "1" : formatIdr(po.exchange_rate)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Tanggal Kurs</p>
              <p className="font-mono">
                {po.exchange_rate_date
                  ? new Date(po.exchange_rate_date).toLocaleDateString("id-ID")
                  : "-"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Total</p>
              <p className="font-mono">
                {formatAmount(po.total_amount, po.currency)}
              </p>
            </div>
            {po.currency !== "IDR" && (
              <div>
                <p className="text-muted-foreground">Total IDR</p>
                <p className="font-mono">{formatIdr(po.total_amount_idr)}</p>
              </div>
            )}
            <div>
              <p className="text-muted-foreground">Sumber</p>
              <p className="font-mono">{po.source}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Status</p>
              <p className="font-mono">{po.status}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editable && canEdit && (
              <PurchaseOrderDrawerButton
                open={editOpen}
                onOpenChange={setEditOpen}
                initial={po}
              >
                Edit Draft
              </PurchaseOrderDrawerButton>
            )}
            {editable && canDelete && (
              <Button
                size="sm"
                variant="destructive"
                disabled={remove.isPending}
                onClick={deleteDraft}
              >
                Hapus Draft
              </Button>
            )}
            {editable && canOrder && (
              <Button size="sm" onClick={() => setOrderOpen(true)}>
                Order
              </Button>
            )}
            {!editable && canOrder && (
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

          {po.expected_delivery_date && (
            <p className="text-xs text-muted-foreground">
              Perkiraan pengiriman:{" "}
              {new Date(po.expected_delivery_date).toLocaleDateString("id-ID")}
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
              cancelled_qty: po.cancelled_qty,
              open_qty: po.open_qty,
              total_amount: po.total_amount,
              total_amount_idr: po.total_amount_idr,
            }}
          />
        </CardContent>
      </Card>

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

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTimeline timeline={(po.timeline ?? [])} />
        </CardContent>
      </Card>

      <OrderDialog
        open={orderOpen}
        onOpenChange={setOrderOpen}
        slug={po.slug}
        version={po.version}
      />
      <AmendDialog
        open={amendOpen}
        onOpenChange={setAmendOpen}
        slug={po.slug}
        version={po.version}
      />
      <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} po={po} />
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
    </div>
  );
}
