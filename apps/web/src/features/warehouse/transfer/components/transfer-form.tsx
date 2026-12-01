import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Plus, Trash2 } from "lucide-react";
import { ObjectPageBackLink } from "@/components/layout/object-page";
import { formatQuantity } from "@/lib/utils";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Form } from "@/components/ui/form/main";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormTransferCreate, useFormTransferEdit, useTransferItemOptions, useTransferWarehouses, useActionTransferSubmit, useActionTransferSubmitCreated } from "../use.transfer";
import { transferConditionLabels, transferEntityLabels } from "../transfer.labels";
import { TransferFormPage, TransferFormSection } from "./transfer-form-layout";
import { toTransferRequest, TransferFormSchema, type TransferFormValues } from "../transfer-form.schema";

interface Props {
  transfer?: ResponseStockTransferDTO;
  sourceWarehouse?: string;
}

export function TransferForm({ transfer, sourceWarehouse }: Props) {
  const navigate = useNavigate();
  usePageTitle(transfer ? `Ubah Transfer Stok: ${transfer.document_number}` : "Transfer Stok Baru");
  const sourceWarehouses = useTransferWarehouses({ purpose: "source" });
  const [createdTransfer, setCreatedTransfer] = useState<{ transfer: ResponseStockTransferDTO; fingerprint: string }>();
  const [itemSearch, setItemSearch] = useState("");
  const [step, setStep] = useState(0);
  const [pendingChange, setPendingChange] = useState<{ field: "entity_type" | "source_warehouse_slug"; value: string }>();
  const [saved, setSaved] = useState(false);
  const create = useFormTransferCreate();
  const edit = useFormTransferEdit(transfer?.slug ?? createdTransfer?.transfer.slug ?? "");
  const submit = useActionTransferSubmit(transfer?.slug ?? "", true);
  const submitCreated = useActionTransferSubmitCreated();
  const form = useForm<TransferFormValues>({ resolver: zodResolver(TransferFormSchema), defaultValues: { entity_type: transfer?.entity_type ?? "RM", source_warehouse_slug: transfer?.source_warehouse.slug ?? sourceWarehouse ?? "", destination_warehouse_slug: transfer?.destination_warehouse.slug ?? "", notes: transfer?.notes ?? "", items: transfer?.items?.map((line) => ({ item_slug: line.item.slug, stock_condition: line.stock_condition, qty: line.requested_qty })) ?? [] } });
  const { isDirty } = form.formState;
  const blocker = useBlocker({ shouldBlockFn: () => isDirty && !saved, enableBeforeUnload: () => isDirty && !saved, withResolver: true });
  const itemFields = useFieldArray({ control: form.control, name: "items" });
  const entity = form.watch("entity_type");
  const source = form.watch("source_warehouse_slug");
  const destinationWarehouses = useTransferWarehouses(source ? { purpose: "destination", source_warehouse: source } : undefined);
  const itemOptions = useTransferItemOptions(source ? { entity_type: entity, source_warehouse: source, search: itemSearch || undefined } : undefined);
  const rows = form.watch("items") ?? [];
  const [selectedOptions, setSelectedOptions] = useState(new Map<string, NonNullable<typeof itemOptions.data>[number]>());
  const sourceOptions = (sourceWarehouses.data ?? []).filter((warehouse) => warehouse.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL"));
  useEffect(() => {
    if (!transfer && !source && !sourceWarehouses.isError && sourceOptions.length === 1) form.setValue("source_warehouse_slug", sourceOptions[0].slug);
  }, [entity, form, source, sourceOptions.length, sourceOptions[0]?.slug, sourceWarehouses.isError, transfer]);
  const applyChange = (field: "entity_type" | "source_warehouse_slug", value: string) => {
    form.setValue(field, value as TransferFormValues[typeof field], { shouldDirty: true });
    itemFields.replace([]); setSelectedOptions(new Map()); setItemSearch("");
    if (field === "entity_type") form.setValue("source_warehouse_slug", "");
    form.setValue("destination_warehouse_slug", "");
  };
  const requestChange = (field: "entity_type" | "source_warehouse_slug", value: string, previous: string) => {
    if (value === previous) return;
    if (itemFields.fields.length) { form.setValue(field, previous as TransferFormValues[typeof field], { shouldDirty: true }); setPendingChange({ field, value }); }
    else applyChange(field, value);
  };
  const transferMatchesSelection = Boolean(transfer && entity === transfer.entity_type && source === transfer.source_warehouse.slug);
  const destinationLoading = Boolean(source) && destinationWarehouses.isPending;
  const destinationOptions = (destinationWarehouses.data ?? []).filter((w) => w.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL"));
  const savedDestinationOption = transferMatchesSelection && transfer && !destinationOptions.some((option) => option.slug === transfer.destination_warehouse.slug)
    ? { value: transfer.destination_warehouse.slug, label: transfer.destination_warehouse.name }
    : undefined;
  const destinationSelectOptions = [
    ...(savedDestinationOption ? [savedDestinationOption] : []),
    ...destinationOptions.map((w) => ({ value: w.slug, label: w.name })),
  ];
  const savedOptions = new Map((transferMatchesSelection ? transfer?.items ?? [] : []).map((line) => [line.item.slug, {
    slug: line.item.slug,
    code: line.item.code,
    name: line.item.name,
    good_qty: 0,
    reject_qty: 0,
  }]));
  const rememberVisibleSelections = () => {
    const selectedSlugs = new Set(rows.map((row) => row.item_slug).filter(Boolean));
    const visibleSelections = (itemOptions.data ?? []).filter((option) => selectedSlugs.has(option.slug));
    if (visibleSelections.length) setSelectedOptions((current) => new Map([...current, ...visibleSelections.map((option) => [option.slug, option] as const)]));
  };
  const handleItemSearchChange = (search: string) => {
    rememberVisibleSelections();
    setItemSearch(search);
  };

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
      form.reset(data);
      if (request === "submit") {
        if (transfer) await submit.mutateAsync({ expected_version: saved.version });
        else await submitCreated.mutateAsync({ slug: saved.slug, expected_version: saved.version });
      }
      setSaved(true);
      await navigate({ to: "/warehouse/transfer/$slug", params: { slug: saved.slug }, ignoreBlocker: true });
    } catch (error) {
      if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_TRANSFER_ROUTE_INVALID") {
        setStep(0);
        form.setError("destination_warehouse_slug", { type: "server", message: error.message });
        return;
      }
      if (error instanceof ApiClientError && typeof error.body === "object" && error.body !== null && "details" in error.body && Array.isArray(error.body.details)) {
        const firstPath = error.body.details[0]?.path;
        if (Array.isArray(firstPath) && firstPath[0] === "items") setStep(1);
      }
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan transfer" });
    }
  };
  const busy = create.isPending || edit.isPending || submit.isPending || submitCreated.isPending;

  const lineFieldClass = "md:[&_label]:sr-only";
  return <TransferFormPage
    backLink={transfer
      ? <Link to="/warehouse/transfer/$slug" params={{ slug: transfer.slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>
      : <Link to="/warehouse/transfer"><ObjectPageBackLink>Kembali ke Daftar Transfer</ObjectPageBackLink></Link>}
    title={transfer ? "Ubah Transfer Stok" : "Transfer Stok Baru"}
    description={transfer ? transfer.document_number : "Isi informasi transfer, lalu pilih barang yang dipindahkan."}
  >
    <Form methods={form} noValidate onSubmit={form.handleSubmit((data) => save(data, "draft"))}>
      <div className="flex flex-col gap-5">
      <Stepper aria-label="Langkah transfer" steps={[{ id: "information", label: "Informasi Transfer" }, { id: "items", label: "Barang" }, { id: "review", label: "Ringkasan" }]} current={step} onStepSelect={setStep} />
      {step === 0 && <TransferFormSection title="Informasi Transfer">
        <div className="grid gap-4 md:grid-cols-3">
          <SelectForm control={form.control} name="entity_type" label="Jenis barang" error={form.formState.errors.entity_type} options={[{ value: "RM", label: transferEntityLabels.RM }, { value: "FG", label: transferEntityLabels.FG }]} onValueChange={(value) => requestChange("entity_type", value, entity)} />
          <div className="space-y-1.5">
            <SelectForm control={form.control} name="source_warehouse_slug" label="Gudang asal" placeholder="Pilih gudang asal" disabled={sourceWarehouses.isError} error={form.formState.errors.source_warehouse_slug} options={sourceOptions.map((w) => ({ value: w.slug, label: w.name }))} onValueChange={(value) => requestChange("source_warehouse_slug", value, source)} />
            {sourceWarehouses.isError && <Alert variant="destructive"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" size="sm" onClick={() => void sourceWarehouses.refetch()}>Coba Lagi</Button></Alert>}
          </div>
          <div className="space-y-1.5">
            <SelectForm control={form.control} name="destination_warehouse_slug" label="Gudang tujuan" placeholder={destinationLoading ? "Memuat..." : "Pilih gudang tujuan"} disabled={!source || destinationLoading || destinationWarehouses.isError} isLoading={destinationLoading} error={form.formState.errors.destination_warehouse_slug} options={destinationSelectOptions} />
            {source && !destinationWarehouses.isPending && !destinationWarehouses.isError && destinationOptions.length === 0 && !savedDestinationOption && <div className="space-y-1 text-xs text-muted-foreground"><p>Belum ada gudang yang dipasok dari gudang ini. Atur gudang yang dipasok di Detail Gudang.</p><Button asChild type="button" variant="link" size="sm" className="h-auto p-0"><Link to="/warehouse/$slug" params={{ slug: source }}>Buka Detail Gudang</Link></Button></div>}
            {source && destinationWarehouses.isError && <div role="alert" className="text-xs text-destructive"><p>Gudang tujuan gagal dimuat. Coba lagi.</p><Button type="button" variant="link" size="sm" className="h-auto p-0 text-destructive" onClick={() => void destinationWarehouses.refetch()}>Coba Lagi</Button></div>}
          </div>
        </div>
        <TextareaForm control={form.control} name="notes" label="Catatan" error={form.formState.errors.notes} maxLength={2000} />
      </TransferFormSection>}
      {step === 1 && <TransferFormSection title="Barang" action={<Button type="button" variant="outline" size="sm" onClick={() => itemFields.append({ item_slug: "", stock_condition: "GOOD", qty: 1 })}><Plus aria-hidden="true" /> Tambah Barang</Button>}>
        {(form.formState.errors.items?.message || form.formState.errors.items?.root?.message) && <p role="alert" className="text-destructive text-xs">{form.formState.errors.items?.message || form.formState.errors.items?.root?.message}</p>}
        {itemFields.fields.length === 0 ? <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Belum ada barang. Pilih Tambah Barang untuk mengisi baris pertama.</p> : (
          <div className="hidden gap-3 px-3 text-[10px] font-extrabold uppercase text-muted-foreground md:grid md:grid-cols-[2fr_1fr_1fr_5.5rem]" aria-hidden="true"><span>Barang</span><span>Kondisi</span><span>Jumlah</span><span /></div>
        )}
        <div className="flex flex-col gap-3">{itemFields.fields.map((field, index) => {
          const row = rows[index];
          if (!row) return null;
          const currentOptions = itemOptions.data ?? [];
          const rowOption = currentOptions.find((item) => item.slug === row.item_slug)
            ?? selectedOptions.get(row.item_slug)
            ?? savedOptions.get(row.item_slug);
          const rowOptions = rowOption && !currentOptions.some((item) => item.slug === row.item_slug)
            ? [rowOption, ...currentOptions]
            : currentOptions;
          const availableQty = row.stock_condition === "GOOD" ? rowOption?.good_qty ?? 0 : rowOption?.reject_qty ?? 0;
          return <div key={field.id} className={`grid items-start gap-3 rounded-md border border-border p-3 md:grid-cols-[2fr_1fr_1fr_5.5rem] ${lineFieldClass}`}>
            <div className="min-w-0 space-y-1"><SelectForm control={form.control} name={`items.${index}.item_slug`} label="Barang" error={form.formState.errors.items?.[index]?.item_slug} options={rowOptions.map((item) => ({ value: item.slug, label: item.name, description: `${item.code ? `SKU/Barcode: ${item.code}` : "SKU/Barcode belum tersedia"} · Good ${item.good_qty} · Reject ${item.reject_qty}` }))} canSearching placeholder="Pilih barang" onSearchChange={handleItemSearchChange} onValueChange={(slug) => {
              const picked = currentOptions.find((item) => item.slug === slug);
              if (picked) setSelectedOptions((current) => new Map(current).set(slug, picked));
            }} />
            {rowOption && <p className="break-words text-xs text-muted-foreground">{rowOption.code ? `SKU/Barcode: ${rowOption.code}` : "SKU/Barcode belum tersedia"}</p>}</div>
            <SelectForm control={form.control} name={`items.${index}.stock_condition`} className={row.stock_condition === "GOOD" ? "[&_button_span]:text-success" : "[&_button_span]:text-destructive"} label="Kondisi" error={form.formState.errors.items?.[index]?.stock_condition} options={[{ value: "GOOD", label: transferConditionLabels.GOOD }, { value: "REJECT", label: transferConditionLabels.REJECT }]} />
            <div className="space-y-1">
              <InputForm control={form.control} name={`items.${index}.qty`} label="Jumlah" error={form.formState.errors.items?.[index]?.qty} type="number" min="0.01" step={entity === "FG" ? 1 : 0.01} className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <p className="text-xs text-muted-foreground">Stok tersedia: <span className="tabular-nums">{formatQuantity(availableQty)}</span></p>
            </div>
            <Button type="button" variant="outline" size="sm" className="h-9 md:mt-0" aria-label={`Hapus barang baris ${index + 1}`} onClick={() => itemFields.remove(index)}><Trash2 aria-hidden="true" /> Hapus</Button>
            {form.formState.errors.items?.[index]?.message && <p role="alert" className="text-destructive text-xs md:col-span-4">{form.formState.errors.items[index]?.message}</p>}
          </div>;
        })}</div>
      </TransferFormSection>}
      {step === 2 && <TransferFormSection title="Ringkasan">
        <p>{transferEntityLabels[entity]} · {sourceOptions.find((w) => w.slug === source)?.name ?? source} → {destinationSelectOptions.find((w) => w.value === form.getValues("destination_warehouse_slug"))?.label ?? form.getValues("destination_warehouse_slug")}</p>
        <p>Catatan: {form.getValues("notes") || "—"}</p>
        {rows.map((row, index) => <p key={itemFields.fields[index]?.id}>{selectedOptions.get(row.item_slug)?.name ?? itemOptions.data?.find((item) => item.slug === row.item_slug)?.name ?? savedOptions.get(row.item_slug)?.name ?? row.item_slug} · SKU/Barcode: {selectedOptions.get(row.item_slug)?.code || itemOptions.data?.find((item) => item.slug === row.item_slug)?.code || savedOptions.get(row.item_slug)?.code || "belum tersedia"} · <span className={row.stock_condition === "GOOD" ? "text-success" : "text-destructive"}>{transferConditionLabels[row.stock_condition]}</span> · {formatQuantity(row.qty)}</p>)}
        <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setStep(0)}>Ubah Informasi</Button><Button type="button" variant="outline" onClick={() => setStep(1)}>Ubah Barang</Button></div>
      </TransferFormSection>}
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer" })}>Batal</Button>{step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>Kembali</Button>}<Can perm={PERMISSIONS.warehouse.transferWrite}>{TransferFormSchema.safeParse(form.getValues()).success && <Button type="submit" variant="outline" disabled={busy}>{busy ? "Menyimpan..." : "Simpan Draf"}</Button>}{step < 2 ? <Button type="button" onClick={async () => { const fields = step === 0 ? ["entity_type", "source_warehouse_slug", "destination_warehouse_slug"] as const : ["items"] as const; if (await form.trigger(fields)) setStep(step + 1); }}>Lanjut</Button> : <Button type="button" disabled={busy} onClick={form.handleSubmit((data) => save(data, "submit"), (errors) => setStep(errors.entity_type || errors.source_warehouse_slug || errors.destination_warehouse_slug || errors.notes ? 0 : 1))}>Simpan dan Ajukan</Button>}</Can></div>
      <ConfirmDialog open={Boolean(pendingChange)} onOpenChange={(open) => { if (!open) setPendingChange(undefined); }} title="Ubah pilihan dan hapus barang?" description="Perubahan ini akan menghapus semua barang yang sudah dipilih." confirmLabel="Ubah" onConfirm={() => { if (pendingChange) applyChange(pendingChange.field, pendingChange.value); }} />
      <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} title="Buang perubahan?" description="Perubahan yang belum disimpan akan hilang." confirmLabel="Buang" onConfirm={() => blocker.proceed?.()} />
      </div>
    </Form>
  </TransferFormPage>;
}
