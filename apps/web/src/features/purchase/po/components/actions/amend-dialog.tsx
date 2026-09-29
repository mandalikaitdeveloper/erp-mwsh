import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useSetAtom } from "jotai";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Input } from "@/components/ui/input";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useActionPurchaseOrder } from "../../use.po";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { buildPurchaseOrderAmendPayload } from "../../po-amend-payload";

const amendSchema = z.object({
    reason: z.string().trim().min(1, "Alasan amend wajib diisi").max(500),
    // The date picker owns a YYYY-MM-DD string; conversion to the wire Date
    // happens when the mutation payload is built.
    expected_delivery_date: z.string().optional(),
});
type AmendForm = z.infer<typeof amendSchema>;
type AmendTerm = { slug: string; percent_of_total: number; due_date: string; locked: boolean };
const toTerms = (terms: Array<{ slug: string; percent_of_total: number; due_date: Date | string; status: "PAID" | "UNPAID" }>): AmendTerm[] => terms.map((term) => ({ slug: term.slug, percent_of_total: term.percent_of_total, due_date: new Date(term.due_date).toISOString().slice(0, 10), locked: term.status === "PAID" }));
const toDateInput = (value: Date | string | null | undefined): string | undefined => value ? new Date(value).toISOString().slice(0, 10) : undefined;

export function AmendDialog({
    open,
    onOpenChange,
    slug,
    version,
    expectedDeliveryDate,
    paymentTerms = [],
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    version: number;
    expectedDeliveryDate?: Date | string | null;
    paymentTerms?: Array<{ slug: string; percent_of_total: number; due_date: Date | string; status: "PAID" | "UNPAID" }>;
}) {
    const { amend, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug, version, refreshAfterConflict });
    const form = useForm<AmendForm>({
        resolver: zodResolver(amendSchema),
        defaultValues: { reason: "", expected_delivery_date: toDateInput(expectedDeliveryDate) },
    });
    const [terms, setTerms] = useState<AmendTerm[]>(() => toTerms(paymentTerms));
    const [initialExpectedDeliveryDate, setInitialExpectedDeliveryDate] = useState<Date | string | null | undefined>(expectedDeliveryDate);
    const [initialTerms, setInitialTerms] = useState<AmendTerm[]>(() => toTerms(paymentTerms));

    useEffect(() => {
        if (open) {
            form.reset({ reason: "", expected_delivery_date: toDateInput(expectedDeliveryDate) });
            const nextTerms = toTerms(paymentTerms);
            setTerms(nextTerms);
            setInitialTerms(nextTerms);
            setInitialExpectedDeliveryDate(expectedDeliveryDate);
        }
        // paymentTerms is intentionally excluded: callers pass `x ?? []`, a new
        // array every render, which would otherwise retrigger this effect (and
        // its setTerms) forever. Reset only when the dialog opens for a PO.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, slug, version, form]);

    const submit = form.handleSubmit((values) => {
        let body: ReturnType<typeof buildPurchaseOrderAmendPayload>;
        try {
            body = buildPurchaseOrderAmendPayload({
                expectedVersion: currentVersion,
                reason: values.reason,
                initialExpectedDeliveryDate,
                currentExpectedDeliveryDate: values.expected_delivery_date,
                initialPaymentTerms: initialTerms,
                currentPaymentTerms: terms,
            });
        } catch (error) {
            form.setError("root", { type: "validation", message: error instanceof Error ? error.message : "Periksa data amend" });
            return;
        }
        if (body.expected_version === undefined || body.reason === undefined) {
            form.setError("root", { type: "validation", message: "Data amend tidak lengkap" });
            return;
        }
        amend.mutate({ slug, body },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    handleApiFormError(error, form.setError, {
                        onUnmappedIssue: (message) => setError({ message }),
                    });
                    if (error.status === 409) markStale();
                },
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Amend PO</DialogTitle>
                    <DialogDescription>
                        Perubahan quantity atau harga tidak tersedia di Amend; gunakan Cancel Sisa untuk pengurangan.
                    </DialogDescription>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then((fresh) => { if (fresh) { const nextTerms = toTerms(fresh.payment_terms ?? []); setInitialExpectedDeliveryDate(fresh.expected_delivery_date); setInitialTerms(nextTerms); setTerms(nextTerms); form.reset({ reason: "", expected_delivery_date: toDateInput(fresh.expected_delivery_date) }); } }).catch(() => undefined)} />}
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label="Alasan Perubahan"
                        placeholder="Alasan perubahan..."
                        error={form.formState.errors.reason}
                        maxLength={500}
                    />
                    <DatePickerForm
                        name="expected_delivery_date"
                        control={form.control}
                        label="Perkiraan Pengiriman"
                        clearable
                    />
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={amend.isPending || isReloading}>
                            {amend.isPending ? "Memproses..." : "Simpan Amend"}
                        </Button>
                    </div>
                </Form>
                {terms.length > 0 && <div className="flex flex-col gap-2"><p className="text-[10px] font-extrabold uppercase text-muted-foreground">Termin Pembayaran</p>{terms.map((term, index) => <div key={term.slug} className="grid grid-cols-[100px_1fr_auto] items-center gap-2"><span className="text-xs font-bold">{term.percent_of_total}%</span><Input type="date" aria-label={`Jatuh tempo termin ${index + 1}`} disabled={term.locked} value={term.due_date} onChange={(event) => setTerms((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, due_date: event.target.value } : row))} className="h-9 text-xs" />{term.locked && <span className="text-[10px] font-black text-success">Lunas · Terkunci</span>}</div>)}</div>}
            </DialogContent>
        </Dialog>
    );
}
