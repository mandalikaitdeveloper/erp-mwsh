import { useEffect, useMemo } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { RequestStockTransferReceiptSchema, StockTransferReceiptItemInputSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { RequestStockTransferReceiptDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { formatWib } from "@/lib/utils";
import { useTransferDetail, useActionTransferReceive } from "../use.transfer";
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
  const fields = useFieldArray({ control: form.control, name: "items" });

  useEffect(() => {
    if (!transfer) return;
    form.reset({ expected_version: transfer.version, items: (transfer.items ?? []).map((item) => ({ line_id: item.id, qty: 0 })) });
  }, [form, transfer?.slug, transfer?.version]);

  const save = async (values: TransferReceiveFormValues) => {
    try {
      const result = await receive.mutateAsync(toReceiveRequest(values));
      await navigate({ to: "/warehouse/transfer/$slug", params: { slug: result.slug } });
    } catch (error) {
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan penerimaan" });
    }
  };

  if (detail.isPending) return <div aria-label="Memuat penerimaan" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (detail.isError || !transfer) return <Alert variant="destructive" className="flex flex-col items-start gap-3"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void detail.refetch()}>Coba Lagi</Button></Alert>;
  return <Card><CardHeader><h1 className="text-xl font-bold">Catat Penerimaan: {transfer.document_number}</h1><p>{transfer.source_warehouse.name} → {transfer.destination_warehouse.name}</p><p>Tanggal kirim: {transfer.sent_at ? formatWib(transfer.sent_at) : "—"}</p></CardHeader><CardContent>
    <Form methods={form} noValidate onSubmit={form.handleSubmit(save)}>
      {form.formState.errors.items?.message && <p role="alert" className="text-destructive">{form.formState.errors.items.message}</p>}
      <div className="my-4 grid grid-cols-6 gap-3 text-xs font-bold"><span>Barang</span><span>Kondisi</span><span>Dikirim</span><span>Sudah diterima</span><span>Sisa</span><span>Jumlah diterima</span></div>
      {fields.fields.map((field, index) => {
        const item = transfer.items?.find((line) => line.id === field.line_id);
        if (!item) return null;
        return <div key={field.id} className="grid grid-cols-6 items-center gap-3 border-t border-border py-3 text-sm"><span>{item.item.name}</span><span>{transferConditionLabels[item.stock_condition]}</span><span>{item.sent_qty}</span><span>{item.received_qty}</span><span>{item.free_qty}</span><InputForm control={form.control} name={`items.${index}.qty`} label={`Jumlah diterima ${item.item.name}`} type="number" min="0" max={item.free_qty} step={transfer.entity_type === "FG" ? 1 : 0.01} error={form.formState.errors.items?.[index]?.qty} /></div>;
      })}
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer/$slug", params: { slug } })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferReceive}><Button type="submit" disabled={receive.isPending}>{receive.isPending ? "Menyimpan..." : "Simpan Penerimaan"}</Button></Can></div>
    </Form>
  </CardContent></Card>;
}
