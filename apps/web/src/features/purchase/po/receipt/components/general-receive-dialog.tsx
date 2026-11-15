import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { formatQuantity } from "@/lib/utils";
import type { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { openGeneralLines } from "../../po-general-lines";
import {
    GeneralReceiptFormSchema,
    toGeneralReceiptRequest,
    type GeneralReceiptFormValues,
} from "../general-receipt-form.schema";
import { useActionPurchaseGeneralReceive } from "../use.general-receipt";

const MESSAGE_CLASS = "rounded-md border px-3 py-2 text-xs";

function toFormValues(po: ResponsePurchaseOrderDTO, presetItemSlug: string | undefined): GeneralReceiptFormValues {
    return {
        notes: "",
        lines: openGeneralLines(po.items ?? []).map((item) => ({
            po_item_slug: item.slug,
            name: item.rm.name,
            uom: item.rm.uom,
            open_qty: item.open_qty,
            qty: item.slug === presetItemSlug ? String(item.open_qty) : "",
        })),
    };
}

function ServerMessage({ error }: { error: ApiClientError }) {
    // 409: someone else changed the PO. The hook already refreshes the detail (IM25, S11).
    return error.status === 409 ? (
        <p role="alert" className={`${MESSAGE_CLASS} border-warning/25 bg-warning/10 text-warning`}>
            PO ini sudah berubah oleh pengguna lain. Tutup dialog ini, data akan dimuat ulang otomatis.
        </p>
    ) : (
        <p role="alert" className={`${MESSAGE_CLASS} border-destructive/25 bg-destructive/10 text-destructive`}>{error.message}</p>
    );
}

export function GeneralReceiveDialog({
    open,
    onOpenChange,
    po,
    presetItemSlug,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    /** The line whose Terima action opened the dialog; its quantity starts at the open quantity. */
    presetItemSlug?: string;
}) {
    const receive = useActionPurchaseGeneralReceive(open);
    const form = useForm<GeneralReceiptFormValues>({
        resolver: zodResolver(GeneralReceiptFormSchema),
        defaultValues: toFormValues(po, presetItemSlug),
    });
    const lines = form.watch("lines");
    const linesError = form.formState.errors.lines?.message ?? form.formState.errors.lines?.root?.message;

    // The form restarts on each open (allowed effect, FT05). The quantities start from the open PO lines.
    useEffect(() => {
        if (open) form.reset(toFormValues(po, presetItemSlug));
    }, [open, po, presetItemSlug, form]);

    const onSubmit = async (values: GeneralReceiptFormValues) => {
        try {
            await receive.mutateAsync({ poSlug: po.slug, body: toGeneralReceiptRequest(values) });
            onOpenChange(false);
        } catch {
            // The mutation error shows below the form; the dialog stays open for a retry.
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Terima Barang Umum</DialogTitle>
                    <DialogDescription>
                        Barang umum diterima tanpa QC dan tanpa mengubah stok. Isi jumlah yang diterima, boleh sebagian.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-3">
                    <ul className="flex flex-col gap-2">
                        {lines.map((line, index) => (
                            <li key={line.po_item_slug} className="grid grid-cols-[1fr_8rem] items-start gap-3 rounded-md border border-border p-3">
                                <div>
                                    <p className="text-sm font-bold text-foreground">{line.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                        Sisa pesanan <span className="font-mono tabular-nums">{formatQuantity(line.open_qty)}</span>{line.uom ? ` ${line.uom}` : ""}
                                    </p>
                                </div>
                                <InputForm
                                    name={`lines.${index}.qty`}
                                    control={form.control}
                                    aria-label={`Jumlah terima ${line.name}`}
                                    inputMode="decimal"
                                    placeholder="0"
                                    numberAsString
                                    className="text-right font-mono tabular-nums"
                                />
                            </li>
                        ))}
                    </ul>
                    {linesError && <p role="alert" className="text-xs text-destructive">{linesError}</p>}
                    <TextareaForm
                        name="notes"
                        control={form.control}
                        label="Catatan"
                        placeholder="Nomor surat jalan atau catatan penerimaan"
                        maxLength={2000}
                        error={form.formState.errors.notes}
                    />
                    {receive.error && <ServerMessage error={receive.error} />}
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={receive.isPending}>
                            {receive.isPending ? "Memproses..." : "Terima"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
