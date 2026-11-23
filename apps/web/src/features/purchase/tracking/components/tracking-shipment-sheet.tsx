import { useRef, useState, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Resolver } from "react-hook-form";
import { useSetAtom } from "jotai";
import { CircleAlert, RefreshCw } from "lucide-react";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingShipment, useTrackingDetail, useTrackingShipment } from "../use.tracking";
import { Can } from "@/components/auth/can";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { TRACKING_DENIED_MESSAGE, isTerminalTrackingError } from "../tracking-errors";
import { applyTrackingApiError } from "../tracking-form-errors";
import {
    overShippedItemSlugs,
    shipmentFieldForApiPath,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
    type ShipmentFormValues,
} from "../tracking-form.schema";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentItems } from "./tracking-shipment-items";
import { TrackingShipmentSummary } from "./tracking-shipment-summary";
import { TRACKING_RELOAD_FAILED_MESSAGE, TrackingStaleNotice } from "./tracking-stale-notice";
import { TRACKING_TRANSPORT_OPTIONS } from "../tracking.labels";

const DATE_FIELDS = [
    ["shipped_on", "Tanggal Kirim"],
    ["eta_date", "ETA"],
] as const;

type Loaded = { detail: ResponsePurchaseTrackingDetailDTO; shipment: ResponsePurchaseTrackingShipmentDTO | null };

type BodyProps = {
    poSlug: string;
    /** Live records. Capabilities and "Sisa Kirim" follow them; the form base does not. */
    detail: ResponsePurchaseTrackingDetailDTO;
    shipment: ResponsePurchaseTrackingShipmentDTO | null;
    /** Refetches the detail and the shipment and returns the fresh records. Rejects when a refetch fails. */
    onReload: () => Promise<Loaded>;
    /** A temporary failure of the latest background read: the cached records and the draft stay, with a retry notice. */
    refreshFailed: boolean;
    /** Retries the failed read. The form and its draft are not reset. */
    onRetryRefresh: () => void;
    /** A retry is running: the action stays disabled. */
    retrying: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

function TrackingShipmentFormBody({ poSlug, detail, shipment, onReload, refreshFailed, onRetryRefresh, retrying, open, onOpenChange }: BodyProps) {
    const { create, update } = useFormTrackingShipment();
    const submitting = useRef(false);
    // Set when the user chose to leave: after a successful save, or through the discard confirmation.
    const allowClose = useRef(false);
    const notify = useSetAtom(setNotificationAtom);
    // The base of this edit: the shipment revision a save is sent against and the items the rows were built from.
    // It changes only after a successful explicit reload, never because a background refetch brought newer data.
    const [base, setBase] = useState<Loaded>({ detail, shipment });
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);

    const writable = useTrackingWriteAccess(detail.capabilities);
    const mode = detail.capabilities.mode;
    const isNew = base.shipment === null;
    // A new shipment is added to an active PO only. A completed PO allows corrections of an existing shipment.
    const readOnly = !writable || (isNew && mode !== "EDIT");
    // After "Tandai Tiba" the items and quantities lock; corrections go through QC (receipt flow D1, AC14).
    const itemsLocked = (shipment ?? base.shipment)?.qc_incoming != null;
    const correction = mode === "CORRECTION";
    const saving = create.isPending || update.isPending;
    // The live shipment moved to a newer revision than the one this draft was built on (another user saved). That is a
    // conflict: the draft stays, Simpan is blocked, and only an explicit reload recalculates against the new data.
    const liveConflict = base.shipment !== null && shipment !== null && shipment.revision !== base.shipment.revision;
    const isStale = stale || liveConflict;
    const locked = saving || readOnly || reloading;

    const resolver: Resolver<ShipmentFormValues> = async (values, context, options) => {
        // The over-shipment hint mixes live PO totals with the allocation of the base revision. During a conflict the
        // two disagree, so the hint stays off until the reload.
        const requireReason = correction || (!isStale && overShippedItemSlugs(values, detail.items, base.shipment).length > 0);
        const result = await zodResolver(shipmentFormSchema({ requireReason }))(values, context, options);
        const transportError = result.errors.transport_method;
        if (transportError) {
            if (values.transport_choice === "OTHER") result.errors.other_transport_method = transportError;
            else result.errors.transport_choice = transportError;
            delete result.errors.transport_method;
        }
        return result;
    };
    const form = useForm<ShipmentFormValues>({ resolver, defaultValues: shipmentFormDefaults(base.shipment, base.detail.items) });

    // Read during render: the form only tracks a flag that is read here.
    const isDirty = form.formState.isDirty;
    const watched = form.watch();
    const overShipped = isStale ? [] : overShippedItemSlugs(watched, detail.items, base.shipment);
    const reasonRequired = correction || overShipped.length > 0;

    const requestOpenChange = (nextOpen: boolean) => {
        if (nextOpen) { onOpenChange(true); return; }
        if (saving) return;
        if (isDirty && !readOnly && !allowClose.current) { setConfirmDiscard(true); return; }
        onOpenChange(false);
    };
    // An error on the whole item list is stored under `root` when the rows register their own fields.
    const itemsErrors = form.formState.errors.items;
    const itemsError = itemsErrors?.message ?? itemsErrors?.root?.message;

    // The detail replaces this page in the history, so the back button never reopens a finished form.
    const done = (message: string) => {
        notify({ title: "Pelacakan PO", message });
        allowClose.current = true;
        onOpenChange(false);
    };
    const fail = (error: ApiClientError, submittedSlugs: readonly string[]) => {
        if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            setStale(true);
            return;
        }
        applyTrackingApiError(error, form.setError, (path) => shipmentFieldForApiPath(path, submittedSlugs, form.getValues("items"), form.getValues("transport_choice")));
    };

    const send = (values: ShipmentFormValues) => {
        if (locked || isStale) {
            submitting.current = false;
            return;
        }
        // The guard is released when the request settles, not when validation ends.
        const settle = { onSettled: () => { submitting.current = false; } };
        if (base.shipment === null) {
            const body = shipmentFormToCreateRequest(values);
            create.mutate({ poSlug, body }, { ...settle, onSuccess: () => done("Pengiriman ditambahkan."), onError: (error) => fail(error, body.items.map((entry) => entry.po_item_slug)) });
            return;
        }
        const body = shipmentFormToUpdateRequest(values, base.shipment);
        if (body === null) {
            form.setError("root", { message: "Minimal satu data pengiriman harus diubah" });
            submitting.current = false;
            return;
        }
        const slug = base.shipment.slug;
        update.mutate({ poSlug, shipmentSlug: slug, body }, { ...settle, onSuccess: () => done("Pengiriman disimpan."), onError: (error) => fail(error, (body.items ?? []).map((entry) => entry.po_item_slug)) });
    };

    // The guard is a ref, set before the asynchronous validation: two quick submits in one render cannot both pass, and
    // a create cannot be sent twice with two different payloads (two keys, two shipments).
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current || locked || isStale) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
    };

    // Explicit reload: the fresh records replace the base and the form only when every refetch succeeds. A failure keeps
    // the draft, the base revision and the retry action.
    const reload = async () => {
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload();
            setBase(fresh);
            form.reset(shipmentFormDefaults(fresh.shipment, fresh.detail.items));
            setStale(false);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={requestOpenChange}>
            <SheetContent className="w-full gap-0 overflow-hidden p-0 sm:max-w-2xl">
                <SheetHeader className="border-b border-border p-4 pr-12">
                    <SheetTitle className="text-base font-bold text-foreground">{readOnly ? "Lihat Pengiriman" : isNew ? "Tambah Pengiriman" : "Ubah Pengiriman"} · {detail.po_number ?? detail.slug}</SheetTitle>
                    <SheetDescription>{readOnly ? (isNew ? "Pengiriman baru tidak dapat ditambahkan pada PO ini." : "Hanya baca") : isNew ? "Catat pengiriman baru dari supplier." : correction ? "PO sudah selesai. Perubahan membutuhkan alasan koreksi." : "Ubah data pengiriman."}</SheetDescription>
                </SheetHeader>

            {readOnly ? (
                <>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    {refreshFailed && <TrackingRefreshNotice onRetry={onRetryRefresh} disabled={retrying} />}
                    {isNew ? <p className="text-sm text-muted-foreground">Pengiriman baru tidak dapat ditambahkan pada PO ini.</p> : <TrackingShipmentSummary shipment={shipment} items={detail.items} />}
                </div>
                <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => requestOpenChange(false)}>Tutup</Button></SheetFooter>
                </>
            ) : (
                <Form methods={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
                    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
                    {refreshFailed && <TrackingRefreshNotice onRetry={onRetryRefresh} disabled={retrying} />}
                    {/* A reader cannot save, so the conflict notice only applies to a writable form. */}
                    {isStale && <TrackingStaleNotice reloading={reloading} reloadError={reloadError} onReload={() => void reload()} />}
                    <fieldset disabled={locked} className="m-0 min-w-0 space-y-5 border-0 p-0">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <SelectForm control={form.control} name="transport_choice" label="Metode" required disabled={locked} options={TRACKING_TRANSPORT_OPTIONS.map((option) => ({ ...option }))} error={form.formState.errors.transport_choice} />
                            {watched.transport_choice === "OTHER" && <InputForm control={form.control} name="other_transport_method" label="Metode lainnya" required disabled={locked} maxLength={30} error={form.formState.errors.other_transport_method} />}
                            <InputForm control={form.control} name="reference" label="Referensi" maxLength={100} error={form.formState.errors.reference} />
                            {DATE_FIELDS.map(([name, label]) => (
                                <DatePickerForm
                                    key={name}
                                    control={form.control}
                                    name={name}
                                    label={label}
                                    clearable
                                    error={form.formState.errors[name]}
                                    description={name === "shipped_on" ? "Isi saat supplier mengonfirmasi barang dikirim. Kosong = belum dikirim." : "Perkiraan tiba dari supplier atau ekspedisi. Lewat ETA tanpa tiba = terlambat."}
                                    // The picker empties a field to undefined; the form holds an empty string.
                                    onClear={() => form.setValue(name, "", { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
                                />
                            ))}
                        </div>

                        <section aria-label="Item pengiriman" className="flex flex-col gap-2">
                            <h2 className="text-sm font-bold text-foreground">Item PO</h2>
                            <TrackingShipmentItems
                                control={form.control}
                                items={base.detail.items}
                                liveItems={detail.items}
                                rowSlugs={watched.items.map((entry) => entry.po_item_slug)}
                                overShipped={overShipped}
                                disabled={locked || itemsLocked}
                            />
                            {itemsLocked && <p role="note" className="text-xs text-muted-foreground">Pengiriman sudah tiba. Item dan kuantitas terkunci; koreksi lewat QC.</p>}
                            {itemsError && <p role="alert" className="text-sm text-destructive">{itemsError}</p>}
                        </section>

                        <TextareaForm
                            control={form.control}
                            name="reason"
                            label="Alasan"
                            required={reasonRequired}
                            maxLength={500}
                            placeholder={reasonRequired ? "Wajib diisi untuk perubahan ini" : "Opsional"}
                            error={form.formState.errors.reason}
                            className="bg-background"
                        />
                    </fieldset>

                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}

                    </div>
                    <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end">
                        <Button type="button" variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>Batal</Button>
                        <Can perm={TRACKING_WRITE}><Button type="submit" variant="success" disabled={saving || reloading || isStale}>{saving ? "Menyimpan..." : "Simpan"}</Button></Can>
                    </SheetFooter>
                </Form>
            )}

            <ConfirmDialog
                open={confirmDiscard}
                onOpenChange={setConfirmDiscard}
                title="Buang perubahan?"
                description="Isian yang belum disimpan akan hilang."
                confirmLabel="Buang perubahan"
                variant="destructive"
                onConfirm={() => { allowClose.current = true; setConfirmDiscard(false); onOpenChange(false); }}
            />
            </SheetContent>
        </Sheet>
    );
}

const Loading = () => <div role="status" aria-label="Memuat pengiriman" className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></div>;

type LoadErrorProps = { message: string; onRetry?: () => void; retrying?: boolean };

function LoadError({ message, onRetry, retrying }: LoadErrorProps) {
    return (
        <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col items-start gap-2">
                <p className="text-sm font-bold">{message}</p>
                {onRetry && <Button variant="outline" size="sm" disabled={retrying} onClick={onRetry}><RefreshCw className="size-4" />Coba lagi</Button>}
            </div>
        </div>
    );
}

export type TrackingShipmentSheetProps = { poSlug: string; shipmentSlug?: string; open: boolean; onOpenChange: (open: boolean) => void };

/** Shipment sheet: new when `shipmentSlug` is missing, otherwise edit, correction or read-only from PO capabilities. */
export function TrackingShipmentSheet(props: TrackingShipmentSheetProps) {
    const { poSlug, shipmentSlug, open, onOpenChange } = props;
    const detail = useTrackingDetail(poSlug);
    const shipment = useTrackingShipment(poSlug, shipmentSlug);

    // A 401, 403 or 404 ends access: the form, its draft and every write control leave the screen, whatever the cache
    // still holds. A temporary failure keeps the cached records and the open form; the error screen replaces the form
    // only when there is nothing to show.
    const detailTerminal = detail.isError && isTerminalTrackingError(detail.error);
    if (detailTerminal || (detail.data === undefined && detail.isError)) {
        return <LoadError message={detailTerminal ? TRACKING_DENIED_MESSAGE : "Detail PO gagal dimuat"} retrying={detail.isFetching} onRetry={detailTerminal ? undefined : () => { void detail.refetch({ cancelRefetch: false }); }} />;
    }
    const shipmentTerminal = shipmentSlug !== undefined && shipment.isError && isTerminalTrackingError(shipment.error);
    if (shipmentTerminal || (shipmentSlug !== undefined && shipment.data === undefined && shipment.isError)) {
        return <LoadError message={shipmentTerminal ? "Pengiriman tidak ditemukan atau akses dicabut" : "Pengiriman gagal dimuat"} retrying={shipment.isFetching} onRetry={shipmentTerminal ? undefined : () => { void shipment.refetch({ cancelRefetch: false }); }} />;
    }
    if (detail.data === undefined || (shipmentSlug !== undefined && shipment.data === undefined)) return <Loading />;

    const failedReads = [detail, ...(shipmentSlug === undefined ? [] : [shipment])].filter((read) => read.isError);

    const reload = async (): Promise<Loaded> => {
        const [freshDetail, freshShipment] = await Promise.all([
            detail.refetch({ throwOnError: true }),
            shipmentSlug === undefined ? Promise.resolve(null) : shipment.refetch({ throwOnError: true }),
        ]);
        if (freshDetail.data === undefined) throw new Error("Detail PO tidak tersedia");
        if (freshShipment !== null && freshShipment.data === undefined) throw new Error("Pengiriman tidak tersedia");
        return { detail: freshDetail.data, shipment: freshShipment === null ? null : (freshShipment.data ?? null) };
    };

    return (
        <TrackingShipmentFormBody
            key={`${poSlug}:${shipmentSlug ?? "new"}`}
            poSlug={poSlug}
            detail={detail.data}
            shipment={shipmentSlug === undefined ? null : (shipment.data ?? null)}
            onReload={reload}
            refreshFailed={detail.isError || (shipmentSlug !== undefined && shipment.isError)}
            // Each failed read is retried on its own. The action is disabled only when every failed read is already
            // being retried, so a pending shipment read never blocks the retry of the PO read, and the other way round.
            retrying={failedReads.length > 0 && failedReads.every((read) => read.isFetching)}
            onRetryRefresh={() => { for (const read of failedReads) if (!read.isFetching) void read.refetch({ cancelRefetch: false }); }}
            open={open}
            onOpenChange={onOpenChange}
        />
    );
}
