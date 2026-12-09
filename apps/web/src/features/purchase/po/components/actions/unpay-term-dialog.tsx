import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Form } from "@/components/ui/form/main";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrencyAmount } from "@/lib/utils";
import { useActionPurchaseOrderPayTerm } from "@/features/purchase/po/use.po";
import { useConflictReload } from "./use-conflict-reload";
import { PoConflictNotice } from "../form/po-conflict-notice";
import {
    RequestPurchaseOrderPaymentTermUnpaySchema,
    type PurchaseOrderPaymentTermResponseDTO,
    type RequestPurchaseOrderPaymentTermUnpayDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

export function UnpayTermDialog({
    open,
    onOpenChange,
    slug,
    version,
    term,
    currency,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    version: number;
    term: PurchaseOrderPaymentTermResponseDTO;
    currency: SupplierCurrencyDTO;
}) {
    const { unpayTerm, refreshAfterConflict } = useActionPurchaseOrderPayTerm();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({
        open,
        slug,
        version,
        refreshAfterConflict,
    });
    const form = useForm<RequestPurchaseOrderPaymentTermUnpayDTO>({
        resolver: zodResolver(RequestPurchaseOrderPaymentTermUnpaySchema),
        defaultValues: { expected_version: version, reason: "" },
    });

    useEffect(() => {
        if (open) form.reset({ expected_version: currentVersion, reason: "" });
    }, [open, currentVersion, form]);

    const submit = form.handleSubmit((body) => {
        unpayTerm.mutate(
            { slug, termSlug: term.slug, body: { ...body, expected_version: currentVersion } },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    if (error.status === 409) markStale();
                    else form.setError("root", { message: error.message });
                },
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-destructive/10 p-2.5">
                        <RotateCcw className="size-5 text-destructive" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Batalkan Pembayaran Termin</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Termin akan kembali berstatus belum dibayar. Catatan pembatalan disimpan pada riwayat PO.
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}

                <dl className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
                    <dt className="text-muted-foreground">Termin</dt><dd className="font-mono">{term.slug}</dd>
                    <dt className="text-muted-foreground">Jumlah</dt><dd className="font-bold tabular-nums">{formatCurrencyAmount(term.amount, currency)}</dd>
                    <dt className="text-muted-foreground">Jatuh tempo</dt><dd>{new Date(term.due_date).toLocaleDateString("id-ID")}</dd>
                </dl>

                <Form methods={form} onSubmit={submit} className="space-y-4">
                        <FormField
                            control={form.control}
                            name="reason"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Catatan pembatalan pembayaran <span className="text-destructive">*</span></FormLabel>
                                    <FormControl>
                                        <Textarea
                                            {...field}
                                            maxLength={500}
                                            placeholder="Jelaskan mengapa status pembayaran harus dibatalkan"
                                            aria-describedby="unpay-reason-hint"
                                        />
                                    </FormControl>
                                    <p id="unpay-reason-hint" className="text-[11px] text-muted-foreground">Wajib diisi, maksimal 500 karakter.</p>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {form.formState.errors.root && (
                            <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>
                        )}

                        <div className="flex items-center justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                            <Button type="submit" variant="destructive" disabled={unpayTerm.isPending || isReloading}>
                                {unpayTerm.isPending ? "Memproses..." : "Batalkan Pembayaran"}
                            </Button>
                        </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
