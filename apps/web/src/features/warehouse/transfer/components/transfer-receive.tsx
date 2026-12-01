import { useEffect, useMemo } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { RequestStockTransferReceiptSchema, StockTransferReceiptItemInputSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { RequestStockTransferReceiptDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ObjectPageBackLink } from "@/components/layout/object-page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { formatQuantity, formatWib } from "@/lib/utils";
import { useTransferDetail, useActionTransferReceive } from "../use.transfer";
import { TransferFormPage, TransferFormSection } from "./transfer-form-layout";
import { transferConditionLabels } from "../transfer.labels";
import { usePageTitle } from "@/components/providers/page-title";

const TransferReceiveBaseSchema = RequestStockTransferReceiptSchema.omit({ idempotency_key: true }).extend({
  expected_version: z.number().int().positive(),
  items: z.array(StockTransferReceiptItemInputSchema).min(1, "Minimal 1 baris").max(100, "Maksimal 100 baris"),
});
type TransferReceiveFormValues = z.input<typeof TransferReceiveBaseSchema>;
interface Props { slug: string }

function toReceiveRequest(values: TransferReceiveFormValues): Omit<RequestStockTransferReceiptDTO, "idempotency_key"> {
  return TransferReceiveBaseSchema.parse(values);
}

export function TransferReceive({ slug }: Props) {
  const navigate = useNavigate();
  const detail = useTransferDetail(slug);
  const transfer = detail.data;
  usePageTitle(transfer ? `Catat Penerimaan: ${transfer.document_number}` : "Catat Penerimaan");
  const receive = useActionTransferReceive(slug);
  const schema = useMemo(() => TransferReceiveBaseSchema.superRefine((values, ctx) => {
    for (const [index, line] of values.items.entries()) {
      const source = transfer?.items?.find((item) => item.id === line.line_id);
      if (source && line.qty > source.free_qty) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: `Jumlah tidak boleh melebihi ${source.free_qty}` });
      if (transfer?.entity_type === "FG" && !Number.isInteger(line.qty)) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: "Jumlah Finish Good harus bilangan bulat" });
    }
    if (values.items.every((line) => line.qty === 0)) ctx.addIssue({ code: "custom", path: ["items"], message: "Jumlah diterima harus lebih dari 0" });
  }), [transfer]);
  const form = useForm<TransferReceiveFormValues>({ resolver: zodResolver(schema), defaultValues: { expected_version: 1, items: [] } });
  const { isDirty } = form.formState;
  const blocker = useBlocker({ shouldBlockFn: () => isDirty, enableBeforeUnload: () => isDirty, withResolver: true });
  const fields = useFieldArray({ control: form.control, name: "items" });

  useEffect(() => {
    if (!transfer || form.formState.isDirty) return;
    form.reset({ expected_version: transfer.version, items: (transfer.items ?? []).map((item) => ({ line_id: item.id, qty: item.free_qty })) });
  }, [form, form.formState.isDirty, transfer?.slug, transfer?.version]);

  const save = async (values: TransferReceiveFormValues) => {
    try {
      const result = await receive.mutateAsync(toReceiveRequest({ ...values, items: values.items.filter((line) => line.qty > 0) }));
      await navigate({ to: "/warehouse/transfer/$slug", params: { slug: result.slug }, ignoreBlocker: true });
    } catch (error) {
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan penerimaan" });
    }
  };

  if (detail.isPending) return <div aria-label="Memuat penerimaan" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (!transfer) return <Alert variant="destructive" className="flex flex-col items-start gap-3"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void detail.refetch()}>Coba Lagi</Button></Alert>;
  const stale = form.formState.isDirty && form.getValues("expected_version") !== transfer.version;
  return <TransferFormPage
    backLink={<Link to="/warehouse/transfer/$slug" params={{ slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>}
    title={`Catat Penerimaan: ${transfer.document_number}`}
    description={`${transfer.source_warehouse.name} → ${transfer.destination_warehouse.name} · Tanggal kirim: ${transfer.sent_at ? formatWib(transfer.sent_at) : "—"}`}
  >
    {detail.isError && <Alert variant="destructive"><AlertDescription>Data terbaru gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void detail.refetch()}>Coba Lagi</Button></Alert>}
    {stale && <Alert><AlertDescription>Data transfer berubah. Kembali ke detail dan buka ulang penerimaan untuk memeriksa jumlah terbaru.</AlertDescription></Alert>}
    <Form methods={form} noValidate onSubmit={form.handleSubmit(save)}>
      <div className="flex flex-col gap-5">
      <TransferFormSection title="Barang">
        <p className="text-sm text-muted-foreground">Jumlah awal adalah saran berdasarkan sisa. Periksa jumlah barang yang benar-benar diterima.</p>
        {form.formState.errors.items?.message && <p role="alert" className="text-destructive text-xs">{form.formState.errors.items.message}</p>}
        <Table>
          <TableHeader><TableRow><TableHead>Barang</TableHead><TableHead>Kondisi</TableHead><TableHead className="text-right">Dikirim</TableHead><TableHead className="text-right">Sudah Diterima</TableHead><TableHead className="text-right">Sisa</TableHead><TableHead className="w-44 text-right">Jumlah Diterima</TableHead></TableRow></TableHeader>
          <TableBody>
            {fields.fields.map((field, index) => {
              const item = transfer.items?.find((line) => line.id === field.line_id);
              if (!item) return null;
              return <TableRow key={field.id}>
                <TableCell><span className="block font-medium">{item.item.name}</span><span className="text-xs text-muted-foreground">{item.item.code ? `SKU/Barcode: ${item.item.code}` : "SKU/Barcode belum tersedia"}</span></TableCell>
                <TableCell><span className={item.stock_condition === "GOOD" ? "text-success" : "text-destructive"}>{transferConditionLabels[item.stock_condition]}</span></TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(item.sent_qty)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(item.received_qty)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(item.free_qty)}</TableCell>
                <TableCell className="text-right"><InputForm disabled={item.free_qty === 0} control={form.control} name={`items.${index}.qty`} aria-label={`Jumlah diterima ${item.item.name}`} type="number" min="0" max={item.free_qty} step={transfer.entity_type === "FG" ? 1 : 0.01} className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" error={form.formState.errors.items?.[index]?.qty} /><p className="mt-1 text-xs text-muted-foreground">Selisih: {formatQuantity(Math.max(0, item.free_qty - (form.watch(`items.${index}.qty`) || 0)))}</p></TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
      </TransferFormSection>
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer/$slug", params: { slug } })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferReceive}><Button type="submit" disabled={receive.isPending || stale}>{receive.isPending ? "Menyimpan..." : "Simpan Penerimaan"}</Button></Can></div>
      </div>
    </Form>
    <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} title="Buang perubahan?" description="Jumlah penerimaan yang belum disimpan akan hilang." confirmLabel="Buang" onConfirm={() => blocker.proceed?.()} />
  </TransferFormPage>;
}
