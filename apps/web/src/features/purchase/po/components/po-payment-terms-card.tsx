import type { PermissionKey } from "@/shared/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { POPaymentTermRow } from "./term-documents/po-payment-term-row";

export type POPaymentTermsCardProps = {
    poSlug: string;
    terms: PurchaseOrderPaymentTermResponseDTO[];
    currency: SupplierCurrencyDTO;
    paymentActionsEnabled: boolean;
    documentActionsEnabled: boolean;
    paymentPermission: PermissionKey;
    documentPermission: PermissionKey;
    onPay: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    onUnpay: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    onAddDocument: (term: PurchaseOrderPaymentTermResponseDTO) => void;
    isPaying: boolean;
    isUnpaying: boolean;
    correctedIndexes?: number[];
};

export function POPaymentTermsCard({ terms, correctedIndexes = [], ...rowProps }: POPaymentTermsCardProps) {
    return <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle className="text-sm font-black uppercase tracking-widest">Termin Pembayaran</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
            {terms.length === 0
                ? <p className="text-xs text-muted-foreground">Belum ada termin pembayaran.</p>
                : terms.map((term, index) => <POPaymentTermRow key={term.slug} term={term} index={index} corrected={correctedIndexes.includes(index)} {...rowProps} />)}
        </CardContent>
    </Card>;
}
