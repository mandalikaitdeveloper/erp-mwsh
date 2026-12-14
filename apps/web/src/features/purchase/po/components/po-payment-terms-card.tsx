import type { PermissionKey } from "@/shared/permissions";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import type { PurchaseOrderPaymentResponseDTO, PurchaseOrderPaymentTermResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PaymentHistory } from "./payment/payment-history";
import { PaymentSavedBanner } from "./payment/payment-saved-banner";
import { POPaymentTermRow } from "./term-documents/po-payment-term-row";

export type POPaymentTermsCardProps = {
    po: ResponsePurchaseOrderDTO;
    /** The PO status is payable (BR11). The backend decides again. */
    paymentActionsEnabled: boolean;
    documentActionsEnabled: boolean;
    paymentPermission: PermissionKey;
    documentPermission: PermissionKey;
    onRecordPayment: () => void;
    onCancelPayment: (payment: PurchaseOrderPaymentResponseDTO) => void;
    onAddDocument: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    correctedIndexes?: number[];
    /** BR29: a payment was saved in this page visit. The banner shows under the card header. */
    paymentSaved?: boolean;
    onCloseSavedBanner?: () => void;
};

export function POPaymentTermsCard({ po, paymentActionsEnabled, documentActionsEnabled, paymentPermission, documentPermission, onRecordPayment, onCancelPayment, onAddDocument, correctedIndexes = [], paymentSaved = false, onCloseSavedBanner }: POPaymentTermsCardProps) {
    const terms = po.payment_terms ?? [];
    const summary = po.payment_summary;
    const canRecord = paymentActionsEnabled && summary !== undefined && summary.remaining_amount > 0;
    const money = (amount: number): string => formatCurrencyAmount(amount, po.currency);
    return <Card role="region" aria-label="Termin Pembayaran" className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-black uppercase tracking-widest">Termin Pembayaran</CardTitle>
            {canRecord && <Can perm={paymentPermission}><Button type="button" size="sm" variant="outline" onClick={onRecordPayment}>Catat Pembayaran</Button></Can>}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
            {paymentSaved && <PaymentSavedBanner po={po} onClose={() => onCloseSavedBanner?.()} />}
            {summary !== undefined && <p className="text-xs tabular-nums text-muted-foreground">
                Total Termin {money(summary.total_amount)} | Dibayar {money(summary.paid_amount)} | Sisa {money(summary.remaining_amount)}
            </p>}
            <div className="flex flex-col gap-2">
                {terms.length === 0
                    ? <p className="text-xs text-muted-foreground">
                        Belum ada termin pembayaran.
                        {/* The payment guard refuses a payment above the term total, which is 0 (BR6). The buyer must add terms by Amend first. */}
                        {paymentActionsEnabled && " Pembayaran belum bisa dicatat. Tambahkan termin lewat Ubah PO."}
                    </p>
                    : terms.map((term, index) => <POPaymentTermRow key={term.slug} poSlug={po.slug} term={term} index={index} corrected={correctedIndexes.includes(index)} currency={po.currency}
                        documentActionsEnabled={documentActionsEnabled} documentPermission={documentPermission} onAddDocument={onAddDocument} />)}
            </div>
            <PaymentHistory po={po} paymentActionsEnabled={paymentActionsEnabled} paymentPermission={paymentPermission} onCancel={onCancelPayment} />
        </CardContent>
    </Card>;
}
