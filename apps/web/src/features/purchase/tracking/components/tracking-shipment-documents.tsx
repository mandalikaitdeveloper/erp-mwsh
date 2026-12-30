import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { FieldErrors, UseFormReturn } from "react-hook-form";
import { RefreshCw } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseTrackingShipmentDocumentDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import { ArrivalFileAreaField } from "@/features/qc/incoming/components/arrival-files";
import type { useDestinationWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import { useTrackingDocumentAccess } from "../tracking-access";
import { trackingDocumentAddress } from "../tracking-document-address";
import type { ShipmentDocument, ShipmentFormValues } from "../tracking-form.schema";
import { useActionTrackingDocumentDelete } from "../use.tracking";
import { LAST_DOCUMENT_MESSAGE, TrackingDocumentDeleteDialog } from "./tracking-document-delete-dialog";

export const NO_DOCUMENT_ACCESS_MESSAGE = "Anda tidak memiliki akses untuk mengirim dokumen ke QC.";
export const DOCUMENT_HINT = "Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.";
const WAREHOUSE_OPTIONS_ERROR = "Pilihan gudang tujuan gagal dimuat.";
// PU4 BR10: a new file is always a Packing List. A stored Surat Jalan file is legacy data: read only, and it never counts as the required file.
const KIND_LABEL = { DELIVERY_NOTE: "Surat Jalan (data lama)", PACKING_LIST: "Packing List", OTHER: "Lainnya", BERITA_ACARA: "Berita Acara" } as const;
const INCOMING_STATUS_LABEL: Record<string, string> = { AWAITING_RECEIPT: "Dalam Perjalanan" };

type DestinationOptions = ReturnType<typeof useDestinationWarehouseOptions>;

/** The area shows one message: the rule of the list, or the message of a document that the server refused. */
function documentsMessage(documents: FieldErrors<ShipmentFormValues>["documents"]): string | undefined {
    if (documents?.message) return documents.message;
    for (const entry of Object.values(documents ?? {})) {
        if (entry && typeof entry === "object" && "message" in entry && typeof entry.message === "string") return entry.message;
    }
    return undefined;
}

export type TrackingShipmentDocumentsProps = {
    form: UseFormReturn<ShipmentFormValues>;
    category: PurchaseOrderCategoryDTO;
    /** The saved shipment: its stored documents and its incoming. Null for a new shipment. */
    saved: ResponsePurchaseTrackingShipmentDTO | null;
    warehouses: DestinationOptions;
    /** After `Terima Fisik`: documents, SJ data, and destination are read-only (BR6). */
    locked: boolean;
    /** A save runs, or the sheet is read-only. */
    disabled: boolean;
};

function StoredDocuments({ documents, canDelete, onDelete }: {
    documents: readonly ResponsePurchaseTrackingShipmentDocumentDTO[];
    canDelete: boolean;
    onDelete: (document: ResponsePurchaseTrackingShipmentDocumentDTO) => void;
}) {
    // BR10: only a Packing List file counts as the required file; a legacy Surat Jalan file is read only.
    const required = documents.filter((entry) => entry.document_type === "PACKING_LIST");
    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">Dokumen tersimpan</p>
            <ul aria-label="Dokumen tersimpan" className="flex flex-col gap-1">
                {documents.map((entry) => {
                    const address = trackingDocumentAddress(entry.url);
                    // BR7, BR10: the last Packing List file stays until the shipment is received. A legacy Surat Jalan file has no delete.
                    const isLastRequired = entry.document_type === "PACKING_LIST" && required.length <= 1;
                    const readOnly = entry.document_type === "DELIVERY_NOTE";
                    return (
                        <li key={entry.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 max-lg:[&_a]:min-h-11 max-lg:[&_button]:min-h-11">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold [overflow-wrap:anywhere]">{`${entry.file_name} · ${KIND_LABEL[entry.document_type]}`}</p>
                                <p className="text-[11px] text-muted-foreground">{formatFileSize(entry.size)}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                {address && (
                                    <Button asChild variant="ghost" size="sm">
                                        <a href={address} target="_blank" rel="noopener noreferrer" aria-label={`Lihat ${entry.file_name}`}>Lihat</a>
                                    </Button>
                                )}
                                {canDelete && !isLastRequired && !readOnly && (
                                    <Button type="button" variant="ghost" size="sm" aria-label={`Hapus dokumen ${entry.file_name}`} onClick={() => onDelete(entry)}>Hapus</Button>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
            {required.length === 1 && <p className="text-xs text-muted-foreground">{LAST_DOCUMENT_MESSAGE}</p>}
        </div>
    );
}

/** Group `Dokumen dan tujuan` of the shipment sheet: new Packing List files, stored documents, destination, and the QC hint. */
export function TrackingShipmentDocuments({ form, category, saved, warehouses, locked, disabled }: TrackingShipmentDocumentsProps) {
    const { canSend, canDelete, canOpenIncoming } = useTrackingDocumentAccess(category);
    const incoming = saved?.qc_incoming ?? null;
    const stored = saved?.documents ?? [];
    const deleting = useActionTrackingDocumentDelete(incoming);
    const [toDelete, setToDelete] = useState<ResponsePurchaseTrackingShipmentDocumentDTO | null>(null);
    const documents = form.watch("documents");
    const frozen = disabled || locked;
    // S4-2a (BR13): the destination is the main RM Warehouse, read only. The sheet fills it in; an old shipment keeps its saved one.
    const holder = warehouses.options[0];
    const destinationValue = form.watch("destination_warehouse_slug");
    const destinationName = destinationValue === "" ? (holder?.label ?? null) : (warehouses.options.find((option) => option.value === destinationValue)?.label ?? saved?.destination?.name ?? holder?.label ?? null);
    const destinationError = form.formState.errors.destination_warehouse_slug?.message;
    const holderSlug = holder?.value;
    const isNewShipment = saved === null;
    useEffect(() => {
        if (locked) return;
        const current = form.getValues("destination_warehouse_slug");
        // A new shipment always follows the current holder (also when the holder changes or goes while the sheet is open).
        if (isNewShipment) {
            if (current !== (holderSlug ?? "")) form.setValue("destination_warehouse_slug", holderSlug ?? "", { shouldDirty: false });
            return;
        }
        // A saved shipment keeps its stored destination; only an empty one is filled.
        if (holderSlug !== undefined && current === "") form.setValue("destination_warehouse_slug", holderSlug, { shouldDirty: false });
    }, [holderSlug, locked, destinationValue, isNewShipment]);
    const setDocuments = (next: ShipmentDocument[]) => {
        form.setValue("documents", next, { shouldDirty: true });
        form.clearErrors("documents");
    };

    return (
        <section aria-label="Dokumen dan tujuan" className="flex min-w-0 flex-col gap-3 border-t pt-4">
            <h2 className="text-base font-semibold">Dokumen dan tujuan</h2>
            {stored.length > 0 && (
                <StoredDocuments documents={stored} canDelete={canDelete && !locked && !disabled && deleting.ready} onDelete={setToDelete} />
            )}
            {!canSend ? (
                <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-sm text-muted-foreground">{NO_DOCUMENT_ACCESS_MESSAGE}</p>
            ) : (
                <>
                    <ArrivalFileAreaField
                        area="packing_list"
                        title="Packing List"
                        required
                        titleNote="(min. 1 file)"
                        hint="PDF, JPG, PNG, atau WebP. Maks. 50 MB per file, 5 file, total 100 MB."
                        files={documents.map((entry) => entry.selection)}
                        onChange={(files) => setDocuments(files.map((selection) => ({ selection, kind: "PACKING_LIST" as const })))}
                        error={documentsMessage(form.formState.errors.documents)}
                        disabled={frozen}
                    />
                    {incoming === null ? (
                        <p className="text-xs text-muted-foreground">{DOCUMENT_HINT}</p>
                    ) : (
                        <p className="text-xs text-muted-foreground">
                            {canOpenIncoming ? (
                                <Link to="/qc/incoming/$slug" params={{ slug: incoming.slug }} aria-label={`Buka dokumen QC ${incoming.code}`} className="font-bold text-primary underline-offset-2 hover:underline">{`Dokumen QC ${incoming.code}`}</Link>
                            ) : `Dokumen QC ${incoming.code}`}
                            {INCOMING_STATUS_LABEL[incoming.status] ? ` · ${INCOMING_STATUS_LABEL[incoming.status]}` : ""}
                        </p>
                    )}
                    <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-muted-foreground">Gudang tujuan</span>
                        <div data-testid="shipment-destination" className="flex min-h-9 flex-wrap items-center gap-x-2 text-sm">
                            {destinationName !== null ? (
                                <span className="font-bold">{destinationName}</span>
                            ) : warehouses.isLoading ? (
                                <span className="text-muted-foreground">Memuat...</span>
                            ) : warehouses.isError ? null : (
                                <>
                                    <span className="text-muted-foreground">Gudang utama belum diatur</span>
                                    <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]}>
                                        <Link to="/warehouse" className="font-bold text-primary underline-offset-2 hover:underline">Buka daftar Gudang</Link>
                                    </Can>
                                </>
                            )}
                        </div>
                        {warehouses.isError ? (
                            <p role="alert" className="text-sm text-destructive">{WAREHOUSE_OPTIONS_ERROR}</p>
                        ) : destinationError ? (
                            <p role="alert" className="text-sm text-destructive">{destinationError}</p>
                        ) : null}
                    </div>
                    {warehouses.isError && (
                        <Button type="button" variant="outline" size="sm" className="-mt-2 self-start" onClick={warehouses.retry}>
                            <RefreshCw className="size-4" aria-hidden />Coba lagi
                        </Button>
                    )}
                </>
            )}
            {toDelete !== null && (
                <TrackingDocumentDeleteDialog
                    fileName={toDelete.file_name}
                    open
                    onOpenChange={(open) => { if (!open) setToDelete(null); }}
                    pending={deleting.isPending}
                    onRemove={(note) => deleting.remove({ attachmentSlug: toDelete.slug, note })}
                />
            )}
        </section>
    );
}
