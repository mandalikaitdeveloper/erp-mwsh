import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { errorAtom, notificationAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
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
import { useActionPurchaseOrder, useFormPurchaseOrder, type usePurchaseApprovalPolicy } from "@/features/purchase/po/use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "./po.form.schema";
import { toPurchaseOrderRequest, type PurchaseOrderDraftBody } from "./po-form-payload";
import { purchaseOrderFormPath } from "./po-form-path";
import { parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { PoEditorSections } from "./po-editor-sections";
import { buildDefaultValues } from "./po-editor-defaults";
import { useSupplierCurrencySync } from "./use-supplier-currency-sync";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
import { PoConflictNotice } from "./po-conflict-notice";
import { createConflictMessage, isVersionConflict } from "./po-create-conflict";
import { PoCorrectionProvider, itemPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { ItemLabelsContext, itemLabel, toLabelMap } from "./po-rm-labels";
import { PoUnsavedReview } from "./po-unsaved-review";
import { useStaleDraftReload } from "./use-stale-draft-reload";
import { useIncompleteKeys } from "./use-incomplete-keys";
import { useSupplierItemSubmitGuard } from "./use-supplier-rm-submit-guard";
import { useRevalidateFieldErrors } from "./use-revalidate-field-errors";
import { useDraftAction } from "./use-draft-action";
import { useRefusedSave } from "./use-refused-save";
import { PoFormFooter } from "./po-form-footer";
import { PoDraftBlockers } from "../po-draft-requirements";
import { PoDraftRecords } from "../po-detail-records";
import { liveBlockers } from "@/features/purchase/po/po-live-blockers";
import { submitBlockerCount } from "@/features/purchase/po/po-blocker-text";
import type { PoPreviewContext } from "../po-print";
import { poPermission, type PurchaseOrderCategory } from "@/features/purchase/po/po-permissions";

type PurchaseOrderEditorProps = {
    /** The saved draft (edit mode). Without it the page is in create mode until its first save. */
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategory;
    previewTotal?: string;
    continuous?: boolean;
    onBusyChange?: (busy: boolean) => void;
    approvalPolicy?: ReturnType<typeof usePurchaseApprovalPolicy>;
    onPublish?: (saved: ResponsePurchaseOrderDTO) => void;
    onDraftPreview?: (value: { total: string; date: string }) => void;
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

export function PurchaseOrderEditor({ initial, category, onDraftPreview, previewTotal, continuous, onBusyChange, approvalPolicy, onPublish, onDirtyChange, onCancel, onPreview, onSaved, onSubmitted, initialFocus, onInitialFocusDone }: PurchaseOrderEditorProps) {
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
        // `useRefusedSave` moves the focus: react-hook-form would do it while the fields are still disabled.
        shouldFocusError: false,
    });
    const supplier = useSupplierCurrencySync(form, category);
    const { suppliers, selectedSupplier } = supplier;
    useRevalidateFieldErrors(form);
    const lines = useFieldArray({ control: form.control, name: "items" });
    const { onSupplierItemTransitionChange, blockSubmitWhileTransitioning } = useSupplierItemSubmitGuard(form, lines.fields);
    const { isDirty } = form.formState;
    // `isDirty` also compares FE-only fields that effects fill (the master price of a line), so a saved form would still count as
    // changed. The tracked dirty fields only hold what the buyer changed.
    const hasUserChanges = isDirty && Object.keys(form.formState.dirtyFields).length > 0;
    useEffect(() => { onDirtyChange?.(hasUserChanges); }, [hasUserChanges, onDirtyChange]);

    // A blocker action moves focus to the field itself. The same call serves the strip button and the opening focus.
    const focusField = (action: PurchaseOrderBlockerActionDTO, line: string | undefined): boolean =>
        focusPoField(action, line, form.getValues("items").map((item) => item.item_slug), form.getValues("payment_terms"));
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
    // form.watch() returns the same array mutated in place, so a memo keyed on it never refreshes: snapshot the rows each render.
    const correctionSlice = { items: items.map((item) => ({ ...item })) };
    const applyCorrection = useMemo(() => itemPatchSetter(form.setValue), [form.setValue]);
    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const chargeCategories = useChargeCategorySelector();
    const [expected_delivery_date, payment_terms, currency, exchange_rate] = useWatch({ control: form.control, name: ["expected_delivery_date", "payment_terms", "currency", "exchange_rate"] });
    const openBlockers = liveBlockers(blockers, { expected_delivery_date, payment_terms, currency, exchange_rate, items }, form.formState.defaultValues ?? {});
    const saving = create.isPending || replace.isPending || command.isSaving;
    const submitUncertain = command.status === "uncertain" || command.resending;
    const { running, run } = useDraftAction(form.handleSubmit, saving || submitUncertain || conflict, onBusyChange);
    const pending = running || saving;
    const { within, focusRefusedField, onInvalid } = useRefusedSave<HTMLFieldSetElement>(pending || submitUncertain);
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
        if (result === null) return focusRefusedField();
        setNotification({ title: "Pesanan Pembelian (PO)", message: "Draf PO berhasil disimpan" });
        onSaved?.(result.saved, result.created);
    };

    const approvalEnabled = approvalPolicy?.policy?.po_approval_enabled ?? true;
    const onSubmitApproval = async (values: PurchaseOrderFormValues) => {
        // Recheck the displayed mode before saving. The server checks the revision again (BR18, BR19).
        let policyRevision: string;
        try {
            const policy = await queryClient.query(poQueries.approvalPolicy());
            if (policy.po_approval_enabled !== approvalEnabled) {
                setError({ message: "Pengaturan persetujuan PO berubah. Periksa kembali tindakan yang tersedia." });
                return;
            }
            policyRevision = policy.revision;
        } catch {
            setError({ message: "Pengaturan persetujuan PO belum dimuat. Coba lagi." });
            return;
        }
        const result = await persist(values);
        if (result === null) return focusRefusedField();
        const { saved, created } = result;
        if (!approvalEnabled) {
            onPublish?.(saved);
            return;
        }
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
            focusRefusedField();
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
    const submitFailureMessage = command.status === "failure" ? poFailureMessage(command.error) : null;
    useEffect(() => {
        if (submitFailureMessage === null) return;
        setError({ message: submitFailureMessage });
        command.discard();
    }, [submitFailureMessage]);

    // The API refuses a submit under act-as (403 ACT_AS_BLOCKED), so the button is hidden there (ui.md, BR12).
    const actAs = useAtomValue(isActAsAtom);
    const poCategory = savedPo?.category ?? category ?? "LOCAL";
    const canOrder = !actAs && has(poPermission(poCategory, "order"));
    const canPublish = has(poPermission(poCategory, "publish"));

    return (
        <ItemLabelsContext.Provider value={itemLabels}>
        <Form methods={form} onSubmit={(event) => { event.preventDefault(); void run(onSave, onInvalid); }} className="flex min-w-0 flex-col gap-4
            [&_label.uppercase]:text-xs [&_label.uppercase]:font-medium [&_label.uppercase]:normal-case
            [&_textarea]:min-h-16 [&_textarea]:scroll-mb-24 [&_input]:scroll-mb-24 [&_[role=region]_button]:scroll-mb-24
            max-md:[&_input]:min-h-11 max-md:[&_button[role=combobox]]:min-h-11">
            <PoCorrectionProvider po={initial} slice={correctionSlice} onApply={applyCorrection}>
                <fieldset ref={within} disabled={pending || submitUncertain} aria-busy={pending} className="contents">
                <div id="po-form-requirements" tabIndex={-1} className="scroll-mb-24 empty:hidden">
                    <PoDraftBlockers blockers={openBlockers} mode={{ kind: "editor", onFocus: focusField }} />
                </div>
                <PoCorrectionPanel />
                <PoEditorSections onDraftPreview={onDraftPreview} savedPo={savedPo} initial={initial} supplier={supplier} supplierOptions={supplierOptions}
                    lines={lines} onSupplierItemTransitionChange={onSupplierItemTransitionChange}
                    watchedCharges={watchedCharges} chargeCategories={chargeCategories} />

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

                {savedPo && <PoDraftRecords po={savedPo} />}

                {canOrder && !approvalEnabled && !canPublish && <p className="text-sm text-muted-foreground">Anda tidak punya akses menerbitkan PO</p>}
                <PoFormFooter
                    summary={previewTotal && `${items.length} item · ${previewTotal}`}
                    exitLabel={continuous && savedPo && !hasUserChanges ? "Lihat Detail" : "Batal"}
                    saveLabel={savedPo ? "Simpan Draf" : "Buat Draf"}
                    pending={pending}
                    blocked={conflict}
                    canSubmit={canOrder && (approvalEnabled || canPublish)}
                    publishing={!approvalEnabled}
                    policyPending={approvalPolicy && (!approvalPolicy.isReady || approvalPolicy.isError)}
                    blockerCount={submitBlockerCount(openBlockers)}
                    onCancel={onCancel ?? (() => undefined)}
                    onPreview={onPreview ? () => onPreview(form.getValues(), {
                        supplier: selectedSupplier ? { code: selectedSupplier.code, name: selectedSupplier.name } : savedPo?.supplier,
                        itemLabels,
                        chargeMasters: chargeCategories.bySlug,
                    }) : undefined}
                    onSubmitApproval={() => void run(onSubmitApproval, onInvalid)}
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
