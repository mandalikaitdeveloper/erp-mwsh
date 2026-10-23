import { useCallback, useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const localDay = (now: Date): string =>
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/**
 * The draft rate is negotiated with the supplier (2026-10-23). Master prefills an empty rate only, never a
 * saved draft rate or a typed one; a user currency change clears the rate so master fills it again.
 */
export function useNegotiatedRate(
    form: UseFormReturn<PurchaseOrderFormValues>,
    { isForeignCurrency, masterRate, rates }: {
        isForeignCurrency: boolean;
        masterRate: number | undefined;
        rates: ResponseExchangeRateDTO | undefined;
    },
) {
    // Only a user currency change (select or supplier pick) clears the rate. A form.reset from server data
    // (409 reload) brings currency and rate together and must keep both (Codex r1 B-F1).
    const clearRateForNewCurrency = useCallback(() => {
        form.setValue("exchange_rate", undefined);
        form.setValue("exchange_rate_date", null);
    }, [form]);

    const applyMasterRate = useCallback(() => {
        if (masterRate === undefined || !rates) return;
        form.setValue("exchange_rate", String(masterRate), { shouldDirty: true, shouldValidate: true });
        form.setValue("exchange_rate_date", new Date(rates.fetched_at).toISOString().slice(0, 10));
    }, [form, masterRate, rates]);
    useEffect(() => {
        if (isForeignCurrency && masterRate !== undefined && !form.getValues("exchange_rate")) applyMasterRate();
    }, [form, masterRate, isForeignCurrency, applyMasterRate]);

    // A typed rate is dated on the local day it was agreed (N5).
    const markRateTyped = useCallback(() => form.setValue("exchange_rate_date", localDay(new Date())), [form]);
    return { applyMasterRate, markRateTyped, clearRateForNewCurrency };
}
