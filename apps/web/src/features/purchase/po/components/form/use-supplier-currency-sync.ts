import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useDebounce } from "@/shared/hooks";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseSupplierReadPermission } from "@erp/shared/rbac/purchase-capabilities";
import { usePurchaseOrderSupplierOptions } from "../../use.po-supplier-options";
import type { PurchaseOrderCategory } from "../../po-permissions";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { supplierCurrencyDefaults } from "./po-editor-defaults";
import { useNegotiatedRate } from "./use-negotiated-rate";

type SupplierOption = {
    slug: string;
    code: string | null;
    name: string;
    currency: NonNullable<PurchaseOrderFormValues["currency"]>;
    is_fragrance: boolean;
    source: "LOCAL" | "IMPORT";
};

export function useSupplierCurrencySync(
    form: UseFormReturn<PurchaseOrderFormValues>,
    category?: PurchaseOrderCategory,
) {
    const [supplierSearch, setSupplierSearch] = useState("");
    const [selectedSupplierOption, setSelectedSupplierOption] = useState<SupplierOption>();
    const debouncedSupplierSearch = useDebounce(supplierSearch, 300);
    const permissions = usePermissions();
    const canReadSupplierMaster = category === undefined
        || permissions.has(purchaseSupplierReadPermission(category));
    const supplierQuery = usePurchaseOrderSupplierOptions(
        category,
        debouncedSupplierSearch,
        canReadSupplierMaster,
    );
    const suppliers = supplierQuery.options;
    const supplierSlug = form.watch("supplier_slug");
    const selectedSupplier = suppliers.find((supplier) => supplier.slug === supplierSlug) ?? selectedSupplierOption;
    const currency = form.watch("currency");
    const { rates, isLoading: ratesLoading, error: ratesError } = useExchangeRates();
    const isForeignCurrency = currency !== undefined && currency !== "IDR";
    const rateCandidate = isForeignCurrency && rates ? rates.rates[currency] : undefined;
    const masterRate = typeof rateCandidate === "number" && Number.isFinite(rateCandidate) && rateCandidate > 0
        ? rateCandidate
        : undefined;
    const hasMasterRate = masterRate !== undefined;

    useEffect(() => {
        const supplier = suppliers.find((item) => item.slug === supplierSlug);
        if (supplier) setSelectedSupplierOption(supplier);
    }, [supplierSlug, suppliers]);

    const { applyMasterRate, markRateTyped, clearRateForNewCurrency } = useNegotiatedRate(form, { isForeignCurrency, masterRate, rates });
    const changeCurrency = useCallback((next: PurchaseOrderFormValues["currency"]) => {
        if (next !== form.getValues("currency")) clearRateForNewCurrency();
        form.setValue("currency", next);
    }, [clearRateForNewCurrency, form]);
    // Reset to the supplier currency only when the supplier changes; a user-chosen currency survives re-renders.
    const lastSupplierSlug = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!selectedSupplier || lastSupplierSlug.current === selectedSupplier.slug) return;
        const isInitialEdit = lastSupplierSlug.current === undefined && form.getValues("supplier_currency") !== undefined;
        lastSupplierSlug.current = selectedSupplier.slug;
        // BR9: a new PO starts in the supplier currency; a line compares its own link currency (BR6).
        const defaults = supplierCurrencyDefaults(selectedSupplier);
        form.setValue("supplier_currency", defaults.supplier_currency);
        if (!isInitialEdit) changeCurrency(defaults.currency);
    }, [changeCurrency, form, selectedSupplier]);

    return {
        suppliers,
        selectedSupplier,
        suppliersLoading: supplierQuery.isLoading,
        suppliersError: supplierQuery.isError,
        refetchSuppliers: supplierQuery.refetch,
        setSupplierSearch,
        supplierSlug,
        currency,
        rates,
        ratesLoading,
        ratesError,
        isForeignCurrency,
        masterRate,
        hasMasterRate,
        applyMasterRate,
        markRateTyped,
        clearRateForNewCurrency,
    };
}
