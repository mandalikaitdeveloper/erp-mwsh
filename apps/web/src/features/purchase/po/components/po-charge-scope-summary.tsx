import { Card, CardContent } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ChargeScopes } from "../po-charge-scope";
import { formatDeduction } from "../po-discount";

export function PoChargeScopeSummary({ scopes, currency }: { scopes: ChargeScopes; currency: SupplierCurrencyDTO }) {
    const row = (label: string, amount: number, idr: number) => <InfoField label={label} className="min-w-0">
        <span className="tabular-nums">{formatCurrencyAmount(amount, currency)}{currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatIdr(idr)})</span>}</span>
    </InfoField>;
    return <Card className="py-0 rounded-md border-border bg-muted/30 shadow-none" aria-label="Ringkasan scope biaya"><CardContent className="grid gap-3 p-4 sm:grid-cols-3">
        {scopes.discount > 0 && <InfoField label="Diskon" className="min-w-0">
            <span className="tabular-nums">{formatDeduction(scopes.discount, currency)}{currency !== "IDR" && <span className="ml-1 text-muted-foreground">({formatDeduction(scopes.discountIdr, "IDR")})</span>}</span>
        </InfoField>}
        {row("Tagihan supplier", scopes.supplierPayable, scopes.supplierPayableIdr)}
        {row("Pihak ketiga", scopes.thirdParty, scopes.thirdPartyIdr)}
        {row("Total kas keluar", scopes.total, scopes.totalIdr)}
    </CardContent></Card>;
}
