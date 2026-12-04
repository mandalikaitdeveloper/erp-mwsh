import { ApiClientError, apiErrorCode } from "@/lib/api";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { transferQueries, warehouseTransferKeys } from "../transfer.queries";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import type { CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { RequestStockTransferReservationReductionBaseSchema, type ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { useActionReduceTransferReservation, type ReductionAttempt } from "../use.transfer";

type Line = Pick<NonNullable<ResponseStockTransferDTO["items"]>[number], "id" | "item" | "reserved_qty" | "prepared_qty">;
interface Props { open: boolean; slug: string; version: number; documentNumber: string; entityType?: ResponseStockTransferDTO["entity_type"]; items: Line[]; onOpenChange: (open: boolean) => void; slot?: CommandAttemptSlot<ReductionAttempt, string | null, string>; onRefreshResult?: (fresh: boolean) => void }
const schema = RequestStockTransferReservationReductionBaseSchema.omit({ idempotency_key: true });
type Values = { lines: { line_id: string; reserved_qty: number }[]; reason: string; expected_version: number };

export function TransferReduceDialog({ open, slug, version, documentNumber, entityType, items, onOpenChange, slot, onRefreshResult }: Props) {
  const action = useActionReduceTransferReservation(slug, slot, onRefreshResult);
  const queryClient = useQueryClient();
  const [currentItems, setCurrentItems] = useState(items);
  const [refreshingVersion, setRefreshingVersion] = useState(false);
  const [versionValid, setVersionValid] = useState(true);
  const [askClose, setAskClose] = useState(false);
  const [resendError, setResendError] = useState<string>();
  const initialized = useRef(false);
  const uncertain = action.status === "uncertain" || action.resending;
  const notify = useSetAtom(notificationAtom);
  const form = useForm<Values>({ resolver: zodResolver(schema.superRefine((values, ctx) => { values.lines.forEach((line, index) => { const item = currentItems[index]; if (item && line.reserved_qty > (item.reserved_qty ?? 0)) ctx.addIssue({ code: "custom", path: ["lines", index, "reserved_qty"], message: `Tidak boleh melebihi jumlah dipesan (${item.reserved_qty ?? 0})` }); if (item && line.reserved_qty < item.prepared_qty) ctx.addIssue({ code: "custom", path: ["lines", index, "reserved_qty"], message: `Tidak boleh kurang dari jumlah disiapkan (${item.prepared_qty})` }); }); })), defaultValues: { lines: [], reason: "", expected_version: version } });
  useEffect(() => { if (!open) { initialized.current = false; return; } if (initialized.current) return; initialized.current = true; setCurrentItems(items); form.reset({ lines: items.map((item) => ({ line_id: item.id, reserved_qty: action.attempt?.payload.lines.find((line) => line.line_id === item.id)?.reserved_qty ?? item.reserved_qty ?? 0 })), reason: action.attempt?.payload.reason ?? "", expected_version: action.attempt?.payload.expected_version ?? version }); }, [open, version, items, form, action.attempt]);
  useEffect(() => { const failure = action.firstSendFailure ?? action.postReplayRejection; if (!failure) return; if (!handleApiFormError(failure.error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) })) form.setError("root.server", { message: failure.error.message }); action.acknowledge(failure.key); }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge, form]);
  const refreshVersion = (error: unknown) => {
    if (!(error instanceof ApiClientError) || !["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID"].includes(apiErrorCode(error) ?? "")) return;
    setVersionValid(false);
    setRefreshingVersion(true);
    void queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.detail(slug), refetchType: "none" })
      .then(() => queryClient.query({ ...transferQueries.detail(slug), staleTime: 0 }))
      .then((fresh) => {
        const freshItems = fresh.items ?? [];
        if (!["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(fresh.status) || !freshItems.some((item) => (item.reserved_qty ?? 0) > item.prepared_qty)) {
          notify({ title: "Transfer Stok", message: error.message });
          onOpenChange(false);
          return;
        }
        setCurrentItems(freshItems);
        form.reset({ lines: freshItems.map((item) => ({ line_id: item.id, reserved_qty: item.reserved_qty ?? 0 })), reason: form.getValues("reason"), expected_version: fresh.version });
        form.setError("root.server", { message: error.message });
        setVersionValid(true);
      })
      .catch(() => form.setError("root.server", { message: "Data terbaru gagal dimuat. Tutup dan muat ulang halaman untuk mencoba lagi." }))
      .finally(() => setRefreshingVersion(false));
  };
  const submit = form.handleSubmit(async (values) => {
    let valid = true;
    const lines = values.lines.filter((line, index) => line.reserved_qty < (currentItems[index]?.reserved_qty ?? 0));
    if (!lines.length) { form.setError("root.server", { message: "Isi minimal satu Dipesan baru yang lebih kecil" }); valid = false; }
    if (!valid) return;
    try { const result = await action.submit({ ...values, lines }); if (!result.sent) return; notify({ title: "Transfer Stok", message: "Reservasi dikurangi" }); onOpenChange(false); }
    catch (error) { refreshVersion(error); if (!handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) })) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan. Coba lagi." }); }
  });
  const resend = async () => { try { setResendError(undefined); const result = await action.resend(); if (result.sent) { notify({ title: "Transfer Stok", message: "Reservasi dikurangi" }); onOpenChange(false); } } catch (error) { refreshVersion(error); if (error instanceof ApiClientError && ["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED"].includes(apiErrorCode(error) ?? "")) form.setError("root.server", { message: error.message }); else if (error instanceof ApiClientError) setResendError(error.message); } };
  const requestClose = (next: boolean) => { if (!next && uncertain) setAskClose(true); else onOpenChange(next); };
  return <><Dialog open={open} onOpenChange={requestClose}><DialogContent><DialogHeader><DialogTitle>Kurangi reservasi — {documentNumber}</DialogTitle></DialogHeader><Form methods={form} noValidate onSubmit={submit}>
    {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={resendError ?? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."} actionLabel="Periksa Data" disabled={action.isSaving} onAction={() => void action.checkData()} />}
    <Table><TableHeader><TableRow><TableHead>Barang</TableHead><TableHead>Dipesan</TableHead><TableHead>Disiapkan</TableHead><TableHead>Dipesan baru</TableHead></TableRow></TableHeader><TableBody>{currentItems.map((item, index) => <TableRow key={item.id}><TableCell>{item.item.name}</TableCell><TableCell>{item.reserved_qty ?? 0}</TableCell><TableCell>{item.prepared_qty}</TableCell><TableCell><InputForm control={form.control} name={`lines.${index}.reserved_qty`} aria-label={`Dipesan baru ${item.item.name}`} type="number" min={0} max={item.reserved_qty ?? 0} step={entityType === "FG" ? 1 : 0.01} disabled={action.isSaving || uncertain} error={form.formState.errors.lines?.[index]?.reserved_qty} /></TableCell></TableRow>)}</TableBody></Table>
    <TextareaForm control={form.control} name="reason" label="Alasan" required maxLength={500} disabled={action.isSaving || uncertain} error={form.formState.errors.reason} />
    {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
    <DialogFooter><Button type="button" variant="outline" onClick={() => requestClose(false)}>Batal</Button>{uncertain ? <Button type="button" disabled={!action.canResend || action.isSaving} onClick={() => void resend()}>Kirim Ulang</Button> : <Button type="submit" disabled={action.isSaving || refreshingVersion || !versionValid}>{action.isSaving ? "Menyimpan..." : "Simpan"}</Button>}</DialogFooter>
  </Form></DialogContent></Dialog><ConfirmDialog open={askClose} onOpenChange={setAskClose} title="Tutup tanpa memastikan status?" description="Periksa status transfer sebelum mencoba lagi." confirmLabel="Tutup" onConfirm={() => onOpenChange(false)} /></>;
}
