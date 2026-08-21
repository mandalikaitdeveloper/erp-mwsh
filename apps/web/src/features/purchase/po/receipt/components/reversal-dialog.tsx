import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseReceipt } from "../use.receipt";

const reasonSchema = z.string().trim().min(1, "Alasan reversal wajib diisi");
type ReversalForm = { reason: string };
type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
type ReceiptItem = Receipt["items"][number];

export function ReversalDialog({
    open,
    onOpenChange,
    poSlug,
    receipt,
    item,
    expectedVersion,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    receipt: Receipt;
    item: ReceiptItem;
    expectedVersion: number;
}) {
    const action = useActionPurchaseReceipt();
    const [reason, setReason] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
    const form = useForm<ReversalForm>({ defaultValues: { reason: "" } });

    useEffect(() => {
        if (!open) return;
        setReason("");
        form.reset({ reason: "" });
        setError(null);
        setIdempotencyKey(crypto.randomUUID());
    }, [open, form]);

    const submit = () => {
        const parsed = reasonSchema.safeParse(reason);
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Alasan reversal wajib diisi");
            return;
        }
        action.reverse.mutate(
            {
                poSlug,
                receiptSlug: receipt.slug,
                body: {
                    expected_version: expectedVersion,
                    idempotency_key: idempotencyKey,
                    receipt_item_slug: item.slug,
                    reason: parsed.data,
                },
            },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Reverse receipt line</DialogTitle>
                    <DialogDescription>
                        Reversal selalu penuh untuk satu line immutable. Stock akan dikoreksi pada periode aktif.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-3">
                    <dl className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
                        <dt className="text-muted-foreground">Receipt</dt><dd className="font-mono">{receipt.receipt_number}</dd>
                        <dt className="text-muted-foreground">RM</dt><dd>{item.rm.name}</dd>
                        <dt className="text-muted-foreground">Gudang</dt><dd>{receipt.warehouse.name}</dd>
                        <dt className="text-muted-foreground">Tanggal asli</dt><dd>{receipt.receipt_date.toLocaleDateString("id-ID")}</dd>
                        <dt className="text-muted-foreground">Qty penuh</dt><dd className="font-mono">{item.qty} {item.rm.uom ?? ""}</dd>
                    </dl>
                    <p className="text-xs text-muted-foreground">Line ini akan dibalik penuh; qty tidak dapat diedit dan tidak mendukung partial reversal.</p>
                    {!item.is_reversible && (
                        <p className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                            Receipt line ini sudah direversal oleh {item.reversed_by_item_slug ?? "line reversal lain"}.
                        </p>
                    )}
                    <Form methods={form} className="contents">
                        <TextareaForm
                            name="reason"
                            control={form.control}
                            label="Alasan reversal"
                            placeholder="Alasan koreksi..."
                            maxLength={500}
                            error={error ? { message: error } : undefined}
                            onChange={(event) => setReason(event.target.value)}
                        />
                    </Form>
                    {action.reverse.error && (
                        action.reverse.error.status === 409 ? (
                            <p role="alert" className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                                PO ini sudah berubah oleh pengguna lain. Tutup dialog ini, data akan dimuat ulang otomatis.
                            </p>
                        ) : (
                            <p role="alert" className="text-xs text-destructive">{action.reverse.error.message}</p>
                        )
                    )}
                </div>
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                    {item.is_reversible && (
                        <Button disabled={action.reverse.isPending} onClick={submit}>
                            {action.reverse.isPending ? "Memproses..." : "Reverse receipt line"}
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
