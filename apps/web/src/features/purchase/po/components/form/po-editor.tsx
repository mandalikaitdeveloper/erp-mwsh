import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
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
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useDebounce } from "@/shared/hooks";
import {
    PurchaseOrderFormSchema,
    type PurchaseOrderFormOutput,
    type PurchaseOrderFormValues,
} from "./po.form.schema";
import { buildDefaultValues, defaultLine } from "./po-editor-defaults";
import { PoLineEditor } from "./po-line-editor";
import { PoConflictNotice } from "./po-conflict-notice";
import { useSupplierRmSubmitGuard } from "./use-supplier-rm-submit-guard";
import { POChargesEditor } from "./po-charges-editor";
import { POPaymentTermsEditor } from "./po-payment-terms-editor";
import { supplierMatchesPurchaseOrderCategory, type PurchaseOrderCategory } from "../../po-permissions";

type SupplierOption = {
    slug: string;
    code: string | null;
    name: string;
    currency: NonNullable<PurchaseOrderFormValues["currency"]>;
    is_fragrance: boolean;
    source: "LOCAL" | "IMPORT";
};

function useSupplierCurrencySync(
    form: UseFormReturn<PurchaseOrderFormValues, undefined, PurchaseOrderFormOutput>,
    category?: PurchaseOrderCategory,
) {
    const [supplierSearch, setSupplierSearch] = useState("");
    const [selectedSupplierOption, setSelectedSupplierOption] = useState<SupplierOption>();
    const debouncedSupplierSearch = useDebounce(supplierSearch, 300);
    const supplierParams = { take: 50, search: debouncedSupplierSearch || undefined };
    const generalSuppliers = useQuery({ ...supplierQueries.list(supplierParams), enabled: category === undefined });
    const scopedSuppliers = useQuery({
        ...poQueries.supplierOptions({ category: category ?? "LOCAL", search: debouncedSupplierSearch || undefined }),
        enabled: category !== undefined,
    });
    const suppliers = useMemo<SupplierOption[]>(() => {
        const general = (generalSuppliers.data?.items ?? []).map((supplier) => ({ ...supplier, is_fragrance: false }));
        const available = category ? scopedSuppliers.data ?? [] : general;
        return category ? available.filter((supplier) => supplierMatchesPurchaseOrderCategory(supplier, category)) : available;
    }, [category, generalSuppliers.data?.items, scopedSuppliers.data]);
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

    // Currency is supplier-derived; clear stale exchange data when returning to IDR.
    useEffect(() => {
        if (!selectedSupplier || form.getValues("currency") === selectedSupplier.currency) return;
        form.setValue("currency", selectedSupplier.currency);
        if (selectedSupplier.currency === "IDR") {
            form.setValue("exchange_rate", undefined);
            form.setValue("exchange_rate_date", null);
        }
    }, [form, selectedSupplier]);

    useEffect(() => {
        if (isForeignCurrency && hasMasterRate && rates) {
            form.setValue("exchange_rate", masterRate);
            form.setValue("exchange_rate_date", rates.fetched_at);
        }
    }, [form, hasMasterRate, isForeignCurrency, masterRate, rates]);

    return {
        suppliers,
        selectedSupplier,
        suppliersLoading: category ? scopedSuppliers.isLoading : generalSuppliers.isLoading,
        suppliersError: category ? scopedSuppliers.isError : generalSuppliers.isError,
        refetchSuppliers: category ? scopedSuppliers.refetch : generalSuppliers.refetch,
        setSupplierSearch,
        supplierSlug,
        currency,
        rates,
        ratesLoading,
        ratesError,
        isForeignCurrency,
        masterRate,
        hasMasterRate,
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

    const form = useForm<PurchaseOrderFormValues, undefined, PurchaseOrderFormOutput>({
        resolver: zodResolver(PurchaseOrderFormSchema),
        defaultValues,
    });
    const {
        suppliers, selectedSupplier, suppliersLoading, suppliersError, refetchSuppliers, setSupplierSearch,
        supplierSlug, currency, rates, ratesLoading, ratesError, isForeignCurrency,
        masterRate, hasMasterRate,
    } = useSupplierCurrencySync(form, category);
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "items",
    });
    const { onSupplierRmTransitionChange, blockSubmitWhileTransitioning } = useSupplierRmSubmitGuard(form, fields);
    const supplierMasterOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));

    const supplierOptions = selectedSupplier && !supplierMasterOptions.some((option) => option.value === selectedSupplier.slug)
        ? [{ value: selectedSupplier.slug, label: [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") }, ...supplierMasterOptions]
        : supplierMasterOptions;
    const items = form.watch("items");
    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const foreignRateUnavailable = isForeignCurrency && !ratesLoading && (!hasMasterRate || Boolean(ratesError));
    const displayCurrency = currency || "IDR";
    const calculatedGrandTotal = items.reduce((total, item) => {
        const quantity = item.ordered_qty;
        const price = item.unit_price;
        const lineTotal = typeof quantity === "number" && typeof price === "number" && Number.isFinite(quantity) && Number.isFinite(price)
            ? quantity * price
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
    const grandTotalIdrDisplay = masterRate !== undefined
        ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 }).format(grandTotal * masterRate)
        : null;

    const addLine = () => {
        append(defaultLine());
    };
    const removeLine = (index: number) => {
        if (fields.length > 1) remove(index);
    };
    const onSubmit = async (values: PurchaseOrderFormOutput) => {
        if (blockSubmitWhileTransitioning()) return;
        if (foreignRateUnavailable) {
            form.setError("exchange_rate", { message: `Kurs master untuk ${currency} tidak tersedia. Tidak dapat menyimpan PO.` });
            return;
        }
        const payload = {
            ...values,
            // BE distinguishes absent=keep from explicit null=clear for the header
            // expected_delivery_date (po.service.ts replaceDraft), so a freshly
            // emptied picker must round-trip as null — spreading undefined would
            // drop the key and the old date would survive the edit.
            expected_delivery_date: values.expected_delivery_date ?? null,
            charges: values.charges?.map((charge) => ({
                label: charge.label,
                charge_type: charge.charge_type,
                ...(charge.charge_type === "PERCENT"
                    ? { percent_value: Number(charge.percent_value ?? 0) }
                    : { fixed_amount: Number(charge.fixed_amount ?? 0) }),
            })),
            payment_terms: values.payment_terms?.map(({ slug: _slug, ...term }) => ({
                ...term,
                percent_of_total: Number(term.percent_of_total),
            })),
            items: values.items.map((item) => {
                const allocatedQty = (item.allocations ?? []).reduce(
                    (sum, allocation) => sum + Number(allocation.allocated_qty ?? 0),
                    0,
                );
                return {
                    item_slug: item.item_slug,
                    rm_slug: item.rm_slug,
                    ordered_qty: item.ordered_qty,
                    // Backend invariant: ordered_qty = manual_qty + sum(allocations).
                    // Reconcile here so a manual (no allocation) line passes without
                    // forcing the buyer to hand-juggle two qty fields.
                    manual_qty: Number(item.ordered_qty) - allocatedQty,
                    unit_price: item.unit_price,
                    expected_delivery_date: item.expected_delivery_date ?? null,
                    notes: item.notes ?? null,
                    override_reason: item.override_reason ?? null,
                    sync_master_price: item.sync_master_price,
                    allocations: item.allocations,
                };
            }),
        };
        try {
            const saved = initial
                ? await replace.mutateAsync({
                    slug: initial.slug,
                    body: { ...payload, expected_version: knownVersion ?? initial.version },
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
                        </div>

                        {isForeignCurrency && (
                            <div className="rounded-md border border-border bg-muted/40 p-3">
                                <div>
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                        Kurs {currency} — supplier ini menggunakan mata uang non-IDR
                                    </p>
                                </div>
                                {ratesLoading && <p className="mt-2 text-xs text-muted-foreground">Memuat kurs master...</p>}
                                {!ratesLoading && masterRate !== undefined && rates && (
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        Kurs master: <span className="font-mono text-foreground">1 {currency} = Rp{masterRate.toLocaleString("id-ID")}</span> · {rates.fetched_at.toLocaleDateString("id-ID")}
                                        {rates.stale && <span className="ml-2 text-warning">Data kurs sudah kedaluwarsa.</span>}
                                    </p>
                                )}
                                {foreignRateUnavailable && <p className="mt-2 text-xs text-destructive">Kurs master untuk {currency} tidak tersedia. Tidak dapat menyimpan PO.</p>}
                            </div>
                        )}

                        <div className="flex flex-col gap-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Baris PO</p>
                            {fields.map((field, index) => (
                                <PoLineEditor
                                    key={field.id}
                                    index={index}
                                    onRemove={fields.length > 1 ? () => removeLine(index) : undefined}
                                    selectedRmSlugs={items.map((item) => item.rm_slug)}
                                    currency={displayCurrency}
                                    exchangeRate={hasMasterRate ? masterRate : undefined}
                                    supplierSlug={supplierSlug || undefined}
                                    isEditing={Boolean(initial)}
                                    lineId={field.id}
                                    onSupplierRmTransitionChange={onSupplierRmTransitionChange}
                                />
                            ))}
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addLine}>
                                + Tambah Baris
                            </Button>
                            <POChargesEditor subtotal={subtotal} currency={displayCurrency} />
                            <POPaymentTermsEditor grandTotal={grandTotal} currency={displayCurrency} />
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
        </Form>
    );
}
