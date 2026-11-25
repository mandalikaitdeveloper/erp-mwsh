import { useEffect, useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import { SquarePen, Save, Loader2, Info, TriangleAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { SelectForm } from "@/components/ui/form/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { SupplierCurrency } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { formatCurrencyAmount } from "@/lib/utils";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useActionPurchaseOrder } from "../../use.po";
import { buildPurchaseOrderAmendPayload } from "../../po-amend-payload";
import { formatPoNumberLabel } from "../../po-number-label";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "../../po-discount";
import { hasInactiveChargeCategory } from "../../po-charge-preview";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { amendFieldPath, amendSnapshotId, amendStateFromDetail, poNumberChange, snapshotFromState, type AmendFormValues } from "./amend-form";
import { isPoNumberTakenError, PO_NUMBER_TAKEN } from "../../po-amend-payload";
import { AmendPoNumber } from "./amend-po-number";
import { hintForRule } from "../../po-date-rule-hint";
import { useAmendDrawerState } from "./use-amend-drawer-state";
import { AmendPriceLines } from "./amend-price-lines";
import { AmendPaymentTerms } from "./amend-payment-terms";
import { AmendSummary } from "./amend-summary";
import { AmendCharges } from "./amend-charges";
import { AmendRateField } from "./amend-rate-field";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { PoChargeFlagSwitches } from "../charge-flag-switches";
import { reconcileChargeFlags } from "../../po-flags";

const CURRENCIES: readonly SupplierCurrencyDTO[] = SupplierCurrency;
const CURRENCY_OPTIONS = CURRENCIES.map((value) => ({ value, label: value }));

export function AmendDrawer({ open, onOpenChange, po }: { open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO }) {
    const { amend, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    // Active masters feed the preview of a discount (po-discount BR8); the picker below adds the PO's own categories.
    const { bySlug: masters, isLoading: mastersLoading, error: mastersError } = useChargeCategorySelector();
    const {
        source, initial, state, patch, changeCurrency, updateTerms, reset, currencyChanged, rateChanged, rateUnavailable, masterRate,
        before, after, chargeRows, supplierPayableChanged, termSummary, pricesMissing, qtyErrors, categoriesMissing, hasPaid, newTermDueDate, syncHint,
    } = useAmendDrawerState({ open, po, rates, masters });
    const knownCategories = useMemo(() => (source.charges ?? []).map((charge) => ({ slug: charge.category.slug, name: charge.category.name, treatment: charge.treatment, billed_by: charge.billed_by })), [source.charges]);
    const picker = useChargeCategorySelector({ extraOptions: knownCategories });
    const form = useForm<AmendFormValues>({ defaultValues: { ...initial, reason: "" } });
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    // 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL from the server: shown on the charge section (po-discount BR3, ui.md).
    const [chargeError, setChargeError] = useState<string | null>(null);
    useEffect(() => {
        if (open) {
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
        form.setValue("manualDigits", state.manualDigits);
        form.setValue("currency", state.currency);
        form.setValue("exchangeRate", state.exchangeRate);
        form.setValue("lines", state.lines);
        form.setValue("charges", state.charges);
        const lastUnlocked = state.terms.reduce((last, term, index) => term.locked ? last : index, -1);
        form.setValue("terms", state.terms.map((term, index) => ({
            ...term,
            input: term.locked || index === lastUnlocked
                ? formatCurrencyAmount(term.amount, state.currency)
                : term.input ?? String(term.amount),
        })));
    }, [form, state]);

    const submit = ({ reason }: AmendFormValues) => {
        if (amend.isPending || isReloading) return;
        setFormError(null);
        setFieldErrors({});
        setChargeError(null);
        form.clearErrors();
        if (!reason.trim()) return form.setError("reason", { type: "required", message: "Catatan amend wajib diisi" });
        // F1 (DS-O04): a manual number needs exactly four digits; the message goes on the field, not in the generic error.
        if (state.manualDigits !== null && !/^\d{4}$/.test(state.manualDigits)) return setFieldErrors({ po_number: "Isi 4 digit nomor PO" });
        if (pricesMissing) return setFormError("Semua harga wajib diisi");
        if (qtyErrors.some((error) => error !== null)) return setFormError("Periksa qty item");
        if (categoriesMissing) return setFormError("Semua biaya wajib memilih jenis");
        if (rateUnavailable) return setFormError(`Kurs ${state.currency} wajib diisi`);
        if (termSummary.error) return setFormError(termSummary.error);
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
        amend.mutate({ slug: po.slug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => {
                // A taken manual number is a field error (BR10, AC22); any other 409 is a stale version (BR14).
                if (error.status === 409 && isPoNumberTakenError(error)) return setFieldErrors((current) => ({ ...current, po_number: PO_NUMBER_TAKEN }));
                if (error.status === 409) return markStale();
                if (isDiscountExceedsError(error)) return setChargeError(DISCOUNT_EXCEEDS_MESSAGE);
                const handled = handleApiFormError<Record<string, string>>(
                    error,
                    // Paths the drawer does not render must not disappear into fieldErrors.
                    (name, issue) => {
                        const field = amendFieldPath(name, { payload: body.items?.map((item) => item.item_slug) ?? [], lines: state.lines.map((line) => line.slug) });
                        if (field === "reason") form.setError("reason", { type: "server", message: issue.message ?? "" });
                        else if (field) setFieldErrors((current) => ({ ...current, [field]: issue.message ?? "" }));
                        else setError({ message: issue.message ?? error.message });
                    },
                    { onUnmappedIssue: (message) => setError({ message }) },
                );
                if (!handled) setError({ message: error.message });
            },
        });
    };

    return <Sheet open={open} onOpenChange={onOpenChange}>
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
                    {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then((fresh) => { if (fresh) reset(fresh); }).catch(() => undefined)} />}
                    <AmendPoNumber control={form.control} block={source.number_change_block} rule={source.po_date_rule ? hintForRule(source.po_date_rule) : undefined}
                        poDate={state.poDate} poNumber={state.poNumber} manualDigits={state.manualDigits} fieldErrors={fieldErrors}
                        onPoDate={(poDate) => patch({ poDate })} onManualDigits={(manualDigits) => patch({ manualDigits })} />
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
                    <AmendPriceLines lines={state.lines} currency={state.currency} syncHint={syncHint} fieldErrors={fieldErrors}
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
                    {formError && <Alert variant="destructive" className="rounded-md border-destructive/25 bg-destructive/10">
                        <TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-destructive">{formError}</AlertDescription>
                    </Alert>}
                </div>
                <SheetFooter className="mt-0 shrink-0 flex-col-reverse border-t border-border bg-card sm:flex-row sm:justify-end md:px-6">
                    <Button type="button" variant="outline" className="rounded-md shadow-none" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" variant="success" className="rounded-md shadow-none" disabled={amend.isPending || isReloading}>
                        {amend.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}{amend.isPending ? "Memproses..." : "Simpan Perubahan"}
                    </Button>
                </SheetFooter>
            </Form>
        </SheetContent>
    </Sheet>;
}
