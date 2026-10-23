import { Input } from "@/components/ui/input";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateLockedRateDTO, ResponsePurchaseRmSupplierCompareDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { formatExchangeRate } from "@/lib/utils";
import { rateForRow } from "../candidates.totals";

type CompareSupplier = ResponsePurchaseRmSupplierCompareDTO["suppliers"][number];
// Rate a row sends with Add To PO, dated by its real source (Codex r1 B-F3).
export type CandidateRowRateChoice = { rate: number; date: Date };
// A typed rate keeps the moment it was typed, so a retry sends the same payload and key (Codex r2 B-F1).
export type TypedCandidateRate = { text: string; at: Date };

/**
 * Rate per supplier row: a merge draft keeps its own rate (D4); a new draft takes the typed rate (dated today)
 * or the default (Work Order locked rate, else master), dated by that snapshot.
 */
export function useCandidateRates({ suppliers, typedRates, rateSnapshot, workOrderStatus, lockedRate, openedAt }: {
    suppliers: CompareSupplier[];
    typedRates: Partial<Record<SupplierCurrencyDTO, TypedCandidateRate>>;
    rateSnapshot: ResponseExchangeRateDTO | undefined;
    workOrderStatus: "DRAFT" | "APPROVED";
    lockedRate: ResponsePurchaseRmCandidateLockedRateDTO;
    // Fixed per dialog open; dates a merge row, whose rate and date the backend ignores (D4).
    openedAt: Date;
}) {
    const foreignCurrencies = [...new Set(suppliers.flatMap((s) => (s.currency === "IDR" ? [] : [s.currency] as const)))];
    const defaultFor = (currency: SupplierCurrencyDTO) => rateForRow({ currency, work_order_status: workOrderStatus, locked_rate: lockedRate }, rateSnapshot);
    const rateTextFor = (currency: SupplierCurrencyDTO): string => typedRates[currency]?.text ?? (defaultFor(currency)?.rate.toString() ?? "");
    const newDraftRate = (currency: SupplierCurrencyDTO): CandidateRowRateChoice | null => {
        const typed = typedRates[currency];
        if (typed === undefined) {
            const fallback = defaultFor(currency);
            return fallback ? { rate: fallback.rate, date: fallback.fetched_at } : null;
        }
        const value = Number(typed.text);
        return typed.text.trim() !== "" && Number.isFinite(value) && value > 0 ? { rate: value, date: typed.at } : null;
    };
    const rowRate = (supplier: CompareSupplier): CandidateRowRateChoice | null => {
        if (supplier.currency === "IDR") return null;
        // The backend ignores a merge's rate and date; a fixed date keeps the retry payload stable.
        if (supplier.merge_draft) return { rate: supplier.merge_draft.exchange_rate, date: openedAt };
        return newDraftRate(supplier.currency);
    };
    return { foreignCurrencies, rateTextFor, rowRate };
}

/** Where Add To PO goes for this supplier: the merge draft keeps its own rate (D4, 2026-10-23). */
export function MergeDraftNote({ mergeDraft, currency }: { mergeDraft: CompareSupplier["merge_draft"]; currency: SupplierCurrencyDTO }) {
    if (!mergeDraft) return null;
    return <span className="text-[10px] text-muted-foreground">
        {currency === "IDR" ? `Masuk ke draft ${mergeDraft.slug}` : `Masuk ke draft ${mergeDraft.slug} · kurs draft ${formatExchangeRate(mergeDraft.exchange_rate)}`}
    </span>;
}

type Props = {
    currency: Exclude<SupplierCurrencyDTO, "IDR">;
    value: string;
    onChange: (value: string) => void;
};

/** Negotiated rate per foreign currency for a new draft; suppliers that merge into a draft keep that draft's rate. */
function CandidateRateInput({ currency, value, onChange }: Props) {
    const id = `candidate-rate-${currency}`;
    return <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">{`Kurs ${currency} (draft baru)`}</label>
        <Input id={id} aria-label={`Kurs kesepakatan ${currency}`} type="number" step="any" inputMode="decimal"
            value={value} onChange={(event) => onChange(event.target.value)} className="h-8 w-32 text-xs" />
    </div>;
}

/** One rate input per foreign currency, above the supplier table. */
export function CandidateRateInputs({ currencies, rateTextFor, onChange }: {
    currencies: Array<Exclude<SupplierCurrencyDTO, "IDR">>;
    rateTextFor: (currency: SupplierCurrencyDTO) => string;
    onChange: (currency: SupplierCurrencyDTO, value: string) => void;
}) {
    if (currencies.length === 0) return null;
    return <div className="flex flex-wrap gap-4">
        {currencies.map((currency) => (
            <CandidateRateInput key={currency} currency={currency} value={rateTextFor(currency)} onChange={(value) => onChange(currency, value)} />
        ))}
    </div>;
}
