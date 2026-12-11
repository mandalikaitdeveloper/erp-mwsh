import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ParseDate } from "@/lib/utils";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";
import type { PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderPaymentResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const dmy = (value: Date | string): string => {
    const [year, month, day] = (typeof value === "string" ? value : value.toISOString()).slice(0, 10).split("-");
    return `${day}/${month}/${year}`;
};

function PaymentRow({ payment, currency, canCancel, paymentPermission, onCancel }: {
    payment: PurchaseOrderPaymentResponseDTO; currency: ResponsePurchaseOrderDTO["currency"]; canCancel: boolean; paymentPermission: PermissionKey; onCancel: (payment: PurchaseOrderPaymentResponseDTO) => void;
}) {
    const cancelled = payment.status === "CANCELLED";
    return <li className="flex flex-col gap-1 rounded-md border border-border px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold tabular-nums">{dmy(payment.paid_on)}</span>
                <span className={cancelled ? "font-black tabular-nums text-muted-foreground line-through" : "font-black tabular-nums"}>{formatCurrencyAmount(payment.amount, currency)}</span>
                {currency !== "IDR" && <span className="tabular-nums text-muted-foreground">{formatIdr(payment.amount_idr)}</span>}
                {payment.source === "LEGACY" && payment.term_index !== null && <span className="text-muted-foreground">Termin {payment.term_index}</span>}
                <Badge variant="outline" className={cancelled ? "border-destructive/25 bg-destructive/10 text-[9px] font-black uppercase text-destructive" : "border-success/25 bg-success/10 text-[9px] font-black uppercase text-success"}>{cancelled ? "Dibatalkan" : "Aktif"}</Badge>
            </div>
            {!cancelled && canCancel && <Can perm={paymentPermission}><Button type="button" size="sm" variant="outline" onClick={() => onCancel(payment)}>Batalkan Pembayaran</Button></Can>}
        </div>
        {payment.note && <p>{payment.note}</p>}
        <p className="text-muted-foreground">Dicatat oleh {payment.created_by}</p>
        {cancelled && <p className="text-destructive">Dibatalkan oleh {payment.cancelled_by ?? "-"}{payment.cancelled_at ? ` pada ${ParseDate(payment.cancelled_at)}` : ""}: {payment.cancel_note}</p>}
    </li>;
}

/** `Riwayat Pembayaran`: the ledger of the PO detail, newest first. Renders nothing while the ledger is not loaded. */
export function PaymentHistory({ po, paymentActionsEnabled, paymentPermission, onCancel }: {
    po: ResponsePurchaseOrderDTO; paymentActionsEnabled: boolean; paymentPermission: PermissionKey; onCancel: (payment: PurchaseOrderPaymentResponseDTO) => void;
}) {
    if (po.payments === undefined) return null;
    return <section aria-label="Riwayat Pembayaran" className="flex flex-col gap-2">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Riwayat Pembayaran</h3>
        {po.payments.length === 0
            ? <p className="text-xs text-muted-foreground">Belum ada pembayaran.</p>
            : <ul className="flex flex-col gap-2">{po.payments.map((payment) => <PaymentRow key={payment.slug} payment={payment} currency={po.currency} canCancel={paymentActionsEnabled} paymentPermission={paymentPermission} onCancel={onCancel} />)}</ul>}
    </section>;
}
