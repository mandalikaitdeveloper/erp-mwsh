import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { PoCurrencySelect } from "./po-currency-select";
import { PoExchangeRatePanel } from "./po-exchange-rate-panel";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { errorAtom, notificationAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { formatCurrencyAmount } from "@/lib/utils";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import { isApprovalPolicyConflict } from "@/features/purchase/po/po-approval-policy";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { poFailureMessage, poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import type { PurchaseOrderBlockerActionDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { focusPoField } from "@/features/purchase/po/po-field-focus";
import type { RequestPurchaseOrderDraftReplaceDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { PURCHASE_ORDER_DRAFT_ERROR_CODE } from "@erp/shared/purchase/po/po-draft.schema";
import { useActionPurchaseOrder, useFormPurchaseOrder } from "@/features/purchase/po/use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { toPurchaseOrderRequest, type PurchaseOrderDraftBody } from "./po-form-payload";
import { purchaseOrderFormPath } from "./po-form-path";
import { parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { buildDefaultValues, defaultLine } from "./po-editor-defaults";
import { isOutsidePoDateRange, poDateRuleHint, woMonthsFor } from "@/features/purchase/po/po-date-rule-hint";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { useSupplierCurrencySync } from "./use-supplier-currency-sync";
import { PoLineEditor } from "./po-line-editor";
import { POChargesEditor } from "./po-charges-editor";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { previewChargesFromForm } from "@/features/purchase/po/po-charge-preview";
import { previewChargeAmounts, round2, summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
import { POPaymentTermsEditor } from "./po-payment-terms-editor";
import { PoConflictNotice } from "./po-conflict-notice";
import { createConflictMessage, isVersionConflict } from "./po-create-conflict";
import { PoCorrectionProvider, itemPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { ItemLabelsContext, itemLabel, toLabelMap } from "./po-rm-labels";
import { PoUnsavedReview } from "./po-unsaved-review";
import { useStaleDraftReload } from "./use-stale-draft-reload";
import { formSubtotal } from "./po-form-subtotal";
import { useIncompleteKeys } from "./use-incomplete-keys";
import { useSupplierItemSubmitGuard } from "./use-supplier-rm-submit-guard";
import { useRevalidateFieldErrors } from "./use-revalidate-field-errors";
import { PoFormSection } from "./po-form-section";
import { PoFormFooter } from "./po-form-footer";
import { PoFormSummary } from "./po-form-summary";
import { PoBlockerStrip } from "../po-blocker-strip";
import { submitBlockerCount } from "@/features/purchase/po/po-blocker-text";
import type { PoPreviewContext } from "../po-print";
import { poPermission, type PurchaseOrderCategory } from "@/features/purchase/po/po-permissions";

type PurchaseOrderEditorProps = {
    /** The saved draft (edit mode). Without it the page is in create mode until its first save. */
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategory;
    onDirtyChange?: (dirty: boolean) => void;
    onCancel?: () => void;
    /** "Pratinjau PO" (T42, BR15): the values on the page plus the names the print needs. The button stays disabled without it. */
    onPreview?: (values: PurchaseOrderFormValues, context: Omit<PoPreviewContext, "unsaved">) => void;
    /** After each draft save. `created` is true for the first save, which moves the page to the edit route (BR7). */
    onSaved?: (po: ResponsePurchaseOrderDTO, created: boolean) => void;
    /** After "Ajukan Persetujuan" succeeded. */
    onSubmitted?: (po: ResponsePurchaseOrderDTO) => void;
    /** The field a blocker action of the detail named in the URL. Focused once on mount. */
    initialFocus?: { action: PurchaseOrderBlockerActionDTO; line?: string };
    /** After the opening focus ran: the page removes the param from the URL. */
    onInitialFocusDone?: () => void;
};

const toReplaceBody = (body: PurchaseOrderDraftBody, version: number): RequestPurchaseOrderDraftReplaceDTO => ({ ...body, expected_version: version });

export function PurchaseOrderEditor({ initial, category, onDirtyChange, onCancel, onPreview, onSaved, onSubmitted, initialFocus, onInitialFocusDone }: PurchaseOrderEditorProps) {
    const { create, replace } = useFormPurchaseOrder();
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const queryClient = useQueryClient();
    // "Ajukan Persetujuan" runs on the outcome layer (FS12, DS-M07). The slug is empty until the first save of create mode.
    const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const [submitSlug, setSubmitSlug] = useState(initial?.slug ?? "");
    const command = useActionPurchaseOrderCommand({ slug: submitSlug, kind: "submit", slot });
    const submitRef = useRef(command.submit);
    submitRef.current = command.submit;
    // The saved draft of a create that the submit started: a confirmed refusal still moves the page to the edit route.
    const createdBySubmit = useRef<ResponsePurchaseOrderDTO | null>(null);
    const { has } = usePermissions();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [conflict, setConflict] = useState(false);
    // The draft as last saved. The first save of create mode fills it, so the page then saves and submits by its slug (BR7).
    const [savedPo, setSavedPo] = useState<ResponsePurchaseOrderDTO | undefined>(initial);
    const [blockers, setBlockers] = useState(initial?.blockers);
    // Authoritative `expected_version` for the next mutation; bumped by each save and by a 409 reload.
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
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const { onSupplierItemTransitionChange, blockSubmitWhileTransitioning } = useSupplierItemSubmitGuard(form, fields);
    const { isDirty } = form.formState;
    // `isDirty` also compares FE-only fields that effects fill (the master price of a line), so a saved form would still count as
    // changed. The tracked dirty fields only hold what the buyer changed.
    const hasUserChanges = isDirty && Object.keys(form.formState.dirtyFields).length > 0;
    useEffect(() => { onDirtyChange?.(hasUserChanges); }, [hasUserChanges, onDirtyChange]);

    // A blocker action moves focus to the field itself. The same call serves the strip button and the opening focus.
    const focusField = (action: PurchaseOrderBlockerActionDTO, line: string | undefined): boolean =>
        focusPoField(action, line, form.getValues("items").map((item) => item.item_slug));
    // The page opened with `focus`: focus the field once after the form has mounted, then tell the page to clear the param.
    const focusDone = useRef(false);
    useEffect(() => {
        if (!initialFocus || focusDone.current) return;
        focusDone.current = true;
        focusField(initialFocus.action, initialFocus.line);
        onInitialFocusDone?.();
        // Runs once on mount: later renders must never refocus.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const supplierMasterOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));
    const supplierOptions = selectedSupplier && !supplierMasterOptions.some((option) => option.value === selectedSupplier.slug)
        ? [{ value: selectedSupplier.slug, label: [selectedSupplier.code, selectedSupplier.name].filter(Boolean).join(" - ") }, ...supplierMasterOptions]
        : supplierMasterOptions;
    const { reloading, failed: reloadFailed, unsaved, setUnsaved, reload: reloadAfterConflict } = useStaleDraftReload({
        form, slug: savedPo?.slug, itemLabels,
        labels: () => ({ supplier: toLabelMap(supplierOptions) }),
        onReloaded: (fresh) => { setKnownVersion(fresh.version); setConflict(false); setBlockers(fresh.blockers); },
    });
    const items = form.watch("items");
    // PO date rule (BR2, BR3): WO months come from the allocations the form still holds, read from the PO detail.
    const poDateHint = poDateRuleHint(
        woMonthsFor(items.flatMap((item) => item.allocations.map((allocation) => allocation.work_order_id)), (initial?.items ?? []).flatMap((item) => item.allocations)),
        currentPeriodMonth(new Date()),
    );
    // form.watch() returns the same array mutated in place, so a memo keyed on it never refreshes: snapshot the rows each render.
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
    const previewCharges = previewChargesFromForm(watchedCharges, chargeCategories.bySlug);
    const chargePreview = summarizeChargeScopes(subtotal, previewCharges, negotiatedRate ?? 1);
    const vatPreview = round2(previewChargeAmounts(subtotal, previewCharges, negotiatedRate ?? 1)
        .reduce((sum, row, index) => (previewCharges[index]?.treatment === "INPUT_VAT" ? sum + row.amount : sum), 0));
    const grandTotalDisplay = formatCurrencyAmount(chargePreview.total, displayCurrency);
    const grandTotalIdrDisplay = negotiatedRate !== undefined ? formatCurrencyAmount(chargePreview.totalIdr, "IDR") : null;
    const { incompleteNotes, markIncomplete } = useIncompleteKeys(form, initial?.completeness_missing, watchedCharges);

    /** Maps a refused save onto the page. Every typed value stays (BR8). Returns after the message is shown. */
    const showSaveError = (error: unknown) => {
        if (error instanceof ApiClientError && error.status === 409) {
            if (apiErrorCode(error) === PURCHASE_ORDER_DRAFT_ERROR_CODE.PO_LINE_PRIORITY_LOCKED) {
                // The server names the line in `details[].path` when it knows it; else the first Work Order line owns the cell.
                let lineIndex = -1;
                handleApiFormError(error, (name) => {
                    const match = /^items\.(\d+)\.priority$/.exec(name);
                    if (match) lineIndex = Number(match[1]);
                }, { mapPath: purchaseOrderFormPath });
                if (lineIndex < 0) lineIndex = Math.max(0, form.getValues("items").findIndex((line) => line.allocations.length > 0));
                form.setError(`items.${lineIndex}.priority`, { type: "server", message: "Priority baris Work Order tidak dapat diubah" });
                return;
            }
            // The version-conflict notice is true only for a replace that answered a version code; every other 409 is a toast (BR11, BB74).
            if (savedPo && isVersionConflict(error)) setConflict(true);
            else setError({ message: createConflictMessage(error) });
            return;
        }
        const incomplete = parseIncompleteKeys(error);
        if (incomplete !== null) {
            markIncomplete(incomplete);
            return;
        }
        if (isDiscountExceedsError(error)) {
            form.setError("charges", { type: "server", message: DISCOUNT_EXCEEDS_MESSAGE });
            return;
        }
        const handled = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => setError({ message }), mapPath: purchaseOrderFormPath });
        if (!handled) setError({ message: error instanceof Error && error.message ? error.message : "Gagal menyimpan PO" });
    };

    /** Saves the draft: create before the first save, replace after it. Returns null when the save was refused. */
    const persist = async (values: PurchaseOrderFormValues): Promise<{ saved: ResponsePurchaseOrderDTO; created: boolean } | null> => {
        if (blockSubmitWhileTransitioning()) return null;
        const parsed = PurchaseOrderFormSchema.safeParse(values);
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                const path = purchaseOrderFormPath(issue.path.map(String));
                if (path) form.setError(path, { type: "validation", message: issue.message });
            }
            return null;
        }
        let body: PurchaseOrderDraftBody;
        try {
            // The stored flags are the baseline: a flag the user did not change is left out and keeps its value (BR14).
            const storedFlags = savedPo ? { noAdditionalCharges: savedPo.no_additional_charges ?? false, vatExempt: savedPo.vat_exempt ?? false } : undefined;
            body = toPurchaseOrderRequest(parsed.data, knownVersion, storedFlags);
        } catch (error) {
            if (error instanceof Error) setError({ message: error.message });
            return null;
        }
        try {
            // A create has neither a version nor a change reason (the request schema is strict).
            const { expected_version: _version, change_reason: _reason, ...createBody } = body;
            const saved = savedPo
                ? await replace.mutateAsync({ slug: savedPo.slug, body: toReplaceBody(body, knownVersion ?? savedPo.version) })
                : await create.mutateAsync(createBody);
            const created = savedPo === undefined;
            for (const line of saved.items ?? []) if (line.item) itemLabels.set(line.item.id, itemLabel(line.item));
            setSavedPo(saved);
            setKnownVersion(saved.version);
            setBlockers(saved.blockers);
            // The saved values are the new baseline, so the unsaved-changes guard stops warning (BR8: the page keeps what was saved).
            try {
                form.reset(buildDefaultValues(saved));
            } catch {
                // An answer that is not a full PO cannot rebuild the form; the typed values become the baseline.
                form.reset(form.getValues());
            }
            return { saved, created };
        } catch (error) {
            showSaveError(error);
            return null;
        }
    };

    const onSave = async (values: PurchaseOrderFormValues) => {
        const result = await persist(values);
        if (result === null) return;
        setNotification({ title: "Pesanan Pembelian (PO)", message: "Draf PO berhasil disimpan" });
        onSaved?.(result.saved, result.created);
    };

    /** "Ajukan Persetujuan": the save of the mode first, then the submit with the saved version (ui.md → Manual PO page). */
    const onSubmitApproval = async (values: PurchaseOrderFormValues) => {
        // The server refuses a submit without the policy revision once a policy is saved (BR18, BR19). The revision is read fresh
        // (staleTime 0, as the submit dialog's source) before the save, so a missing policy stops the whole action.
        let policyRevision: string;
        try {
            policyRevision = (await queryClient.query(poQueries.approvalPolicy())).revision;
        } catch {
            setError({ message: "Pengaturan persetujuan PO belum dimuat. Coba lagi." });
            return;
        }
        const result = await persist(values);
        if (result === null) return;
        const { saved, created } = result;
        // The command hook reads its slug at render: a first save sets it before the send (FS12, flushSync).
        if (saved.slug !== submitSlug) flushSync(() => setSubmitSlug(saved.slug));
        createdBySubmit.current = created ? saved : null;
        // The outcome layer owns the key: one per payload, kept while the outcome is uncertain (FS12).
        try {
            const sent = await submitRef.current({ kind: "submit", body: { expected_version: saved.version, expected_policy_revision: policyRevision } });
            if (sent.sent) finishSubmit(sent.response);
        } catch {
            // The slot holds the outcome: a refusal comes back through `rejection`, a lost answer shows the uncertain state.
        }
    };
    const finishSubmit = (submitted: ResponsePurchaseOrderDTO) => {
        createdBySubmit.current = null;
        setNotification({ title: "Pesanan Pembelian (PO)", message: "PO diajukan" });
        onSubmitted?.(submitted);
    };
    const resendSubmit = async () => {
        try {
            const sent = await command.resend();
            if (sent.sent) finishSubmit(sent.response);
        } catch {
            // The slot holds the outcome.
        }
    };

    // A refusal that the server raised for sure (first send, or a resend with a post-replay code): map it onto the page.
    const rejection = command.postReplayRejection ?? command.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const slug = rejection.attempt.target.slug;
        // The draft is saved, so a first save still moves the page to the edit route; the buyer then reads the causes there.
        if (createdBySubmit.current) onSaved?.(createdBySubmit.current, true);
        createdBySubmit.current = null;
        const incomplete = parseIncompleteKeys(error);
        if (incomplete !== null) {
            markIncomplete(incomplete);
            void refreshAfterConflict(slug).then((fresh) => setBlockers(fresh.blockers)).catch(() => undefined);
            // The strip keeps the blockers of the save when the reload fails; the field notes still name the keys.
        } else if (isApprovalPolicyConflict(error)) {
            // The mode changed after the revision was read: read the new policy, then the buyer asks again (BR19).
            void queryClient.query(poQueries.approvalPolicy()).catch(() => undefined);
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.settings() });
            setError({ message: error.message });
        } else if (isVersionConflict(error)) setConflict(true);
        else setError({ message: error.message || "Gagal mengajukan PO" });
        command.acknowledge(rejection.key);
    }, [rejection?.key]);
    const submitUncertain = command.status === "uncertain" || command.resending;
    const submitFailureMessage = command.status === "failure" ? poFailureMessage(command.error) : null;
    useEffect(() => {
        if (submitFailureMessage === null) return;
        setError({ message: submitFailureMessage });
        command.discard();
    }, [submitFailureMessage]);

    const submitSave = form.handleSubmit(onSave);
    const submitApproval = form.handleSubmit(onSubmitApproval);
    // Charges and terms editors read the same form; the summary shows each charge with the pair that the save gives it.
    // The API refuses a submit under act-as (403 ACT_AS_BLOCKED), so the button is hidden there (ui.md, BR12).
    const actAs = useAtomValue(isActAsAtom);
    const canSubmit = !actAs && has(poPermission(savedPo?.category ?? category ?? "LOCAL", "order"));
    const pending = create.isPending || replace.isPending || command.isSaving;

    return (
        <ItemLabelsContext.Provider value={itemLabels}>
        <Form methods={form} onSubmit={(event) => void submitSave(event)} className="flex flex-col gap-5">
            <PoCorrectionProvider po={initial} slice={correctionSlice} onApply={applyCorrection}>
                {/* While the outcome of the submit is uncertain the whole form is read-only (DS-M07). */}
                <fieldset disabled={submitUncertain} className="contents">
                <PoCorrectionPanel />
                <PoFormSection id="po-form-supplier" title="Informasi Supplier">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                            {/* The supplier cannot change on a replace (po.service.ts:2306-2310). */}
                            <EnhancedCreatableCombobox name="supplier_slug" label="Supplier" placeholder="Pilih supplier dari master data" options={supplierOptions} isLoading={suppliersLoading} isError={suppliersError} refetch={refetchSuppliers} onSearchChange={setSupplierSearch} allowCreate={false} disabled={savedPo !== undefined} required />
                        </div>
                        <div><DatePickerForm name="po_date" control={form.control} label="Tanggal PO" description={poDateHint.helper} isDateDisabled={(day) => isOutsidePoDateRange(poDateHint, day)} error={form.formState.errors.po_date} required /></div>
                        <PoCurrencySelect control={form.control} supplierCurrency={supplierCurrency} currency={currency} onUserChange={clearRateForNewCurrency} />
                    </div>
                    {isForeignCurrency && currency && <PoExchangeRatePanel currency={currency} rates={rates} ratesLoading={ratesLoading} masterRate={masterRate} unavailable={foreignRateUnavailable} negotiatedRate={negotiatedRate} onUseMaster={applyMasterRate} onRateTyped={markRateTyped} dateError={form.formState.errors.exchange_rate_date?.message} />}
                    <TextareaForm name="notes" control={form.control} label="Catatan" placeholder="Opsional..." maxLength={500} />
                </PoFormSection>

                <PoFormSection id="po-form-items" title="Item Bahan Baku">
                    {fields.map((field, index) => (
                        <PoLineEditor key={field.id} index={index} onRemove={() => remove(index)} currency={displayCurrency} exchangeRate={negotiatedRate} supplierSlug={supplierSlug || undefined} isEditing={savedPo !== undefined} lineId={field.id} onSupplierItemTransitionChange={onSupplierItemTransitionChange} />
                    ))}
                    <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => append(defaultLine())}>+ Tambah Baris</Button>
                    <p className="text-right text-sm font-bold text-foreground">Total PO: {grandTotalDisplay}{grandTotalIdrDisplay && <span className="ml-2 text-muted-foreground">≈ {grandTotalIdrDisplay}</span>}</p>
                </PoFormSection>

                <PoFormSection id="po-form-pricing" title="Harga dan Pajak">
                    <POChargesEditor subtotal={subtotal} currency={displayCurrency} />
                </PoFormSection>

                <PoFormSection id="po-form-payment" title="Pembayaran dan Pengiriman">
                    <div className="max-w-sm">
                        <DatePickerForm name="expected_delivery_date" control={form.control} label="Perkiraan Pengiriman" description="ETA" placeholder="Pilih tanggal (opsional)" clearable error={form.formState.errors.expected_delivery_date} />
                    </div>
                    <POPaymentTermsEditor payableTotal={chargePreview.supplierPayable} currency={displayCurrency} />
                </PoFormSection>

                <PoFormSection id="po-form-summary" title="Ringkasan">
                    <PoFormSummary currency={displayCurrency} scopes={chargePreview} vat={vatPreview} showReason={savedPo !== undefined} />
                </PoFormSection>

                {conflict && <PoConflictNotice draft reloading={reloading} failed={reloadFailed} onReload={reloadAfterConflict} />}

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

                <PoBlockerStrip blockers={blockers} mode={{ kind: "editor", onFocus: (action, line) => void focusField(action, line) }} />

                <PoFormFooter
                    saveLabel={savedPo ? "Simpan Draf" : "Buat Draf"}
                    pending={pending}
                    blocked={conflict}
                    canSubmit={canSubmit}
                    submitBlocked={submitBlockerCount(blockers) > 0}
                    onCancel={onCancel ?? (() => undefined)}
                    onPreview={onPreview ? () => onPreview(form.getValues(), {
                        supplier: selectedSupplier ? { code: selectedSupplier.code, name: selectedSupplier.name } : savedPo?.supplier,
                        itemLabels,
                        chargeMasters: chargeCategories.bySlug,
                    }) : undefined}
                    onSubmitApproval={() => void submitApproval()}
                />
                </fieldset>
                {submitUncertain && (
                    <div className="flex flex-col gap-2">
                        <MutationOutcomeNotice
                            title="Status penyimpanan belum pasti"
                            description={poOutcomeDescription(command.reloadError, command.error)}
                            actionLabel="Periksa Data"
                            onAction={() => void command.checkData()}
                            disabled={command.isSaving}
                        />
                        {command.canResend && (
                            <Button type="button" size="sm" className="w-fit self-end" disabled={command.isSaving} onClick={() => void resendSubmit()}>Kirim Ulang</Button>
                        )}
                    </div>
                )}
            </PoCorrectionProvider>
        </Form>
        </ItemLabelsContext.Provider>
    );
}
