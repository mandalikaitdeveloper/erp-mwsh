import { useEffect, useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { SupplierCurrency } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { useActionPurchaseOrder } from "../../use.po";
import { calculateAmendTotals, rebalanceAmendTerms, summarizeAmendTerms } from "../../po-amend-calc";
import { buildPurchaseOrderAmendPayload } from "../../po-amend-payload";
import { formatPoNumberLabel } from "../../po-number-label";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { amendStateFromDetail, chargesFromState, snapshotFromState, type AmendState } from "./amend-form";
import { AmendPriceLines } from "./amend-price-lines";
import { AmendPaymentTerms } from "./amend-payment-terms";
import { AmendSummary } from "./amend-summary";

const CURRENCIES: readonly SupplierCurrencyDTO[] = SupplierCurrency;

export function AmendDrawer({ open, onOpenChange, po }: { open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO }) {
    const { amend, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    const [source, setSource] = useState(po);
    const initial = useMemo(() => amendStateFromDetail(source), [source]);
    const [state, setState] = useState<AmendState>(initial);
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    useEffect(() => { if (open) { setSource(po); setState(amendStateFromDetail(po)); setFormError(null); setFieldErrors({}); } }, [open, po.slug, po.version]); // eslint-disable-line react-hooks/exhaustive-deps

    const hasPaid = initial.terms.some((term) => term.locked);
    const currencyChanged = state.currency !== initial.currency;
    const rate = state.currency === "IDR" ? 1 : currencyChanged ? rates?.rates[state.currency] : source.exchange_rate;
    const rateUnavailable = currencyChanged && state.currency !== "IDR" && !(typeof rate === "number" && rate > 0);
    const supplierCurrency = source.supplier.currency;
    const syncDisabledReason = supplierCurrency === undefined ? "Mata uang supplier tidak diketahui"
        : supplierCurrency !== state.currency ? `Mata uang PO berbeda dari mata uang supplier (${supplierCurrency})` : null;

    const before = calculateAmendTotals(initial.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: l.initialPrice })), chargesFromState(initial.charges), source.exchange_rate);
    const after = calculateAmendTotals(state.lines.map((l) => ({ effectiveQty: l.effectiveQty, unitPrice: Number(l.price) || 0 })), chargesFromState(state.charges), typeof rate === "number" ? rate : 0);
    const totalChanged = after.total !== before.total;
    const termSummary = summarizeAmendTerms(state.terms, after.total);
    const pricesMissing = state.lines.some((line) => line.price.trim() === "" || !Number.isFinite(Number(line.price)));

    // Rebalance through the last unlocked term whenever the total moves.
    useEffect(() => {
        setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms, after.total, current.expectedDeliveryDate || new Date().toISOString().slice(0, 10)) }));
    }, [after.total]);

    const patch = (next: Partial<AmendState>) => setState((current) => ({ ...current, ...next }));
    const changeCurrency = (currency: SupplierCurrencyDTO) => patch({
        currency,
        lines: state.lines.map((line) => ({ ...line, price: currency === initial.currency ? String(line.initialPrice) : "", syncMasterPrice: false })),
    });

    const submit = () => {
        setFormError(null);
        setFieldErrors({});
        if (!state.reason.trim()) return setFormError("Alasan amend wajib diisi");
        if (pricesMissing) return setFormError("Semua harga wajib diisi");
        if (rateUnavailable) return setFormError(`Kurs master ${state.currency} tidak tersedia`);
        if (termSummary.error) return setFormError(termSummary.error);
        let body;
        try {
            body = buildPurchaseOrderAmendPayload({
                expectedVersion: currentVersion, reason: state.reason,
                initial: snapshotFromState(initial, source.exchange_rate_history_id),
                current: snapshotFromState(state, currencyChanged ? rates?.id ?? null : source.exchange_rate_history_id),
                totalChanged,
            });
        } catch (error) {
            return setFormError(error instanceof Error ? error.message : "Periksa data amend");
        }
        amend.mutate({ slug: po.slug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => {
                if (error.status === 409) return markStale();
                const handled = handleApiFormError<Record<string, string>>(
                    error,
                    (name, issue) => setFieldErrors((current) => ({ ...current, [name]: issue.message ?? "" })),
                    { onUnmappedIssue: (message) => setError({ message }) },
                );
                if (!handled) setError({ message: error.message });
            },
        });
    };

    return <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-3xl">
            <SheetHeader>
                <SheetTitle>Amend PO {formatPoNumberLabel(source)} · {source.supplier.name} · v{currentVersion}</SheetTitle>
                <SheetDescription>Qty tidak bisa diubah — gunakan Cancel Sisa untuk pengurangan.</SheetDescription>
            </SheetHeader>
            {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then((fresh) => { if (fresh) { setSource(fresh); setState(amendStateFromDetail(fresh)); } }).catch(() => undefined)} />}
            <label className="flex flex-col gap-1 text-[10px] font-extrabold uppercase text-muted-foreground">Alasan perubahan*
                <Textarea aria-label="Alasan Perubahan" value={state.reason} maxLength={500} onChange={(event) => patch({ reason: event.target.value })} placeholder="Alasan perubahan..." />
                {fieldErrors.reason && <span className="text-xs font-normal normal-case text-destructive">{fieldErrors.reason}</span>}</label>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[10px] font-extrabold uppercase text-muted-foreground">Perkiraan pengiriman
                    <Input type="date" aria-label="Perkiraan Pengiriman" value={state.expectedDeliveryDate} onChange={(event) => patch({ expectedDeliveryDate: event.target.value })} className="h-9 text-xs" /></label>
                <div className="flex flex-col gap-1 text-[10px] font-extrabold uppercase text-muted-foreground">Mata uang
                    <Select value={state.currency} onValueChange={(value) => changeCurrency(value as SupplierCurrencyDTO)} disabled={hasPaid}>
                        <SelectTrigger aria-label="Mata uang" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>{CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent>
                    </Select>
                    {hasPaid && <p className="text-[11px] font-normal text-muted-foreground">Ada termin lunas — batalkan pelunasan dulu untuk mengganti mata uang.</p>}
                </div>
            </div>
            {currencyChanged && <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-xs">
                {ratesLoading ? "Memuat kurs master..." : rateUnavailable ? `Kurs master ${state.currency} tidak tersedia. Tidak dapat menyimpan amend.`
                    : `Kurs master: 1 ${state.currency} = Rp${Number(rate).toLocaleString("id-ID")}${rates?.stale ? " · data kurs kedaluwarsa" : ""}`}
                <p className="mt-1 font-bold">Semua harga wajib diisi ulang dalam mata uang baru. Periksa biaya nominal.</p>
            </div>}
            <AmendPriceLines lines={state.lines} currency={state.currency} syncDisabledReason={syncDisabledReason} fieldErrors={fieldErrors}
                onChange={(index, next) => patch({ lines: state.lines.map((line, i) => (i === index ? { ...line, ...next } : line)) })} />
            <section className="flex flex-col gap-2" aria-label="Biaya">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya</h3>
                {state.charges.map((charge, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_120px_120px_32px] items-center gap-2">
                    <Input aria-label={`Label biaya ${index + 1}`} value={charge.label} onChange={(event) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, label: event.target.value } : c)) })} className="h-9 text-xs" />
                    <Select value={charge.charge_type} onValueChange={(value) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, charge_type: value as "PERCENT" | "FIXED", value: "" } : c)) })}>
                        <SelectTrigger aria-label={`Tipe biaya ${index + 1}`} className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="PERCENT">Persentase</SelectItem><SelectItem value="FIXED">Nominal</SelectItem></SelectContent>
                    </Select>
                    <Input inputMode="decimal" aria-label={`Nilai biaya ${index + 1}`} value={charge.value} onChange={(event) => patch({ charges: state.charges.map((c, i) => (i === index ? { ...c, value: event.target.value } : c)) })} className={`h-9 text-right text-xs ${currencyChanged && charge.charge_type === "FIXED" ? "border-warning" : ""}`} />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Hapus biaya ${index + 1}`} onClick={() => patch({ charges: state.charges.filter((_, i) => i !== index) })}>×</Button>
                </div>)}
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => patch({ charges: [...state.charges, { label: "", charge_type: "FIXED", value: "" }] })}>Tambah biaya</Button>
            </section>
            <AmendSummary before={before} after={after} beforeCurrency={initial.currency} afterCurrency={state.currency} />
            <AmendPaymentTerms terms={state.terms} percentages={termSummary.percentages} currency={state.currency} error={termSummary.error}
                onChange={(index, next) => setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms.map((term, i) => (i === index ? { ...term, ...next } : term)), after.total, current.expectedDeliveryDate) }))}
                onAdd={() => setState((current) => ({ ...current, terms: rebalanceAmendTerms([...current.terms, { amount: 0, due_date: current.expectedDeliveryDate || new Date().toISOString().slice(0, 10), locked: false }], after.total, current.expectedDeliveryDate) }))}
                onRemove={(index) => setState((current) => ({ ...current, terms: rebalanceAmendTerms(current.terms.filter((_, i) => i !== index), after.total, current.expectedDeliveryDate) }))} />
            {formError && <p role="alert" className="text-xs text-destructive">{formError}</p>}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                <Button type="button" size="sm" onClick={submit} disabled={amend.isPending || isReloading || rateUnavailable}>{amend.isPending ? "Memproses..." : "Simpan Amend"}</Button>
            </div>
        </SheetContent>
    </Sheet>;
}
