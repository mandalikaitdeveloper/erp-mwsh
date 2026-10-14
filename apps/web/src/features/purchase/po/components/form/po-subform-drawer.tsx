import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Calculator, CalendarClock, Plus, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { useFieldArray, useForm, useFormContext, useWatch, type FieldErrors, type SubmitErrorHandler } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { formatCurrencyAmount } from "@/lib/utils";
import { notificationAtom } from "@/shared/store";
import { RequestPurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useFormPurchaseOrder } from "../../use.po";
import { formatPoNumberLabel } from "../../po-number-label";
import {
    PurchaseOrderFormChargeSchema,
    PurchaseOrderFormPaymentTermSchema,
} from "./po.form.schema";
import { buildDefaultValues, defaultCharge, defaultPaymentTerm } from "./po-editor-defaults";
import { PoCorrectionProvider, chargePatchSetter, termPatchSetter } from "./po-correction-context";
import { PoCorrectionPanel } from "./po-correction-panel";
import { PoCorrectionChip } from "./po-correction-chip";
import { PoChargeCategorySelect } from "./po-charge-category-select";
import { PoChargeScopeSummary } from "../po-charge-scope-summary";
import { summarizeChargeScopes } from "../../po-charge-scope";
import { applyChargeCategoryDefaults } from "../../po-charge-defaults";
import { useChargeCategorySelector, type ChargeCategoryExtra } from "@/features/master/charge-category/use.charge-category-picker";

type SubformMode = "charges" | "payment_terms";
type Currency = ResponsePurchaseOrderDTO["currency"];

const numeric = (value: unknown): number => Number.isFinite(Number(value ?? "")) ? Number(value) : 0;

const toChargesPayload = (values: { charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }) => values.charges.map((charge) => ({
    label: charge.label,
    charge_type: charge.charge_type,
    category_slug: charge.category_slug,
    ...(charge.charge_type === "PERCENT"
        ? { percent_value: Number(charge.percent_value ?? 0) }
        : { fixed_amount: Number(charge.fixed_amount ?? 0) }),
}));

const toPaymentTermsPayload = (values: { payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }) => values.payment_terms.map(({ slug: _slug, ...term }) => ({
    ...term,
    percent_of_total: Number(term.percent_of_total),
}));

function ChargesFields({ currency, subtotal, rate, knownCategories, errors }: { currency: Currency; subtotal: number; rate: number; knownCategories: readonly ChargeCategoryExtra[]; errors: FieldErrors<{ charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }> }) {
    const { control, setValue } = useFormContext<{ charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }>();
    const { fields, append, remove } = useFieldArray({ control, name: "charges" });
    const charges = useWatch({ control, name: "charges" }) ?? [];
    const picker = useChargeCategorySelector({ extraOptions: knownCategories });
    const applyCategory = (index: number, slug: string) => {
        const category = picker.bySlug.get(slug);
        const row = charges[index];
        if (!category || !row) return;
        const next = applyChargeCategoryDefaults({
            label: row.label ?? "", charge_type: row.charge_type,
            value: String((row.charge_type === "PERCENT" ? row.percent_value : row.fixed_amount) ?? ""),
        }, category);
        setValue(`charges.${index}.label`, next.label);
        setValue(`charges.${index}.charge_type`, next.charge_type);
        setValue(`charges.${index}.percent_value`, next.charge_type === "PERCENT" ? next.value : "");
        setValue(`charges.${index}.fixed_amount`, next.charge_type === "FIXED" ? next.value : "");
    };
    const scopes = summarizeChargeScopes(subtotal, charges.map((charge) => ({
        charge_type: charge.charge_type, percent_value: numeric(charge.percent_value), fixed_amount: numeric(charge.fixed_amount),
        billed_by: picker.bySlug.get(charge.category_slug)?.billed_by,
    })), rate);
    return <div className="flex flex-col gap-3">
        {fields.map((field, index) => {
            const row = charges[index];
            const valueName = row?.charge_type === "FIXED" ? "fixed_amount" : "percent_value";
            const amount = row?.charge_type === "FIXED" ? numeric(row.fixed_amount) : subtotal * numeric(row?.percent_value) / 100;
            return <Card key={field.id} className="rounded-md border-border shadow-none"><CardContent className="flex flex-col gap-3 p-4">
                <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                    <PoChargeCategorySelect name={`charges.${index}.category_slug`} control={control} options={picker.options} isLoading={picker.isLoading} loadFailed={picker.error !== null} error={errors.charges?.[index]?.category_slug} onValueChange={(slug) => applyCategory(index, slug)} />
                    <InputForm name={`charges.${index}.label`} control={control} label="Label biaya" error={errors.charges?.[index]?.label} />
                </div>
                <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-end">
                    <SelectForm name={`charges.${index}.charge_type`} control={control} label="Tipe biaya" error={errors.charges?.[index]?.charge_type} options={[{ value: "PERCENT", label: "Persentase" }, { value: "FIXED", label: "Nominal" }]} onValueChange={(type) => { setValue(`charges.${index}.percent_value`, type === "PERCENT" ? row?.percent_value ?? "" : ""); setValue(`charges.${index}.fixed_amount`, type === "FIXED" ? row?.fixed_amount ?? "" : ""); }} />
                    <div className="flex flex-col gap-1.5">
                        <InputForm name={`charges.${index}.${valueName}`} control={control} label={row?.charge_type === "FIXED" ? "Nominal" : "Persentase"} error={errors.charges?.[index]?.[valueName]} inputMode="decimal" numberAsString />
                        <PoCorrectionChip match={(c) => c.scope === "CHARGE" && c.anchor_sort_order === index} />
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:justify-end"><span className="text-xs font-black tabular-nums">{formatCurrencyAmount(amount, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label={`Hapus biaya ${index + 1}`} onClick={() => remove(index)}><Trash2 className="size-4" /></Button></div>
                </div>
            </CardContent></Card>;
        })}
        <Button type="button" variant="outline" className="w-fit" onClick={() => append(defaultCharge())}><Plus className="mr-1.5 size-4" />Tambah Biaya</Button>
        <PoChargeScopeSummary scopes={scopes} currency={currency} />
    </div>;
}

function TermsFields({ currency, grandTotal, errors }: { currency: Currency; grandTotal: number; errors: FieldErrors<{ payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }> }) {
    const { control } = useFormContext<{ payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }>();
    const { fields, append, remove } = useFieldArray({ control, name: "payment_terms" });
    const terms = useWatch({ control, name: "payment_terms" }) ?? [];
    return <div className="flex flex-col gap-3">
        {fields.map((field, index) => <Card key={field.id} className="rounded-md border-border shadow-none"><CardContent className="grid gap-3 p-4 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:items-end">
            <div className="flex flex-col gap-1.5">
                <InputForm name={`payment_terms.${index}.percent_of_total`} control={control} label="Persentase" error={errors.payment_terms?.[index]?.percent_of_total} inputMode="decimal" numberAsString />
                <PoCorrectionChip match={(c) => c.scope === "PAYMENT_TERM" && c.anchor_sort_order === index && c.field === "percent_of_total"} />
            </div>
            <div className="flex flex-col gap-1.5">
                <DatePickerForm name={`payment_terms.${index}.due_date`} control={control} label={`Jatuh tempo termin ${index + 1}`} error={errors.payment_terms?.[index]?.due_date} placeholder="Pilih tanggal" />
                <PoCorrectionChip match={(c) => c.scope === "PAYMENT_TERM" && c.anchor_sort_order === index && c.field === "due_date"} />
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end"><span className="text-xs font-black tabular-nums">{formatCurrencyAmount(grandTotal * numeric(terms[index]?.percent_of_total) / 100, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label={`Hapus termin ${index + 1}`} onClick={() => remove(index)}><Trash2 className="size-4" /></Button></div>
        </CardContent></Card>)}
        {errors.payment_terms?.message && <p className="text-xs font-bold text-destructive">{String(errors.payment_terms.message)}</p>}
        <Button type="button" variant="outline" className="w-fit" onClick={() => append(defaultPaymentTerm())}><Plus className="mr-1.5 size-4" />Tambah Termin</Button>
    </div>;
}

function ChargesDrawerForm({ po, subtotal, currency, onOpenChange }: { po: ResponsePurchaseOrderDTO; subtotal: number; currency: Currency; onOpenChange: (open: boolean) => void }) {
    const knownCategories = useMemo(() => (po.charges ?? []).map((charge) => ({ slug: charge.category.slug, name: charge.category.name, treatment: charge.treatment, billed_by: charge.billed_by })), [po.charges]);
    const { updateFinancials } = useFormPurchaseOrder();
    const setNotification = useSetAtom(notificationAtom);
    const defaults = useMemo(() => ({ charges: buildDefaultValues(po).charges ?? [] }), [po]);
    const form = useForm<{ charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }>({ resolver: zodResolver(z.object({ charges: z.array(PurchaseOrderFormChargeSchema).max(20) })), defaultValues: defaults });
    const watchedCharges = useWatch({ control: form.control, name: "charges" });
    const chargesSlice = useMemo(() => ({ charges: watchedCharges ?? [] }), [watchedCharges]);
    const applyCorrection = useMemo(() => chargePatchSetter(form.setValue), [form.setValue]);
    const onInvalid: SubmitErrorHandler<{ charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }> = (errors) => {
        const chargeErrors = Array.isArray(errors.charges) ? errors.charges : [];
        const firstError = chargeErrors.find((charge) => charge && Object.keys(charge).length > 0);
        const message = firstError?.category_slug?.message
            ?? firstError?.label?.message
            ?? firstError?.charge_type?.message
            ?? firstError?.percent_value?.message
            ?? firstError?.fixed_amount?.message
            ?? "Periksa kembali data biaya sebelum menyimpan.";
        const visibleMessage = String(message);
        form.setError("root.serverError", { type: "validation", message: visibleMessage });
    };
    const onSubmit = async (values: { charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> }) => {
        try {
            const parsed = RequestPurchaseOrderSchema.parse({ charges: toChargesPayload(values) });
            await updateFinancials.mutateAsync({ slug: po.slug, body: { expected_version: po.version, charges: parsed.charges } });
            setNotification({ title: "Purchase Order", message: "Biaya berhasil disimpan" });
            onOpenChange(false);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                const message = error instanceof ApiClientError ? error.message : "Gagal menyimpan biaya";
                form.setError("root.serverError", { type: "server", message });
            }
        }
    };
    return <Form methods={form} onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-5 p-4 md:p-6">{form.formState.errors.root?.serverError?.message && <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">{form.formState.errors.root.serverError.message}</p>}<PoCorrectionProvider po={po} slice={chargesSlice} onApply={applyCorrection}><PoCorrectionPanel /><ChargesFields currency={currency} subtotal={subtotal} rate={po.exchange_rate} knownCategories={knownCategories} errors={form.formState.errors} /></PoCorrectionProvider><div className="flex justify-end"><Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={updateFinancials.isPending}>{updateFinancials.isPending ? "Menyimpan..." : "Simpan Biaya"}</Button></div></Form>;
}

function TermsDrawerForm({ po, grandTotal, currency, onOpenChange }: { po: ResponsePurchaseOrderDTO; grandTotal: number; currency: Currency; onOpenChange: (open: boolean) => void }) {
    const { updateFinancials } = useFormPurchaseOrder();
    const setNotification = useSetAtom(notificationAtom);
    const defaults = useMemo(() => ({ payment_terms: buildDefaultValues(po).payment_terms ?? [] }), [po]);
    const form = useForm<{ payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }>({ resolver: zodResolver(z.object({ payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20) })), defaultValues: defaults });
    const watchedTerms = useWatch({ control: form.control, name: "payment_terms" });
    const termsSlice = useMemo(() => ({ payment_terms: watchedTerms ?? [] }), [watchedTerms]);
    const applyCorrection = useMemo(() => termPatchSetter(form.setValue), [form.setValue]);
    const onInvalid: SubmitErrorHandler<{ payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }> = (errors) => {
        const termErrors = Array.isArray(errors.payment_terms) ? errors.payment_terms : [];
        const firstError = termErrors.find((term) => term && Object.keys(term).length > 0);
        const message = firstError?.percent_of_total?.message
            ?? firstError?.due_date?.message
            ?? errors.payment_terms?.message
            ?? "Periksa kembali data termin sebelum menyimpan.";
        const visibleMessage = String(message);
        form.setError("root.serverError", { type: "validation", message: visibleMessage });
    };
    const onSubmit = async (values: { payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> }) => {
        try {
            const parsed = RequestPurchaseOrderSchema.parse({ payment_terms: toPaymentTermsPayload(values) });
            await updateFinancials.mutateAsync({ slug: po.slug, body: { expected_version: po.version, payment_terms: parsed.payment_terms } });
            setNotification({ title: "Purchase Order", message: "Termin berhasil disimpan" });
            onOpenChange(false);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                const message = error instanceof ApiClientError ? error.message : "Gagal menyimpan termin";
                form.setError("root.serverError", { type: "server", message });
            }
        }
    };
    return <Form methods={form} onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-5 p-4 md:p-6">{form.formState.errors.root?.serverError?.message && <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">{form.formState.errors.root.serverError.message}</p>}<PoCorrectionProvider po={po} slice={termsSlice} onApply={applyCorrection}><PoCorrectionPanel /><TermsFields currency={currency} grandTotal={grandTotal} errors={form.formState.errors} /></PoCorrectionProvider><div className="flex justify-end"><Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={updateFinancials.isPending}>{updateFinancials.isPending ? "Menyimpan..." : "Simpan Termin"}</Button></div></Form>;
}

export function PurchaseOrderSubformDrawer({ po, mode, open, onOpenChange }: { po: ResponsePurchaseOrderDTO; mode: SubformMode; open: boolean; onOpenChange: (open: boolean) => void }) {
    const title = mode === "charges" ? "Kelola Biaya Tambahan" : "Kelola Termin Pembayaran";
    return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="w-full overflow-y-auto border-border p-0 sm:max-w-2xl"><SheetHeader className="border-b border-border p-4 pr-12 md:p-6 md:pr-12"><div className="flex items-start gap-3"><div className="rounded-md bg-primary/10 p-2.5">{mode === "charges" ? <Calculator className="size-5 text-primary" aria-hidden /> : <CalendarClock className="size-5 text-primary" aria-hidden />}</div><div><SheetTitle className="text-base font-bold text-foreground">{title}</SheetTitle><SheetDescription className="text-[11px] text-muted-foreground">{formatPoNumberLabel(po)} · {po.supplier.name}</SheetDescription></div></div></SheetHeader>{mode === "charges" ? <ChargesDrawerForm po={po} subtotal={numeric(po.subtotal_amount)} currency={po.currency} onOpenChange={onOpenChange} /> : <TermsDrawerForm po={po} grandTotal={numeric(po.supplier_payable_amount)} currency={po.currency} onOpenChange={onOpenChange} />}</SheetContent></Sheet>;
}
