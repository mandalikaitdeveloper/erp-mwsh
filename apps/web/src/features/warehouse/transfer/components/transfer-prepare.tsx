import { ApiClientError } from "@/lib/api";
import { useEffect, useMemo } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "@tanstack/react-router";
import { RequestStockTransferPrepareSchema, StockTransferPrepareItemSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { RequestStockTransferPrepareDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ObjectPageBackLink } from "@/components/layout/object-page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { formatQuantity, formatWib } from "@/lib/utils";
import { useTransferDetail, useActionTransferPrepare, useActionTransferRequestSend } from "../use.transfer";
import { TransferFormPage, TransferFormSection } from "./transfer-form-layout";
import { transferConditionLabels } from "../transfer.labels";
import { usePageTitle } from "@/components/providers/page-title";

const TransferPrepareBaseSchema = RequestStockTransferPrepareSchema.omit({ idempotency_key: true }).extend({
  expected_version: z.number().int().positive(),
  items: z.array(StockTransferPrepareItemSchema).min(1, "Minimal 1 baris").max(100, "Maksimal 100 baris"),
});
type TransferPrepareFormValues = z.input<typeof TransferPrepareBaseSchema>;
interface Props { slug: string }

function toPrepareRequest(values: TransferPrepareFormValues): Omit<RequestStockTransferPrepareDTO, "idempotency_key"> {
  return TransferPrepareBaseSchema.parse(values);
}

export function TransferPrepare({ slug }: Props) {
  const navigate = useNavigate();
  const detail = useTransferDetail(slug);
  const transfer = detail.data;
  usePageTitle(transfer ? `Siapkan Barang: ${transfer.document_number}` : "Siapkan Barang");
  const prepare = useActionTransferPrepare(slug);
  const requestSend = useActionTransferRequestSend(slug, true);
  const schema = useMemo(() => TransferPrepareBaseSchema.superRefine((values, ctx) => {
    for (const [index, line] of values.items.entries()) {
      const source = transfer?.items?.find((item) => item.id === line.line_id);
      if (source && transfer?.stock_domain === "ITEM" && line.prepared_qty > (source.reserved_qty ?? 0)) ctx.addIssue({ code: "custom", path: ["items", index, "prepared_qty"], message: `Melebihi jumlah dipesan (${source.reserved_qty ?? 0})` });
      if (source && transfer?.stock_domain !== "ITEM" && line.prepared_qty > source.requested_qty) ctx.addIssue({ code: "custom", path: ["items", index, "prepared_qty"], message: `Jumlah tidak boleh melebihi ${source.requested_qty}` });
      if (transfer?.entity_type === "FG" && !Number.isInteger(line.prepared_qty)) ctx.addIssue({ code: "custom", path: ["items", index, "prepared_qty"], message: "Jumlah Finish Good harus bilangan bulat" });
    }
    if (values.items.every((line) => line.prepared_qty === 0)) ctx.addIssue({ code: "custom", path: ["items"], message: "Jumlah disiapkan harus lebih dari 0" });
  }), [transfer]);
  const form = useForm<TransferPrepareFormValues>({ resolver: zodResolver(schema), defaultValues: { expected_version: 1, items: [] } });
  const fields = useFieldArray({ control: form.control, name: "items" });

  useEffect(() => {
    if (!transfer) return;
    form.reset({ expected_version: transfer.version, items: (transfer.items ?? []).map((item) => ({ line_id: item.id, prepared_qty: item.prepared_qty })) });
  }, [form, transfer?.slug, transfer?.version]);

  const submit = async (action: "save" | "request", values: TransferPrepareFormValues) => {
    try {
      const body = toPrepareRequest(values);
      const result = action === "save" ? await prepare.mutateAsync(body) : await requestSend.mutateAsync(body);
      await navigate({ to: "/warehouse/transfer/$slug", params: { slug: result.slug } });
    } catch (error) {
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan. Coba lagi." });
    }
  };

  if (detail.isPending) return <div aria-label="Memuat persiapan" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (detail.isError || !transfer) return <Alert variant="destructive" className="flex flex-col items-start gap-3"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void detail.refetch()}>Coba Lagi</Button></Alert>;
  const latestDecision = [...(transfer.timeline ?? [])].reverse().find((event) => event.action === "REJECT_SEND" || event.action === "APPROVE_SEND");
  const rejected = transfer.status === "PREPARED" && latestDecision?.action === "REJECT_SEND" ? latestDecision : undefined;
  return <TransferFormPage
    backLink={<Link to="/warehouse/transfer/$slug" params={{ slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>}
    title={`Siapkan Barang: ${transfer.document_number}`}
    description={`${transfer.source_warehouse.name} → ${transfer.destination_warehouse.name}`}
  >
    {rejected?.reason && <Alert><AlertDescription>Persetujuan ditolak: {rejected.reason} · {rejected.actor.name} · {formatWib(rejected.created_at)}</AlertDescription></Alert>}
    <Form methods={form} noValidate onSubmit={form.handleSubmit((values) => submit("save", values))}>
      <div className="flex flex-col gap-5">
      <TransferFormSection title="Barang">
        {(form.formState.errors.items?.message || form.formState.errors.items?.root?.message) && <p role="alert" className="text-destructive text-xs">{form.formState.errors.items?.message || form.formState.errors.items?.root?.message}</p>}
        <Table>
          <TableHeader><TableRow><TableHead>Barang</TableHead><TableHead>Kondisi</TableHead><TableHead className="text-right">Jumlah Packing List</TableHead>{transfer.stock_domain === "ITEM" && <TableHead className="text-right">Dipesan</TableHead>}<TableHead className="w-44 text-right">Jumlah Disiapkan</TableHead></TableRow></TableHeader>
          <TableBody>
            {fields.fields.map((field, index) => {
              const item = transfer.items?.find((line) => line.id === field.line_id);
              if (!item) return null;
              return <TableRow key={field.id}>
                <TableCell><span className="block font-medium">{item.item.name}</span><span className="text-xs text-muted-foreground">{(item.item.sku ?? item.item.code) ? `SKU/Barcode: ${item.item.sku ?? item.item.code}` : "SKU/Barcode belum tersedia"}</span></TableCell>
                <TableCell><span className={item.stock_condition === "GOOD" ? "text-success" : "text-destructive"}>{transferConditionLabels[item.stock_condition]}</span></TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(item.requested_qty)}</TableCell>
                {transfer.stock_domain === "ITEM" && <TableCell className="text-right tabular-nums">{formatQuantity(item.reserved_qty ?? 0)}</TableCell>}
                <TableCell className="text-right"><InputForm control={form.control} name={`items.${index}.prepared_qty`} aria-label={`Jumlah disiapkan ${item.item.name}`} type="number" min="0" max={transfer.stock_domain === "ITEM" ? item.reserved_qty ?? 0 : item.requested_qty} step={transfer.entity_type === "FG" ? 1 : 0.01} className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" error={form.formState.errors.items?.[index]?.prepared_qty} /></TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
      </TransferFormSection>
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer/$slug", params: { slug } })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferPrepare}><Button type="submit" variant="outline" disabled={prepare.isPending || requestSend.isPending}>{prepare.isPending ? "Menyimpan..." : "Simpan Persiapan"}</Button><Button type="button" disabled={prepare.isPending || requestSend.isPending} onClick={form.handleSubmit((values) => submit("request", values))}>{requestSend.isPending ? "Mengajukan..." : "Simpan dan Ajukan"}</Button></Can></div>
      </div>
    </Form>
  </TransferFormPage>;
}
