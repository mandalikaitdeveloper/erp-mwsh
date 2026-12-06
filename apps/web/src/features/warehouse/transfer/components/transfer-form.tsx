import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { transferQueries, warehouseTransferKeys } from "../transfer.queries";
import { usePageTitle } from "@/components/providers/page-title";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { stockInsufficientMessage } from "@/features/warehouse/item-stock/stock/stock-insufficient";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormTransferCreate, useFormTransferEdit, useTransferItemOptions, useTransferWarehouses, useActionTransferSubmit, useActionTransferSubmitCreated } from "../use.transfer";
import { transferConditionLabels, transferEndName, transferEntityLabels } from "../transfer.labels";
import { OUTLET_CONDITION_NOT_TRANSFERABLE, OUTLET_WAREHOUSE_NOT_SUPPLYING } from "@/features/warehouse/item-stock/outlet/outlet-messages";
import { TransferFormPage, TransferFormSection } from "./transfer-form-layout";
import { destinationOptionValue, parseDestinationOptionValue, toTransferRequest, transferFormSchemaForRoute, TRANSFER_CONDITION_INVALID_MESSAGE, TRANSFER_REVERSE_ONLY_HINT, TRANSFER_ROUTE_REVERSE_MESSAGE, transferRouteMessage, type TransferFormValues } from "../transfer-form.schema";
import { STOCK_TRANSFER_CONDITIONS as TRANSFER_CONDITIONS, type ResponseStockTransferItemOptionDTO, type StockTransferConditionEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

// Group headings of "Tujuan" when the options include an outlet (ui.md S7f).
const WAREHOUSE_GROUP = "Gudang";
const OUTLET_GROUP = "Outlet";

interface Props {
  transfer?: ResponseStockTransferDTO;
  sourceWarehouse?: string;
}

export function TransferForm(props: Props) {
  if (props.transfer?.stock_domain === "LEGACY") return <TransferFormPage title="Ubah Transfer Stok" backLink={<Link to="/warehouse/transfer/$slug" params={{ slug: props.transfer.slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>}><Alert><AlertDescription>Dokumen stok lama tidak dapat diubah. Batalkan dokumen ini lalu buat transfer baru.</AlertDescription></Alert></TransferFormPage>;
  return <ItemTransferForm {...props} />;
}

function ItemTransferForm({ transfer, sourceWarehouse }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [latestVersion, setLatestVersion] = useState(transfer?.version);
  const [refreshingVersion, setRefreshingVersion] = useState(false);
  const [versionValid, setVersionValid] = useState(true);
  const setNotification = useSetAtom(notificationAtom);
  usePageTitle(transfer ? `Ubah Transfer Stok: ${transfer.document_number}` : "Transfer Stok Baru");
  const sourceWarehouses = useTransferWarehouses({ purpose: "source" });
  const [createdTransfer, setCreatedTransfer] = useState<{ transfer: ResponseStockTransferDTO; fingerprint: string }>();
  const [itemSearch, setItemSearch] = useState("");
  const [step, setStep] = useState(0);
  const [pendingChange, setPendingChange] = useState<{ field: "entity_type" | "source_warehouse_slug"; value: string }>();
  const [saved, setSaved] = useState(false);
  const [resendError, setResendError] = useState<string>();
  const create = useFormTransferCreate();
  const edit = useFormTransferEdit(transfer?.slug ?? createdTransfer?.transfer.slug ?? "");
  const pendingSave = useRef<{ data: TransferFormValues; request: "draft" | "submit"; fingerprint: string } | null>(null);
  const uncertain = create.status === "uncertain" || create.resending || edit.status === "uncertain" || edit.resending;
  const activeOutcome = create.status === "uncertain" || create.resending ? create : edit;
  const submit = useActionTransferSubmit(transfer?.slug ?? "", true);
  const submitCreated = useActionTransferSubmitCreated();
  // The route of the chosen destination (BR71) is known only after the form exists, so the resolver reads it through a ref.
  const destinationRoute = useRef<"SUPPLY" | "REVERSE" | undefined>(undefined);
  const savedDestination = transfer ? { kind: transfer.destination?.kind, slug: transfer.destination?.slug ?? transfer.destination_warehouse.slug, name: transferEndName(transfer.destination, transfer.destination_warehouse) } : undefined;
  const form = useForm<TransferFormValues>({ resolver: (values, context, options) => zodResolver(transferFormSchemaForRoute(destinationRoute.current))(values, context, options), defaultValues: { entity_type: transfer?.entity_type, source_warehouse_slug: transfer?.source_warehouse.slug ?? sourceWarehouse ?? "", destination: savedDestination ? destinationOptionValue(savedDestination.kind === "OUTLET" ? "outlet" : "warehouse", savedDestination.slug) : "", destination_warehouse_slug: savedDestination?.slug ?? "", destination_outlet_slug: savedDestination?.kind === "OUTLET" ? savedDestination.slug : undefined, notes: transfer?.notes ?? "", items: transfer?.items?.map((line) => ({ item_id: line.item.id ?? "", stock_condition: line.stock_condition ?? "GOOD", qty: line.requested_qty })) ?? [] } });
  const { isDirty } = form.formState;
  const blocker = useBlocker({ shouldBlockFn: () => (isDirty || uncertain) && !saved, enableBeforeUnload: () => (isDirty || uncertain) && !saved, withResolver: true });
  const itemFields = useFieldArray({ control: form.control, name: "items" });
  const entity = form.watch("entity_type");
  const source = form.watch("source_warehouse_slug");
  const destinationOutlet = form.watch("destination_outlet_slug");
  const destinationWarehouses = useTransferWarehouses(source ? { purpose: "destination", source_warehouse: source } : undefined);
  const rows = form.watch("items") ?? [];
  const optionQuery = (stock_condition: StockTransferConditionEnumDTO) => source && entity ? { entity_type: entity, source_warehouse_slug: source, take: 50, search: itemSearch || undefined, stock_condition } : undefined;
  const usesCondition = (condition: StockTransferConditionEnumDTO) => entity === "FG" && !destinationOutlet && rows.some((row) => row.stock_condition === condition);
  const itemOptions = useTransferItemOptions(optionQuery("GOOD"));
  const rejectOptions = useTransferItemOptions(usesCondition("REJECT") ? optionQuery("REJECT") : undefined);
  const returnOptions = useTransferItemOptions(usesCondition("RETURN") ? optionQuery("RETURN") : undefined);
  const optionsOf = (condition: StockTransferConditionEnumDTO) => (condition === "REJECT" ? rejectOptions : condition === "RETURN" ? returnOptions : itemOptions).data ?? [];
  const optionKey = (condition: StockTransferConditionEnumDTO, itemId: string) => `${condition}|${itemId}`;
  const [selectedOptions, setSelectedOptions] = useState(new Map<string, ResponseStockTransferItemOptionDTO>());
  const sourceOptions = entity ? sourceWarehouses.data ?? [] : [];
  useEffect(() => {
    if (entity && !transfer && !source && !sourceWarehouses.isError && sourceOptions.length === 1) form.setValue("source_warehouse_slug", sourceOptions[0].slug);
  }, [entity, form, source, sourceOptions.length, sourceOptions[0]?.slug, sourceWarehouses.isError, transfer]);
  const applyChange = (field: "entity_type" | "source_warehouse_slug", value: string) => {
    form.setValue(field, value as TransferFormValues[typeof field], { shouldDirty: true });
    itemFields.replace([]); setSelectedOptions(new Map()); setItemSearch("");
    if (field === "entity_type") form.setValue("source_warehouse_slug", entity ? "" : sourceWarehouse ?? "");
    form.setValue("destination", "");
    form.setValue("destination_warehouse_slug", "");
    form.setValue("destination_outlet_slug", undefined);
  };
  const requestChange = (field: "entity_type" | "source_warehouse_slug", value: string, previous: string) => {
    if (value === previous) return;
    if (itemFields.fields.length) { form.setValue(field, previous as TransferFormValues[typeof field], { shouldDirty: true }); setPendingChange({ field, value }); }
    else applyChange(field, value);
  };
  const transferMatchesSelection = Boolean(transfer && entity === transfer.entity_type && source === transfer.source_warehouse.slug);
  const destinationLoading = Boolean(source) && destinationWarehouses.isPending;
  // "Tujuan" lists Gudang rows and, on an FG document, the outlet rows (`route: "OUTLET"`) that the source Gudang supplies (BR77).
  // An outlet takes FG items only, so an RM document shows no outlet.
  // An outlet may have the slug of the source Gudang, so only a Gudang row is compared with the source.
  const destinationOptions = (destinationWarehouses.data ?? []).filter((w) => (w.route === "OUTLET" ? entity === "FG" : w.slug !== source));
  // The option value carries the kind (`warehouse:<slug>` or `outlet:<slug>`): a Gudang and an outlet may share one slug (SEC-2).
  const optionValueOf = (w: { slug: string; route?: string }) => destinationOptionValue(w.route === "OUTLET" ? "outlet" : "warehouse", w.slug);
  const destination = form.watch("destination");
  const destinationIsOutlet = Boolean(destinationOutlet);
  const pickedDestination = destinationOptions.find((w) => optionValueOf(w) === destination);
  destinationRoute.current = pickedDestination?.route === "OUTLET" ? undefined : pickedDestination?.route;
  const reverseOnly = destinationRoute.current === "REVERSE";
  const hasOutletOptions = destinationOptions.some((w) => w.route === "OUTLET") || savedDestination?.kind === "OUTLET";
  const savedDestinationValue = savedDestination ? destinationOptionValue(savedDestination.kind === "OUTLET" ? "outlet" : "warehouse", savedDestination.slug) : undefined;
  const savedDestinationOption = transferMatchesSelection && savedDestination && savedDestinationValue && !destinationOptions.some((option) => optionValueOf(option) === savedDestinationValue)
    ? { value: savedDestinationValue, label: savedDestination.name, group: hasOutletOptions ? (savedDestination.kind === "OUTLET" ? OUTLET_GROUP : WAREHOUSE_GROUP) : undefined }
    : undefined;
  const destinationSelectOptions = [
    ...(savedDestinationOption ? [savedDestinationOption] : []),
    ...destinationOptions.map((w) => ({
      value: optionValueOf(w),
      label: transferEndName({ kind: w.route === "OUTLET" ? "OUTLET" : "WAREHOUSE", slug: w.slug, name: w.name }, w),
      description: w.route === "REVERSE" ? TRANSFER_REVERSE_ONLY_HINT : undefined,
      group: hasOutletOptions ? (w.route === "OUTLET" ? OUTLET_GROUP : WAREHOUSE_GROUP) : undefined,
    })),
  ];
  // Picking an outlet fixes every line to Good (design Q2): a line of another condition loses its item, as a condition change does.
  // The value is parsed back to the kind and the slug here, before any request body is built.
  const chooseDestination = (value: string) => {
    const chosen = parseDestinationOptionValue(value);
    if (!chosen) return;
    const outlet = chosen.kind === "outlet";
    form.setValue("destination_warehouse_slug", chosen.slug, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
    form.setValue("destination_outlet_slug", outlet ? chosen.slug : undefined, { shouldDirty: true });
    if (!outlet) return;
    rows.forEach((row, index) => {
      if ((row.stock_condition ?? "GOOD") === "GOOD") return;
      form.setValue(`items.${index}.stock_condition`, "GOOD", { shouldDirty: true });
      form.setValue(`items.${index}.item_id`, "", { shouldDirty: true });
    });
  };
  const savedOptions = new Map((transferMatchesSelection ? transfer?.items ?? [] : []).map((line) => [line.item.id ?? "", {
    item_id: line.item.id ?? "", sku: line.item.sku ?? "", name: line.item.name,
    good_qty: 0, good_reserved_qty: 0, good_available_qty: 0,
  }]));
  // Dipesan of the saved line returns to the available quantity of the same item and condition.
  const availableFor = (itemId: string, condition: StockTransferConditionEnumDTO, available: number) => available + (transferMatchesSelection ? transfer?.items?.find((line) => line.item.id === itemId && (line.stock_condition ?? "GOOD") === condition)?.reserved_qty ?? 0 : 0);
  const optionAvailable = (option: ResponseStockTransferItemOptionDTO) => option.available_qty ?? option.good_available_qty;
  const rememberVisibleSelections = () => {
    const visibleSelections = rows.flatMap((row) => {
      const condition = row.stock_condition ?? "GOOD";
      const option = optionsOf(condition).find((candidate) => candidate.item_id === row.item_id);
      return option ? [[optionKey(condition, row.item_id), option] as const] : [];
    });
    if (visibleSelections.length) setSelectedOptions((current) => new Map([...current, ...visibleSelections]));
  };
  const summaryOption = (row: (typeof rows)[number]) => selectedOptions.get(optionKey(row.stock_condition ?? "GOOD", row.item_id))
    ?? optionsOf(row.stock_condition ?? "GOOD").find((item) => item.item_id === row.item_id)
    ?? savedOptions.get(row.item_id);
  const handleItemSearchChange = (search: string) => {
    rememberVisibleSelections();
    setItemSearch(search);
  };


  const reloadVersion = (slug: string, retry = false) => {
    setRefreshingVersion(true);
    void queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.detail(slug), refetchType: "none" })
      .then(() => queryClient.query({ ...transferQueries.detail(slug), staleTime: 0 }))
      .then((fresh) => { setLatestVersion(fresh.version); setVersionValid(true); if (retry) form.clearErrors("root.server"); })
      .catch(() => form.setError("root.server", { message: "Data terbaru gagal dimuat. Coba lagi." }))
      .finally(() => setRefreshingVersion(false));
  };
  const showSaveError = (error: unknown, data: TransferFormValues) => {
    const editSlug = transfer?.slug ?? createdTransfer?.transfer.slug;
    if (editSlug && error instanceof ApiClientError && ["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID"].includes(apiErrorCode(error) ?? "")) {
      setCreatedTransfer((current) => current ? { ...current, fingerprint: "" } : current);
      setVersionValid(false);
      setLatestVersion(undefined);
      reloadVersion(editSlug);
    }
    if (error instanceof ApiOutcomeUnknownError) return;
      if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") {
        setStep(1);
        const body = error.body;
        const details = typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details) ? body.details : [];
        let mapped = false;
        for (const detail of details) {
          if (typeof detail !== "object" || detail === null || !Array.isArray(detail.path) || detail.path[0] !== "items" || !Number.isInteger(detail.path[1]) || detail.path[2] !== "qty" || typeof detail.available_qty !== "number") continue;
          const index = detail.path[1] as number;
          if (index < 0 || index >= data.items.length) continue;
          form.setError(`items.${index}.qty`, { type: "server", message: stockInsufficientMessage(detail.available_qty) });
          mapped = true;
        }
        if (mapped) return;
      }
      if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_CONDITION_INVALID" && data.destination_outlet_slug) {
        // The condition select is hidden at an outlet, so the refusal is a form error (AC148).
        form.setError("root.server", { message: OUTLET_CONDITION_NOT_TRANSFERABLE });
        return;
      }
      if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_CONDITION_INVALID") {
        setStep(1);
        const index = Math.max(0, data.items.findIndex((item) => (item.stock_condition ?? "GOOD") !== "GOOD"));
        form.setError(`items.${index}.stock_condition`, { type: "server", message: TRANSFER_CONDITION_INVALID_MESSAGE });
        return;
      }
      if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_TRANSFER_ROUTE_INVALID") {
        setStep(0);
        form.setError("destination_warehouse_slug", { type: "server", message: data.destination_outlet_slug ? OUTLET_WAREHOUSE_NOT_SUPPLYING : transferRouteMessage(data.items) });
        return;
      }
      if (error instanceof ApiClientError && typeof error.body === "object" && error.body !== null && "details" in error.body && Array.isArray(error.body.details)) {
        const firstPath = error.body.details[0]?.path;
        if (Array.isArray(firstPath) && firstPath[0] === "items") setStep(1);
      }
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan. Coba lagi." });
  };
  const finishSave = async (savedTransfer: ResponseStockTransferDTO, data: TransferFormValues, request: "draft" | "submit", fingerprint: string, wrote = true) => {
    if (createdTransfer?.fingerprint !== fingerprint) setCreatedTransfer({ transfer: savedTransfer, fingerprint });
    form.reset(data);
    setLatestVersion(savedTransfer.version);
    if (request === "draft" && wrote) setNotification({ title: "Transfer Stok", message: "Perubahan transfer disimpan" });
    if (request === "submit") {
      if (transfer) await submit.mutateAsync({ expected_version: savedTransfer.version });
      else await submitCreated.mutateAsync({ slug: savedTransfer.slug, expected_version: savedTransfer.version });
    }
    setSaved(true);
    await navigate({ to: "/warehouse/transfer/$slug", params: { slug: savedTransfer.slug }, ignoreBlocker: true });
  };
  const save = async (data: TransferFormValues, request: "draft" | "submit") => {
    const body = toTransferRequest(data);
    const fingerprint = JSON.stringify(body);
    pendingSave.current = { data, request, fingerprint };
    try {
      if (createdTransfer?.fingerprint === fingerprint) {
        await finishSave(createdTransfer.transfer, data, request, fingerprint, false);
        return;
      }
      const result = transfer || createdTransfer
        ? await edit.submit({ ...body, expected_version: latestVersion ?? createdTransfer?.transfer.version })
        : await create.submit(body);
      if (result.sent) await finishSave(result.response, data, request, fingerprint);
    } catch (error) { showSaveError(error, data); }
  };
  const resend = async () => {
    const pending = pendingSave.current;
    if (!pending) return;
    try {
      setResendError(undefined);
      const result = await activeOutcome.resend();
      if (result.sent) await finishSave(result.response, pending.data, pending.request, pending.fingerprint);
    } catch (error) {
      if (error instanceof ApiClientError && ["STOCK_INSUFFICIENT", "STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_DOMAIN_INVALID"].includes(apiErrorCode(error) ?? "")) showSaveError(error, pending.data);
      else if (error instanceof ApiClientError) setResendError(error.message);
    }
  };
  useEffect(() => { const failure = create.firstSendFailure ?? create.postReplayRejection; if (failure) create.acknowledge(failure.key); }, [create.firstSendFailure, create.postReplayRejection, create.acknowledge]);
  useEffect(() => { const failure = edit.firstSendFailure ?? edit.postReplayRejection; if (failure) edit.acknowledge(failure.key); }, [edit.firstSendFailure, edit.postReplayRejection, edit.acknowledge]);
  const busy = refreshingVersion || !versionValid || create.isSaving || edit.isSaving || submit.isPending || submitCreated.isPending;

  const lineFieldClass = "md:[&_label]:sr-only";
  // The REVERSE refusal sits on "Gudang tujuan" (step 0) but depends on the lines (step 1). It sends step 1 back to step 0,
  // and it does not stop step 0 from going forward, so the user can still fix the lines.
  const goNext = async () => {
    const valid = await form.trigger(step === 0 ? ["entity_type", "source_warehouse_slug", "destination_warehouse_slug"] : ["items", "destination_warehouse_slug"]);
    const routeRefusal = form.getFieldState("destination_warehouse_slug").error?.message === TRANSFER_ROUTE_REVERSE_MESSAGE;
    if (step === 0) {
      if (valid || (routeRefusal && !form.getFieldState("entity_type").error && !form.getFieldState("source_warehouse_slug").error)) setStep(1);
    } else if (valid) setStep(step + 1);
    else if (routeRefusal) setStep(0);
  };
  return <TransferFormPage
    backLink={transfer
      ? <Link to="/warehouse/transfer/$slug" params={{ slug: transfer.slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>
      : <Link to="/warehouse/transfer"><ObjectPageBackLink>Kembali ke Daftar Transfer</ObjectPageBackLink></Link>}
    title={transfer ? "Ubah Transfer Stok" : "Transfer Stok Baru"}
    description={transfer ? transfer.document_number : "Isi informasi transfer, lalu pilih barang yang dipindahkan."}
  >
    <Form methods={form} noValidate onSubmit={form.handleSubmit((data) => save(data, "draft"))}>
      <div className="flex flex-col gap-5">
      {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={resendError ?? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."} actionLabel="Periksa Data" disabled={activeOutcome.isSaving} onAction={() => void activeOutcome.checkData()} />}
      <fieldset disabled={uncertain} className="contents"><Stepper aria-label="Langkah transfer" steps={[{ id: "information", label: "Informasi Transfer" }, { id: "items", label: "Barang" }, { id: "review", label: "Ringkasan" }]} current={step} onStepSelect={setStep} />
      {step === 0 && <TransferFormSection title="Informasi Transfer">
        <div className="grid gap-4 md:grid-cols-3">
          <SelectForm control={form.control} name="entity_type" disabled={uncertain} label="Jenis barang" placeholder="Pilih jenis barang" error={form.formState.errors.entity_type} options={[{ value: "RM", label: transferEntityLabels.RM }, { value: "FG", label: transferEntityLabels.FG }]} onValueChange={(value) => requestChange("entity_type", value, entity)} />
          <div className="space-y-1.5">
            <SelectForm control={form.control} name="source_warehouse_slug" label="Gudang asal" placeholder="Pilih gudang asal" disabled={uncertain || !entity || sourceWarehouses.isError} error={form.formState.errors.source_warehouse_slug} options={sourceOptions.map((w) => ({ value: w.slug, label: w.name }))} onValueChange={(value) => requestChange("source_warehouse_slug", value, source)} />
            {sourceWarehouses.isError && <Alert variant="destructive"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" size="sm" onClick={() => void sourceWarehouses.refetch()}>Coba Lagi</Button></Alert>}
          </div>
          <div className="space-y-1.5">
            <SelectForm control={form.control} name="destination" label="Tujuan" placeholder={destinationLoading ? "Memuat..." : "Pilih tujuan"} disabled={uncertain || !entity || !source || destinationLoading || destinationWarehouses.isError} isLoading={destinationLoading} error={form.formState.errors.destination_warehouse_slug} description={reverseOnly ? TRANSFER_REVERSE_ONLY_HINT : undefined} options={destinationSelectOptions} onValueChange={chooseDestination} />
            {source && !destinationWarehouses.isPending && !destinationWarehouses.isError && destinationOptions.length === 0 && !savedDestinationOption && <div className="space-y-1 text-xs text-muted-foreground"><p>Belum ada gudang yang dipasok dari gudang ini. Atur gudang yang dipasok di Detail Gudang.</p><Button asChild type="button" variant="link" size="sm" className="h-auto p-0"><Link to="/warehouse/$slug" params={{ slug: source }}>Buka Detail Gudang</Link></Button></div>}
            {source && destinationWarehouses.isError && <div role="alert" className="text-xs text-destructive"><p>Gudang tujuan gagal dimuat. Coba lagi.</p><Button type="button" variant="link" size="sm" className="h-auto p-0 text-destructive" onClick={() => void destinationWarehouses.refetch()}>Coba Lagi</Button></div>}
          </div>
        </div>
        {(!entity || !source) && <p className="text-sm text-muted-foreground">Pilih jenis barang dan gudang asal dulu</p>}
        <TextareaForm control={form.control} name="notes" disabled={uncertain} label="Catatan" error={form.formState.errors.notes} maxLength={2000} />
      </TransferFormSection>}
      {step === 1 && <TransferFormSection title="Barang" action={<Button type="button" variant="outline" size="sm" onClick={() => itemFields.append({ item_id: "", stock_condition: "GOOD", qty: 1 })}><Plus aria-hidden="true" /> Tambah Barang</Button>}>
        {itemOptions.isPending && <div aria-label="Memuat barang" className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}
        {itemOptions.isError && <Alert variant="destructive"><AlertDescription>Barang gagal dimuat. Coba lagi.</AlertDescription><Button type="button" variant="outline" size="sm" onClick={() => void itemOptions.refetch()}>Muat ulang</Button></Alert>}
        {!itemOptions.isPending && !itemOptions.isError && (itemOptions.data ?? []).length === 0 && !itemSearch && <p className="text-sm text-muted-foreground">Tidak ada stok Good tersedia di gudang ini</p>}
        {reverseOnly && <p className="text-xs text-muted-foreground">Gudang tujuan hanya menerima baris Reject atau Return.</p>}
        {(form.formState.errors.items?.message || form.formState.errors.items?.root?.message) && <p role="alert" className="text-destructive text-xs">{form.formState.errors.items?.message || form.formState.errors.items?.root?.message}</p>}
        {itemFields.fields.length === 0 ? <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Belum ada barang. Pilih Tambah Barang untuk mengisi baris pertama.</p> : (
          <div className="hidden gap-3 px-3 text-[10px] font-extrabold uppercase text-muted-foreground md:grid md:grid-cols-[2fr_1fr_1fr_5.5rem]" aria-hidden="true"><span>Barang</span><span>Kondisi</span><span>Jumlah</span><span /></div>
        )}
        <div className="flex flex-col gap-3">{itemFields.fields.map((field, index) => {
          const row = rows[index];
          if (!row) return null;
          const condition = row.stock_condition ?? "GOOD";
          const availableLabel = condition === "GOOD" ? "Tersedia" : "Sisa";
          const currentOptions = optionsOf(condition);
          const rowOption = currentOptions.find((item) => item.item_id === row.item_id)
            ?? selectedOptions.get(optionKey(condition, row.item_id))
            ?? savedOptions.get(row.item_id);
          const rowOptions = rowOption && !currentOptions.some((item) => item.item_id === row.item_id)
            ? [rowOption, ...currentOptions]
            : currentOptions;
          const availableQty = availableFor(row.item_id, condition, rowOption ? optionAvailable(rowOption) : 0);
          const conditionError = form.formState.errors.items?.[index]?.stock_condition;
          return <div key={field.id} className={`grid items-start gap-3 rounded-md border border-border p-3 md:grid-cols-[2fr_1fr_1fr_5.5rem] ${lineFieldClass}`}>
            <div className="min-w-0 space-y-1"><SelectForm control={form.control} name={`items.${index}.item_id`} disabled={uncertain} label="Barang" error={form.formState.errors.items?.[index]?.item_id} options={rowOptions.map((item) => ({ value: item.item_id, label: item.name, description: `${item.sku ? `SKU/Barcode: ${item.sku}` : "SKU/Barcode belum tersedia"} · ${availableLabel} ${formatQuantity(availableFor(item.item_id, condition, optionAvailable(item)))}` }))} canSearching placeholder="Pilih barang" onSearchChange={handleItemSearchChange} onValueChange={(slug) => {
              const picked = currentOptions.find((item) => item.item_id === slug);
              if (picked) setSelectedOptions((current) => new Map(current).set(optionKey(condition, slug), picked));
            }} />
            {rowOption && <p className="break-words text-xs text-muted-foreground">{rowOption.sku ? `SKU/Barcode: ${rowOption.sku}` : "SKU/Barcode belum tersedia"}</p>}</div>
            {entity === "FG" && !destinationIsOutlet
              ? <SelectForm control={form.control} name={`items.${index}.stock_condition`} disabled={uncertain} label="Kondisi" error={conditionError} options={TRANSFER_CONDITIONS.map((value) => ({ value, label: transferConditionLabels[value] }))} onValueChange={() => form.setValue(`items.${index}.item_id`, "", { shouldDirty: true })} />
              : <div className="space-y-1"><div className="text-sm text-success">{transferConditionLabels.GOOD}</div>{conditionError?.message && <p role="alert" className="text-xs text-destructive">{conditionError.message}</p>}</div>}
            <div className="space-y-1">
              <InputForm control={form.control} name={`items.${index}.qty`} disabled={uncertain} label="Jumlah" error={form.formState.errors.items?.[index]?.qty} type="number" min="0.01" step={entity === "FG" ? 1 : 0.01} className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              {rowOption && row.qty > availableQty && <p className="text-xs text-destructive">Jumlah melebihi stok tersedia.</p>}
              <p className="text-xs text-muted-foreground">{availableLabel}: <span className="tabular-nums">{formatQuantity(availableQty)}</span></p>
            </div>
            <Button type="button" variant="outline" size="sm" className="h-9 md:mt-0" aria-label={`Hapus barang baris ${index + 1}`} onClick={() => itemFields.remove(index)}><Trash2 aria-hidden="true" /> Hapus</Button>
            {form.formState.errors.items?.[index]?.message && <p role="alert" className="text-destructive text-xs md:col-span-4">{form.formState.errors.items[index]?.message}</p>}
          </div>;
        })}</div>
      </TransferFormSection>}
      {step === 2 && <TransferFormSection title="Ringkasan">
        <p>{(entity ? transferEntityLabels[entity] : "—")} · {sourceOptions.find((w) => w.slug === source)?.name ?? source} → {destinationSelectOptions.find((w) => w.value === form.getValues("destination"))?.label ?? form.getValues("destination_warehouse_slug")}</p>
        <p>Catatan: {form.getValues("notes") || "—"}</p>
        {rows.map((row, index) => <p key={itemFields.fields[index]?.id}>{summaryOption(row)?.name ?? row.item_id} · SKU/Barcode: {summaryOption(row)?.sku || "belum tersedia"} · <span className={(row.stock_condition ?? "GOOD") === "GOOD" ? "text-success" : "text-destructive"}>{transferConditionLabels[row.stock_condition ?? "GOOD"]}</span> · {formatQuantity(row.qty)}</p>)}
        <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setStep(0)}>Ubah Informasi</Button><Button type="button" variant="outline" onClick={() => setStep(1)}>Ubah Barang</Button></div>
      </TransferFormSection>}
      </fieldset>
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      {!versionValid && !refreshingVersion && <Button type="button" variant="outline" onClick={() => { const slug = transfer?.slug ?? createdTransfer?.transfer.slug; if (slug) reloadVersion(slug, true); }}>Muat Ulang</Button>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate({ to: "/warehouse/transfer" })}>Batal</Button>{step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>Kembali</Button>}<Can perm={PERMISSIONS.warehouse.transferWrite}>{uncertain ? <Button type="button" disabled={!activeOutcome.canResend || busy} onClick={() => void resend()}>Kirim Ulang</Button> : <>{transferFormSchemaForRoute(destinationRoute.current).safeParse(form.getValues()).success && <Button type="submit" variant="outline" disabled={busy}>{(refreshingVersion || create.isSaving || edit.isSaving || submit.isPending || submitCreated.isPending) ? "Menyimpan..." : "Simpan Draf"}</Button>}{step < 2 ? <Button type="button" onClick={() => void goNext()}>Lanjut</Button> : <Button type="button" disabled={busy} onClick={form.handleSubmit((data) => save(data, "submit"), (errors) => setStep(errors.entity_type || errors.source_warehouse_slug || errors.destination_warehouse_slug || errors.notes ? 0 : 1))}>Simpan dan Ajukan</Button>}</>}</Can></div>
      <ConfirmDialog open={Boolean(pendingChange)} onOpenChange={(open) => { if (!open) setPendingChange(undefined); }} title="Ubah pilihan dan hapus barang?" description="Perubahan ini akan menghapus semua barang yang sudah dipilih." confirmLabel="Ubah" onConfirm={() => { if (pendingChange) applyChange(pendingChange.field, pendingChange.value); }} />
      <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"} description={uncertain ? "Periksa status transfer sebelum mencoba lagi." : "Perubahan yang belum disimpan akan hilang."} confirmLabel={uncertain ? "Tutup" : "Buang"} onConfirm={() => blocker.proceed?.()} />
      </div>
    </Form>
  </TransferFormPage>;
}
