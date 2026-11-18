import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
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
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingShipment, useRefreshTracking, useTrackingDetail, useTrackingShipment } from "../use.tracking";
import {
    overShippedItemSlugs,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
    type ShipmentFormValues,
} from "../tracking-form.schema";
import { useTrackingBack } from "./tracking-detail";
import { TrackingShipmentItems } from "./tracking-shipment-items";
import { TrackingStaleNotice } from "./tracking-stale-notice";

const DATE_FIELDS = [
    ["shipped_on", "Tanggal Kirim"],
    ["eta_date", "ETA"],
    ["arrived_on", "Tanggal Tiba"],
] as const;

type BodyProps = { poSlug: string; detail: ResponsePurchaseTrackingDetailDTO; shipment: ResponsePurchaseTrackingShipmentDTO | null };

function TrackingShipmentFormBody({ poSlug, detail, shipment }: BodyProps) {
    const back = useTrackingBack();
    const navigate = useNavigate();
    const { create, update } = useFormTrackingShipment();
    const refresh = useRefreshTracking();
    const notify = useSetAtom(setNotificationAtom);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);

    const { mode, can_write: canWrite } = detail.capabilities;
    const isNew = shipment === null;
    // A new shipment is added to an active PO only. A completed PO allows corrections of an existing shipment.
    const readOnly = !canWrite || mode === "READ_ONLY" || (isNew && mode !== "EDIT");
    const correction = mode === "CORRECTION";
    const revision = shipment?.revision ?? 0;

    const resolver: Resolver<ShipmentFormValues> = (values, context, options) => {
        const requireReason = correction || overShippedItemSlugs(values, detail.items, shipment).length > 0;
        return zodResolver(shipmentFormSchema({ requireReason }))(values, context, options);
    };
    const form = useForm<ShipmentFormValues>({ resolver, defaultValues: shipmentFormDefaults(shipment, detail.items) });

    const savedRef = useRef(shipment);
    savedRef.current = shipment;
    useEffect(() => {
        form.reset(shipmentFormDefaults(savedRef.current, detail.items));
        setStale(false);
        // Only a new revision of the shipment starts the form again; a refetch of the same revision keeps the input.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [revision]);

    const watched = form.watch();
    const overShipped = overShippedItemSlugs(watched, detail.items, shipment);
    const reasonRequired = correction || overShipped.length > 0;
    // An error on the whole item list is stored under `root` when the rows register their own fields.
    const itemsErrors = form.formState.errors.items;
    const itemsError = itemsErrors?.message ?? itemsErrors?.root?.message;

    const done = (message: string) => {
        notify({ title: "Pelacakan PO", message });
        void navigate({ to: "/purchase/tracking/$poSlug", params: { poSlug } });
    };
    const fail = (error: ApiClientError) => {
        if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            setStale(true);
            return;
        }
        const handled = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root", { message }) });
        if (!handled) form.setError("root", { message: error.message });
    };

    const submit = form.handleSubmit((values) => {
        if (shipment === null) {
            create.mutate({ poSlug, body: shipmentFormToCreateRequest(values) }, { onSuccess: () => done("Pengiriman ditambahkan."), onError: fail });
            return;
        }
        const body = shipmentFormToUpdateRequest(values, shipment);
        if (body === null) {
            form.setError("root", { message: "Minimal satu data pengiriman harus diubah" });
            return;
        }
        update.mutate({ poSlug, shipmentSlug: shipment.slug, body }, { onSuccess: () => done("Pengiriman disimpan."), onError: fail });
    });

    const reload = async () => {
        setReloading(true);
        try {
            await refresh();
        } finally {
            setReloading(false);
        }
    };
    const saving = create.isPending || update.isPending;

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Pengiriman · {detail.po_number ?? detail.slug}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    {readOnly ? "Hanya baca" : isNew ? "Catat pengiriman baru dari supplier." : correction ? "PO sudah selesai. Perubahan membutuhkan alasan koreksi." : "Ubah data pengiriman."}
                </p>
            </div>

            {stale && <TrackingStaleNotice reloading={reloading} onReload={() => void reload()} />}

            <Form methods={form} onSubmit={submit} className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <FormField control={form.control} name="transport_method" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Metode <span className="text-destructive">*</span></FormLabel>
                            <FormControl><Input {...field} maxLength={30} disabled={readOnly} placeholder="SEA, AIR, REGULER" /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="reference" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Referensi</FormLabel>
                            <FormControl><Input {...field} maxLength={100} disabled={readOnly} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    {DATE_FIELDS.map(([name, label]) => (
                        <FormField key={name} control={form.control} name={name} render={({ field }) => (
                            <FormItem>
                                <FormLabel>{label}</FormLabel>
                                <FormControl><Input type="date" {...field} disabled={readOnly} /></FormControl>
                                <FormMessage />
                            </FormItem>
                        )} />
                    ))}
                </div>

                <section aria-label="Item pengiriman" className="flex flex-col gap-2">
                    <h2 className="text-sm font-bold text-foreground">Item PO</h2>
                    <TrackingShipmentItems control={form.control} items={detail.items} overShipped={overShipped} disabled={readOnly} />
                    {itemsError && <p role="alert" className="text-sm text-destructive">{itemsError}</p>}
                </section>

                <FormField control={form.control} name="reason" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Alasan{reasonRequired && <span className="text-destructive"> *</span>}</FormLabel>
                        <FormControl>
                            <Textarea {...field} maxLength={500} disabled={readOnly} placeholder={reasonRequired ? "Wajib diisi untuk perubahan ini" : "Opsional"} />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                )} />

                {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}

                <div className="flex items-center justify-end gap-2">
                    <Button type="button" variant="outline" onClick={back}>Batal</Button>
                    {!readOnly && <Button type="submit" disabled={saving || reloading || stale}>{saving ? "Menyimpan..." : "Simpan"}</Button>}
                </div>
            </Form>
        </div>
    );
}

const Loading = () => <div role="status" aria-label="Memuat pengiriman" className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></div>;

function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col items-start gap-2">
                <p className="text-sm font-bold">{message}</p>
                {onRetry && <Button variant="outline" size="sm" onClick={onRetry}><RefreshCw className="size-4" />Coba lagi</Button>}
            </div>
        </div>
    );
}

/** Shipment page: new when `shipmentSlug` is missing, otherwise edit, correction or read-only from the PO capabilities. */
export function TrackingShipmentForm({ poSlug, shipmentSlug }: { poSlug: string; shipmentSlug?: string }) {
    const detail = useTrackingDetail(poSlug);
    const shipment = useTrackingShipment(poSlug, shipmentSlug);
    const missing = (error: unknown) => error instanceof ApiClientError && (error.status === 404 || error.status === 403);

    if (detail.isError) return <LoadError message={missing(detail.error) ? "PO tidak ditemukan atau Anda tidak memiliki akses" : "Detail PO gagal dimuat"} onRetry={missing(detail.error) ? undefined : () => { void detail.refetch(); }} />;
    if (shipmentSlug !== undefined && shipment.isError) return <LoadError message={missing(shipment.error) ? "Pengiriman tidak ditemukan" : "Pengiriman gagal dimuat"} onRetry={missing(shipment.error) ? undefined : () => { void shipment.refetch(); }} />;
    if (detail.isPending || (shipmentSlug !== undefined && shipment.isPending)) return <Loading />;
    return <TrackingShipmentFormBody poSlug={poSlug} detail={detail.data} shipment={shipmentSlug === undefined ? null : (shipment.data ?? null)} />;
}
