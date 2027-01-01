import { useEffect, useId } from "react";
import { format } from "date-fns";
import { Controller, type UseFormReturn } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { PURCHASE_ORDER_PAYMENT_TERM_LIMIT, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PaymentFormValues } from "@/features/purchase/po/payment-form.schema";
import type { PaymentTargetTerm } from "@/features/purchase/po/payment-preview";

type Props = {
    form: UseFormReturn<PaymentFormValues>;
    po: ResponsePurchaseOrderDTO;
    target: PaymentTargetTerm;
    /** The underpayment, as a decimal string below the target remainder. */
    amount: string;
    paidOn: string;
    /** `MOVE` sends the remainder to a term that does not exist yet (BR6). */
    needsNewTerm: boolean;
    disabled: boolean;
};

const cents = (value: number | string): number => Math.round(Number(value) * 100);

/** `Sisa termin` (po-payment-term BR5, BR6): where the remainder of an underpayment goes, and the due date of a new term. */
export function PaymentRemainderChoice({ form, po, target, amount, paidOn, needsNewTerm, disabled }: Props) {
    const labelId = useId();
    const keepId = useId();
    const moveId = useId();
    const errorId = useId();
    const terms = po.payment_terms ?? [];
    const money = (value: number): string => formatCurrencyAmount(value / 100, po.currency);
    const remainder = money(cents(target.remaining) - cents(amount));
    const closedAt = money(cents(terms[target.number - 1]?.paid_amount ?? 0) + cents(amount));
    const nextIndex = terms.findIndex((term, index) => index >= target.number && term.status !== "PAID" && cents(term.amount) > cents(term.paid_amount ?? 0));
    const destination = needsNewTerm || nextIndex < 0 ? `termin baru (Termin ${terms.length + 1})` : `Termin ${nextIndex + 1}`;
    // BR6 (api.md row 10): a PO at the term limit takes no new term.
    const atTermLimit = needsNewTerm && terms.length >= PURCHASE_ORDER_PAYMENT_TERM_LIMIT;
    const error = form.formState.errors.remainder_choice?.message;
    // A reloaded PO can reach the limit after `MOVE` was chosen; a disabled option must not be sent.
    useEffect(() => {
        if (atTermLimit && form.getValues("remainder_choice") === "MOVE") form.setValue("remainder_choice", "KEEP");
    }, [atTermLimit, form]);
    const options = [
        { value: "KEEP", id: keepId, label: "Tetap di termin ini", help: `Termin ${target.number} tetap terbuka, sisa ${remainder}`, unavailable: false },
        { value: "MOVE", id: moveId, label: "Pindah ke termin berikutnya", help: atTermLimit ? `Maksimal ${PURCHASE_ORDER_PAYMENT_TERM_LIMIT} termin pembayaran; sisa tetap di termin ini` : `Termin ${target.number} ditutup ${closedAt}, sisa ${remainder} masuk ${destination}`, unavailable: atTermLimit },
    ];

    return <Controller
        name="remainder_choice"
        control={form.control}
        render={({ field }) => <>
            <div className="flex flex-col gap-1.5">
                <p id={labelId} className="text-[10px] font-extrabold uppercase text-muted-foreground">Sisa termin</p>
                <RadioGroup aria-labelledby={labelId} aria-describedby={error ? errorId : undefined} value={field.value} onValueChange={(next) => field.onChange(next === "MOVE" ? "MOVE" : "KEEP")} disabled={disabled} className="gap-2">
                    {options.map((option) => <div key={option.value} className="flex items-start gap-2">
                        <RadioGroupItem id={option.id} value={option.value} disabled={disabled || option.unavailable} aria-describedby={`${option.id}-help`} className="mt-0.5" />
                        <div className="flex flex-col gap-0.5">
                            <Label htmlFor={option.id} className="text-xs font-bold">{option.label}</Label>
                            <p id={`${option.id}-help`} className="text-[11px] tabular-nums text-muted-foreground">{option.help}</p>
                        </div>
                    </div>)}
                </RadioGroup>
                {error && <p id={errorId} className="text-xs text-destructive">{error}</p>}
            </div>
            {field.value === "MOVE" && needsNewTerm && <DatePickerForm name="new_term_due_date" control={form.control} label="Jatuh Tempo Termin Baru" required disabled={disabled} error={form.formState.errors.new_term_due_date} isDateDisabled={(date) => format(date, "yyyy-MM-dd") < paidOn} />}
        </>}
    />;
}
