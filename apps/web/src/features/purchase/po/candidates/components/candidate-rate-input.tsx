import { Input } from "@/components/ui/input";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateLockedRateDTO, ResponsePurchaseRmSupplierCompareDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { rateForRow } from "../candidates.totals";

type CompareSupplier = ResponsePurchaseRmSupplierCompareDTO["suppliers"][number];
type MergeDraft = CompareSupplier["merge_draft"];

/** Rate per supplier row: a merge draft keeps its own rate (D4); a new draft takes the typed or default rate. */
export function useCandidateRates({ suppliers, typedRates, rateSnapshot, workOrderStatus, lockedRate }: {
    suppliers: CompareSupplier[];
    typedRates: Partial<Record<SupplierCurrencyDTO, string>>;
    rateSnapshot: ResponseExchangeRateDTO | undefined;
    workOrderStatus: "DRAFT" | "APPROVED";
    lockedRate: ResponsePurchaseRmCandidateLockedRateDTO;
}) {
    const foreignCurrencies = [...new Set(suppliers.flatMap((s) => (s.currency === "IDR" ? [] : [s.currency] as const)))];
    const rateTextFor = (currency: SupplierCurrencyDTO): string => typedRates[currency]
        ?? (rateForRow({ currency, work_order_status: workOrderStatus, locked_rate: lockedRate }, rateSnapshot)?.rate.toString() ?? "");
    const effectiveRate = (supplier: CompareSupplier): number | null => {
        if (supplier.currency === "IDR") return null;
        if (supplier.merge_draft) return supplier.merge_draft.exchange_rate;
        const text = rateTextFor(supplier.currency);
        const typed = Number(text);
        return text.trim() !== "" && Number.isFinite(typed) && typed > 0 ? typed : null;
    };
    // Lock a currency's input only when every supplier of that currency merges into a draft.
    const mergeDraftFor = (currency: SupplierCurrencyDTO): MergeDraft => {
        const rows = suppliers.filter((s) => s.currency === currency);
        return rows.length > 0 && rows.every((s) => s.merge_draft !== null) ? rows[0]?.merge_draft ?? null : null;
    };
    return { foreignCurrencies, rateTextFor, effectiveRate, mergeDraftFor };
}

type Props = {
    currency: Exclude<SupplierCurrencyDTO, "IDR">;
    value: string;
    onChange: (value: string) => void;
    // A merge into an existing draft keeps that draft's rate (D4, 2026-10-23).
    mergeDraft: MergeDraft;
};

/** Negotiated rate per foreign currency for a new draft; defaults to the Work Order locked rate or master. */
function CandidateRateInput({ currency, value, onChange, mergeDraft }: Props) {
    const id = `candidate-rate-${currency}`;
    return <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
            <label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">{`Kurs ${currency}`}</label>
            <Input id={id} aria-label={`Kurs kesepakatan ${currency}`} type="number" step="any" inputMode="decimal"
                value={mergeDraft ? String(mergeDraft.exchange_rate) : value} disabled={mergeDraft !== null}
                onChange={(event) => onChange(event.target.value)} className="h-8 w-32 text-xs" />
        </div>
        {mergeDraft && <p className="text-[10px] text-muted-foreground">{`Masuk ke draft ${mergeDraft.slug} · kurs draft ${mergeDraft.exchange_rate.toLocaleString("id-ID")} tetap dipakai`}</p>}
    </div>;
}

/** One rate input per foreign currency, above the supplier table. */
export function CandidateRateInputs({ currencies, rateTextFor, mergeDraftFor, onChange }: {
    currencies: Array<Exclude<SupplierCurrencyDTO, "IDR">>;
    rateTextFor: (currency: SupplierCurrencyDTO) => string;
    mergeDraftFor: (currency: SupplierCurrencyDTO) => MergeDraft;
    onChange: (currency: SupplierCurrencyDTO, value: string) => void;
}) {
    if (currencies.length === 0) return null;
    return <div className="flex flex-wrap gap-4">
        {currencies.map((currency) => (
            <CandidateRateInput key={currency} currency={currency} value={rateTextFor(currency)} mergeDraft={mergeDraftFor(currency)}
                onChange={(value) => onChange(currency, value)} />
        ))}
    </div>;
}
