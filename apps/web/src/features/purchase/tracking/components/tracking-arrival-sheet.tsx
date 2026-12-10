import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type FieldErrors } from "react-hook-form";
import { useSetAtom } from "jotai";
import { CircleAlert, PackageCheck, RefreshCw } from "lucide-react";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ArrivalFiles } from "@/features/qc/incoming/components/arrival-files";
import type { ArrivalDocument } from "@/features/qc/incoming/incoming-forms";
import { useQCWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { todayInJakarta } from "@/features/qc/qc-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { setNotificationAtom } from "@/shared/store";
import { applyTrackingApiError } from "../tracking-form-errors";
import {
    ARRIVAL_DOCUMENT_REQUIRED_MESSAGE,
    arrivalFieldForApiPath,
    arrivalFormDefaults,
    arrivalFormSchema,
    arrivalFormToRequest,
    splitArrivalDocuments,
    type ArrivalFormValues,
} from "../tracking-arrival-form.schema";
import { useFormTrackingArrival, useRefreshTracking } from "../use.tracking";

const WAREHOUSE_OPTIONS_ERROR = "Pilihan gudang QC gagal dimuat.";
const QC_ARRIVAL_DOCUMENT_REQUIRED_CODE = "QC_ARRIVAL_DOCUMENT_REQUIRED";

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
};

/** Tandai Tiba: one arrival per shipment. It creates the QC incoming of the shipment. */
export function TrackingArrivalSheet({ open, onOpenChange, poSlug, shipment }: TrackingArrivalSheetProps) {
    const arrive = useFormTrackingArrival(open);
    const refresh = useRefreshTracking();
    const notify = useSetAtom(setNotificationAtom);
    const warehouses = useQCWarehouseOptions({ enabled: open });
    const [conflict, setConflict] = useState<string | null>(null);
    const [reloading, setReloading] = useState(false);
    const locked = arrive.isPending;
    const label = shipment.reference ?? shipment.transport_method;

    const form = useForm<ArrivalFormValues>({
        resolver: zodResolver(arrivalFormSchema),
        defaultValues: arrivalFormDefaults(shipment, todayInJakarta()),
    });

    // The form starts fresh each time the dialog opens (allowed effect, FT05).
    useEffect(() => {
        if (!open) return;
        form.reset(arrivalFormDefaults(shipment, todayInJakarta()));
        setConflict(null);
    }, [open, shipment, form]);

    const submit = form.handleSubmit(async (values) => {
        setConflict(null);
        const { sj_files, packing_list_files } = splitArrivalDocuments(values.documents);
        try {
            const result = await arrive.mutateAsync({
                poSlug,
                shipmentSlug: shipment.slug,
                body: arrivalFormToRequest(values, shipment.revision),
                sj_files,
                packing_list_files,
            });
            notify({ title: "PO Tracking", message: `${label} ditandai tiba. Dokumen QC ${result.qc_incoming.code} dibuat.` });
            onOpenChange(false);
        } catch (error) {
            if (!(error instanceof ApiClientError)) {
                form.setError("root", { message: "Pengiriman gagal ditandai tiba. Coba lagi." });
                return;
            }
            // The server code belongs to the document area, not to the dialog.
            if (apiErrorCode(error) === QC_ARRIVAL_DOCUMENT_REQUIRED_CODE) form.setError("documents", { type: "server", message: ARRIVAL_DOCUMENT_REQUIRED_MESSAGE });
            else if (error.status === 409) setConflict(error.message);
            else applyTrackingApiError(error, form.setError, (path) => arrivalFieldForApiPath(path, values.documents));
        }
    });

    const setDocuments = (documents: ArrivalDocument[]) => {
        form.setValue("documents", documents);
        form.clearErrors("documents");
        form.clearErrors("root");
    };
    const { errors } = form.formState;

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
        // A save in flight cannot be dismissed: its result would close the form under the user.
        if (!next && locked) return;
        onOpenChange(next);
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
                    <section aria-label="Item Pengiriman" className="flex flex-col gap-2">
                        <h2 className="text-sm font-bold">Item Pengiriman</h2>
                        <ul className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3 text-xs">
                            {shipment.items.map((item) => (
                                <li key={item.po_item_slug}>
                                    {item.rm_name} · {formatQuantity(item.quantity)}{item.unit ? ` ${item.unit}` : ""}
                                    {item.arrival_room_qty !== undefined && ` · Dapat tiba ${formatQuantity(item.arrival_room_qty)}${item.unit ? ` ${item.unit}` : ""}`}
                                </li>
                            ))}
                        </ul>
                    </section>
                    <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                        <DatePickerForm control={form.control} name="arrived_on" label="Tanggal Tiba" required error={form.formState.errors.arrived_on} />
                        <SelectForm
                            control={form.control}
                            name="qc_warehouse_slug"
                            label="Gudang QC"
                            required
                            disabled={locked}
                            options={warehouses.options}
                            placeholder="Pilih gudang QC"
                            isLoading={warehouses.isLoading}
                            error={warehouses.isError ? { message: WAREHOUSE_OPTIONS_ERROR } : form.formState.errors.qc_warehouse_slug}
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

                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
                    </div>
                    <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end">
                        <Button type="button" variant="outline" disabled={locked} onClick={() => requestOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={locked || reloading}>{locked ? "Menyimpan..." : "Tandai Tiba"}</Button>
                    </SheetFooter>
                </Form>
            </SheetContent>
        </Sheet>
    );
}
