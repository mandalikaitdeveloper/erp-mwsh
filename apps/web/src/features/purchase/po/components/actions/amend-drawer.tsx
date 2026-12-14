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
import { formatCurrencyAmount } from "@/lib/utils";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useActionPurchaseOrder } from "@/features/purchase/po/use.po";
import { buildPurchaseOrderAmendPayload } from "@/features/purchase/po/po-amend-payload";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
import { hasInactiveChargeCategory } from "@/features/purchase/po/po-charge-preview";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { amendFieldPath, amendSnapshotId, amendStateFromDetail, poNumberChange, snapshotFromState, type AmendFormValues, type AmendState } from "./amend-form";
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
    } = useAmendDrawerState({ open, po, rates, masters, locked: amend.attempt !== null, saved: savedOnMount });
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
        const lastUnlocked = state.terms.reduce((last, term, index) => term.locked ? last : index, -1);
        form.setValue("terms", state.terms.map((term, index) => ({
            ...term,
            // A0: the absorbing term never shows a negative or zero amount as a valid value.
            input: index === lastUnlocked && !(term.amount > 0) ? "-"
                : term.locked || index === lastUnlocked
                ? formatCurrencyAmount(term.amount, state.currency)
                : term.input ?? String(term.amount),
        })));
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
        const handled = handleApiFormError<Record<string, string>>(error, (name, issue) => {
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

    const submit = async ({ reason }: AmendFormValues) => {
        if (amend.isSaving || uncertain || isReloading || isStale) return;
        setFormError(null);
        setFieldErrors({});
        setChargeError(null);
        form.clearErrors();
        if (!reason.trim()) return form.setError("reason", { type: "required", message: "Catatan amend wajib diisi" });
        // A manual sequence must be three digits from 001 to 999.
        if (state.numberMode === "MANUAL" && !PurchaseOrderNumberSequenceSchema.safeParse(state.sequence).success) return setFieldErrors({ [SEQUENCE_FIELD]: INVALID_SEQUENCE });
        if (pricesMissing) return setFormError("Semua harga wajib diisi");
        if (qtyErrors.some((error) => error !== null)) return setFormError("Periksa qty item");
        if (categoriesMissing) return setFormError("Semua biaya wajib memilih jenis");
        if (rateUnavailable) return setFormError(`Kurs ${state.currency} wajib diisi`);
        // The section already shows termSummary.error live. A copy in formError would stay after the value is valid again.
        if (termSummary.error) return;
        let body;
        try {
            body = buildPurchaseOrderAmendPayload({
                expectedVersion: currentVersion, reason,
                initial: snapshotFromState(initial, source.exchange_rate_history_id),
                current: snapshotFromState(state, amendSnapshotId({
                    currencyChanged, targetCurrency: state.currency, ratesId: rates?.id ?? null, poSnapshotId: source.exchange_rate_history_id,
                })),
                // Terms are owed to the supplier: resend them only when the supplier payable moves.
                totalChanged: supplierPayableChanged,
            });
        } catch (error) {
            return setFormError(error instanceof Error ? error.message : "Periksa data amend");
        }
        const command = { kind: "amend" as const, body };
        // The slot keeps this view state in memory. The key fingerprint must cover only the wire body.
        Object.defineProperty(command, "formSnapshot", { value: { source, state, reason, termsTouched }, enumerable: false });
        try {
            const pending = amend.submit(command);
            ownSendKey.current = slot.get()?.key ?? null;
            const result = await pending;
            if (result.sent) { notify({ title: "Purchase Order", message: "PO disimpan." }); onOpenChange(false); }
        } catch { /* The outcome and rejection stay in the slot. */ }
    };

    const resend = async () => {
        try {
            const result = await amend.resend();
            if (result.sent) { notify({ title: "Purchase Order", message: "PO disimpan." }); onOpenChange(false); }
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
                    <AmendPoNumber control={form.control} block={source.number_change_block} rule={source.po_date_rule ? hintForRule(source.po_date_rule) : undefined}
                        state={state} fieldErrors={fieldErrors} disabled={uncertain || amend.isSaving}
                        onPoDate={(poDate) => editNumber({ poDate }, "po_date", "po_number_change", SEQUENCE_FIELD)}
                        onMode={(numberMode) => editNumber({ numberMode }, "po_number_change", SEQUENCE_FIELD)}
                        onSequence={editSequence} />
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
                                onChange={(date) => patch({ expectedDeliveryDate: date })} onClear={() => patch({ expectedDeliveryDate: "" })} className="min-w-0" />
                            <div className="flex min-w-0 flex-col gap-1.5">
                                <SelectForm name="currency" control={form.control} label="Mata uang" options={CURRENCY_OPTIONS} disabled={hasPaid}
                                    onValueChange={(value) => { const currency = CURRENCIES.find((entry) => entry === value); if (currency && currency !== state.currency) changeCurrency(currency); }} />
                                {hasPaid && <p id="amend-currency-lock" className="text-[11px] text-muted-foreground">Ada termin lunas — batalkan pelunasan dulu untuk mengganti mata uang.</p>}
                            </div>
                        </div>
                    </CardContent></Card>
                    {state.currency !== "IDR" && <AmendRateField currency={state.currency} value={state.exchangeRate} masterRate={masterRate} ratesLoading={ratesLoading}
                        stale={rates?.stale ?? false} locked={hasPaid && !currencyChanged} error={fieldErrors.exchangeRate} onChange={(exchangeRate) => patch({ exchangeRate })} />}
                    {currencyChanged && <Alert className="rounded-md border-warning/25 bg-warning/10 text-warning">
                        <TriangleAlert aria-hidden="true" />
                        <AlertDescription className="text-xs font-bold text-warning">Semua harga wajib diisi ulang dalam mata uang baru. Periksa biaya nominal.</AlertDescription>
                    </Alert>}
                    <AmendPriceLines lines={state.lines} currency={state.currency} supplierSlug={source.supplier.slug} syncHint={syncHint} fieldErrors={fieldErrors}
                        onChange={(index, next) => patch({ lines: state.lines.map((line, i) => (i === index ? { ...line, ...next } : line)) })} />
                    <PoChargeFlagSwitches idPrefix="amend" flags={state.flags} charges={state.charges} onChange={(flags) => patch({ flags })} />
                    <AmendCharges charges={state.charges} currencyChanged={currencyChanged} picker={picker} fieldErrors={fieldErrors}
                        currency={state.currency} rowAmounts={chargeRows} inactiveCategoryNotice={hasInactiveChargeCategory(state.charges, masters, !mastersLoading && mastersError === null)} sectionError={chargeError ?? (after.discountExceedsSubtotal ? DISCOUNT_EXCEEDS_MESSAGE : null)}
                        onChange={(charges) => patch({ charges, flags: reconcileChargeFlags(state.flags, charges) })} />
                    <AmendSummary before={before} after={after} beforeCurrency={initial.currency} afterCurrency={state.currency}
                        dateChange={state.poDate !== initial.poDate ? { from: initial.poDate, to: state.poDate } : null} numberChange={poNumberChange(state)} />
                    {rateChanged && !currencyChanged && <p className="text-[11px] text-muted-foreground">Kurs berubah: nominal IDR baris, biaya, dan termin ikut dihitung ulang.</p>}
                    <AmendPaymentTerms terms={state.terms} percentages={termSummary.percentages} currency={state.currency} error={termSummary.error}
                        onChange={(index, next) => updateTerms((terms) => terms.map((term, i) => (i === index ? { ...term, ...next } : term)))}
                        onAdd={() => updateTerms((terms) => [...terms, { amount: 0, due_date: newTermDueDate(), locked: false }])}
                        onRemove={(index) => updateTerms((terms) => terms.filter((_, i) => i !== index))} />
                    {!uncertain && (formError || failureMessage) && <Alert variant="destructive" className="rounded-md border-destructive/25 bg-destructive/10">
                        <TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-destructive">{formError ?? failureMessage}</AlertDescription>
                    </Alert>}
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
