import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatCurrencyAmount } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatBusinessDate } from "@/features/qc/components/qc-ui";
import { formatDeduction } from "@/features/purchase/po/po-discount";

/** Shown when a PO has no payment terms: the payment guard refuses any payment above the term total, which is 0 (BR6). */
export const NO_TERMS_WARNING = "Tanpa termin, pembayaran belum bisa dicatat. Tambahkan termin lewat Ubah PO setelah PO disetujui.";

/**
 * The charges, the charge choices, the terms, and the supplier payable of the draft, read from the saved PO, before the
 * buyer submits (BR6, L195). An empty section says so instead of hiding.
 */
export function SubmitFinancialsRecap({ po }: { po: ResponsePurchaseOrderDTO }) {
    const charges = po.charges ?? [];
    const terms = po.payment_terms ?? [];
    // The VAT choice (BR6): "Non-PPN", an input VAT charge listed above, or still open.
    const vatText = po.vat_exempt === true ? "Non-PPN" : charges.some((charge) => charge.treatment === "INPUT_VAT") ? "PPN masukan: lihat biaya di atas" : "PPN: belum diisi";
    return (
        <section aria-label="Biaya dan Termin" className="flex flex-col gap-1.5 rounded-md border border-border p-3">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya dan Termin</p>
            <ul className="flex flex-col gap-0.5 text-xs">
                {po.no_additional_charges === true && <li>Tanpa biaya tambahan</li>}
                {po.no_additional_charges !== true && charges.length === 0 && <li className="text-muted-foreground">Biaya tambahan: belum diisi</li>}
                {charges.map((charge) => (
                    <li key={charge.slug} className="flex justify-between gap-3">
                        <span>{charge.label}{charge.charge_type === "PERCENT" && charge.percent_value !== null ? ` (${charge.percent_value}%)` : ""}</span>
                        <span className="tabular-nums">{charge.treatment === "DISCOUNT" ? formatDeduction(charge.amount, po.currency) : formatCurrencyAmount(charge.amount, po.currency)}</span>
                    </li>
                ))}
                <li>{vatText}</li>
            </ul>
            {terms.length > 0 && (
                <ul aria-label="Termin pembayaran" className="flex flex-col gap-0.5 border-t border-border pt-1.5 text-xs">
                    {terms.map((term) => (
                        <li key={term.slug} className="flex justify-between gap-3">
                            <span>Termin {term.percent_of_total}% · jatuh tempo {formatBusinessDate(term.due_date.toISOString().slice(0, 10))}</span>
                            <span className="tabular-nums">{formatCurrencyAmount(term.amount, po.currency)}</span>
                        </li>
                    ))}
                </ul>
            )}
            <p className="flex justify-between gap-3 border-t border-border pt-1.5 text-xs font-bold">
                <span>Terhutang ke supplier</span>
                <span className="tabular-nums">{formatCurrencyAmount(po.supplier_payable_amount, po.currency)}</span>
            </p>
            {terms.length === 0 && (
                <Alert role="status" className="py-2">
                    <AlertCircle className="size-4" aria-hidden />
                    <AlertDescription className="text-xs">{NO_TERMS_WARNING}</AlertDescription>
                </Alert>
            )}
        </section>
    );
}
