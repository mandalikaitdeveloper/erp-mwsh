import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { round2 } from "../po-charge-scope";
import { formatDeduction } from "../po-discount";

export function PoChargeBreakdownCard({ po }: { po: ResponsePurchaseOrderDTO }) {
    const breakdown = po.charge_breakdown;
    if (!breakdown) return null;
    const money = (amount: number, idr: number) => <span className="tabular-nums">{formatCurrencyAmount(amount, po.currency)}{po.currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatIdr(idr)})</span>}</span>;
    const terms = po.payment_terms ?? [];
    const termsTotal = round2(terms.reduce((sum, term) => sum + term.amount, 0));
    // A remainder cancel recomputes the supplier payable but leaves the terms as they were (spec §4.4).
    const termsMismatch = terms.length > 0 && termsTotal !== po.supplier_payable_amount;
    return <Card className="rounded-md border-border shadow-none">
        <CardHeader><CardTitle className="text-sm font-bold">Rincian Akuntansi</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoField label="Tagihan supplier">{money(po.supplier_payable_amount, po.supplier_payable_amount_idr)}</InfoField>
            <InfoField label="Biaya pihak ketiga">{money(breakdown.third_party.amount, breakdown.third_party.amount_idr)}</InfoField>
            <InfoField label="Total kas keluar">{money(po.total_amount, po.total_amount_idr)}</InfoField>
            {po.charge_discount && <InfoField label="Diskon"><span className="tabular-nums">{formatDeduction(po.charge_discount.amount, po.currency)}{po.currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatDeduction(po.charge_discount.amount_idr, "IDR")})</span>}</span></InfoField>}
            <InfoField label="Landed cost">{money(breakdown.landed_cost.amount, breakdown.landed_cost.amount_idr)}</InfoField>
            <InfoField label="PPN masukan">{money(breakdown.input_vat.amount, breakdown.input_vat.amount_idr)}</InfoField>
            <InfoField label="Pajak dibayar di muka">{money(breakdown.prepaid_tax.amount, breakdown.prepaid_tax.amount_idr)}</InfoField>
            {breakdown.period_expense.amount > 0 && <InfoField label="Beban periode">{money(breakdown.period_expense.amount, breakdown.period_expense.amount_idr)}</InfoField>}
        </CardContent>
        {termsMismatch && <CardContent className="pt-0">
            <Alert className="rounded-md border-warning/25 bg-warning/10 text-warning">
                <TriangleAlert aria-hidden="true" />
                <AlertDescription className="text-xs text-warning">Jumlah termin ({formatCurrencyAmount(termsTotal, po.currency)}) berbeda dari tagihan supplier. Sesuaikan lewat Amend bila PO masih ORDERED/PARTIALLY_RECEIVED dan termin lunas belum melebihi tagihan.</AlertDescription>
            </Alert>
        </CardContent>}
    </Card>;
}
