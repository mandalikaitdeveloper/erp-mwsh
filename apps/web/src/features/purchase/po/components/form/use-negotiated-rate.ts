import { useCallback, useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const localDay = (now: Date): string =>
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/**
 * The draft rate is negotiated with the supplier (2026-10-23). Master prefills an empty rate only, never a
 * saved draft rate or a typed one; a currency change clears the rate so master fills it again.
 */
export function useNegotiatedRate(
    form: UseFormReturn<PurchaseOrderFormValues>,
    { currency, isForeignCurrency, masterRate, rates }: {
        currency: PurchaseOrderFormValues["currency"];
        isForeignCurrency: boolean;
        masterRate: number | undefined;
        rates: ResponseExchangeRateDTO | undefined;
    },
) {
    const lastCurrency = useRef(form.getValues("currency"));
    useEffect(() => {
        if (lastCurrency.current !== undefined && lastCurrency.current !== currency) {
            form.setValue("exchange_rate", undefined);
            form.setValue("exchange_rate_date", null);
        }
        lastCurrency.current = currency;
    }, [currency, form]);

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
    return { applyMasterRate, markRateTyped };
}
