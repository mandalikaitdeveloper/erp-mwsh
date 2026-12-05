import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
    RequestStockTransferOutletReceiptBaseSchema,
    type RequestStockTransferOutletReceiptDTO,
    type ResponseStockTransferDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";

type Line = NonNullable<ResponseStockTransferDTO["items"]>[number];

// The outlet names a line by its item. The wire rules come from the shared request (FF02); the bound of each line is the open
// quantity that the page shows, and the server checks it again under a lock.
const ReceiptFormSchema = RequestStockTransferOutletReceiptBaseSchema.omit({ idempotency_key: true });
type ReceiptFormValues = z.input<typeof ReceiptFormSchema>;

interface OutletReceiptDialogProps {
    transfer: ResponseStockTransferDTO;
    pending: boolean;
    onOpenChange: (open: boolean) => void;
    /** Sends the receipt. The hook adds the idempotency key. A rejection keeps the dialog open. */
    onReceive: (body: Omit<RequestStockTransferOutletReceiptDTO, "idempotency_key">) => Promise<unknown>;
}

const itemIdOf = (line: Line) => line.item.id ?? "";

/**
 * "Terima" at an outlet (BR77): one step with the received quantity per line and no approval. The quantity starts at what is
 * still open, so the common receipt is one click. A quantity below it leaves a difference for the Gudang to record.
 */
export function OutletReceiptDialog({ transfer, pending, onOpenChange, onReceive }: OutletReceiptDialogProps) {
    // Only lines with an open quantity can be received (BR12 for the outlet, free_qty above 0).
    const lines = (transfer.items ?? []).filter((line) => line.free_qty > 0);
    const openOf = new Map(lines.map((line) => [itemIdOf(line), line.free_qty]));
    const schema = ReceiptFormSchema.superRefine((values, ctx) => {
        values.lines.forEach((line, index) => {
            const open = openOf.get(line.item_id);
            if (open !== undefined && line.received_qty > open) ctx.addIssue({ code: "custom", path: ["lines", index, "received_qty"], message: `Jumlah tidak boleh melebihi ${formatQuantity(open, 0)}` });
        });
        if (values.lines.every((line) => line.received_qty === 0)) ctx.addIssue({ code: "custom", path: ["lines"], message: "Jumlah diterima harus lebih dari 0" });
    });
    const form = useForm<ReceiptFormValues>({
        resolver: zodResolver(schema),
        defaultValues: { expected_version: transfer.version, lines: lines.map((line) => ({ item_id: itemIdOf(line), received_qty: line.free_qty })) },
    });
    const submit = form.handleSubmit(async (values) => {
        try {
            await onReceive({ expected_version: values.expected_version, lines: values.lines });
            onOpenChange(false);
        } catch (error) {
            const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
            if (!mapped) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan penerimaan. Coba lagi." });
        }
    });
    const listError = form.formState.errors.lines?.message || form.formState.errors.lines?.root?.message;

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !pending) onOpenChange(false); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Terima {transfer.document_number}</DialogTitle>
                    <DialogDescription>Isi jumlah yang benar-benar diterima. Selisih dicatat oleh gudang pengirim.</DialogDescription>
                </DialogHeader>
                <Form methods={form} noValidate onSubmit={submit}>
                    {listError && <p role="alert" className="text-xs text-destructive">{listError}</p>}
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Barang</TableHead>
                                <TableHead className="text-right">Dikirim</TableHead>
                                <TableHead className="text-right">Sisa</TableHead>
                                <TableHead className="w-40 text-right">Jumlah Diterima</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {lines.map((line, index) => (
                                <TableRow key={line.id}>
                                    <TableCell><span className="block font-medium">{line.item.name}</span><span className="text-xs text-muted-foreground">SKU/Barcode: {line.item.sku}</span></TableCell>
                                    <TableCell className="text-right tabular-nums">{formatQuantity(line.sent_qty, 0)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatQuantity(line.free_qty, 0)}</TableCell>
                                    <TableCell className="text-right">
                                        <InputForm
                                            control={form.control}
                                            name={`lines.${index}.received_qty`}
                                            aria-label={`Jumlah diterima ${line.item.name}`}
                                            type="number"
                                            min="0"
                                            max={line.free_qty}
                                            step={1}
                                            disabled={pending}
                                            error={form.formState.errors.lines?.[index]?.received_qty}
                                            className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                        />
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Terima"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
