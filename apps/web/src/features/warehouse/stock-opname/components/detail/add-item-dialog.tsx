import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionAddStockOpnameItem, useStockOpnameItemOptions } from "../../use.stock-opname";

const schema = z.object({ item_id: z.string().min(1, "Pilih barang"), counted_qty: z.string().trim().min(1, "Hitungan wajib diisi") });
type Values = z.infer<typeof schema>;
interface Props { slug: string; open: boolean; onOpenChange: (open: boolean) => void }
export function AddItemDialog({ slug, open, onOpenChange }: Props) {
    const [search, setSearch] = useState("");
    const [error, setError] = useState("");
    const [askClose, setAskClose] = useState(false);
    const options = useStockOpnameItemOptions(open ? slug : "", { search });
    const action = useActionAddStockOpnameItem(slug);
    const notify = useSetAtom(notificationAtom);
    const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { item_id: "", counted_qty: "" } });
    useEffect(() => { if (open) { form.reset({ item_id: "", counted_qty: "" }); setError(""); setSearch(""); } }, [open, form]);
    const selected = options.data?.find((item) => item.id === form.watch("item_id"));
    const uncertain = action.status === "uncertain" || action.resending;
    useEffect(() => { const failure = action.firstSendFailure ?? action.postReplayRejection; if (failure) action.acknowledge(failure.key); }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge]);
    const close = (next: boolean) => { if (!next && uncertain) setAskClose(true); else onOpenChange(next); };
    const success = () => { notify({ title: "Stock Opname", message: "Barang ditambahkan ke opname" }); onOpenChange(false); };
    const submit = form.handleSubmit(async (values) => {
        const qty = Number(values.counted_qty.replace(",", "."));
        if (!Number.isFinite(qty) || qty < 0 || (selected?.item_type === "FG" ? !Number.isInteger(qty) : Math.round(qty * 100) !== qty * 100)) { form.setError("counted_qty", { message: "Hitungan tidak valid" }); return; }
        try { setError(""); const result = await action.submit({ item_id: values.item_id, counted_qty: qty }); if (result.sent) success(); }
        catch (err) { if (handleApiFormError(err, form.setError, { onUnmappedIssue: setError })) return; setError(err instanceof ApiClientError ? err.message : "Gagal menambahkan barang. Coba lagi."); }
    });
    const resend = async () => { try { const result = await action.resend(); if (result.sent) success(); } catch (err) { setError(err instanceof ApiClientError ? err.message : "Gagal mengirim ulang."); } };
    return <><Dialog open={open} onOpenChange={close}><DialogContent><DialogHeader><DialogTitle>Tambah barang</DialogTitle></DialogHeader>
        <Form methods={form} onSubmit={submit}>
            {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Kirim ulang untuk memastikan status." actionLabel="Periksa Data" disabled={action.isSaving} onAction={() => void action.checkData()} />}
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <SelectForm name="item_id" control={form.control} label="Barang" required canSearching onSearchChange={setSearch} isLoading={options.isLoading} disabled={uncertain || action.isSaving} options={(options.data ?? []).map((item) => ({ value: item.id, label: `${item.sku} — ${item.name} (${item.item_type})` }))} error={form.formState.errors.item_id} />
            {!options.isLoading && !options.data?.length && <p>Semua barang aktif sudah ada di opname</p>}
            <InputForm name="counted_qty" control={form.control} label="Hitungan" required inputMode="decimal" disabled={uncertain || action.isSaving} error={form.formState.errors.counted_qty} />
            {selected?.cutoff_good_qty != null && <p>Sistem: {selected.cutoff_good_qty}</p>}
            <DialogFooter><Button type="button" variant="outline" onClick={() => close(false)}>Batal</Button>{uncertain ? <Button type="button" disabled={!action.canResend || action.isSaving} onClick={() => void resend()}>Kirim Ulang</Button> : <Button type="submit" disabled={action.isSaving}>{action.isSaving ? "Menyimpan..." : "Tambah"}</Button>}</DialogFooter>
        </Form></DialogContent></Dialog><ConfirmDialog open={askClose} onOpenChange={setAskClose} title="Tutup tanpa memastikan status?" description="Periksa status opname sebelum mencoba lagi." confirmLabel="Tutup" onConfirm={() => onOpenChange(false)} /></>;
}
