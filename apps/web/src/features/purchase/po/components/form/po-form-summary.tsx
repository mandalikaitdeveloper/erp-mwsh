import { useFormContext } from "react-hook-form";
import { TextareaForm } from "@/components/ui/form/text.area";
import { formatCurrencyAmount } from "@/lib/utils";
import { round2, type ChargeScopes } from "@/features/purchase/po/po-charge-scope";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderFormValues } from "./po.form.schema";

type PoFormSummaryProps = {
    currency: SupplierCurrencyDTO;
    /** The preview of the page (FD09); the server answer replaces it after a save. */
    scopes: ChargeScopes;
    /** The part of the charges that is input VAT. */
    vat: number;
    /** The reason of the history row, edit mode only (BR13). */
    showReason: boolean;
};

const Line = ({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) => (
    <div className={`flex flex-wrap justify-between gap-x-4 gap-y-1 py-1 ${strong ? "border-t pt-2 text-base font-semibold text-foreground" : "text-muted-foreground"}`}><dt>{label}</dt><dd className="ml-auto text-right tabular-nums">{value}</dd></div>
);

/** Section "Ringkasan": subtotal, charges, VAT, total, and the supplier payable, plus the optional change reason of an edit. */
export function PoFormSummary({ currency, scopes, vat, showReason }: PoFormSummaryProps) {
    const { control } = useFormContext<PurchaseOrderFormValues>();
    const money = (value: number) => formatCurrencyAmount(value, currency);
    // Charges without the VAT part and without the discount, which has its own line.
    const charges = round2(scopes.total - scopes.netGoods - vat);
    return (
        <div className="grid gap-5 md:grid-cols-2">
            <dl className="flex flex-col gap-1 text-sm">
                <Line label="Subtotal" value={money(scopes.subtotal)} />
                {scopes.discount > 0 && <Line label="Diskon" value={`- ${money(scopes.discount)}`} />}
                <Line label="Biaya" value={money(charges)} />
                <Line label="PPN" value={money(vat)} />
                <Line label="Total" value={money(scopes.total)} strong />
                <Line label="Tagihan supplier" value={money(scopes.supplierPayable)} />
            </dl>
            {showReason && (
                <TextareaForm name="change_reason" control={control} label="Alasan Perubahan" placeholder="Jelaskan alasan perubahan (opsional)" rows={3} maxLength={500} />
            )}
        </div>
    );
}
