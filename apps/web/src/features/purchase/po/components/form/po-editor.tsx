import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { PoCurrencySelect } from "./po-currency-select";
import { PoExchangeRatePanel } from "./po-exchange-rate-panel";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Card, CardContent } from "@/components/ui/card";
import { errorAtom, notificationAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useFormPurchaseOrder } from "../../use.po";
import { poQueries } from "../../po.queries";
import { useWarehouseQuery } from "@/features/warehouse/use.warehouse";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useDebounce } from "@/shared/hooks";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { destinationWarehouseOptions, linesAllPaired } from "./po-destination";
import { toPurchaseOrderRequest } from "./po-form-payload";
import { purchaseOrderFormPath } from "./po-form-path";
import { buildDefaultValues, defaultLine } from "./po-editor-defaults";
import { PoLineEditor } from "./po-line-editor";
import { PoConflictNotice } from "./po-conflict-notice";
import { PoCorrectionProvider, itemPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { useSupplierRmSubmitGuard } from "./use-supplier-rm-submit-guard";
import { type PurchaseOrderCategory } from "../../po-permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseSupplierReadPermission } from "@erp/shared/rbac/purchase-capabilities";
import { usePurchaseOrderSupplierOptions } from "../../use.po-supplier-options";

type SupplierOption = {
    slug: string;
    code: string | null;
    name: string;
    currency: NonNullable<PurchaseOrderFormValues["currency"]>;
    is_fragrance: boolean;
    source: "LOCAL" | "IMPORT";
};

function useSupplierCurrencySync(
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

    // Reset to the supplier currency only when the supplier changes; a user-chosen currency survives re-renders.
    const lastSupplierSlug = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!selectedSupplier || lastSupplierSlug.current === selectedSupplier.slug) return;
        const isInitialEdit = lastSupplierSlug.current === undefined && form.getValues("supplier_currency") !== undefined;
        lastSupplierSlug.current = selectedSupplier.slug;
        form.setValue("supplier_currency", selectedSupplier.currency);
        if (!isInitialEdit) form.setValue("currency", selectedSupplier.currency);
    }, [form, selectedSupplier]);
    const lastCurrency = useRef(form.getValues("currency"));
    useEffect(() => {
        // A new currency needs a new rate: clear it so the master prefill below runs again.
        if (lastCurrency.current !== undefined && lastCurrency.current !== currency) {
            form.setValue("exchange_rate", undefined);
            form.setValue("exchange_rate_date", null);
        }
        lastCurrency.current = currency;
    }, [currency, form]);

    // Prefill an empty rate from master, never over a saved draft rate or a typed one (negotiated, 2026-10-23).
    const applyMasterRate = useCallback(() => {
        if (masterRate === undefined || !rates) return;
        form.setValue("exchange_rate", String(masterRate), { shouldDirty: true, shouldValidate: true });
        form.setValue("exchange_rate_date", new Date(rates.fetched_at).toISOString().slice(0, 10));
    }, [form, masterRate, rates]);
    useEffect(() => {
        if (isForeignCurrency && hasMasterRate && !form.getValues("exchange_rate")) applyMasterRate();
    }, [form, hasMasterRate, isForeignCurrency, applyMasterRate]);
    // A typed rate is dated on the local day it was agreed (N5).
    const markRateTyped = useCallback(() => {
        const now = new Date();
        form.setValue("exchange_rate_date", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`);
    }, [form]);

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
    };
}

export function PurchaseOrderEditor({
    initial,
    category,
    onSaved,
}: {
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategory;
    onSaved?: (po: ResponsePurchaseOrderDTO) => void;
}) {
    const { create, replace } = useFormPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();
    const [conflict, setConflict] = useState(false);
    const [reloading, setReloading] = useState(false);
    const reloadRequest = useRef(0);
    // Authoritative `expected_version` for the next mutation. Starts from the
    // `initial` prop but is bumped after a 409 reload so a resubmit does not
    // immediately go stale again with the prop's original value.
    const [knownVersion, setKnownVersion] = useState<number | undefined>(initial?.version);
    const defaultValues = useMemo<PurchaseOrderFormValues>(() => buildDefaultValues(initial), [initial]);

    const form = useForm<PurchaseOrderFormValues>({
        resolver: zodResolver(PurchaseOrderFormSchema),
        defaultValues,
    });
    const {
        suppliers, selectedSupplier, suppliersLoading, suppliersError, refetchSuppliers, setSupplierSearch,
        supplierSlug, currency, rates, ratesLoading, ratesError, isForeignCurrency,
        masterRate, hasMasterRate, applyMasterRate, markRateTyped,
    } = useSupplierCurrencySync(form, category);
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "items",
    });
    const { onSupplierRmTransitionChange, blockSubmitWhileTransitioning } = useSupplierRmSubmitGuard(form, fields);
    const warehouseQuery = useWarehouseQuery({ type: "RAW_MATERIAL", take: 100, sortBy: "name", sortOrder: "asc" });
    const fgWarehouseQuery = useWarehouseQuery({ type: "FINISH_GOODS", stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" });
    // README handover-to-fg BR1: FG warehouses only when every line is a paired RM. A primitive flag keeps the
    // options stable while a user types in a line (the items array changes on every keystroke).
    const allPaired = linesAllPaired((form.watch("items") ?? []).map((line) => ({ rm_slug: line.rm_slug, paired_fg: line.paired_fg ?? null })));
    const warehouseOptions = useMemo(() => destinationWarehouseOptions(
        warehouseQuery.data.filter((warehouse) => warehouse.stock_role !== "QC_INCOMING"),
        fgWarehouseQuery.data.filter((warehouse) => !warehouse.type.includes("RAW_MATERIAL")),
        allPaired,
    ), [warehouseQuery.data, fgWarehouseQuery.data, allPaired]);
    const supplierMasterOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));

    const supplierOptions = selectedSupplier && !supplierMasterOptions.some((option) => option.value === selectedSupplier.slug)
        ? [{ value: selectedSupplier.slug, label: [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") }, ...supplierMasterOptions]
        : supplierMasterOptions;
    const items = form.watch("items");
    // form.watch() returns the same array mutated in place, so a memo keyed on it never refreshes.
    // The editor already re-renders on every change; snapshot the rows each render instead.
    const correctionSlice = { items: items.map((item) => ({ ...item })) };
    const applyCorrection = useMemo(() => itemPatchSetter(form.setValue), [form.setValue]);
    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const foreignRateUnavailable = isForeignCurrency && !ratesLoading && (!hasMasterRate || Boolean(ratesError));
    const rateText = useWatch({ control: form.control, name: "exchange_rate" });
    const negotiatedRate = isForeignCurrency && rateText !== undefined && rateText !== "" && Number(rateText) > 0 ? Number(rateText) : undefined;
    const displayCurrency = currency || "IDR";
    const supplierCurrency = form.watch("supplier_currency");
    const currencyMismatch = supplierCurrency !== undefined && currency !== undefined && currency !== supplierCurrency;
    const calculatedGrandTotal = items.reduce((total, item) => {
        const quantity = item.ordered_qty;
        const price = item.unit_price;
        const numericQuantity = Number(quantity);
        const numericPrice = Number(price);
        const lineTotal = Number.isFinite(numericQuantity) && Number.isFinite(numericPrice)
            ? numericQuantity * numericPrice
            : 0;
        const nextTotal = total + lineTotal;
        return Number.isFinite(lineTotal) && Number.isFinite(nextTotal) ? nextTotal : Number.NaN;
    }, 0);
    const subtotal = Number.isFinite(calculatedGrandTotal) ? calculatedGrandTotal : 0;
    const roundHalfUp2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    const chargeTotal = watchedCharges.reduce((sum, charge) => sum + roundHalfUp2(charge.charge_type === "FIXED" ? Number(charge.fixed_amount ?? 0) : subtotal * Number(charge.percent_value ?? 0) / 100), 0);
    const grandTotal = roundHalfUp2(subtotal + (Number.isFinite(chargeTotal) ? chargeTotal : 0));
    const grandTotalDisplay = new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: displayCurrency,
        maximumFractionDigits: 2,
    }).format(grandTotal);
    const grandTotalIdrDisplay = negotiatedRate !== undefined
        ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 }).format(grandTotal * negotiatedRate)
        : null;

    const addLine = () => {
        append(defaultLine());
    };
    const removeLine = (index: number) => {
        if (fields.length > 1) remove(index);
    };
    const onSubmit = async (values: PurchaseOrderFormValues) => {
        if (blockSubmitWhileTransitioning()) return;
        const parsed = PurchaseOrderFormSchema.safeParse(values);
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                const path = purchaseOrderFormPath(issue.path.map(String));
                if (path) form.setError(path, { type: "validation", message: issue.message });
            }
            return;
        }
        let payload;
        try {
            payload = toPurchaseOrderRequest(parsed.data, knownVersion ?? initial?.version);
        } catch (error) {
            if (error instanceof Error) setError({ message: error.message });
            return;
        }
        try {
            const saved = initial
                ? await replace.mutateAsync({
                    slug: initial.slug,
                    body: payload,
                })
                : await create.mutateAsync(payload);
            setNotification({ title: "Purchase Order", message: "Draft PO berhasil disimpan" });
            onSaved?.(saved);
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409) {
                setConflict(true);
                return;
            }
            const handled = handleApiFormError(error, form.setError, {
                onUnmappedIssue: (message) => setError({ message }),
                mapPath: purchaseOrderFormPath,
            });
            if (!handled) {
                const message = error instanceof Error && error.message
                    ? error.message
                    : "Gagal menyimpan PO";
                setError({ message });
            }
        }
    };

    useEffect(() => () => {
        reloadRequest.current += 1;
    }, []);

    const reloadAfterConflict = async () => {
        if (!initial) return;
        const request = ++reloadRequest.current;
        setReloading(true);
        try {
            const fresh = await queryClient.fetchQuery(poQueries.detail(initial.slug));
            if (request !== reloadRequest.current) return;
            form.reset(buildDefaultValues(fresh));
            setKnownVersion(fresh.version);
            setConflict(false);
        } finally {
            if (request === reloadRequest.current) setReloading(false);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
            <PoCorrectionProvider po={initial} slice={correctionSlice} onApply={applyCorrection}>
                <PoCorrectionPanel />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <div>
                                <EnhancedCreatableCombobox
                                    name="supplier_slug"
                                    label="Supplier"
                                    placeholder="Pilih supplier dari master data"
                                    options={supplierOptions}
                                    isLoading={suppliersLoading}
                                    isError={suppliersError}
                                    refetch={refetchSuppliers}
                                    onSearchChange={setSupplierSearch}
                                    allowCreate={false}
                                    disabled={Boolean(initial)}
                                    required
                                />
                                {form.formState.errors.supplier_slug && (
                                    <p className="text-xs text-destructive">
                                        {form.formState.errors.supplier_slug.message}
                                    </p>
                                )}
                            </div>
                            <PoCurrencySelect control={form.control} supplierCurrency={supplierCurrency} currency={currency} />
                            <div>
                                <DatePickerForm
                                    name="po_date"
                                    control={form.control}
                                    label="Tanggal PO"
                                    error={form.formState.errors.po_date}
                                    required
                                />
                            </div>
                            <div>
                                {/* Optional per contract (RequestPurchaseOrderSchema): settable
                                    at draft time so it does not require a post-publication Amend;
                                    mirrors the AmendDialog field label. clearable because the
                                    BE distinguishes absent=keep vs explicit null=clear. */}
                                <DatePickerForm
                                    name="expected_delivery_date"
                                    control={form.control}
                                    label="Perkiraan Pengiriman"
                                    placeholder="Pilih tanggal (opsional)"
                                    clearable
                                    error={form.formState.errors.expected_delivery_date}
                                />
                            </div>
                            <div>
                                <EnhancedCreatableCombobox
                                    name="destination_warehouse_slug"
                                    label="Gudang Tujuan"
                                    placeholder="Pilih gudang tujuan"
                                    options={warehouseOptions}
                                    isLoading={warehouseQuery.isLoading}
                                    isError={warehouseQuery.isError}
                                    refetch={warehouseQuery.refetch}
                                    allowCreate={false}
                                    required
                                />
                                <p className="mt-1 text-[10px] text-muted-foreground">
                                    Wajib diisi untuk menyimpan Draft PO. Gudang FG hanya tersedia bila semua item Kertas Tester (punya FG pasangan).
                                </p>
                            </div>
                        </div>

                        {isForeignCurrency && currency && <PoExchangeRatePanel currency={currency} rates={rates} ratesLoading={ratesLoading} masterRate={masterRate} unavailable={foreignRateUnavailable} negotiatedRate={negotiatedRate} onUseMaster={applyMasterRate} onRateTyped={markRateTyped} />}

                        <div className="flex flex-col gap-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Baris PO</p>
                            {fields.map((field, index) => (
                                <PoLineEditor
                                    key={field.id}
                                    index={index}
                                    onRemove={fields.length > 1 ? () => removeLine(index) : undefined}
                                    selectedRmSlugs={items.map((item) => item.rm_slug)}
                                    currency={displayCurrency}
                                    exchangeRate={negotiatedRate}
                                    supplierSlug={supplierSlug || undefined}
                                    isEditing={Boolean(initial)}
                                    lineId={field.id}
                                    onSupplierRmTransitionChange={onSupplierRmTransitionChange}
                                    currencyMismatch={currencyMismatch}
                                />
                            ))}
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addLine}>
                                + Tambah Baris
                            </Button>
                            <p className="text-right text-sm font-bold text-foreground">Total PO: {grandTotalDisplay}{grandTotalIdrDisplay && <span className="ml-2 text-muted-foreground">≈ {grandTotalIdrDisplay}</span>}</p>
                        </div>

                        <TextareaForm
                            name="notes"
                            control={form.control}
                            label="Catatan"
                            placeholder="Opsional..."
                            maxLength={500}
                        />
                    </CardContent>
                </Card>

                {conflict && (
                    <PoConflictNotice reloading={reloading} onReload={reloadAfterConflict} />
                )}

                <div className="flex items-center justify-end gap-2">
                    <Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={create.isPending || replace.isPending || conflict}>
                        {create.isPending || replace.isPending ? "Menyimpan..." : initial ? "Simpan Perubahan" : "Simpan Draft"}
                    </Button>
                </div>
            </PoCorrectionProvider>
        </Form>
    );
}
