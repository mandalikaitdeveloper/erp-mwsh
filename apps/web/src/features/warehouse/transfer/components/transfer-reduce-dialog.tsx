import { ApiClientError } from "@/lib/api";
import { useEffect } from "react";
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
import { useActionReduceTransferReservation } from "../use.transfer";

type Line = Pick<NonNullable<ResponseStockTransferDTO["items"]>[number], "id" | "item" | "reserved_qty" | "prepared_qty">;
interface Props { open: boolean; slug: string; version: number; documentNumber: string; items: Line[]; onOpenChange: (open: boolean) => void }
const schema = RequestStockTransferReservationReductionBaseSchema.omit({ idempotency_key: true });
type Values = { lines: { line_id: string; reserved_qty: number }[]; reason: string; expected_version: number };

export function TransferReduceDialog({ open, slug, version, documentNumber, items, onOpenChange }: Props) {
  const action = useActionReduceTransferReservation(slug, open);
  const notify = useSetAtom(notificationAtom);
  const form = useForm<Values>({ resolver: zodResolver(schema.superRefine((values, ctx) => { values.lines.forEach((line, index) => { const item = items[index]; if (item && line.reserved_qty > (item.reserved_qty ?? 0)) ctx.addIssue({ code: "custom", path: ["lines", index, "reserved_qty"], message: `Tidak boleh melebihi jumlah dipesan (${item.reserved_qty ?? 0})` }); if (item && line.reserved_qty < item.prepared_qty) ctx.addIssue({ code: "custom", path: ["lines", index, "reserved_qty"], message: `Tidak boleh kurang dari jumlah disiapkan (${item.prepared_qty})` }); }); })), defaultValues: { lines: [], reason: "", expected_version: version } });
  useEffect(() => { if (open) form.reset({ lines: items.map((item) => ({ line_id: item.id, reserved_qty: item.reserved_qty ?? 0 })), reason: "", expected_version: version }); }, [open, version, items, form]);
  const submit = form.handleSubmit(async (values) => {
    let valid = true;
    values.lines.forEach((line, index) => { const item = items[index]; if (item && line.reserved_qty < item.prepared_qty) { form.setError(`lines.${index}.reserved_qty`, { message: `Tidak boleh kurang dari jumlah disiapkan (${item.prepared_qty})` }); valid = false; } });
    const lines = values.lines.filter((line, index) => line.reserved_qty < (items[index]?.reserved_qty ?? 0));
    if (!lines.length) { form.setError("root.server", { message: "Isi minimal satu Dipesan baru yang lebih kecil" }); valid = false; }
    if (!valid) return;
    try { await action.mutateAsync({ ...values, lines }); notify({ title: "Transfer Stok", message: "Reservasi dikurangi" }); onOpenChange(false); }
    catch (error) { if (!handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) })) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan. Coba lagi." }); }
  });
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Kurangi reservasi — {documentNumber}</DialogTitle></DialogHeader><Form methods={form} noValidate onSubmit={submit}>
    <Table><TableHeader><TableRow><TableHead>Barang</TableHead><TableHead>Dipesan</TableHead><TableHead>Disiapkan</TableHead><TableHead>Dipesan baru</TableHead></TableRow></TableHeader><TableBody>{items.map((item, index) => <TableRow key={item.id}><TableCell>{item.item.name}</TableCell><TableCell>{item.reserved_qty ?? 0}</TableCell><TableCell>{item.prepared_qty}</TableCell><TableCell><InputForm control={form.control} name={`lines.${index}.reserved_qty`} aria-label={`Dipesan baru ${item.item.name}`} type="number" min={0} max={item.reserved_qty ?? 0} step="0.01" disabled={action.isPending} error={form.formState.errors.lines?.[index]?.reserved_qty} /></TableCell></TableRow>)}</TableBody></Table>
    <TextareaForm control={form.control} name="reason" label="Alasan" required maxLength={500} disabled={action.isPending} error={form.formState.errors.reason} />
    {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
    <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button><Button type="submit" disabled={action.isPending}>{action.isPending ? "Menyimpan..." : "Simpan"}</Button></DialogFooter>
  </Form></DialogContent></Dialog>;
}
