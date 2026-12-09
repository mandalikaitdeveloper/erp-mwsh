import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponseStockOpnameItemOptionDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { notificationAtom } from "@/shared/store";
import { useDebounce } from "@/shared/hooks";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { StockOpnameAddItemFormSchema, toAddStockOpnameItemRequest, type StockOpnameAddItemFormValues } from "@/features/warehouse/stock-opname/stock-opname.schema";
import { useActionAddStockOpnameItem, useStockOpnameItemOptions, type StockOpnameAddSlot } from "@/features/warehouse/stock-opname/use.stock-opname";

const EMPTY_VALUES: StockOpnameAddItemFormValues = { item_id: "", item_type: "", counted_qty: "" };
const SEARCH_DELAY_MS = 300;

interface Props {
    slug: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The page owns the attempt slot, so an uncertain attempt outlives this dialog (FS12). */
    slot?: StockOpnameAddSlot;
}

export function AddItemDialog({ slug, open, onOpenChange, slot }: Props) {
    const [search, setSearch] = useState("");
    const [error, setError] = useState("");
    const [askClose, setAskClose] = useState(false);
    const [chosen, setChosen] = useState<ResponseStockOpnameItemOptionDTO | null>(null);
    const searchText = useDebounce(search, SEARCH_DELAY_MS);
    const options = useStockOpnameItemOptions(open ? slug : "", { search: searchText });
    const action = useActionAddStockOpnameItem(slug, slot);
    const notify = useSetAtom(notificationAtom);
    const form = useForm<StockOpnameAddItemFormValues>({ resolver: zodResolver(StockOpnameAddItemFormSchema), defaultValues: EMPTY_VALUES });
    const attempt = action.attempt;
    useEffect(() => {
        if (!open) return;
        // A reopened dialog shows the held attempt, which only a resend may send again (FS10).
        form.reset(attempt ? { item_id: attempt.payload.item_id, item_type: "", counted_qty: String(attempt.payload.counted_qty) } : EMPTY_VALUES);
        setError("");
        setSearch("");
        setChosen(null);
    }, [open, form]);
    const uncertain = action.status === "uncertain" || action.resending;
    useEffect(() => {
        const failure = action.firstSendFailure ?? action.postReplayRejection;
        if (failure) action.acknowledge(failure.key);
    }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge]);
    const close = (next: boolean) => {
        // A send that is running cannot be dropped: its answer must show here (FS12).
        if (!next && action.isSaving) return;
        if (!next && uncertain) setAskClose(true);
        else onOpenChange(next);
    };
    const success = () => {
        notify({ title: "Stock Opname", message: "Barang ditambahkan ke opname" });
        onOpenChange(false);
    };
    const select = (itemId: string) => {
        const item = options.data?.find((option) => option.id === itemId) ?? null;
        setChosen(item);
        form.setValue("item_type", item?.item_type ?? "");
    };
    const submit = form.handleSubmit(async (values) => {
        try {
            setError("");
            const result = await action.submit(toAddStockOpnameItemRequest(values));
            if (result.sent) success();
        } catch (err) {
            if (handleApiFormError(err, form.setError, { onUnmappedIssue: setError })) return;
            setError(err instanceof ApiClientError ? err.message : "Gagal menambahkan barang. Coba lagi.");
        }
    });
    const resend = async () => {
        try {
            const result = await action.resend();
            if (result.sent) success();
        } catch (err) {
            setError(err instanceof ApiClientError ? err.message : "Gagal mengirim ulang.");
        }
    };
    const emptyText = searchText ? "Barang tidak ditemukan" : "Semua barang aktif sudah ada di opname";
    return (
        <>
            <Dialog open={open} onOpenChange={close}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Tambah barang</DialogTitle>
                    </DialogHeader>
                    <Form methods={form} noValidate onSubmit={submit}>
                        {uncertain && (
                            <MutationOutcomeNotice
                                title="Status penyimpanan belum pasti"
                                description="Kirim ulang untuk memastikan status."
                                actionLabel="Periksa Data"
                                disabled={action.isSaving}
                                onAction={() => void action.checkData()}
                            />
                        )}
                        {error && (
                            <Alert variant="destructive">
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}
                        {options.isError && (
                            <Alert variant="destructive">
                                <AlertDescription>Gagal memuat daftar barang. Coba lagi.</AlertDescription>
                            </Alert>
                        )}
                        <SelectForm
                            name="item_id"
                            control={form.control}
                            label="Barang"
                            required
                            canSearching
                            onSearchChange={setSearch}
                            onValueChange={select}
                            isLoading={options.isLoading}
                            disabled={uncertain || action.isSaving}
                            options={(options.data ?? []).map((item) => ({ value: item.id, label: `${item.sku} — ${item.name} (${item.item_type})` }))}
                            error={form.formState.errors.item_id}
                        />
                        {!options.isLoading && !options.isError && !options.data?.length && <p className="text-xs text-muted-foreground">{emptyText}</p>}
                        <InputForm
                            name="counted_qty"
                            control={form.control}
                            label="Hitungan"
                            required
                            inputMode="decimal"
                            disabled={uncertain || action.isSaving}
                            error={form.formState.errors.counted_qty}
                        />
                        {chosen?.cutoff_good_qty != null && <p className="text-xs text-muted-foreground tabular-nums">Sistem: {chosen.cutoff_good_qty}</p>}
                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={action.isSaving} onClick={() => close(false)}>
                                Batal
                            </Button>
                            {uncertain ? (
                                <Button type="button" disabled={!action.canResend || action.isSaving} onClick={() => void resend()}>
                                    Kirim Ulang
                                </Button>
                            ) : (
                                <Button type="submit" disabled={action.isSaving}>
                                    {action.isSaving ? "Menyimpan..." : "Tambah"}
                                </Button>
                            )}
                        </DialogFooter>
                    </Form>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={askClose}
                onOpenChange={setAskClose}
                title="Tutup tanpa memastikan status?"
                description="Periksa status opname sebelum mencoba lagi."
                confirmLabel="Tutup"
                onConfirm={() => onOpenChange(false)}
            />
        </>
    );
}
