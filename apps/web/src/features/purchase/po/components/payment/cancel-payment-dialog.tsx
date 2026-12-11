import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { RotateCcw } from "lucide-react";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { notificationAtom } from "@/shared/store";
import type { PurchaseOrderPaymentResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { CancelPaymentFormSchema, type CancelPaymentFormValues } from "../../payment-form.schema";
import { useActionPurchaseOrderPaymentCancel } from "../../use.po";

const STALE_MESSAGE = "PO sudah berubah. Muat ulang lalu batalkan lagi.";
const dmy = (value: Date | string): string => {
    const [year, month, day] = (typeof value === "string" ? value : value.toISOString()).slice(0, 10).split("-");
    return `${day}/${month}/${year}`;
};

/** `Batalkan Pembayaran`: a required note; the server recomputes every term from the remaining payments. */
export function CancelPaymentDialog({ open, onOpenChange, po, payment }: {
    open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO; payment: PurchaseOrderPaymentResponseDTO;
}) {
    const { cancelPayment } = useActionPurchaseOrderPaymentCancel();
    const notify = useSetAtom(notificationAtom);
    const form = useForm<CancelPaymentFormValues>({ resolver: zodResolver(CancelPaymentFormSchema), defaultValues: { note: "" } });
    const [message, setMessage] = useState<string | null>(null);

    const save = form.handleSubmit(async (values) => {
        setMessage(null);
        try {
            await cancelPayment.mutateAsync({ slug: po.slug, paymentSlug: payment.slug, body: { note: values.note, expected_version: po.version } });
            notify({ title: "Purchase Order", message: "Pembayaran dibatalkan" });
            onOpenChange(false);
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") return setMessage(STALE_MESSAGE);
            if (!handleApiFormError<CancelPaymentFormValues>(error, form.setError, { onUnmappedIssue: setMessage })) setMessage(error instanceof ApiClientError ? error.message : "Permintaan gagal. Coba lagi.");
        }
    });

    return <Dialog open={open} onOpenChange={(next) => { if (!cancelPayment.isPending) onOpenChange(next); }}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-destructive/10 p-2.5"><RotateCcw className="size-5 text-destructive" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">{`Batalkan pembayaran ${formatCurrencyAmount(payment.amount, po.currency)} tanggal ${dmy(payment.paid_on)}?`}</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">Termin dihitung ulang dari pembayaran yang tersisa.</DialogDescription>
                </div>
            </DialogHeader>
            <Form methods={form} onSubmit={save} noValidate className="flex flex-col gap-3">
                <TextareaForm name="note" control={form.control} label="Catatan" maxLength={500} required error={form.formState.errors.note} />
                {message && <Alert variant="destructive"><AlertDescription className="text-xs">{message}</AlertDescription></Alert>}
                <div className="flex items-center justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={cancelPayment.isPending} onClick={() => onOpenChange(false)}>Kembali</Button>
                    <Button type="submit" variant="destructive" size="sm" disabled={cancelPayment.isPending}>{cancelPayment.isPending ? "Memproses..." : "Batalkan Pembayaran"}</Button>
                </div>
            </Form>
        </DialogContent>
    </Dialog>;
}
