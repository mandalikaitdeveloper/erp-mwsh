import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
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
import { handleApiFormError } from "@/lib/utils/error";
import { useFormTransferCreate, useFormTransferEdit, useTransferItemOptions, useTransferWarehouses, useActionTransferSubmit, useActionTransferSubmitCreated } from "../use.transfer";
import { transferConditionLabels, transferEntityLabels } from "../transfer.labels";
import { toTransferRequest, TransferFormSchema, type TransferFormValues } from "../transfer-form.schema";

interface Props {
  transfer?: ResponseStockTransferDTO;
  sourceWarehouse?: string;
}

export function TransferForm({ transfer, sourceWarehouse }: Props) {
  const navigate = useNavigate();
  const warehouses = useTransferWarehouses();
  const [createdTransfer, setCreatedTransfer] = useState<{ transfer: ResponseStockTransferDTO; fingerprint: string }>();
  const [itemSearch, setItemSearch] = useState("");
  const create = useFormTransferCreate();
  const edit = useFormTransferEdit(transfer?.slug ?? createdTransfer?.transfer.slug ?? "");
  const submit = useActionTransferSubmit(transfer?.slug ?? "", true);
  const submitCreated = useActionTransferSubmitCreated();
  const form = useForm<TransferFormValues>({ resolver: zodResolver(TransferFormSchema), defaultValues: { entity_type: transfer?.entity_type ?? "RM", source_warehouse_slug: transfer?.source_warehouse.slug ?? sourceWarehouse ?? "", destination_warehouse_slug: transfer?.destination_warehouse.slug ?? "", notes: transfer?.notes ?? "", items: transfer?.items?.map((line) => ({ item_slug: line.item.slug, stock_condition: line.stock_condition, qty: line.requested_qty })) ?? [] } });
  const itemFields = useFieldArray({ control: form.control, name: "items" });
  const entity = form.watch("entity_type");
  const source = form.watch("source_warehouse_slug");
  const itemOptions = useTransferItemOptions(source ? { entity_type: entity, source_warehouse: source, search: itemSearch || undefined } : undefined);
  const [knownOptions, setKnownOptions] = useState(new Map<string, NonNullable<typeof itemOptions.data>[number]>());
  const rows = form.watch("items") ?? [];
  const selectedSlugsKey = rows.map((row) => row.item_slug).filter(Boolean).sort().join("\u0000");
  useEffect(() => {
    const selectedSlugs = new Set(selectedSlugsKey.split("\u0000").filter(Boolean));
    setKnownOptions((current) => {
      const next = new Map([...current].filter(([slug]) => selectedSlugs.has(slug)));
      for (const option of itemOptions.data ?? []) if (selectedSlugs.has(option.slug)) next.set(option.slug, option);
      for (const line of transfer?.items ?? []) {
        const slug = line.item.slug;
        if (selectedSlugs.has(slug) && !next.has(slug)) next.set(slug, { slug, code: line.item.code, name: line.item.name, good_qty: 0, reject_qty: 0 });
      }
      return next;
    });
  }, [itemOptions.data, selectedSlugsKey, transfer?.items]);
  const options = useMemo(() => {
    const selected = [...knownOptions.values()];
    return [...new Map([...selected, ...(itemOptions.data ?? [])].map((option) => [option.slug, option])).values()];
  }, [itemOptions.data, knownOptions]);

  useEffect(() => {
    if (transfer) form.reset({ entity_type: transfer.entity_type, source_warehouse_slug: transfer.source_warehouse.slug, destination_warehouse_slug: transfer.destination_warehouse.slug, notes: transfer.notes ?? "", items: transfer.items?.map((line) => ({ item_slug: line.item.slug, stock_condition: line.stock_condition, qty: line.requested_qty })) ?? [] });
  }, [form, transfer]);

  const save = async (data: TransferFormValues, request: "draft" | "submit") => {
    const body = toTransferRequest(data);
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
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan transfer" });
    }
  };
  const busy = create.isPending || edit.isPending || submit.isPending || submitCreated.isPending;

  return <Card><CardHeader><h1 className="text-xl font-bold">{transfer ? "Ubah Transfer Stok" : "Transfer Stok Baru"}</h1></CardHeader><CardContent>
    <Form methods={form} noValidate onSubmit={form.handleSubmit((data) => save(data, "draft"))}>
      <div className="grid gap-4 md:grid-cols-3">
        <SelectForm control={form.control} name="entity_type" label="Jenis barang" error={form.formState.errors.entity_type} options={[{ value: "RM", label: transferEntityLabels.RM }, { value: "FG", label: transferEntityLabels.FG }]} onValueChange={() => { itemFields.replace([]); form.setValue("source_warehouse_slug", ""); form.setValue("destination_warehouse_slug", ""); }} />
        <SelectForm control={form.control} name="source_warehouse_slug" label="Gudang asal" error={form.formState.errors.source_warehouse_slug} options={(warehouses.data ?? []).filter((w) => w.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL")).map((w) => ({ value: w.slug, label: w.name }))} onValueChange={() => itemFields.replace([])} />
        <SelectForm control={form.control} name="destination_warehouse_slug" label="Gudang tujuan" error={form.formState.errors.destination_warehouse_slug} options={(warehouses.data ?? []).filter((w) => w.slug !== source && w.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL")).map((w) => ({ value: w.slug, label: w.name }))} />
      </div>
      <TextareaForm control={form.control} name="notes" label="Catatan" error={form.formState.errors.notes} maxLength={2000} />
      {(form.formState.errors.items?.message || form.formState.errors.items?.root?.message) && <p role="alert" className="text-destructive text-xs">{form.formState.errors.items?.message || form.formState.errors.items?.root?.message}</p>}
      <div className="my-4 flex items-center justify-between"><h2 className="font-bold">Barang</h2><Button type="button" variant="outline" onClick={() => itemFields.append({ item_slug: "", stock_condition: "GOOD", qty: 1 })}>Tambah Barang</Button></div>
      <div className="space-y-3">{itemFields.fields.map((field, index) => {
        const row = rows[index];
        if (!row) return null;
        const option = options.find((item) => item.slug === row.item_slug);
        return <div key={field.id} className="grid gap-3 rounded-md border border-border p-3 md:grid-cols-[2fr_1fr_1fr_auto]">
          <SelectForm control={form.control} name={`items.${index}.item_slug`} label="Barang" error={form.formState.errors.items?.[index]?.item_slug} options={options.map((item) => ({ value: item.slug, label: `${item.code ?? ""} ${item.name}`, description: `Baik ${item.good_qty} · Reject ${item.reject_qty}` }))} canSearching placeholder="Pilih barang" onSearchChange={setItemSearch} />
          <SelectForm control={form.control} name={`items.${index}.stock_condition`} label="Kondisi" error={form.formState.errors.items?.[index]?.stock_condition} options={[{ value: "GOOD", label: transferConditionLabels.GOOD }, { value: "REJECT", label: transferConditionLabels.REJECT }]} />
          <InputForm control={form.control} name={`items.${index}.qty`} label={`Jumlah (stok ${row.stock_condition === "GOOD" ? option?.good_qty ?? 0 : option?.reject_qty ?? 0})`} error={form.formState.errors.items?.[index]?.qty} type="number" min="0.01" step={entity === "FG" ? 1 : 0.01} />
          <Button type="button" variant="destructive" onClick={() => itemFields.remove(index)}>Hapus</Button>
          {form.formState.errors.items?.[index]?.message && <p role="alert" className="text-destructive text-xs md:col-span-4">{form.formState.errors.items[index]?.message}</p>}
        </div>;
      })}</div>
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="mt-6 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer" })}>Batal</Button><Can perm={PERMISSIONS.warehouse.transferWrite}><Button type="submit" variant="outline" disabled={busy}>{busy ? "Menyimpan..." : "Simpan Draft"}</Button><Button type="button" disabled={busy} onClick={form.handleSubmit((data) => save(data, "submit"))}>Simpan dan Ajukan</Button></Can></div>
    </Form>
  </CardContent></Card>;
}
