import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { qcItemIdentity } from "@/features/qc/components/qc-item-identity";
import { useActionPurchaseReceipt } from "../use.receipt";

const reasonSchema = z.string().trim().min(1, "Catatan pembatalan penerimaan wajib diisi");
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
    const lastReasonRef = useRef<string | null>(null);
    const form = useForm<ReversalForm>({ defaultValues: { reason: "" } });

    useEffect(() => {
        if (!open) return;
        setReason("");
        form.reset({ reason: "" });
        setError(null);
        setIdempotencyKey(crypto.randomUUID());
        lastReasonRef.current = null;
    }, [open, form]);

    const submit = () => {
        const parsed = reasonSchema.safeParse(reason);
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Catatan pembatalan penerimaan wajib diisi");
            return;
        }
        // Same key only for a retry of the same payload; a changed reason gets a new key.
        let activeKey = idempotencyKey;
        if (lastReasonRef.current !== null && lastReasonRef.current !== parsed.data) {
            activeKey = crypto.randomUUID();
            setIdempotencyKey(activeKey);
        }
        lastReasonRef.current = parsed.data;
        action.reverse.mutate(
            {
                poSlug,
                receiptSlug: receipt.slug,
                body: {
                    expected_version: expectedVersion,
                    idempotency_key: activeKey,
                    receipt_item_slug: item.slug,
                    reason: parsed.data,
                },
            },
            {
                onSuccess: () => {
                    lastReasonRef.current = null;
                    setIdempotencyKey(crypto.randomUUID());
                    onOpenChange(false);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Pembatalan Penerimaan</DialogTitle>
                    <DialogDescription>
                        Pembatalan penerimaan selalu penuh untuk satu baris yang tidak dapat diubah. Stok akan dikoreksi pada periode aktif.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-3">
                    <dl className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
                        <dt className="text-muted-foreground">Penerimaan</dt><dd className="font-mono">{receipt.receipt_number}</dd>
                        <dt className="text-muted-foreground">Bahan Baku</dt><dd>{qcItemIdentity(item).name}</dd>
                        <dt className="text-muted-foreground">Gudang</dt><dd>{receipt.warehouse.name}</dd>
                        <dt className="text-muted-foreground">Tanggal asli</dt><dd>{receipt.receipt_date.toLocaleDateString("id-ID")}</dd>
                        <dt className="text-muted-foreground">Qty penuh</dt><dd className="font-mono">{item.qty} {qcItemIdentity(item).uom ?? ""}</dd>
                    </dl>
                    <p className="text-xs text-muted-foreground">Baris ini akan dibatalkan penuh; kuantitas tidak dapat diedit dan tidak mendukung pembatalan sebagian.</p>
                    {!item.is_reversible && (
                        <p className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                            Baris penerimaan ini sudah dibatalkan oleh {item.reversed_by_item_slug ?? "baris pembatalan lain"}.
                        </p>
                    )}
                    <Form methods={form} className="contents">
                        <TextareaForm
                            name="reason"
                            control={form.control}
                            label="Catatan pembatalan penerimaan"
                            placeholder="Catatan koreksi..."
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
                            {action.reverse.isPending ? "Memproses..." : "Batalkan Penerimaan"}
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
