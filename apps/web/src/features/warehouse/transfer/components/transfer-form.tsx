import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Form } from "@/components/ui/form/main";
import { useTransferCreate, useTransferEdit, useTransferItemOptions, useTransferWarehouses, useTransferSubmit, useTransferSubmitCreated } from "../use.transfer";
import { TransferFormSchema, type TransferFormValues } from "../transfer-form.schema";

export function TransferForm({ transfer, sourceWarehouse }: { transfer?: ResponseStockTransferDTO; sourceWarehouse?: string }) {
  const navigate = useNavigate();
  const warehouses = useTransferWarehouses();
  const create = useTransferCreate();
  const edit = useTransferEdit(transfer?.slug ?? "");
  const submit = useTransferSubmit(transfer?.slug ?? "");
  const submitCreated = useTransferSubmitCreated();
  const [createdTransfer, setCreatedTransfer] = useState<{ transfer: ResponseStockTransferDTO; fingerprint: string }>();
  const form = useForm<TransferFormValues>({ resolver: zodResolver(TransferFormSchema), defaultValues: { entity_type: transfer?.entity_type ?? "RM", source_warehouse_slug: transfer?.source_warehouse.slug ?? sourceWarehouse ?? "", destination_warehouse_slug: transfer?.destination_warehouse.slug ?? "", notes: transfer?.notes ?? "", items: transfer?.items?.map((line) => ({ item_slug: line.item.slug, stock_condition: line.stock_condition, qty: line.requested_qty })) ?? [] } });
  const entity = form.watch("entity_type");
  const source = form.watch("source_warehouse_slug");
  const itemOptions = useTransferItemOptions(source ? { entity_type: entity, source_warehouse: source } : undefined);
  const rows = form.watch("items");

  useEffect(() => {
    if (transfer) form.reset({ entity_type: transfer.entity_type, source_warehouse_slug: transfer.source_warehouse.slug, destination_warehouse_slug: transfer.destination_warehouse.slug, notes: transfer.notes ?? "", items: transfer.items?.map((line) => ({ item_slug: line.item.slug, stock_condition: line.stock_condition, qty: line.requested_qty })) ?? [] });
  }, [form, transfer]);

  const save = async (data: TransferFormValues, request: "draft" | "submit") => {
    const invalidLine = data.items.findIndex((item) => {
      const available = itemOptions.data?.find((option) => option.slug === item.item_slug);
      const maximum = item.stock_condition === "GOOD" ? available?.good_qty : available?.reject_qty;
      return maximum === undefined || item.qty > maximum;
    });
    if (invalidLine >= 0) {
      form.setError(`items.${invalidLine}.qty`, { message: "Jumlah melebihi stok tersedia. Muat ulang pilihan barang." });
      return;
    }
    const body = TransferFormSchema.parse(data);
    let saved: ResponseStockTransferDTO | undefined;
    try {
      const fingerprint = JSON.stringify(body);
      saved = transfer
        ? await edit.mutateAsync({ ...body, expected_version: transfer.version })
        : createdTransfer?.fingerprint === fingerprint
          ? createdTransfer.transfer
          : createdTransfer
            ? await edit.mutateAsync({ ...body, expected_version: createdTransfer.transfer.version })
            : await create.mutateAsync(body);
      if (!transfer && createdTransfer?.fingerprint !== fingerprint) setCreatedTransfer({ transfer: saved, fingerprint });
      if (request === "submit") {
        if (transfer) await submit.mutateAsync({ expected_version: saved.version });
        else await submitCreated.mutateAsync({ slug: saved.slug, expected_version: saved.version });
      }
      await navigate({ to: "/warehouse/transfer/$slug", params: { slug: saved.slug } });
    } catch (error) {
      form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan transfer" });
    }
  };
  const addItem = () => form.setValue("items", [...rows, { item_slug: "", stock_condition: "GOOD", qty: 1 }], { shouldDirty: true });
  const busy = create.isPending || edit.isPending || submit.isPending || submitCreated.isPending;

  return <Card><CardHeader><h1 className="text-xl font-bold">{transfer ? "Ubah Transfer Stok" : "Transfer Stok Baru"}</h1></CardHeader><CardContent>
    <Form methods={form} onSubmit={form.handleSubmit((data) => save(data, "draft"))}>
      <div className="grid gap-4 md:grid-cols-3">
        <SelectForm control={form.control} name="entity_type" label="Jenis barang" options={[{ value: "RM", label: "Raw Material" }, { value: "FG", label: "Finish Good" }]} onValueChange={() => form.setValue("items", [])} />
        <SelectForm control={form.control} name="source_warehouse_slug" label="Gudang asal" options={(warehouses.data ?? []).filter((w) => w.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL")).map((w) => ({ value: w.slug, label: w.name }))} onValueChange={() => form.setValue("items", [])} />
        <SelectForm control={form.control} name="destination_warehouse_slug" label="Gudang tujuan" options={(warehouses.data ?? []).filter((w) => w.slug !== source && w.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL")).map((w) => ({ value: w.slug, label: w.name }))} />
      </div>
      <TextareaForm control={form.control} name="notes" label="Catatan" />
      <div className="my-4 flex items-center justify-between"><h2 className="font-bold">Barang</h2><Button type="button" variant="outline" onClick={addItem}>Tambah Barang</Button></div>
      <div className="space-y-3">{rows.map((row, index) => {
        const option = itemOptions.data?.find((item) => item.slug === row.item_slug);
        return <div key={`${row.item_slug}-${index}`} className="grid gap-3 rounded-md border border-border p-3 md:grid-cols-[2fr_1fr_1fr_auto]">
          <SelectForm control={form.control} name={`items.${index}.item_slug`} label="Barang" options={(itemOptions.data ?? []).map((item) => ({ value: item.slug, label: `${item.code ?? ""} ${item.name}`, description: `Baik ${item.good_qty} · Reject ${item.reject_qty}` }))} canSearching placeholder="Pilih barang" />
          <SelectForm control={form.control} name={`items.${index}.stock_condition`} label="Kondisi" options={[{ value: "GOOD", label: "Baik" }, { value: "REJECT", label: "Reject" }]} />
          <InputForm control={form.control} name={`items.${index}.qty`} label={`Jumlah (stok ${row.stock_condition === "GOOD" ? option?.good_qty ?? 0 : option?.reject_qty ?? 0})`} type="number" min="0.01" step={entity === "FG" ? 1 : 0.01} max={row.stock_condition === "GOOD" ? option?.good_qty : option?.reject_qty} />
          <Button type="button" variant="destructive" onClick={() => form.setValue("items", rows.filter((_, rowIndex) => rowIndex !== index))}>Hapus</Button>
        </div>;
      })}</div>
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="mt-6 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer" })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferWrite}><Button type="submit" variant="outline" disabled={busy}>Simpan Draft</Button><Button type="button" disabled={busy} onClick={form.handleSubmit((data) => save(data, "submit"))}>Simpan dan Ajukan</Button></Can></div>
    </Form>
  </CardContent></Card>;
}
