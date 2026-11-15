import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { GeneralReasonFormSchema, type GeneralReasonFormValues } from "../general-receipt-form.schema";
import { useActionPurchaseGeneralReverse } from "../use.general-receipt";

type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];

export function GeneralReversalDialog({
    open,
    onOpenChange,
    poSlug,
    receipt,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    receipt: Receipt;
}) {
    const reverse = useActionPurchaseGeneralReverse(open);
    const form = useForm<GeneralReasonFormValues>({
        resolver: zodResolver(GeneralReasonFormSchema),
        defaultValues: { reason: "" },
    });

    useEffect(() => {
        if (open) form.reset({ reason: "" });
    }, [open, form]);

    // ConfirmDialog keeps itself open when this throws, so a refused reason or a failed call can be retried.
    const confirm = async (): Promise<void> => {
        const valid = await form.trigger();
        if (!valid) throw new Error("reason-invalid");
        await reverse.mutateAsync({ poSlug, receiptSlug: receipt.slug, reason: form.getValues("reason").trim() });
    };

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title={`Batalkan penerimaan ${receipt.receipt_number}?`}
            description="Penerimaan dibatalkan penuh. Stok tidak berubah, sisa jumlah pesanan dibuka kembali."
            confirmLabel="Batalkan Penerimaan"
            variant="destructive"
            isPending={reverse.isPending}
            onConfirm={confirm}
        >
            <Form methods={form} className="flex flex-col gap-3">
                <TextareaForm
                    name="reason"
                    control={form.control}
                    label="Alasan pembatalan penerimaan"
                    placeholder="Contoh: jumlah salah dicatat"
                    maxLength={500}
                    error={form.formState.errors.reason}
                />
            </Form>
            {reverse.error && (
                reverse.error.status === 409 ? (
                    <p role="alert" className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                        Penerimaan ini sudah dibatalkan atau PO sudah berubah. Tutup dialog ini, data akan dimuat ulang otomatis.
                    </p>
                ) : (
                    <p role="alert" className="text-xs text-destructive">{reverse.error.message}</p>
                )
            )}
        </ConfirmDialog>
    );
}
