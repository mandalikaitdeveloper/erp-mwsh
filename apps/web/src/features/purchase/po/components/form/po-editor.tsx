import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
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
import { formatCurrencyAmount } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useFormPurchaseOrder } from "../../use.po";
import { useWarehouseQuery } from "@/features/warehouse/use.warehouse";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { destinationWarehouseOptions, linesAllPaired, withInactiveDestination } from "./po-destination";
import { toPurchaseOrderRequest } from "./po-form-payload";
import { purchaseOrderFormPath } from "./po-form-path";
import { answeredByChoice, incompleteKeyMessage, incompleteKeyToFormPath, parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { buildDefaultValues, defaultLine } from "./po-editor-defaults";
import { useSupplierCurrencySync } from "./use-supplier-currency-sync";
import { PoLineEditor } from "./po-line-editor";
import { POChargesEditor } from "./po-charges-editor";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { previewChargesFromForm } from "../../po-charge-preview";
import { summarizeChargeScopes } from "../../po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "../../po-discount";
import { POPaymentTermsEditor } from "./po-payment-terms-editor";
import type { PurchaseOrderEditorSection } from "./po-editor-section";
import { PoConflictNotice } from "./po-conflict-notice";
import { createConflictMessage } from "./po-create-conflict";
import { PoCorrectionProvider, itemPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { PoWizardFooter, PoWizardStepper } from "./po-wizard-chrome";
import { PoWizardSummaryStep } from "./po-wizard-summary-step";
import { RmLabelsContext, toLabelMap } from "./po-rm-labels";
import { PoUnsavedReview } from "./po-unsaved-review";
import { useStaleDraftReload } from "./use-stale-draft-reload";
import { formSubtotal } from "./po-form-subtotal";
import { WIZARD_STEP_FIELDS, nextWizardStep, previousWizardStep, wizardStepForIncompleteKey, wizardStepForPath, type PurchaseOrderWizardStep } from "./po-wizard-steps";
import { useClearWarehouseError } from "./use-clear-warehouse-error";
import { useSupplierRmSubmitGuard } from "./use-supplier-rm-submit-guard";
import { type PurchaseOrderCategory } from "../../po-permissions";

/** Present, the editor is the four-step wizard: one step shows at a time over the same form state. */
export type PurchaseOrderEditorWizard = {
    step: PurchaseOrderWizardStep;
    onStepChange: (step: PurchaseOrderWizardStep) => void;
    /** Kembali on the first step. */
    onLeave: () => void;
    onDirtyChange?: (dirty: boolean) => void;
};

export function PurchaseOrderEditor({
    initial,
    category,
    section,
    wizard,
    onSaved,
}: {
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategory;
    section?: PurchaseOrderEditorSection;
    wizard?: PurchaseOrderEditorWizard;
    onSaved?: (po: ResponsePurchaseOrderDTO) => void;
}) {
    const { create, replace } = useFormPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [conflict, setConflict] = useState(false);
    // Gate keys without a field of their own (vat, charges, unknown). The messages shown are these minus the keys the
    // current choices already answer, derived at render so a switch clears its own message (whole-branch w6b F1).
    const [incompleteKeys, setIncompleteKeys] = useState<string[]>([]);
    // Authoritative `expected_version` for the next mutation. Starts from the
    // `initial` prop but is bumped after a 409 reload so a resubmit does not
    // immediately go stale again with the prop's original value.
    const [knownVersion, setKnownVersion] = useState<number | undefined>(initial?.version);
    const rmLabels = useRef(new Map((initial?.items ?? []).map((item) => [item.rm.slug, item.rm.name]))).current;
    const defaultValues = useMemo<PurchaseOrderFormValues>(() => buildDefaultValues(initial), [initial]);

    const form = useForm<PurchaseOrderFormValues>({
        resolver: zodResolver(PurchaseOrderFormSchema),
        defaultValues,
    });
    const {
        suppliers, selectedSupplier, suppliersLoading, suppliersError, refetchSuppliers, setSupplierSearch,
        supplierSlug, currency, rates, ratesLoading, ratesError, isForeignCurrency,
        masterRate, hasMasterRate, applyMasterRate, markRateTyped, clearRateForNewCurrency,
    } = useSupplierCurrencySync(form, category);
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "items",
    });
    const { onSupplierRmTransitionChange, blockSubmitWhileTransitioning } = useSupplierRmSubmitGuard(form, fields);
    const inWizard = wizard !== undefined;
    const showStep = (id: PurchaseOrderWizardStep) => !inWizard || wizard.step === id;
    const { isDirty } = form.formState;
    useEffect(() => { wizard?.onDirtyChange?.(isDirty); }, [isDirty, wizard?.onDirtyChange]);
    // The step that owns the first field with an error, from the path the failing check itself reports. `form.formState.errors`
    // is a render snapshot and is stale inside a submit callback, so it is never read here.
    const openStepOfPath = (path: string | undefined) => {
        if (path !== undefined) wizard?.onStepChange(wizardStepForPath(path));
    };
    const warehouseQuery = useWarehouseQuery({ type: "RAW_MATERIAL", take: 100, sortBy: "name", sortOrder: "asc" });
    const fgWarehouseQuery = useWarehouseQuery({ type: "FINISH_GOODS", stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" });
    // README handover-to-fg BR1: FG warehouses only when every line is a paired RM. A primitive flag keeps the
    // options stable while a user types in a line (the items array changes on every keystroke).
    const allPaired = linesAllPaired((form.watch("items") ?? []).map((line) => ({ rm_slug: line.rm_slug, paired_fg: line.paired_fg ?? null })));
    const activeWarehouseOptions = useMemo(() => destinationWarehouseOptions(
        warehouseQuery.data.filter((warehouse) => warehouse.stock_role !== "QC_INCOMING"),
        fgWarehouseQuery.data.filter((warehouse) => !warehouse.type.includes("RAW_MATERIAL")),
        allPaired,
    ), [warehouseQuery.data, fgWarehouseQuery.data, allPaired]);
    const warehouseOptions = withInactiveDestination(
        activeWarehouseOptions,
        // The saved warehouse stays listed after another one is picked, so the buyer can go back to it.
        initial?.destination_warehouse?.slug ?? form.watch("destination_warehouse_slug") ?? "",
        initial?.destination_warehouse,
        !warehouseQuery.isLoading && !warehouseQuery.isError && !fgWarehouseQuery.isLoading && !fgWarehouseQuery.isError,
    );
    const supplierMasterOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));

    const supplierOptions = selectedSupplier && !supplierMasterOptions.some((option) => option.value === selectedSupplier.slug)
        ? [{ value: selectedSupplier.slug, label: [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") }, ...supplierMasterOptions]
        : supplierMasterOptions;
    const { reloading, failed: reloadFailed, unsaved, setUnsaved, reload: reloadAfterConflict } = useStaleDraftReload({
        form, slug: initial?.slug, rmLabels,
        labels: () => ({ supplier: toLabelMap(supplierOptions), warehouse: toLabelMap(warehouseOptions) }),
        onReloaded: (fresh) => { setKnownVersion(fresh.version); setConflict(false); },
    });
    const items = form.watch("items");
    // form.watch() returns the same array mutated in place, so a memo keyed on it never refreshes.
    // The editor already re-renders on every change; snapshot the rows each render instead.
    const correctionSlice = { items: items.map((item) => ({ ...item })) };
    const applyCorrection = useMemo(() => itemPatchSetter(form.setValue), [form.setValue]);
    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const chargeCategories = useChargeCategorySelector();
    const watchedNoCharges = useWatch({ control: form.control, name: "no_additional_charges" }) === true;
    const watchedVatExempt = useWatch({ control: form.control, name: "vat_exempt" }) === true;
    const incompleteNotes = [...new Set(incompleteKeys
        .filter((key) => !answeredByChoice(key, { noAdditionalCharges: watchedNoCharges, vatExempt: watchedVatExempt }, watchedCharges))
        .map((key) => incompleteKeyMessage(key)))];
    const foreignRateUnavailable = isForeignCurrency && !ratesLoading && (!hasMasterRate || Boolean(ratesError));
    const rateText = useWatch({ control: form.control, name: "exchange_rate" });
    const negotiatedRate = isForeignCurrency && rateText !== undefined && rateText !== "" && Number(rateText) > 0 ? Number(rateText) : undefined;
    const displayCurrency = currency || "IDR";
    const supplierCurrency = form.watch("supplier_currency");
    const calculatedGrandTotal = formSubtotal(items);
    const subtotal = Number.isFinite(calculatedGrandTotal) ? calculatedGrandTotal : 0;
    // Preview only (FD09): a discount row lowers the total; the server computes the saved totals (po-discount BR12).
    const chargePreview = summarizeChargeScopes(subtotal, previewChargesFromForm(watchedCharges, chargeCategories.bySlug), negotiatedRate ?? 1);
    const grandTotal = chargePreview.total;
    // One money format with the payment terms and the candidates: IDR whole, other currencies 2 decimals.
    // `Intl` currency style added ",00" to IDR (Node 22 and Bun), unlike the rest of the PO screens.
    const grandTotalDisplay = formatCurrencyAmount(grandTotal, displayCurrency);
    const grandTotalIdrDisplay = negotiatedRate !== undefined ? formatCurrencyAmount(chargePreview.totalIdr, "IDR") : null;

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
            let firstPath: string | undefined;
            for (const issue of parsed.error.issues) {
                const path = purchaseOrderFormPath(issue.path.map(String));
                if (path) {
                    firstPath ??= path;
                    form.setError(path, { type: "validation", message: issue.message });
                }
            }
            openStepOfPath(firstPath);
            return;
        }
        let payload;
        try {
            // The stored flags are the baseline: a flag the user did not change is left out and keeps its value (BR14).
            const storedFlags = initial ? { noAdditionalCharges: initial.no_additional_charges ?? false, vatExempt: initial.vat_exempt ?? false } : undefined;
            payload = toPurchaseOrderRequest(parsed.data, knownVersion ?? initial?.version, storedFlags);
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
            setNotification({ title: "Pesanan Pembelian (PO)", message: "Draf PO berhasil disimpan" });
            onSaved?.(saved);
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409) {
                // The version-conflict notice is true only for replace; a create 409 is a toast (BR11).
                if (initial) setConflict(true);
                else setError({ message: createConflictMessage(error) });
                return;
            }
            const incomplete = parseIncompleteKeys(error);
            if (incomplete !== null) {
                markIncomplete(incomplete);
                const firstKey = incomplete[0];
                if (firstKey !== undefined) wizard?.onStepChange(wizardStepForIncompleteKey(firstKey));
                return;
            }
            if (isDiscountExceedsError(error)) {
                form.setError("charges", { type: "server", message: DISCOUNT_EXCEEDS_MESSAGE });
                wizard?.onStepChange("charges");
                return;
            }
            let firstServerPath: string | undefined;
            const setServerError: typeof form.setError = (name, issue) => {
                firstServerPath ??= name;
                form.setError(name, issue);
            };
            const handled = handleApiFormError(error, setServerError, {
                onUnmappedIssue: (message) => setError({ message }),
                mapPath: purchaseOrderFormPath,
            });
            if (handled) openStepOfPath(firstServerPath);
            else {
                const message = error instanceof Error && error.message
                    ? error.message
                    : "Gagal menyimpan PO";
                setError({ message });
            }
        }
    };

    // Gate keys name an item by slug, never by index: the detail, the gate, and the form can order items differently (AC35).
    const markIncomplete = useCallback((keys: readonly string[]) => {
        const items = form.getValues("items");
        const withoutField: string[] = [];
        for (const key of keys) {
            const path = incompleteKeyToFormPath(key, items);
            const formPath = path === null ? null : purchaseOrderFormPath(path);
            if (formPath) form.setError(formPath, { type: "server", message: incompleteKeyMessage(key, { destinationWarehouseChosen: Boolean(form.getValues("destination_warehouse_slug")) }) });
            else withoutField.push(key);
        }
        // Keys without a field of their own (vat, charges, unknown) still reach the user as a form message (s1-F4).
        setIncompleteKeys([...new Set(withoutField)]);
    }, [form]);
    const rejectedWarehouse = initial?.destination_warehouse && (initial.completeness_missing ?? []).includes("destination_warehouse")
        ? { slug: initial.destination_warehouse.slug, message: incompleteKeyMessage("destination_warehouse", { destinationWarehouseChosen: true }) } : null;
    useClearWarehouseError(form, rejectedWarehouse);
    const missingKey = (initial?.completeness_missing ?? []).join("|");
    useEffect(() => {
        // The messages follow the server list: a reload that brings a complete PO empties it and clears them (w6b F1).
        if (missingKey) markIncomplete(missingKey.split("|"));
        else setIncompleteKeys([]);
    }, [missingKey, markIncomplete]);

    useEffect(() => {
        if (section === "charges") {
            document.getElementById("po-editor-charges")?.scrollIntoView({ behavior: "smooth" });
        } else if (section === "terms") {
            document.getElementById("po-editor-terms")?.scrollIntoView({ behavior: "smooth" });
        } else if (section === "items") {
            document.getElementById("po-editor-items")?.scrollIntoView({ behavior: "smooth" });
        }
    }, [section]);

    const goNext = async () => {
        if (!wizard || wizard.step === "summary") return;
        if (await form.trigger([...WIZARD_STEP_FIELDS[wizard.step]])) wizard.onStepChange(nextWizardStep(wizard.step));
    };
    const submitForm = form.handleSubmit(onSubmit, (errors) => openStepOfPath(Object.keys(errors)[0]));
    // Enter in a field moves to the next step. Only the summary saves, and only after a click on its Save button (QA Q1).
    const saveIntent = useRef(false);
    const onFormSubmit = (event: React.FormEvent) => {
        if (wizard && wizard.step !== "summary") {
            event.preventDefault();
            void goNext();
            return;
        }
        if (wizard) {
            if (!saveIntent.current) {
                event.preventDefault();
                return;
            }
            saveIntent.current = false;
        }
        return submitForm(event);
    };
    const summaryValues = form.getValues();

    return (
        <RmLabelsContext.Provider value={rmLabels}>
        <Form methods={form} onSubmit={onFormSubmit} className="flex flex-col gap-5">
            <PoCorrectionProvider po={initial} slice={correctionSlice} onApply={applyCorrection}>
                <PoCorrectionPanel />
                {wizard && <PoWizardStepper step={wizard.step} />}
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                        <div data-wizard-step="supplier" hidden={!showStep("supplier")} className="flex flex-col gap-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <div>
                                <EnhancedCreatableCombobox name="supplier_slug" label="Supplier" placeholder="Pilih supplier dari master data" options={supplierOptions} isLoading={suppliersLoading} isError={suppliersError} refetch={refetchSuppliers} onSearchChange={setSupplierSearch} allowCreate={false} disabled={Boolean(initial)} required />
                                {form.formState.errors.supplier_slug && <p className="text-xs text-destructive">{form.formState.errors.supplier_slug.message}</p>}
                            </div>
                            <PoCurrencySelect control={form.control} supplierCurrency={supplierCurrency} currency={currency} onUserChange={clearRateForNewCurrency} />
                            <div><DatePickerForm name="po_date" control={form.control} label="Tanggal PO" error={form.formState.errors.po_date} required /></div>
                            <div><DatePickerForm name="expected_delivery_date" control={form.control} label="Perkiraan Pengiriman" placeholder="Pilih tanggal (opsional)" clearable error={form.formState.errors.expected_delivery_date} /></div>
                            <div>
                                <EnhancedCreatableCombobox name="destination_warehouse_slug" label="Gudang Tujuan" placeholder="Pilih gudang tujuan" options={warehouseOptions} isLoading={warehouseQuery.isLoading} isError={warehouseQuery.isError} refetch={warehouseQuery.refetch} allowCreate={false} />
                                <p className="mt-1 text-[10px] text-muted-foreground">Wajib diisi untuk menyimpan Draf PO. Gudang FG hanya tersedia bila semua item Kertas Tester (punya FG pasangan).</p>
                            </div>
                        </div>

                        {isForeignCurrency && currency && <PoExchangeRatePanel currency={currency} rates={rates} ratesLoading={ratesLoading} masterRate={masterRate} unavailable={foreignRateUnavailable} negotiatedRate={negotiatedRate} onUseMaster={applyMasterRate} onRateTyped={markRateTyped} dateError={form.formState.errors.exchange_rate_date?.message} />}
                        </div>

                        <div id="po-editor-items" data-wizard-step="material" hidden={!showStep("material")} className="flex flex-col gap-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Baris PO</p>
                            {fields.map((field, index) => (
                                <PoLineEditor key={field.id} index={index} onRemove={fields.length > 1 ? () => removeLine(index) : undefined} selectedRmSlugs={items.map((item) => item.rm_slug)} currency={displayCurrency} exchangeRate={negotiatedRate} supplierSlug={supplierSlug || undefined} isEditing={Boolean(initial)} lineId={field.id} onSupplierRmTransitionChange={onSupplierRmTransitionChange} />
                            ))}
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addLine}>+ Tambah Baris</Button>
                            <p className="text-right text-sm font-bold text-foreground">Total PO: {grandTotalDisplay}{grandTotalIdrDisplay && <span className="ml-2 text-muted-foreground">≈ {grandTotalIdrDisplay}</span>}</p>
                        </div>

                        <div data-wizard-step="charges" hidden={!showStep("charges")} className="flex flex-col gap-4">
                        <div id="po-editor-charges" className="border-t border-border pt-4">
                            <POChargesEditor subtotal={subtotal} currency={displayCurrency} />
                        </div>

                        <div id="po-editor-terms" className="border-t border-border pt-4">
                            <POPaymentTermsEditor payableTotal={chargePreview.supplierPayable}currency={displayCurrency} />
                        </div>

                        <TextareaForm name="notes" control={form.control} label="Catatan" placeholder="Opsional..." maxLength={500} />
                        </div>

                        {wizard?.step === "summary" && (
                            <PoWizardSummaryStep
                                values={summaryValues}
                                initial={initial}
                                supplierLabel={selectedSupplier ? [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") : (initial?.supplier.name ?? "")}
                                warehouseOptions={warehouseOptions}
                                rmLabels={Object.fromEntries(rmLabels)}
                                totals={{ total: grandTotalDisplay, supplierPayable: formatCurrencyAmount(chargePreview.supplierPayable, displayCurrency), totalIdr: grandTotalIdrDisplay }}
                                onEditStep={wizard.onStepChange}
                            />
                        )}
                    </CardContent>
                </Card>

                {conflict && (
                    <PoConflictNotice reloading={reloading} failed={reloadFailed} onReload={reloadAfterConflict} />
                )}

                {unsaved && (
                    <PoUnsavedReview
                        differences={unsaved.differences}
                        onKeepMine={() => {
                            // Defaults stay the saved draft, so the form still counts as unsaved and the guard still warns.
                            form.reset(unsaved.mine, { keepDefaultValues: true });
                            setUnsaved(null);
                        }}
                        onDiscard={() => setUnsaved(null)}
                    />
                )}

                {incompleteNotes.length > 0 && (
                    <ul role="alert" className="flex flex-col gap-0.5 rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                        {incompleteNotes.map((note) => <li key={note}>{note}</li>)}
                    </ul>
                )}

                {wizard ? (
                    <PoWizardFooter
                        step={wizard.step}
                        onBack={() => { const previous = previousWizardStep(wizard.step); if (previous) wizard.onStepChange(previous); else wizard.onLeave(); }}
                        onNext={() => void goNext()}
                        saveLabel={initial ? "Simpan Draf" : "Buat Draf"}
                        pending={create.isPending || replace.isPending}
                        blocked={conflict}
                        onSaveIntent={() => { saveIntent.current = true; }}
                    />
                ) : (
                <div className="flex items-center justify-end gap-2">
                    <Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={create.isPending || replace.isPending || conflict}>
                        {create.isPending || replace.isPending ? "Menyimpan..." : initial ? "Simpan Perubahan" : "Simpan Draf"}
                    </Button>
                </div>
                )}
            </PoCorrectionProvider>
        </Form>
        </RmLabelsContext.Provider>
    );
}
