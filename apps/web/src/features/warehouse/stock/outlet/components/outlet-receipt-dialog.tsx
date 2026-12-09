import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
    RequestStockTransferOutletReceiptBaseSchema,
    type ResponseStockTransferDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { useActionTransferOutletReceipt, type OutletReceiptAttempt } from "@/features/warehouse/transfer/use.transfer";
import { OUTLET_RECEIPT_SAVED } from "../outlet-messages";

type Line = NonNullable<ResponseStockTransferDTO["items"]>[number];

// The outlet names a line by its item. The wire rules come from the shared request (FF02); the bound of each line is the open
// quantity that the page shows, and the server checks it again under a lock.
const ReceiptFormSchema = RequestStockTransferOutletReceiptBaseSchema.omit({ idempotency_key: true });
type ReceiptFormValues = z.input<typeof ReceiptFormSchema>;

interface OutletReceiptDialogProps {
    transfer: ResponseStockTransferDTO;
    /** The attempt slot of the page. A closed dialog does not drop an uncertain receipt (FS12). */
    slot: CommandAttemptSlot<OutletReceiptAttempt, string | null, string>;
    onOpenChange: (open: boolean) => void;
    /** Called when the refresh after a confirmed save ends: `false` means the page data is stale. */
    onRefreshResult?: (fresh: boolean) => void;
}

const itemIdOf = (line: Line) => line.item.id ?? "";

/**
 * "Terima" at an outlet (BR77): one step with the received quantity per line and no approval. The quantity starts at what is
 * still open, so the common receipt is one click. A quantity below it leaves a difference for the Gudang to record.
 * The save uses the outcome layer (FS12): while the answer is uncertain the form is read-only and "Kirim Ulang" sends the
 * same key and payload. The page mounts this dialog per open, so a new open starts with a new key (FS10).
 */
export function OutletReceiptDialog({ transfer, slot, onOpenChange, onRefreshResult }: OutletReceiptDialogProps) {
    const action = useActionTransferOutletReceipt(transfer.slug, slot, onRefreshResult);
    const notify = useSetAtom(notificationAtom);
    const [askClose, setAskClose] = useState(false);
    const [resendError, setResendError] = useState<string>();
    const uncertain = action.status === "uncertain" || action.resending;
    const locked = action.isSaving || uncertain;
    // Only lines with an open quantity can be received (BR12 for the outlet, free_qty above 0). The rows stay as the dialog opened.
    const [lines] = useState(() => (transfer.items ?? []).filter((line) => line.free_qty > 0));
    const openOf = new Map(lines.map((line) => [itemIdOf(line), line.free_qty]));
    const schema = ReceiptFormSchema.superRefine((values, ctx) => {
        values.lines.forEach((line, index) => {
            const open = openOf.get(line.item_id);
            if (open !== undefined && line.received_qty > open) ctx.addIssue({ code: "custom", path: ["lines", index, "received_qty"], message: `Jumlah tidak boleh melebihi ${formatQuantity(open, 0)}` });
        });
        if (values.lines.every((line) => line.received_qty === 0)) ctx.addIssue({ code: "custom", path: ["lines"], message: "Jumlah diterima harus lebih dari 0" });
    });
    // A held attempt of this transfer (an uncertain receipt of an earlier open) gives back its frozen payload.
    const [held] = useState(() => action.attempt?.payload);
    const form = useForm<ReceiptFormValues>({
        resolver: zodResolver(schema),
        defaultValues: held ?? { expected_version: transfer.version, lines: lines.map((line) => ({ item_id: itemIdOf(line), received_qty: line.free_qty })) },
    });
    const showFailure = useCallback((error: ApiClientError) => {
        const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
        if (!mapped) form.setError("root.server", { message: error.message });
    }, [form]);
    // A confirmed rejection of the first send or of a resend: the hook keeps it in the slot until this dialog has shown it.
    useEffect(() => {
        const failure = action.firstSendFailure ?? action.postReplayRejection;
        if (!failure) return;
        showFailure(failure.error);
        action.acknowledge(failure.key);
    }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge, showFailure]);
    const submit = form.handleSubmit(async (values) => {
        setResendError(undefined);
        try {
            const result = await action.submit({ expected_version: values.expected_version, lines: values.lines });
            if (!result.sent) return;
            notify({ title: "Transfer Stok", message: OUTLET_RECEIPT_SAVED });
            onOpenChange(false);
        } catch (error) {
            // An uncertain answer is not a failure: the notice and "Kirim Ulang" take over.
            if (classifyMutationOutcome(error) === "uncertain") return;
            if (error instanceof ApiClientError) showFailure(error);
            else form.setError("root.server", { message: "Gagal menyimpan penerimaan. Coba lagi." });
        }
    });
    const resend = async () => {
        setResendError(undefined);
        try {
            const result = await action.resend();
            if (!result.sent) return;
            notify({ title: "Transfer Stok", message: OUTLET_RECEIPT_SAVED });
            onOpenChange(false);
        } catch (error) {
            // A listed rejection reaches the effect above through the hook. Any other rejection keeps the dialog locked.
            if (error instanceof ApiClientError) setResendError(error.message);
        }
    };
    const requestClose = (next: boolean) => {
        if (next || action.isSaving) return;
        if (uncertain) setAskClose(true);
        else onOpenChange(false);
    };
    const listError = form.formState.errors.lines?.message || form.formState.errors.lines?.root?.message;

    return (
        <>
        <Dialog open onOpenChange={requestClose}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Terima {transfer.document_number}</DialogTitle>
                    <DialogDescription>Isi jumlah yang benar-benar diterima. Selisih dicatat oleh gudang pengirim.</DialogDescription>
                </DialogHeader>
                <Form methods={form} noValidate onSubmit={submit}>
                    {uncertain && (
                        <MutationOutcomeNotice
                            title="Status penyimpanan belum pasti"
                            description={resendError ?? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."}
                            actionLabel="Periksa Data"
                            disabled={action.isSaving}
                            onAction={() => void action.checkData()}
                        />
                    )}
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
                                            disabled={locked}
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
                        <Button type="button" variant="outline" disabled={action.isSaving} onClick={() => requestClose(false)}>Batal</Button>
                        {uncertain
                            ? <Button type="button" disabled={!action.canResend || action.isSaving} onClick={() => void resend()}>Kirim Ulang</Button>
                            : <Button type="submit" disabled={action.isSaving}>{action.isSaving ? "Menyimpan..." : "Terima"}</Button>}
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
        <ConfirmDialog
            open={askClose}
            onOpenChange={setAskClose}
            title="Tutup tanpa memastikan status?"
            description="Periksa status transfer sebelum mencoba lagi."
            confirmLabel="Tutup"
            onConfirm={() => onOpenChange(false)}
        />
        </>
    );
}
