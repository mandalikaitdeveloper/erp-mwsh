import { useEffect, useMemo, useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { SquarePen, Loader2, Info, TriangleAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { SelectForm } from "@/components/ui/form/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { notificationAtom } from "@/shared/store";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { poFailureMessage, poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { handleApiFormError } from "@/lib/utils/error";
import { SupplierCurrency } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { PurchaseOrderNumberSequenceSchema } from "@erp/shared/purchase/po/po-number-series";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useActionPurchaseOrder } from "@/features/purchase/po/use.po";
import { amendOutcomeMessage, buildPurchaseOrderAmendPayload, buildPurchaseOrderSplitPayload, predictAmendOutcome } from "@/features/purchase/po/po-amend-payload";
import { PoSplitQtyExceededDetailsSchema } from "@erp/shared/purchase/po/po.schema";
import { termsTotalError } from "@/features/purchase/po/po-amend-calc";
import { parseQuantityText } from "@/features/purchase/po/revision/amend-split-ab-form.schema";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
import { hasInactiveChargeCategory } from "@/features/purchase/po/po-charge-preview";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { amendFieldPath, amendLineSplitError, amendSnapshotId, amendStateFromDetail, payloadErrorMessage, poNumberChange, snapshotFromState, termInputs, type AmendFormValues, type AmendState } from "./amend-form";
import { AmendSplitAbBlocks, SPLIT_READ_ONLY_HINT } from "./amend-split-ab-blocks";
import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandSlot, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { PO_NUMBER_TAKEN } from "@/features/purchase/po/po-amend-payload";
import { AmendPoNumber } from "./amend-po-number";
import { hintForRule } from "@/features/purchase/po/po-date-rule-hint";
import { useAmendDrawerState } from "./use-amend-drawer-state";
import { AmendPriceLines } from "./amend-price-lines";
import { AmendPaymentTerms } from "./amend-payment-terms";
import { AmendSummary } from "./amend-summary";
import { AmendCharges } from "./amend-charges";
import { AmendRateField } from "./amend-rate-field";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { PoChargeFlagSwitches } from "../charge-flag-switches";
import { reconcileChargeFlags } from "@/features/purchase/po/po-flags";

const CURRENCIES: readonly SupplierCurrencyDTO[] = SupplierCurrency;
const CURRENCY_OPTIONS = CURRENCIES.map((value) => ({ value, label: value }));
const SEQUENCE_FIELD = "po_number_change.sequence";
const INVALID_SEQUENCE = "Isi 3 digit urutan (001–999)";
const REVISION_PENDING_MESSAGE = "Revisi lain masih menunggu persetujuan";
// ui.md U8, U9: the hints of the sheet. The server decides the outcome; the hint uses the same field list.
const WAITING_MODE_HINT = `${REVISION_PENDING_MESSAGE}. Hanya ETA, catatan, dan termin tanpa perubahan nilai yang dapat diubah`;
const PENDING_OUTCOME_HINT = "Perubahan ini menunggu persetujuan Approver PO";


type SavedForm = { source: ResponsePurchaseOrderDTO; state: AmendState; reason: string; termsTouched: boolean };

export function AmendDrawer({ open, onOpenChange, po, slot: suppliedSlot, onRefreshResult }: { open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO; slot?: PurchaseOrderCommandSlot; onRefreshResult?: (fresh: boolean) => void }) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const amend = useActionPurchaseOrderCommand({ slug: po.slug, kind: "amend", slot, onRefreshResult });
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const notify = useSetAtom(notificationAtom);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const heldOnMount = useRef(amend.attempt);
    const mountKey = useRef(amend.attempt?.key ?? null);
    useEffect(() => {
        if (mountKey.current !== null && slot.committedKey === mountKey.current) {
            mountKey.current = null;
            onOpenChange(false);
        }
    }, [slot.committedKey, onOpenChange]);
    const savedOnMount = heldOnMount.current && "formSnapshot" in heldOnMount.current.payload
        ? heldOnMount.current.payload.formSnapshot as SavedForm : undefined;
    const restoredKey = useRef<string | null>(heldOnMount.current?.key ?? null);
    const ownSendKey = useRef<string | null>(null);
    const uncertain = amend.status === "uncertain" || amend.resending;
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    // Active masters feed the preview of a discount (po-discount BR8); the picker below adds the PO's own categories.
    const { bySlug: masters, isLoading: mastersLoading, error: mastersError } = useChargeCategorySelector();
    const {
        source, initial, state, patch, changeCurrency, updateTerms, reset, restore, termsTouched, currencyChanged, rateChanged, rateUnavailable, masterRate,
        before, after, chargeRows, supplierPayableChanged, termSummary, pricesMissing, qtyErrors, categoriesMissing, hasPaid, newTermDueDate, syncHint,
        splitMode, split, fixedChargeRows, payableB, setChargeMode, setTermsBMode, updateTermsB, termsBSummary,
    } = useAmendDrawerState({ open, po, rates, masters, locked: amend.attempt !== null, saved: savedOnMount });
    // BR21: while a revision waits, only ETA, notes, and terms without a change of value stay editable; no split starts.
    const waiting = Boolean(source.pending_revision);
    const structureLocked = waiting || splitMode;
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: source.version, refreshAfterConflict });
    const knownCategories = useMemo(() => (source.charges ?? []).map((charge) => ({ slug: charge.category.slug, name: charge.category.name, treatment: charge.treatment, billed_by: charge.billed_by })), [source.charges]);
    const picker = useChargeCategorySelector({ extraOptions: knownCategories });
    const form = useForm<AmendFormValues>({ defaultValues: { ...(savedOnMount?.state ?? initial), reason: savedOnMount?.reason ?? "" } });
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    // 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL from the server: shown on the charge section (po-discount BR3, ui.md).
    const [chargeError, setChargeError] = useState<string | null>(null);
    useEffect(() => {
        if (open && !amend.attempt && !restoredKey.current) {
            form.reset({ ...amendStateFromDetail(source), reason: "" });
            setFormError(null);
            setFieldErrors({});
            setChargeError(null);
        }
    }, [open, source, form]);

    // Keep shared form controls aligned with the financial hook's currency
    // resets and automatic remainder. The hook remains the payload source.
    useEffect(() => {
        form.setValue("expectedDeliveryDate", state.expectedDeliveryDate);
        form.setValue("poDate", state.poDate);
        form.setValue("numberMode", state.numberMode);
        form.setValue("sequence", state.sequence);
        form.setValue("currency", state.currency);
        form.setValue("exchangeRate", state.exchangeRate);
        form.setValue("lines", state.lines);
        form.setValue("charges", state.charges);
        // A0: the absorbing term never shows a negative or zero amount as a valid value.
        form.setValue("terms", termInputs(state.terms, state.currency));
        form.setValue("splitCharges", state.splitCharges);
        form.setValue("termsB", { mode: state.termsB.mode, rows: termInputs(state.termsB.rows, state.currency) });
    }, [form, state]);

    useEffect(() => {
        const attempt = amend.attempt;
        if (!attempt || attempt.key === restoredKey.current || attempt.key === ownSendKey.current || !("formSnapshot" in attempt.payload)) return;
        const saved = attempt.payload.formSnapshot as SavedForm;
        restoredKey.current = attempt.key;
        restore(saved.source, saved.state, saved.termsTouched);
        form.reset({ ...saved.state, reason: saved.reason });
    }, [amend.attempt, form, restore]);

    const handleFailure = (error: ApiClientError, body: PurchaseOrderCommand & { kind: "amend" }) => {
        const code = apiErrorCode(error);
        if (code === "STALE_PURCHASE_ORDER_VERSION") return markStale();
        if (code === "PURCHASE_ORDER_NUMBER_TAKEN") {
            const details = typeof error.body === "object" && error.body !== null && "details" in error.body ? error.body.details : undefined;
            const field = state.numberMode === "MANUAL" && Array.isArray(details) && details.some((item) => item && typeof item === "object" && "path" in item && Array.isArray(item.path) && item.path.length === 2 && item.path[0] === "po_number_change" && item.path[1] === "sequence");
            if (field) setFieldErrors((current) => ({ ...current, "po_number_change.sequence": PO_NUMBER_TAKEN }));
            else setFormError(error.message);
            return;
        }
        if (isDiscountExceedsError(error)) return setChargeError(DISCOUNT_EXCEEDS_MESSAGE);
        // BR21: a second waiting revision is refused; the sheet shows it as an Alert.
        if (code === "PO_REVISION_PENDING") return setFormError(REVISION_PENDING_MESSAGE);
        // AC33: the lines whose "Qty ke PO B" is above the movable quantity (api.md); the answer names each maximum.
        if (code === "PO_SPLIT_QTY_EXCEEDED") {
            const details = PoSplitQtyExceededDetailsSchema.safeParse(typeof error.body === "object" && error.body !== null && "details" in error.body ? error.body.details : undefined);
            if (details.success) {
                setFieldErrors((current) => ({ ...current, ...Object.fromEntries(details.data.lines.map((row) => [`split.${row.item_slug}`, `Maksimal ${Number(row.max_quantity).toLocaleString("id-ID")} dapat dipindah`])) }));
                return;
            }
        }
        const handled = handleApiFormError<Record<string, string>>(error, (name, issue) => {
            const splitLine = /^split_lines\.(\d+)\.quantity$/.exec(name);
            if (splitLine) {
                const slug = body.body.split_lines?.[Number(splitLine[1])]?.item_slug;
                if (slug) return setFieldErrors((current) => ({ ...current, [`split.${slug}`]: issue.message ?? "" }));
            }
            const field = amendFieldPath(name, { payload: body.body.items?.map((item) => item.item_slug) ?? [], lines: state.lines.map((line) => line.slug) });
            if (field === "reason") form.setError("reason", { type: "server", message: issue.message ?? "" });
            else if (field === "po_number_change.sequence" && state.numberMode !== "MANUAL") setFormError(issue.message ?? error.message);
            else if (field) setFieldErrors((current) => ({ ...current, [field]: issue.message ?? "" }));
            else setFormError(issue.message ?? error.message);
        }, { onUnmappedIssue: (message) => setFormError(message) });
        if (!handled) setFormError(error.message);
    };
    const rejection = amend.postReplayRejection ?? amend.firstSendFailure;
    useEffect(() => {
        if (!rejection || rejection.attempt.payload.kind !== "amend") return;
        handleFailure(rejection.error, rejection.attempt.payload);
        amend.acknowledge(rejection.key);
    }, [rejection?.key]);

    const editNumber = (next: Partial<Pick<AmendState, "poDate" | "numberMode" | "sequence">>, ...clearErrors: string[]) => {
        patch(next);
        setFieldErrors((current) => {
            if (clearErrors.every((field) => !current[field])) return current;
            const remaining = { ...current };
            for (const field of clearErrors) delete remaining[field];
            return remaining;
        });
    };

    const editSequence = (sequence: string) => {
        if (sequence === state.sequence) return;
        if (fieldErrors[SEQUENCE_FIELD] === INVALID_SEQUENCE && !PurchaseOrderNumberSequenceSchema.safeParse(sequence).success) {
            patch({ sequence });
            return;
        }
        editNumber({ sequence }, SEQUENCE_FIELD);
    };

    const buildAmendBody = (reason: string) => buildPurchaseOrderAmendPayload({
        expectedVersion: currentVersion, reason,
        initial: snapshotFromState(initial, source.exchange_rate_history_id),
        current: snapshotFromState(state, amendSnapshotId({
            currencyChanged, targetCurrency: state.currency, ratesId: rates?.id ?? null, poSnapshotId: source.exchange_rate_history_id,
        })),
        // Terms are owed to the supplier: resend them only when the supplier payable moves.
        totalChanged: supplierPayableChanged,
    });
    // U9: the hint of the outcome before the save. A form that does not build yet (no change, a missing price) shows none.
    const outcomeHint = (() => {
        if (splitMode) return PENDING_OUTCOME_HINT;
        let body;
        try { body = buildAmendBody("-"); } catch { return null; }
        return predictAmendOutcome(body, supplierPayableChanged) === "APPLIED" ? `Perubahan ini langsung berlaku sebagai Rev ${(source.revision_no ?? 0) + 1}` : PENDING_OUTCOME_HINT;
    })();

    const submit = async ({ reason }: AmendFormValues) => {
        if (amend.isSaving || uncertain || isReloading || isStale) return;
        setFormError(null);
        setFieldErrors({});
        setChargeError(null);
        form.clearErrors();
        if (!reason.trim()) return form.setError("reason", { type: "required", message: "Catatan amend wajib diisi" });
        let body;
        if (splitMode) {
            // BR24: a split sends its own fields only (FS09). Each "Qty ke PO B" and the terms of PO B are checked first.
            if (state.lines.some((line) => amendLineSplitError(line.splitQty, line.splittableQty) !== null)) return setFormError("Periksa qty untuk PO B");
            if (state.termsB.mode === "MANUAL" && (termsBSummary.error || termsTotalError(state.termsB.rows, payableB))) return;
            try {
                body = buildPurchaseOrderSplitPayload({
                    expectedVersion: currentVersion, reason,
                    lines: state.lines.map((line) => ({ slug: line.slug, quantity: line.splitQty })),
                    charges: fixedChargeRows.map((row) => ({ slug: row.slug, mode: row.mode })),
                    termsB: state.termsB.mode === "MANUAL"
                        ? { mode: "MANUAL", payment_terms: state.termsB.rows.map((row) => ({ amount: row.amount, due_date: row.due_date })) }
                        : { mode: "COPY_PATTERN" },
                });
            } catch (error) {
                return setFormError(payloadErrorMessage(error));
            }
        } else {
            // A manual sequence must be three digits from 001 to 999.
            if (state.numberMode === "MANUAL" && !PurchaseOrderNumberSequenceSchema.safeParse(state.sequence).success) return setFieldErrors({ [SEQUENCE_FIELD]: INVALID_SEQUENCE });
            if (pricesMissing) return setFormError("Semua harga wajib diisi");
            if (qtyErrors.some((error) => error !== null)) return setFormError("Periksa qty item");
            if (categoriesMissing) return setFormError("Semua biaya wajib memilih jenis");
            if (rateUnavailable) return setFormError(`Kurs ${state.currency} wajib diisi`);
            // The section already shows termSummary.error live. A copy in formError would stay after the value is valid again.
            if (termSummary.error) return;
            try {
                body = buildAmendBody(reason);
            } catch (error) {
                return setFormError(payloadErrorMessage(error));
            }
        }
        const command = { kind: "amend" as const, body };
        // The slot keeps this view state in memory. The key fingerprint must cover only the wire body.
        Object.defineProperty(command, "formSnapshot", { value: { source, state, reason, termsTouched }, enumerable: false });
        try {
            const pending = amend.submit(command);
            ownSendKey.current = slot.get()?.key ?? null;
            const result = await pending;
            if (result.sent) { notify({ title: "Purchase Order", message: amendOutcomeMessage(result.response.revision_outcome) }); onOpenChange(false); }
        } catch { /* The outcome and rejection stay in the slot. */ }
    };

    const resend = async () => {
        try {
            const result = await amend.resend();
            if (result.sent) { notify({ title: "Purchase Order", message: amendOutcomeMessage(result.response.revision_outcome) }); onOpenChange(false); }
        } catch { /* The outcome and rejection stay in the slot. */ }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (amend.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        amend.discard();
        onOpenChange(false);
    };
    const uncertainDescription = poOutcomeDescription(amend.reloadError, amend.error);
    const failureMessage = amend.status === "failure" ? poFailureMessage(amend.error) : null;

    return <><Sheet open={open} onOpenChange={requestClose}>
        <SheetContent className="flex h-dvh w-full flex-col gap-0 overflow-hidden border-border bg-background p-0 shadow-elevated sm:max-w-3xl">
            <SheetHeader className="shrink-0 flex-row items-center gap-3 border-b border-border p-4 pr-12 text-left md:p-6 md:pr-14">
                <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><SquarePen className="size-5 text-primary" /></div>
                <div className="min-w-0">
                    <SheetTitle className="text-base font-bold text-foreground">Ubah PO {formatPoNumberLabel(source)}</SheetTitle>
                    <SheetDescription className="mt-1 text-[11px] text-muted-foreground">{source.supplier.name} · Versi {currentVersion} · {state.currency}</SheetDescription>
                </div>
            </SheetHeader>
            <Form methods={form} onSubmit={form.handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:p-6">
                    {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={uncertainDescription} actionLabel="Periksa Data" onAction={() => { void amend.checkData(); }} disabled={amend.isSaving} />}
                    <fieldset disabled={uncertain || amend.isSaving} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                    {isStale && !uncertain && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then((fresh) => {
                        if (fresh) {
                            reset(fresh);
                            form.reset({ ...amendStateFromDetail(fresh), reason: "" });
                            setFormError(null);
                            setFieldErrors({});
                            setChargeError(null);
                        }
                    }).catch(() => undefined)} />}
                    {waiting && <Alert role="note" className="rounded-md border-warning/25 bg-warning/10 text-warning">
                        <TriangleAlert aria-hidden="true" />
                        <AlertDescription className="text-xs font-bold text-warning">{WAITING_MODE_HINT}</AlertDescription>
                    </Alert>}
                    {splitMode && <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                        <Info aria-hidden="true" />
                        <AlertDescription className="text-xs text-info">{SPLIT_READ_ONLY_HINT}</AlertDescription>
                    </Alert>}
                    <fieldset disabled={structureLocked} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                    <AmendPoNumber control={form.control} block={source.number_change_block} rule={source.po_date_rule ? hintForRule(source.po_date_rule) : undefined}
                        state={state} fieldErrors={fieldErrors} disabled={uncertain || amend.isSaving || structureLocked}
                        onPoDate={(poDate) => editNumber({ poDate }, "po_date", "po_number_change", SEQUENCE_FIELD)}
                        onMode={(numberMode) => editNumber({ numberMode }, "po_number_change", SEQUENCE_FIELD)}
                        onSequence={editSequence} />
                    </fieldset>
                    <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                        <Info aria-hidden="true" />
                        <AlertDescription className="text-xs text-info">Qty tidak bisa diubah — gunakan Batalkan Sisa untuk pengurangan.</AlertDescription>
                    </Alert>
                    <Card className="py-0 rounded-md border-border shadow-none"><CardContent className="flex flex-col gap-4 p-4">
                        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Detail perubahan</h3>
                        <TextareaForm name="reason" control={form.control} label="Catatan perubahan*" aria-label="Catatan perubahan" maxLength={500}
                            error={form.formState.errors.reason} placeholder="Jelaskan catatan perubahan PO..." className="bg-card" />
                        <div className="grid gap-4 sm:grid-cols-2">
                            <DatePickerForm name="expectedDeliveryDate" control={form.control} label="Perkiraan Pengiriman" placeholder="Pilih tanggal pengiriman" clearable
                                error={fieldErrors.expected_delivery_date ? { message: fieldErrors.expected_delivery_date } : undefined}
                                disabled={splitMode}
                                onChange={(date) => patch({ expectedDeliveryDate: date })} onClear={() => patch({ expectedDeliveryDate: "" })} className="min-w-0" />
                            <div className="flex min-w-0 flex-col gap-1.5">
                                <SelectForm name="currency" control={form.control} label="Mata uang" options={CURRENCY_OPTIONS} disabled={hasPaid || structureLocked}
                                    onValueChange={(value) => { const currency = CURRENCIES.find((entry) => entry === value); if (currency && currency !== state.currency) changeCurrency(currency); }} />
                                {hasPaid && <p id="amend-currency-lock" className="text-[11px] text-muted-foreground">Ada termin lunas — batalkan pelunasan dulu untuk mengganti mata uang.</p>}
                            </div>
                        </div>
                    </CardContent></Card>
                    {state.currency !== "IDR" && <AmendRateField currency={state.currency} value={state.exchangeRate} masterRate={masterRate} ratesLoading={ratesLoading}
                        stale={rates?.stale ?? false} locked={(hasPaid && !currencyChanged) || structureLocked} error={fieldErrors.exchangeRate} onChange={(exchangeRate) => patch({ exchangeRate })} />}
                    {currencyChanged && <Alert className="rounded-md border-warning/25 bg-warning/10 text-warning">
                        <TriangleAlert aria-hidden="true" />
                        <AlertDescription className="text-xs font-bold text-warning">Semua harga wajib diisi ulang dalam mata uang baru. Periksa biaya nominal.</AlertDescription>
                    </Alert>}
                    <AmendPriceLines lines={state.lines} currency={state.currency} supplierSlug={source.supplier.slug} syncHint={syncHint} fieldErrors={fieldErrors}
                        readOnly={structureLocked} showSplit={!waiting}
                        onChange={(index, next) => {
                            patch({ lines: state.lines.map((line, i) => (i === index ? { ...line, ...next } : line)) });
                            // L196: a server message at the cell belongs to the rejected value; a new value clears it.
                            const slug = state.lines[index]?.slug;
                            if (next.splitQty !== undefined && slug) setFieldErrors((current) => { const { [`split.${slug}`]: _cleared, ...rest } = current; return rest; });
                        }} />
                    <fieldset disabled={structureLocked} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                    <PoChargeFlagSwitches idPrefix="amend" disabled={structureLocked} flags={state.flags} charges={state.charges} onChange={(flags) => patch({ flags })} />
                    <AmendCharges readOnly={structureLocked} charges={state.charges} currencyChanged={currencyChanged} picker={picker} fieldErrors={fieldErrors}
                        currency={state.currency} rowAmounts={chargeRows} inactiveCategoryNotice={hasInactiveChargeCategory(state.charges, masters, !mastersLoading && mastersError === null)} sectionError={chargeError ?? (after.discountExceedsSubtotal ? DISCOUNT_EXCEEDS_MESSAGE : null)}
                        onChange={(charges) => patch({ charges, flags: reconcileChargeFlags(state.flags, charges) })} />
                    </fieldset>
                    {splitMode && split && <AmendSplitAbBlocks currency={state.currency} fixedCharges={fixedChargeRows} hasPercentCharge={state.charges.some((charge) => charge.charge_type === "PERCENT")}
                        termsB={state.termsB} termsBPercentages={termsBSummary.percentages}
                        patternPercentages={termSummary.percentages}
                        termsBError={termsBSummary.error ?? (state.termsB.mode === "MANUAL" ? termsTotalError(state.termsB.rows, payableB) : null) ?? Object.entries(fieldErrors).find(([key]) => key.startsWith("terms_b."))?.[1] ?? null}
                        result={{ payableA: split.a.supplierPayable, payableB, movedLines: state.lines.filter((line) => parseQuantityText(line.splitQty) > 0).length }}
                        onChargeMode={setChargeMode} onTermsMode={setTermsBMode}
                        onTermChange={(index, next) => updateTermsB((rows) => rows.map((row, i) => (i === index ? { ...row, ...next } : row)))}
                        onTermAdd={() => updateTermsB((rows) => [...rows, { amount: 0, due_date: newTermDueDate(), locked: false }])}
                        onTermRemove={(index) => updateTermsB((rows) => rows.filter((_, i) => i !== index))} />}
                    {!splitMode && <AmendSummary before={before} after={after} beforeCurrency={initial.currency} afterCurrency={state.currency}
                        dateChange={state.poDate !== initial.poDate ? { from: initial.poDate, to: state.poDate } : null} numberChange={poNumberChange(state)} />}
                    {rateChanged && !currencyChanged && <p className="text-[11px] text-muted-foreground">Kurs berubah: nominal IDR baris, biaya, dan termin ikut dihitung ulang.</p>}
                    <fieldset disabled={splitMode} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                    <AmendPaymentTerms terms={state.terms} percentages={termSummary.percentages} currency={state.currency} error={termSummary.error}
                        onChange={(index, next) => updateTerms((terms) => terms.map((term, i) => (i === index ? { ...term, ...next } : term)))}
                        onAdd={() => updateTerms((terms) => [...terms, { amount: 0, due_date: newTermDueDate(), locked: false }])}
                        onRemove={(index) => updateTerms((terms) => terms.filter((_, i) => i !== index))} />
                    </fieldset>
                    {!uncertain && (formError || failureMessage) && <Alert variant="destructive" className="rounded-md border-destructive/25 bg-destructive/10">
                        <TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-destructive">{formError ?? failureMessage}</AlertDescription>
                    </Alert>}
                    {outcomeHint && <p role="status" className="text-xs font-semibold text-foreground">{outcomeHint}</p>}
                    </fieldset>
                </div>
                <SheetFooter className="mt-0 shrink-0 flex-col-reverse border-t border-border bg-card sm:flex-row sm:justify-end md:px-6">
                    <Button type="button" variant="outline" className="rounded-md shadow-none" onClick={() => requestClose(false)} disabled={amend.isSaving}>{uncertain ? "Tutup" : "Batal"}</Button>
                    {uncertain ? amend.canResend && <Button type="button" variant="success" disabled={amend.isSaving} onClick={() => void resend()}>Kirim Ulang</Button> :
                        <Button type="submit" className="rounded-md shadow-none" disabled={amend.isSaving || isReloading || isStale}>
                            {amend.isSaving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                            {amend.isSaving ? "Memproses..." : "Simpan Perubahan"}
                        </Button>}
                </SheetFooter>
            </Form>
        </SheetContent>
    </Sheet><ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Status penyimpanan belum pasti." confirmLabel="Tutup" onConfirm={() => { if (amend.discard()) onOpenChange(false); }} /></>;
}
