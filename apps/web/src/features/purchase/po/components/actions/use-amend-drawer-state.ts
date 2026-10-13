import { useEffect, useMemo, useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import { calculateAmendTotals, rebalanceAmendTerms, rescaleAmendTerms, summarizeAmendTerms, type AmendTermRow } from "../../po-amend-calc";
import { amendStateFromDetail, chargesFromState, type AmendState } from "./amend-form";

const today = (): string => new Date().toISOString().slice(0, 10);
const masterRateFor = (rates: ResponseExchangeRateDTO | undefined, currency: SupplierCurrencyDTO): number | undefined =>
    currency === "IDR" ? 1 : rates?.rates[currency];

export function useAmendDrawerState({ open, po, rates }: { open: boolean; po: ResponsePurchaseOrderDTO; rates: ResponseExchangeRateDTO | undefined }) {
    const [source, setSource] = useState(po);
    const initial = useMemo(() => amendStateFromDetail(source), [source]);
    const [state, setState] = useState<AmendState>(initial);

    // Reset when the drawer opens or the PO data changes; TanStack Query structural sharing keeps `po`
    // referentially stable across refetches that return identical data, so in-progress edits survive them.
    useEffect(() => {
        if (!open) return;
        setSource(po);
        setState(amendStateFromDetail(po));
    }, [open, po]);

    const currencyChanged = state.currency !== initial.currency;
    const rate = currencyChanged ? masterRateFor(rates, state.currency) : source.exchange_rate;
    const rateUnavailable = currencyChanged && !(typeof rate === "number" && rate > 0);
    const before = calculateAmendTotals(initial.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: l.initialPrice })), chargesFromState(initial.charges), source.exchange_rate);
    const after = calculateAmendTotals(state.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: Number(l.price) || 0 })), chargesFromState(state.charges), typeof rate === "number" ? rate : 0);

    // Totals move → rebalance through the last unlocked term; a currency switch rescales the original shares instead.
    const initialTerms = initial.terms;
    const beforeTotal = before.total;
    const afterTotal = after.total;
    useEffect(() => {
        setState((current) => ({
            ...current,
            terms: currencyChanged
                ? rescaleAmendTerms(initialTerms, beforeTotal, afterTotal)
                : rebalanceAmendTerms(current.terms, afterTotal, current.expectedDeliveryDate || today()),
        }));
    }, [afterTotal, beforeTotal, currencyChanged, initialTerms]);

    const patch = (next: Partial<AmendState>) => setState((current) => ({ ...current, ...next }));
    const changeCurrency = (currency: SupplierCurrencyDTO) => setState((current) => {
        const back = currency === initial.currency;
        return {
            ...current,
            currency,
            lines: current.lines.map((line) => ({ ...line, price: back ? String(line.initialPrice) : "", syncMasterPrice: false })),
            ...(back ? { terms: initial.terms } : {}),
        };
    });
    const updateTerms = (next: (terms: AmendTermRow[]) => AmendTermRow[]) => setState((current) => ({
        ...current,
        terms: rebalanceAmendTerms(next(current.terms), afterTotal, current.expectedDeliveryDate || today()),
    }));
    const reset = (fresh: ResponsePurchaseOrderDTO) => {
        setSource(fresh);
        setState(amendStateFromDetail(fresh));
    };

    const supplierCurrency = source.supplier.currency;
    return {
        source, initial, state, patch, changeCurrency, updateTerms, reset,
        currencyChanged, rate, rateUnavailable, before, after,
        totalChanged: after.total !== before.total,
        termSummary: summarizeAmendTerms(state.terms, after.total),
        pricesMissing: state.lines.some((line) => line.price.trim() === "" || !Number.isFinite(Number(line.price))),
        hasPaid: initial.terms.some((term) => term.locked),
        newTermDueDate: () => state.expectedDeliveryDate || today(),
        syncDisabledReason: supplierCurrency === undefined ? "Mata uang supplier tidak diketahui"
            : supplierCurrency !== state.currency ? `Mata uang PO berbeda dari mata uang supplier (${supplierCurrency})` : null,
    };
}
