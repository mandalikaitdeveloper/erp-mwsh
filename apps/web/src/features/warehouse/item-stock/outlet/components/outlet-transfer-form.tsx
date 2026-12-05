import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ResponseStockTransferDTO, ResponseStockTransferOutletItemOptionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { ObjectPageBackLink } from "@/components/layout/object-page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { TransferFormPage, TransferFormSection } from "@/features/warehouse/transfer/components/transfer-form-layout";
import { useFormTransferCreate, useFormTransferEdit, useTransferOutletItemOptions, useTransferOutletWarehouses } from "@/features/warehouse/transfer/use.transfer";
import {
    OUTLET_CONDITION_NOT_TRANSFERABLE,
    OUTLET_RETURN_DRAFT_SAVED,
    OUTLET_WAREHOUSE_NOT_SUPPLYING,
    outletReturnAboveSisaMessage,
} from "../outlet-messages";
import { OUTLET_TRANSFER_TAB_SEARCH } from "../outlet-state";
import { outletReturnFormSchema, toOutletReturnRequest, type OutletReturnFormValues } from "../outlet-transfer-form.schema";
import { transferSides } from "../outlet-transfer-view";
import { useOutletItemStockOptions } from "../use.outlet";
import { OutletTransferLines } from "./outlet-transfer-lines";

type Option = ResponseStockTransferOutletItemOptionDTO;

function serverDetails(error: ApiClientError): unknown[] {
    const body = error.body;
    return typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details) ? body.details : [];
}

/** The lines the server refused for Sisa: each detail names the line path and the Sisa it found. */
function sisaIssues(error: ApiClientError): Array<{ index: number; available: number }> {
    return serverDetails(error).flatMap((detail) => {
        if (typeof detail !== "object" || detail === null || !("path" in detail) || !Array.isArray(detail.path)) return [];
        const [root, index, leaf] = detail.path;
        if (root !== "items" || typeof index !== "number" || leaf !== "qty" || !("available_qty" in detail) || typeof detail.available_qty !== "number") return [];
        return [{ index, available: detail.available_qty }];
    });
}

/**
 * The Retur form (ui.md S7f: "Retur baru" and "ubah"): an object page with line items (DS-F04). The source is a live outlet, the
 * destination a Gudang that supplies it, and every line is an FG item in Return with "Sisa: n" under the quantity (BR78).
 * "Simpan" saves a draft and reserves RETURN at the outlet; there is no prepare step and no approval (design Q4).
 */
export function OutletTransferForm({ transfer }: { transfer?: ResponseStockTransferDTO }) {
    usePageTitle(transfer ? `Ubah Retur: ${transfer.document_number}` : "Retur Baru");
    const navigate = useNavigate();
    const setNotification = useSetAtom(notificationAtom);
    const create = useFormTransferCreate();
    const edit = useFormTransferEdit(transfer?.slug ?? "");
    const active = transfer ? edit : create;
    const uncertain = active.status === "uncertain" || active.resending;
    const pendingSave = useRef<{ data: OutletReturnFormValues } | null>(null);
    const [saved, setSaved] = useState(false);
    const [resendError, setResendError] = useState<string>();
    const [itemSearch, setItemSearch] = useState("");
    const [picked, setPicked] = useState(new Map<string, Option>());
    const [pendingOutlet, setPendingOutlet] = useState<string>();

    const savedSides = transfer ? transferSides(transfer) : null;
    const sisaOptions = useRef<(itemId: string) => number | undefined>(() => undefined);
    const form = useForm<OutletReturnFormValues>({
        resolver: (values, context, options) => zodResolver(outletReturnFormSchema(sisaOptions.current))(values, context, options),
        defaultValues: {
            source_outlet_slug: savedSides?.outlet?.slug ?? "",
            destination_warehouse_slug: savedSides?.warehouse?.slug ?? "",
            notes: transfer?.notes ?? "",
            items: transfer?.items?.map((line) => ({ item_id: line.item.id ?? "", qty: line.requested_qty })) ?? [],
        },
    });
    const { isDirty } = form.formState;
    const blocker = useBlocker({ shouldBlockFn: () => (isDirty || uncertain) && !saved, enableBeforeUnload: () => (isDirty || uncertain) && !saved, withResolver: true });
    const itemFields = useFieldArray({ control: form.control, name: "items" });
    const outletSlug = form.watch("source_outlet_slug");
    const rows = form.watch("items") ?? [];

    const outlets = useOutletItemStockOptions({ take: 100 });
    const warehouses = useTransferOutletWarehouses(outletSlug ? { outlet_slug: outletSlug } : undefined);
    const itemOptions = useTransferOutletItemOptions(outletSlug ? { source_outlet_slug: outletSlug, take: 50, search: itemSearch || undefined } : undefined);
    const options = itemOptions.data ?? [];

    // Dipesan of a saved line goes back to Sisa of the same item at the same outlet (BR72).
    const savedReserved = new Map((transfer && savedSides?.outlet?.slug === outletSlug ? transfer.items ?? [] : []).map((line) => [line.item.id ?? "", line.reserved_qty ?? 0]));
    const optionOf = (itemId: string) => options.find((option) => option.item_id === itemId) ?? picked.get(itemId);
    const sisaOf = (itemId: string): number | undefined => {
        const option = optionOf(itemId);
        const given = savedReserved.get(itemId) ?? 0;
        if (option) return option.available_qty + given;
        return given > 0 ? given : undefined;
    };
    sisaOptions.current = sisaOf;

    const destinationLoading = Boolean(outletSlug) && warehouses.isPending;
    const supplying = warehouses.data ?? [];
    const savedWarehouse = savedSides?.outlet?.slug === outletSlug && savedSides.warehouse && !supplying.some((warehouse) => warehouse.slug === savedSides.warehouse?.slug)
        ? { value: savedSides.warehouse.slug, label: savedSides.warehouse.name }
        : undefined;
    const destinationOptions = [...(savedWarehouse ? [savedWarehouse] : []), ...supplying.map((warehouse) => ({ value: warehouse.slug, label: warehouse.name }))];

    const applyOutlet = (slug: string) => {
        form.setValue("source_outlet_slug", slug, { shouldDirty: true });
        form.setValue("destination_warehouse_slug", "", { shouldDirty: true });
        itemFields.replace([]);
        setPicked(new Map());
        setItemSearch("");
    };
    // A new outlet clears the lines: Sisa of one outlet does not apply to another. The user confirms when lines exist.
    const requestOutlet = (slug: string) => {
        if (slug === outletSlug) return;
        if (itemFields.fields.length > 0) setPendingOutlet(slug);
        else applyOutlet(slug);
    };

    const showSaveError = (error: unknown) => {
        if (error instanceof ApiOutcomeUnknownError) return;
        if (error instanceof ApiClientError) {
            const code = apiErrorCode(error);
            const issues = code === "STOCK_INSUFFICIENT" ? sisaIssues(error) : [];
            if (issues.length > 0) {
                for (const issue of issues) form.setError(`items.${issue.index}.qty`, { type: "server", message: outletReturnAboveSisaMessage(issue.available) });
                return;
            }
            if (code === "STOCK_CONDITION_INVALID") { form.setError("root.server", { message: OUTLET_CONDITION_NOT_TRANSFERABLE }); return; }
            if (code === "STOCK_TRANSFER_ROUTE_INVALID") { form.setError("destination_warehouse_slug", { type: "server", message: OUTLET_WAREHOUSE_NOT_SUPPLYING }); return; }
        }
        const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
        if (!mapped) form.setError("root.server", { message: error instanceof ApiClientError ? error.message : "Gagal menyimpan. Coba lagi." });
    };
    const finish = async (response: ResponseStockTransferDTO, data: OutletReturnFormValues) => {
        form.reset(data);
        setSaved(true);
        setNotification({ title: "Retur Outlet", message: OUTLET_RETURN_DRAFT_SAVED });
        await navigate({ to: "/outlet/item-stock/transfer/$slug", params: { slug: response.slug }, ignoreBlocker: true });
    };
    const save = async (data: OutletReturnFormValues) => {
        pendingSave.current = { data };
        try {
            const body = toOutletReturnRequest(data);
            const result = transfer ? await edit.submit({ ...body, expected_version: transfer.version }) : await create.submit(body);
            if (result.sent) await finish(result.response, data);
        } catch (error) { showSaveError(error); }
    };
    const resend = async () => {
        const pending = pendingSave.current;
        if (!pending) return;
        try {
            setResendError(undefined);
            const result = await active.resend();
            if (result.sent) await finish(result.response, pending.data);
        } catch (error) {
            if (error instanceof ApiClientError) setResendError(error.message);
        }
    };
    useEffect(() => { const failure = create.firstSendFailure ?? create.postReplayRejection; if (failure) create.acknowledge(failure.key); }, [create.firstSendFailure, create.postReplayRejection, create.acknowledge]);
    useEffect(() => { const failure = edit.firstSendFailure ?? edit.postReplayRejection; if (failure) edit.acknowledge(failure.key); }, [edit.firstSendFailure, edit.postReplayRejection, edit.acknowledge]);
    const busy = create.isSaving || edit.isSaving;
    const backLink = transfer
        ? <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: transfer.slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>
        : <Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>;

    return (
        <TransferFormPage
            backLink={backLink}
            title={transfer ? "Ubah Retur" : "Retur Baru"}
            description={transfer ? transfer.document_number : "Pilih outlet asal dan gudang tujuan, lalu pilih barang yang dikembalikan."}
        >
            <Form methods={form} noValidate onSubmit={form.handleSubmit(save)}>
                <div className="flex flex-col gap-5">
                    {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={resendError ?? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."} actionLabel="Periksa Data" disabled={active.isSaving} onAction={() => void active.checkData()} />}
                    <fieldset disabled={uncertain} className="contents">
                        <TransferFormSection title="Informasi Retur">
                            <div className="grid gap-4 md:grid-cols-2">
                                <SelectForm
                                    control={form.control}
                                    name="source_outlet_slug"
                                    label="Outlet"
                                    placeholder="Pilih outlet"
                                    disabled={uncertain || outlets.isLoading}
                                    isLoading={outlets.isLoading}
                                    error={form.formState.errors.source_outlet_slug}
                                    options={(outlets.data ?? []).map((outlet) => ({ value: outlet.slug, label: outlet.name }))}
                                    onValueChange={requestOutlet}
                                />
                                <div className="space-y-1.5">
                                    <SelectForm
                                        control={form.control}
                                        name="destination_warehouse_slug"
                                        label="Gudang tujuan"
                                        placeholder={destinationLoading ? "Memuat..." : "Pilih gudang tujuan"}
                                        disabled={uncertain || !outletSlug || destinationLoading || warehouses.isError}
                                        isLoading={destinationLoading}
                                        error={form.formState.errors.destination_warehouse_slug}
                                        options={destinationOptions}
                                    />
                                    {outletSlug && !warehouses.isPending && !warehouses.isError && destinationOptions.length === 0 && <p className="text-xs text-muted-foreground">Outlet ini belum memiliki gudang pemasok.</p>}
                                    {outletSlug && warehouses.isError && <div role="alert" className="text-xs text-destructive"><p>Gudang tujuan gagal dimuat. Coba lagi.</p><Button type="button" variant="link" size="sm" className="h-auto p-0 text-destructive" onClick={() => void warehouses.refetch()}>Coba Lagi</Button></div>}
                                </div>
                            </div>
                            <TextareaForm control={form.control} name="notes" disabled={uncertain} label="Catatan" error={form.formState.errors.notes} maxLength={2000} />
                        </TransferFormSection>
                        <OutletTransferLines
                            control={form.control}
                            errors={form.formState.errors}
                            fields={itemFields}
                            rows={rows}
                            disabled={uncertain}
                            outletChosen={Boolean(outletSlug)}
                            options={options}
                            optionsPending={Boolean(outletSlug) && itemOptions.isPending}
                            optionsError={Boolean(outletSlug) && itemOptions.isError}
                            hasSearch={itemSearch !== ""}
                            onRetryOptions={() => void itemOptions.refetch()}
                            onSearchChange={(search) => {
                                // Keep the options of the lines already picked: a new search replaces the list.
                                setPicked((current) => new Map([...current, ...rows.flatMap((row) => { const option = optionOf(row.item_id); return option ? [[row.item_id, option] as const] : []; })]));
                                setItemSearch(search);
                            }}
                            optionOf={optionOf}
                            onPick={(option) => setPicked((current) => new Map(current).set(option.item_id, option))}
                            sisaOf={sisaOf}
                        />
                    </fieldset>
                    {form.formState.errors.root?.server?.message && <Alert variant="destructive"><AlertDescription>{form.formState.errors.root.server.message}</AlertDescription></Alert>}
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button asChild type="button" variant="outline">
                            {transfer
                                ? <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: transfer.slug }}>Batal</Link>
                                : <Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}>Batal</Link>}
                        </Button>
                        <Can perm={PERMISSIONS.outlet.itemStockTransfer}>
                            {uncertain
                                ? <Button type="button" disabled={!active.canResend || busy} onClick={() => void resend()}>Kirim Ulang</Button>
                                : <Button type="submit" disabled={busy}>{busy ? "Menyimpan..." : "Simpan"}</Button>}
                        </Can>
                    </div>
                </div>
                <ConfirmDialog open={Boolean(pendingOutlet)} onOpenChange={(open) => { if (!open) setPendingOutlet(undefined); }} title="Ubah outlet dan hapus barang?" description="Perubahan ini akan menghapus semua barang yang sudah dipilih." confirmLabel="Ubah" onConfirm={() => { if (pendingOutlet !== undefined) applyOutlet(pendingOutlet); }} />
                <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"} description={uncertain ? "Periksa status draft sebelum mencoba lagi." : "Perubahan yang belum disimpan akan hilang."} confirmLabel={uncertain ? "Tutup" : "Buang"} onConfirm={() => blocker.proceed?.()} />
            </Form>
        </TransferFormPage>
    );
}
