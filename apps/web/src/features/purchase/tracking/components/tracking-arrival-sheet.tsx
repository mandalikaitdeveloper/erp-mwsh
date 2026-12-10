import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type FieldErrors } from "react-hook-form";
import { useSetAtom } from "jotai";
import { CircleAlert, PackageCheck, RefreshCw } from "lucide-react";
import type { ResponsePurchaseTrackingArrivalDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ArrivalFiles } from "@/features/qc/incoming/components/arrival-files";
import type { ArrivalDocument } from "@/features/qc/incoming/incoming-forms";
import { useDestinationWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { todayInJakarta } from "@/features/qc/qc-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { setNotificationAtom } from "@/shared/store";
import { applyTrackingApiError } from "../tracking-form-errors";
import {
    ARRIVAL_DOCUMENT_REQUIRED_MESSAGE,
    arrivalFieldForApiPath,
    arrivalFormDefaults,
    arrivalFormFromAttempt,
    arrivalFormSchema,
    arrivalFormToRequest,
    arrivalItemDestinations,
    splitArrivalDocuments,
    type ArrivalFormValues,
} from "../tracking-arrival-form.schema";
import { useFormTrackingArrival, useRefreshTracking, type TrackingShipmentAttemptSlot, type TrackingShipmentCommand, type TrackingShipmentTarget } from "../use.tracking";
import { trackingShipmentFailureMessage, trackingShipmentOutcomeDescription, TrackingShipmentUncertainFooter, TrackingShipmentUncertainNotice } from "./tracking-shipment-outcome";
import { TrackingShipmentCloseDialog } from "./tracking-shipment-close-dialog";

const WAREHOUSE_OPTIONS_ERROR = "Pilihan gudang tujuan gagal dimuat.";
const QC_ARRIVAL_DOCUMENT_REQUIRED_CODE = "QC_ARRIVAL_DOCUMENT_REQUIRED";
const IGNORE_REFRESH_RESULT = () => {};

/** The area shows one message: the rule of the list, or the message of a document that the server refused. */
function documentsMessage(documents: FieldErrors<ArrivalFormValues>["documents"]): string | undefined {
    if (documents?.message) return documents.message;
    for (const entry of Object.values(documents ?? {})) {
        if (entry && typeof entry === "object" && "message" in entry && typeof entry.message === "string") return entry.message;
    }
    return undefined;
}

export type TrackingArrivalSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    /** The shipment as the row showed it when the dialog opened. Its revision is the base of the save. */
    shipment: ResponsePurchaseTrackingShipmentDTO;
    /** The attempt slot of the PO. A sheet that stands alone keeps a slot of its own. */
    slot?: TrackingShipmentAttemptSlot;
    /** Reports the refresh after a confirmed save: a failed refresh keeps the saved-but-stale notice on the page. */
    onRefreshResult?: (fresh: boolean) => void;
};

/** Tandai Tiba: one arrival per shipment. It creates the QC incoming of the shipment. */
export function TrackingArrivalSheet({ open, onOpenChange, poSlug, shipment, slot: slotProp, onRefreshResult = IGNORE_REFRESH_RESULT }: TrackingArrivalSheetProps) {
    const ownSlot = useCommandAttemptSlot<TrackingShipmentCommand, string, TrackingShipmentTarget>();
    const slot = slotProp ?? ownSlot;
    const arrive = useFormTrackingArrival({ poSlug, shipmentSlug: shipment.slug, slot, onRefreshResult });
    const refresh = useRefreshTracking();
    const notify = useSetAtom(setNotificationAtom);
    const warehouses = useDestinationWarehouseOptions({ enabled: open });
    const [conflict, setConflict] = useState<string | null>(null);
    const [reloading, setReloading] = useState(false);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [checkingData, setCheckingData] = useState(false);
    const [shownRejectionKey, setShownRejectionKey] = useState<string | null>(null);
    // Set when a send is queued for a close: the close question runs once per request.
    const closing = useRef(false);
    const label = shipment.reference ?? shipment.transport_method;
    const saving = arrive.isSaving;
    // The attempt is uncertain (its answer was lost) or a resend runs: the form stays as the attempt sent it.
    const uncertain = arrive.status === "uncertain" || Boolean(arrive.resending);
    const locked = saving || uncertain || reloading;

    // The pending attempt of this shipment, read once: a sheet mounted on it shows the values it was sent with.
    const [restoredAttempt] = useState(() => arrive.attempt);
    const restoredKey = restoredAttempt?.key ?? null;
    const [restoredValues] = useState(() => {
        const command = restoredAttempt?.payload;
        if (command?.kind !== "arrival") return undefined;
        const { body, sj_files, packing_list_files } = command.variables;
        return arrivalFormFromAttempt(body, sj_files, packing_list_files);
    });

    const form = useForm<ArrivalFormValues>({
        resolver: zodResolver(arrivalFormSchema),
        defaultValues: arrivalFormDefaults(shipment, todayInJakarta()),
        values: restoredValues,
        resetOptions: { keepDefaultValues: true },
    });
    // BR13: a Kertas Tester row offers the shipment's RM destination (the default) and the FG warehouses.
    const shipmentDestination = form.watch("destination_warehouse_slug");
    const rowDestinationOptions = [...warehouses.options.filter((option) => option.value === shipmentDestination), ...warehouses.finishGoodsOptions];

    // A restored sheet closes when its own command is confirmed by a send elsewhere. Its form would otherwise offer the
    // same shipment again with a new key.
    const committedKey = slot.committedKey;
    useEffect(() => {
        if (restoredKey !== null && committedKey === restoredKey && !closing.current) onOpenChange(false);
    }, [restoredKey, committedKey, onOpenChange]);

    const done = (response: ResponsePurchaseTrackingArrivalDTO) => {
        notify({ title: "PO Tracking", message: `${label} ditandai tiba. Dokumen QC ${response.qc_incoming.code} dibuat.` });
        onOpenChange(false);
    };

    // A confirmed rejection: the form unlocks with the values of the attempt. A file error goes to its document, a
    // conflict to the notice above the form, any other field error to its field.
    const fail = (error: ApiClientError) => {
        if (apiErrorCode(error) === QC_ARRIVAL_DOCUMENT_REQUIRED_CODE) form.setError("documents", { type: "server", message: ARRIVAL_DOCUMENT_REQUIRED_MESSAGE });
        else if (error.status === 409) setConflict(error.message);
        else applyTrackingApiError(error, form.setError, (path) => arrivalFieldForApiPath(path, form.getValues("documents"), arrivalItemDestinations(form.getValues()).map((row) => row.po_item_slug)));
    };

    // A confirmed rejection (a first send rejected for sure, or a resend answered with a listed code) is held by the slot
    // until this sheet has shown it. The slot is freed in the effect after the render that holds the message.
    const rejection = arrive.postReplayRejection ?? arrive.firstSendFailure;
    const rejectionKey = rejection?.key;
    useEffect(() => {
        if (rejection === null) return;
        fail(rejection.error);
        setShownRejectionKey(rejection.key);
    }, [rejectionKey]);
    useEffect(() => {
        if (shownRejectionKey === null) return;
        arrive.acknowledge(shownRejectionKey);
        setShownRejectionKey(null);
    }, [shownRejectionKey]);

    const submit = form.handleSubmit(async (values) => {
        setConflict(null);
        const { sj_files, packing_list_files } = splitArrivalDocuments(values.documents);
        try {
            const sent = await arrive.submit({
                poSlug,
                shipmentSlug: shipment.slug,
                body: arrivalFormToRequest(values, shipment.revision),
                sj_files,
                packing_list_files,
            });
            if (sent.sent) done(sent.response);
        } catch {
            // The slot holds the answer: a confirmed rejection is shown above, a lost answer stays uncertain.
        }
    });

    const resend = async () => {
        if (!uncertain || !arrive.canResend) return;
        try {
            const sent = await arrive.resend();
            if (sent.sent) done(sent.response);
        } catch {
            // The slot holds the answer of the resend, as for the first send.
        }
    };

    const checkData = async () => {
        setCheckingData(true);
        try { await arrive.checkData(); } finally { setCheckingData(false); }
    };

    const setDocuments = (documents: ArrivalDocument[]) => {
        form.setValue("documents", documents);
        form.clearErrors("documents");
    };
    const { errors } = form.formState;
    const outcomeDescription = trackingShipmentOutcomeDescription(arrive.reloadError, arrive.error);
    // A failure without a server answer (the session changed, or an unexpected error) that no field or notice shows.
    const failureMessage = arrive.status === "failure" ? trackingShipmentFailureMessage(arrive.error) : null;

    // Reload the shipment data, then close: the row shows the new state and the next open reads the new revision.
    const reload = async () => {
        setReloading(true);
        try {
            await refresh();
            onOpenChange(false);
        } catch {
            setConflict("Data gagal dimuat ulang. Coba lagi.");
        } finally {
            setReloading(false);
        }
    };

    const requestOpenChange = (next: boolean) => {
        if (next) {
            onOpenChange(true);
            return;
        }
        // A save in flight cannot be dismissed: its result would close the form under the user.
        if (saving || reloading || closing.current) return;
        // An uncertain save asks first: closing drops the attempt, and the user must check the list before a new save.
        if (uncertain) {
            closing.current = true;
            setConfirmDiscard(true);
            return;
        }
        onOpenChange(false);
    };

    return (
        <Sheet open={open} onOpenChange={requestOpenChange}>
            <SheetContent className="w-full gap-0 overflow-hidden p-0 sm:max-w-lg">
                <SheetHeader className="flex flex-row items-center gap-3 border-b border-border p-4 pr-12">
                    <div className="rounded-md bg-primary/10 p-2.5"><PackageCheck className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <SheetTitle className="text-base font-bold text-foreground">Tandai Tiba — {label}</SheetTitle>
                        <SheetDescription className="text-[11px] text-muted-foreground">Menandai tiba membuat dokumen QC dari pengiriman ini.</SheetDescription>
                    </div>
                </SheetHeader>

                {conflict !== null && (
                    <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-3 text-destructive">
                        <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-sm font-bold">{conflict}</p>
                            <Button type="button" variant="outline" size="sm" disabled={reloading} onClick={() => void reload()}>Muat ulang</Button>
                        </div>
                    </div>
                )}

                <Form methods={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                    {uncertain && <TrackingShipmentUncertainNotice description={outcomeDescription} checking={checkingData} onCheckData={() => void checkData()} />}
                    <section aria-label="Item Pengiriman" className="flex flex-col gap-2">
                        <h2 className="text-sm font-bold">Item Pengiriman</h2>
                        <ul className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3 text-xs">
                            {shipment.items.map((item) => (
                                <li key={item.po_item_slug} className="flex flex-col gap-2">
                                    {item.rm_name} · {formatQuantity(item.quantity)}{item.unit ? ` ${item.unit}` : ""}
                                    {item.arrival_room_qty !== undefined && ` · Dapat tiba ${formatQuantity(item.arrival_room_qty)}${item.unit ? ` ${item.unit}` : ""}`}
                                    {item.paired_fg && (
                                        <SelectForm
                                            control={form.control}
                                            name={`item_destinations.${item.po_item_slug}`}
                                            label={`Tujuan ${item.rm_name}`}
                                            disabled={locked}
                                            options={rowDestinationOptions}
                                            placeholder="Sama dengan Gudang tujuan"
                                            error={form.formState.errors.item_destinations?.[item.po_item_slug]}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                    <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                        <DatePickerForm control={form.control} name="arrived_on" label="Tanggal Tiba" required error={form.formState.errors.arrived_on} />
                        <SelectForm
                            control={form.control}
                            name="destination_warehouse_slug"
                            label="Gudang tujuan"
                            required
                            disabled={locked}
                            options={warehouses.options}
                            placeholder="Pilih gudang tujuan"
                            isLoading={warehouses.isLoading}
                            error={warehouses.isError ? { message: WAREHOUSE_OPTIONS_ERROR } : form.formState.errors.destination_warehouse_slug}
                            description={warehouses.emptyMessage ?? undefined}
                        />
                        {warehouses.isError && (
                            <Button type="button" variant="outline" size="sm" className="-mt-2 self-start" onClick={warehouses.retry}>
                                <RefreshCw className="size-4" aria-hidden />Coba lagi
                            </Button>
                        )}
                        <InputForm control={form.control} name="sj_number" label="Nomor SJ" maxLength={100} error={form.formState.errors.sj_number} />
                        <DatePickerForm control={form.control} name="sj_date" label="Tanggal SJ" error={form.formState.errors.sj_date} />
                        <ArrivalFiles
                            documents={form.watch("documents")}
                            onChange={setDocuments}
                            error={documentsMessage(errors.documents)}
                            disabled={locked}
                        />
                        <TextareaForm control={form.control} name="notes" label="Catatan" maxLength={2000} error={form.formState.errors.notes} />
                    </fieldset>

                    {errors.root && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
                    {failureMessage && <p role="alert" className="text-sm text-destructive">{failureMessage}</p>}
                    </div>
                    {uncertain ? (
                        <TrackingShipmentUncertainFooter saving={saving} canResend={arrive.canResend} onCancel={() => requestOpenChange(false)} onResend={() => void resend()} />
                    ) : (
                        <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end">
                            <Button type="button" variant="outline" disabled={locked} onClick={() => requestOpenChange(false)}>Batal</Button>
                            <Button type="submit" variant="success" disabled={locked}>{saving ? "Menyimpan..." : "Tandai Tiba"}</Button>
                        </SheetFooter>
                    )}
                </Form>

                <TrackingShipmentCloseDialog
                    open={confirmDiscard}
                    uncertain={uncertain}
                    onOpenChange={(next) => { setConfirmDiscard(next); if (!next) closing.current = false; }}
                    onConfirm={() => {
                        // A send that is still running cannot be discarded: its key and payload stay with the page.
                        if (!arrive.discard()) { closing.current = false; setConfirmDiscard(false); return; }
                        closing.current = false;
                        setConfirmDiscard(false);
                        onOpenChange(false);
                    }}
                />
            </SheetContent>
        </Sheet>
    );
}
