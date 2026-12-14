import { useEffect, useMemo, useRef, useState } from "react";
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
import { useFormPurchaseOrder } from "@/features/purchase/po/use.po";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { toPurchaseOrderRequest } from "./po-form-payload";
import { purchaseOrderFormPath } from "./po-form-path";
import { parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { buildDefaultValues, defaultLine } from "./po-editor-defaults";
import { isOutsidePoDateRange, poDateRuleHint, woMonthsFor } from "@/features/purchase/po/po-date-rule-hint";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { useSupplierCurrencySync } from "./use-supplier-currency-sync";
import { PoLineEditor } from "./po-line-editor";
import { POChargesEditor } from "./po-charges-editor";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { previewChargesFromForm, resolveChargePair } from "@/features/purchase/po/po-charge-preview";
import { summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
import { POPaymentTermsEditor } from "./po-payment-terms-editor";
import type { PurchaseOrderEditorSection } from "./po-editor-section";
import { PoConflictNotice } from "./po-conflict-notice";
import { createConflictMessage } from "./po-create-conflict";
import { PoCorrectionProvider, itemPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { PoWizardFooter, PoWizardStepper } from "./po-wizard-chrome";
import { PoWizardSummaryStep } from "./po-wizard-summary-step";
import { ItemLabelsContext, itemLabel, toLabelMap } from "./po-rm-labels";
import { PoUnsavedReview } from "./po-unsaved-review";
import { useStaleDraftReload } from "./use-stale-draft-reload";
import { formSubtotal } from "./po-form-subtotal";
import { WIZARD_STEP_FIELDS, nextWizardStep, previousWizardStep, wizardStepForIncompleteKey, wizardStepForPath, type PurchaseOrderWizardStep } from "./po-wizard-steps";
import { useIncompleteKeys } from "./use-incomplete-keys";
import { useSupplierItemSubmitGuard } from "./use-supplier-rm-submit-guard";
import { useRevalidateFieldErrors } from "./use-revalidate-field-errors";
import { type PurchaseOrderCategory } from "@/features/purchase/po/po-permissions";

/** Present, the editor is the three-step wizard: one step shows at a time over the same form state. */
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
    // Authoritative `expected_version` for the next mutation. Starts from the
    // `initial` prop but is bumped after a 409 reload so a resubmit does not
    // immediately go stale again with the prop's original value.
    const [knownVersion, setKnownVersion] = useState<number | undefined>(initial?.version);
    const itemLabels = useRef(new Map((initial?.items ?? []).flatMap((line) => (line.item ? [[line.item.id, itemLabel(line.item)] as const] : [])))).current;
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
    useRevalidateFieldErrors(form);
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "items",
    });
    const { onSupplierItemTransitionChange, blockSubmitWhileTransitioning } = useSupplierItemSubmitGuard(form, fields);
    const inWizard = wizard !== undefined;
    const showStep = (id: PurchaseOrderWizardStep) => !inWizard || wizard.step === id;
    const { isDirty } = form.formState;
    useEffect(() => { wizard?.onDirtyChange?.(isDirty); }, [isDirty, wizard?.onDirtyChange]);
    // The step that owns the first field with an error, from the path the failing check itself reports. `form.formState.errors`
    // is a render snapshot and is stale inside a submit callback, so it is never read here.
    const openStepOfPath = (path: string | undefined) => {
        if (path !== undefined) wizard?.onStepChange(wizardStepForPath(path));
    };
    const supplierMasterOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));

    const supplierOptions = selectedSupplier && !supplierMasterOptions.some((option) => option.value === selectedSupplier.slug)
        ? [{ value: selectedSupplier.slug, label: [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") }, ...supplierMasterOptions]
        : supplierMasterOptions;
    const { reloading, failed: reloadFailed, unsaved, setUnsaved, reload: reloadAfterConflict } = useStaleDraftReload({
        form, slug: initial?.slug, itemLabels, savedFinancialsWin: inWizard,
        labels: () => ({ supplier: toLabelMap(supplierOptions) }),
        onReloaded: (fresh) => { setKnownVersion(fresh.version); setConflict(false); },
    });
    const items = form.watch("items");
    // PO date rule (BR2, BR3): WO months come from the allocations the form still holds, read from the PO detail.
    const poDateHint = poDateRuleHint(
        woMonthsFor(items.flatMap((item) => item.allocations.map((allocation) => allocation.work_order_id)), (initial?.items ?? []).flatMap((item) => item.allocations)),
        currentPeriodMonth(new Date()),
    );
    // form.watch() returns the same array mutated in place, so a memo keyed on it never refreshes.
    // The editor already re-renders on every change; snapshot the rows each render instead.
    const correctionSlice = { items: items.map((item) => ({ ...item })) };
    const applyCorrection = useMemo(() => itemPatchSetter(form.setValue), [form.setValue]);
    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const chargeCategories = useChargeCategorySelector();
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
                // The wizard has no charges step: the saved discount no longer fits the new subtotal, so the buyer reads the message as a toast.
                if (wizard) {
                    setError({ message: DISCOUNT_EXCEEDS_MESSAGE });
                    wizard.onStepChange("summary");
                }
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

    const { incompleteNotes, markIncomplete } = useIncompleteKeys(form, initial?.completeness_missing, watchedCharges);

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
    // Step 4 shows each charge with the pair that the save gives it (po-discount BR8), as the step-3 preview does.
    const formValues = form.getValues();
    const summaryValues = { ...formValues, charges: formValues.charges?.map((charge) => ({ ...charge, treatment: resolveChargePair(charge, chargeCategories.bySlug).treatment ?? null })) };

    return (
        <ItemLabelsContext.Provider value={itemLabels}>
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
                            </div>
                            <PoCurrencySelect control={form.control} supplierCurrency={supplierCurrency} currency={currency} onUserChange={clearRateForNewCurrency} />
                            <div><DatePickerForm name="po_date" control={form.control} label="Tanggal PO" description={poDateHint.helper} isDateDisabled={(day) => isOutsidePoDateRange(poDateHint, day)} error={form.formState.errors.po_date} required /></div>
                            <div><DatePickerForm name="expected_delivery_date" control={form.control} label="Perkiraan Pengiriman" placeholder="Pilih tanggal (opsional)" clearable error={form.formState.errors.expected_delivery_date} /></div>
                        </div>

                        {isForeignCurrency && currency && <PoExchangeRatePanel currency={currency} rates={rates} ratesLoading={ratesLoading} masterRate={masterRate} unavailable={foreignRateUnavailable} negotiatedRate={negotiatedRate} onUseMaster={applyMasterRate} onRateTyped={markRateTyped} dateError={form.formState.errors.exchange_rate_date?.message} />}
                        <TextareaForm name="notes" control={form.control} label="Catatan" placeholder="Opsional..." maxLength={500} />
                        </div>

                        <div id="po-editor-items" data-wizard-step="material" hidden={!showStep("material")} className="flex flex-col gap-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Baris PO</p>
                            {fields.map((field, index) => (
                                <PoLineEditor key={field.id} index={index} onRemove={fields.length > 1 ? () => removeLine(index) : undefined} currency={displayCurrency} exchangeRate={negotiatedRate} supplierSlug={supplierSlug || undefined} isEditing={Boolean(initial)} lineId={field.id} onSupplierItemTransitionChange={onSupplierItemTransitionChange} />
                            ))}
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addLine}>+ Tambah Baris</Button>
                            <p className="text-right text-sm font-bold text-foreground">Total PO: {grandTotalDisplay}{grandTotalIdrDisplay && <span className="ml-2 text-muted-foreground">≈ {grandTotalIdrDisplay}</span>}</p>
                        </div>

                        {!inWizard && <div data-wizard-step="charges" className="flex flex-col gap-4">
                        <div id="po-editor-charges" className="border-t border-border pt-4">
                            <POChargesEditor subtotal={subtotal} currency={displayCurrency} />
                        </div>

                        <div id="po-editor-terms" className="border-t border-border pt-4">
                            <POPaymentTermsEditor payableTotal={chargePreview.supplierPayable}currency={displayCurrency} />
                        </div>
                        </div>}

                        {wizard?.step === "summary" && (
                            <PoWizardSummaryStep
                                values={summaryValues}
                                initial={initial}
                                supplierLabel={selectedSupplier ? [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") : (initial?.supplier.name ?? "")}
                                itemLabels={Object.fromEntries(itemLabels)}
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
        </ItemLabelsContext.Provider>
    );
}
