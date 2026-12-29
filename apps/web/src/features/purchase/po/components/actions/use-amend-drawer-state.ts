import { useCallback, useEffect, useMemo, useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseSplitTermsBModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import { calculateAmendTotals, calculateSplitTotals, rebalanceAmendTerms, rescaleAmendTerms, summarizeAmendTerms, type AmendTermRow, type SplitChargeMode } from "@/features/purchase/po/po-amend-calc";
import type { ChargeMasterLookup } from "@/features/purchase/po/po-charge-preview";
import { previewChargeAmounts } from "@/features/purchase/po/po-charge-scope";
import { parseQuantityText } from "@/features/purchase/po/revision/amend-split-ab-form.schema";
import { amendQtyError, amendStateFromDetail, chargesFromState, isSplitState, previewAmendCharges, type AmendChargeRow, type AmendLine, type AmendState, type SplitFixedChargeRow } from "./amend-form";

const pad = (value: number): string => String(value).padStart(2, "0");
// Local calendar day (Jakarta users), not the UTC day that toISOString() would give before 07:00 WIB.
const today = (): string => {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
// Effective quantity of a line after the typed ordered quantity (hotfix 2026-11-04); an invalid text keeps the stored one.
const lineEffectiveQty = (line: AmendLine): number => {
    const typed = Number(line.qty);
    return line.qty.trim() !== "" && Number.isFinite(typed) && typed > 0 ? typed - line.cancelledQty : line.effectiveQty;
};
const masterRateFor = (rates: ResponseExchangeRateDTO | undefined, currency: SupplierCurrencyDTO): number | undefined =>
    currency === "IDR" ? 1 : rates?.rates[currency];

const NO_MASTERS: ChargeMasterLookup = new Map();

// `masters` are the active charge categories: they let the preview follow the master pair of a discount (po-discount BR8).
export function useAmendDrawerState({ open, po, rates, locked = false, masters = NO_MASTERS, saved }: { open: boolean; po: ResponsePurchaseOrderDTO; rates: ResponseExchangeRateDTO | undefined; locked?: boolean; masters?: ChargeMasterLookup; saved?: { source: ResponsePurchaseOrderDTO; state: AmendState; termsTouched: boolean } }) {
    const [source, setSource] = useState(saved?.source ?? po);
    const initial = useMemo(() => amendStateFromDetail(source), [source]);
    const [state, setState] = useState<AmendState>(saved?.state ?? initial);
    // After a currency switch, terms follow the original shares until the user edits a term themselves.
    const [termsTouched, setTermsTouched] = useState(saved?.termsTouched ?? false);

    // Reset when the drawer opens or the PO data changes; TanStack Query structural sharing keeps `po`
    // referentially stable across refetches that return identical data, so in-progress edits survive them.
    useEffect(() => {
        if (!open || locked) return;
        setSource(po);
        setState(amendStateFromDetail(po));
        setTermsTouched(false);
    }, [open, po]);

    const currencyChanged = state.currency !== initial.currency;
    // The typed rate is the negotiated rate (2026-10-23); IDR is always 1.
    const typedRate = state.currency === "IDR" ? 1 : Number(state.exchangeRate);
    const rate = state.exchangeRate.trim() !== "" && Number.isFinite(typedRate) && typedRate > 0 ? typedRate : undefined;
    const rateUnavailable = rate === undefined;
    const rateChanged = currencyChanged || rate !== source.exchange_rate;
    const before = calculateAmendTotals(initial.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: l.initialPrice })), chargesFromState(initial.charges), source.exchange_rate);
    const afterCharges = previewAmendCharges(initial, state, masters);
    const afterLines = state.lines.map((l) => ({ effectiveQty: lineEffectiveQty(l), unitPrice: Number(l.price) || 0 }));
    const after = calculateAmendTotals(afterLines, afterCharges, typeof rate === "number" ? rate : 0);
    // Amount of each charge row in the PO currency, for the minus sign of a discount row (N6).
    const chargeRows: AmendChargeRow[] = previewChargeAmounts(after.subtotal, afterCharges, typeof rate === "number" ? rate : 0)
        .map((row, index) => ({ ...row, discount: afterCharges[index]?.treatment === "DISCOUNT" }));

    // Totals move → rebalance through the last unlocked term; right after a currency switch the original shares are rescaled.
    const initialTerms = initial.terms;
    // Payment terms are owed to the supplier: they balance against the supplier payable, not the cash-out total.
    const beforeTotal = before.supplierPayable;
    const afterTotal = after.supplierPayable;
    useEffect(() => {
        if (locked) return;
        setState((current) => ({
            ...current,
            terms: currencyChanged && !termsTouched
                ? rescaleAmendTerms(initialTerms, beforeTotal, afterTotal)
                : rebalanceAmendTerms(current.terms, afterTotal, current.expectedDeliveryDate || today()),
        }));
    }, [afterTotal, beforeTotal, currencyChanged, initialTerms, termsTouched, locked]);

    // BR24, BR28: a split moves quantity to PO B. The values are a client hint; the server computes them at the approve.
    const splitMode = isSplitState(state.lines);
    const rateForSplit = typeof rate === "number" ? rate : 0;
    const split = !splitMode ? null : calculateSplitTotals({
        lines: state.lines.map((line) => ({ effectiveQty: lineEffectiveQty(line), unitPrice: Number(line.price) || 0, splitQty: parseQuantityText(line.splitQty) })),
        charges: afterCharges.map((charge, index) => ({ ...charge, slug: state.charges[index]?.slug })),
        modes: state.splitCharges, rate: rateForSplit, currency: state.currency,
    });
    const fixedChargeRows: SplitFixedChargeRow[] = state.charges.flatMap((charge) => {
        if (charge.charge_type !== "FIXED" || charge.slug === undefined) return [];
        const share = split?.chargeShares.find((row) => row.slug === charge.slug);
        const amount = Number(charge.value) || 0;
        return [{ slug: charge.slug, label: charge.label, amount, a: share?.a ?? amount, b: share?.b ?? 0, mode: state.splitCharges[charge.slug] ?? "KEEP_ON_A" }];
    });
    const payableB = split?.b.supplierPayable ?? 0;
    useEffect(() => {
        if (locked || state.termsB.mode !== "MANUAL") return;
        setState((current) => ({ ...current, termsB: { ...current.termsB, rows: rebalanceAmendTerms(current.termsB.rows, payableB, current.expectedDeliveryDate || today()) } }));
    }, [payableB, state.termsB.mode, locked]);
    const setChargeMode = (slug: string, mode: SplitChargeMode) => setState((current) => ({ ...current, splitCharges: { ...current.splitCharges, [slug]: mode } }));
    const setTermsBMode = (mode: PurchaseSplitTermsBModeDTO) => setState((current) => ({
        ...current,
        termsB: { mode, rows: mode === "MANUAL" && current.termsB.rows.length === 0 ? [{ amount: payableB, due_date: current.expectedDeliveryDate || today(), locked: false }] : current.termsB.rows },
    }));
    const updateTermsB = (next: (rows: AmendTermRow[]) => AmendTermRow[]) => setState((current) => ({
        ...current,
        termsB: { ...current.termsB, rows: rebalanceAmendTerms(next(current.termsB.rows), payableB, current.expectedDeliveryDate || today()) },
    }));

    const patch = (next: Partial<AmendState>) => setState((current) => ({ ...current, ...next,
        ...(next.poDate !== undefined && next.poDate !== current.storedPoDate && current.numberMode === "AUTOMATIC" ? { numberMode: "KEEP" as const } : {}),
    }));
    const changeCurrency = (currency: SupplierCurrencyDTO) => {
        setTermsTouched(false);
        setState((current) => {
        const back = currency === initial.currency;
        const master = masterRateFor(rates, currency);
        return {
            ...current,
            currency,
            exchangeRate: back ? String(source.exchange_rate) : master !== undefined && master > 0 ? String(master) : "",
            lines: current.lines.map((line) => ({ ...line, price: back ? String(line.initialPrice) : "", syncMasterPrice: false })),
            ...(back ? { terms: initial.terms } : {}),
        };
        });
    };
    const updateTerms = (next: (terms: AmendTermRow[]) => AmendTermRow[]) => {
        setTermsTouched(true);
        setState((current) => ({
            ...current,
            terms: rebalanceAmendTerms(next(current.terms), afterTotal, current.expectedDeliveryDate || today()),
        }));
    };
    const reset = (fresh: ResponsePurchaseOrderDTO) => {
        setSource(fresh);
        setState(amendStateFromDetail(fresh));
        setTermsTouched(false);
    };
    const restore = useCallback((original: ResponsePurchaseOrderDTO, savedState: AmendState, touched = false) => {
        setSource(original);
        setState(savedState);
        setTermsTouched(touched);
    }, []);

    return {
        source, initial, state, patch, changeCurrency, updateTerms, reset, restore, termsTouched,
        currencyChanged, rate, rateChanged, rateUnavailable, masterRate: masterRateFor(rates, state.currency), before, after, chargeRows,
        // A currency switch always changes the IDR total, even when the numeric total happens to match.
        // The server compares both totals; IDR rounds per part, so it can move while the PO-currency total does not.
        totalChanged: rateChanged || after.total !== before.total || after.totalIdr !== before.totalIdr,
        supplierPayableChanged: rateChanged || after.supplierPayable !== before.supplierPayable || after.supplierPayableIdr !== before.supplierPayableIdr,
        termSummary: summarizeAmendTerms(state.terms, after.supplierPayable),
        splitMode, split, fixedChargeRows, payableB, setChargeMode, setTermsBMode, updateTermsB,
        termsBSummary: summarizeAmendTerms(state.termsB.rows, payableB),
        categoriesMissing: state.charges.some((charge) => charge.category_slug === ""),
        pricesMissing: state.lines.some((line) => line.price.trim() === "" || !Number.isFinite(Number(line.price))),
        qtyErrors: state.lines.map((line) => amendQtyError(line.qty, line.minQty)),
        hasPaid: initial.terms.some((term) => term.locked),
        newTermDueDate: () => state.expectedDeliveryDate || today(),
        // BR7: a sync writes the price and the PO currency to the link, so no currency guard applies.
        syncHint: `Mata uang harga master menjadi ${state.currency}`,
    };
}
