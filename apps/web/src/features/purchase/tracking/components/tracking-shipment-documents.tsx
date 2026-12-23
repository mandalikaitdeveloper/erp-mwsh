import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { FieldErrors, UseFormReturn } from "react-hook-form";
import { RefreshCw } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseTrackingShipmentDocumentDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrivalFileAreaField } from "@/features/qc/incoming/components/arrival-files";
import { ARRIVAL_DOCUMENT_KINDS, type ArrivalDocument } from "@/features/qc/incoming/incoming-forms";
import type { useDestinationWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import { INTERNAL_SJ_MARK } from "@/features/qc/qc-format";
import { useTrackingDocumentAccess } from "../tracking-access";
import type { ShipmentFormValues } from "../tracking-form.schema";
import { useActionTrackingDocumentDelete } from "../use.tracking";
import { LAST_DOCUMENT_MESSAGE, TrackingDocumentDeleteDialog } from "./tracking-document-delete-dialog";

export const NO_DOCUMENT_ACCESS_MESSAGE = "Anda tidak memiliki akses untuk mengirim dokumen ke QC.";
export const DOCUMENT_HINT = "Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.";
export const SJ_OPTIONAL_HINT = "Surat Jalan opsional. Gudang dapat mengunggah SJ saat Terima Fisik.";
const WAREHOUSE_OPTIONS_ERROR = "Pilihan gudang tujuan gagal dimuat.";
// The Packing List is the main document of a shipment; the menu lists it first and keeps every kind of `ARRIVAL_DOCUMENT_KINDS`. Any kind still counts as the one required document.
const KIND_ORDER = [...ARRIVAL_DOCUMENT_KINDS].sort((a, b) => Number(b === "PACKING_LIST") - Number(a === "PACKING_LIST"));
const KIND_LABEL = { DELIVERY_NOTE: "Surat Jalan", PACKING_LIST: "Packing List", OTHER: "Lainnya", BERITA_ACARA: "Berita Acara" } as const;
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

// The preview address comes from the API. https always opens; http opens only on an http page (local development).
function previewAddress(address: string): string | null {
    try {
        const { protocol } = new URL(address);
        return protocol === "https:" || (protocol === "http:" && window.location.protocol === "http:") ? address : null;
    } catch {
        return null;
    }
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
    /**
     * The SJ number of the form is the internal number of its QC Incoming (final-decision BR67). It comes from the snapshot
     * that seeded the form, so the number and its mark stay together.
     */
    sjNumberInternal?: boolean;
};

function StoredDocuments({ documents, canDelete, onDelete }: {
    documents: readonly ResponsePurchaseTrackingShipmentDocumentDTO[];
    canDelete: boolean;
    onDelete: (document: ResponsePurchaseTrackingShipmentDocumentDTO) => void;
}) {
    const required = documents.filter((entry) => entry.document_type !== "OTHER");
    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Dokumen tersimpan</p>
            <ul aria-label="Dokumen tersimpan" className="flex flex-col gap-1">
                {documents.map((entry) => {
                    const address = previewAddress(entry.url);
                    // BR7: the last Surat Jalan or Packing List file stays until the shipment is received.
                    const isLastRequired = entry.document_type !== "OTHER" && required.length <= 1;
                    return (
                        <li key={entry.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                            <div className="min-w-0">
                                <p className="truncate text-xs font-bold">{`${entry.file_name} · ${KIND_LABEL[entry.document_type]}`}</p>
                                <p className="text-[11px] text-muted-foreground">{formatFileSize(entry.size)}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                {address && (
                                    <Button asChild variant="ghost" size="sm">
                                        <a href={address} target="_blank" rel="noopener noreferrer" aria-label={`Lihat ${entry.file_name}`}>Lihat</a>
                                    </Button>
                                )}
                                {canDelete && !isLastRequired && (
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

/** Group `Dokumen dan tujuan` of the shipment sheet: new files, stored documents, SJ data, destination, and the QC hint. */
export function TrackingShipmentDocuments({ form, category, saved, warehouses, locked, disabled, sjNumberInternal = false }: TrackingShipmentDocumentsProps) {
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
    const kindOf = (id: string) => documents.find((entry) => entry.selection.id === id)?.kind ?? "PACKING_LIST";
    const setDocuments = (next: ArrivalDocument[]) => {
        form.setValue("documents", next, { shouldDirty: true });
        form.clearErrors("documents");
    };

    return (
        <section aria-label="Dokumen dan tujuan" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-foreground">Dokumen dan tujuan</h2>
            {stored.length > 0 && (
                <StoredDocuments documents={stored} canDelete={canDelete && !locked && !disabled && deleting.ready} onDelete={setToDelete} />
            )}
            {!canSend ? (
                <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-sm text-muted-foreground">{NO_DOCUMENT_ACCESS_MESSAGE}</p>
            ) : (
                <>
                    <ArrivalFileAreaField
                        area="packing_list"
                        title="Packing List (min. 1 dokumen untuk dikirim ke QC)"
                        hint="PDF, JPG, PNG, atau WebP. Maks. 50 MB per file, 5 file, total 100 MB."
                        files={documents.map((entry) => entry.selection)}
                        onChange={(files) => setDocuments(files.map((selection) => ({ selection, kind: kindOf(selection.id) })))}
                        error={documentsMessage(form.formState.errors.documents)}
                        disabled={frozen}
                        renderFileControl={(selection) => (
                            <Select
                                value={kindOf(selection.id)}
                                onValueChange={(value) => {
                                    const kind = ARRIVAL_DOCUMENT_KINDS.find((item) => item === value);
                                    if (kind !== undefined) setDocuments(documents.map((entry) => (entry.selection.id === selection.id ? { ...entry, kind } : entry)));
                                }}
                                disabled={frozen}
                            >
                                <SelectTrigger size="sm" aria-label={`Jenis ${selection.file.name}`} className="w-36"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {KIND_ORDER.map((kind) => <SelectItem key={kind} value={kind}>{KIND_LABEL[kind]}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        )}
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
                    <p className="text-xs text-muted-foreground">{SJ_OPTIONAL_HINT}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="flex min-w-0 flex-col gap-1">
                            <InputForm control={form.control} name="delivery_note_number" label="Nomor SJ" maxLength={100} disabled={frozen} error={form.formState.errors.delivery_note_number} />
                            {sjNumberInternal && <p className="text-xs text-muted-foreground">{INTERNAL_SJ_MARK}</p>}
                        </div>
                        <DatePickerForm control={form.control} name="delivery_note_date" label="Tanggal SJ" clearable disabled={frozen} error={form.formState.errors.delivery_note_date} onClear={() => form.setValue("delivery_note_date", "", { shouldDirty: true })} />
                    </div>
                    <div className="space-y-1.5">
                        <span className="block uppercase text-[10px] font-extrabold text-muted-foreground">Gudang tujuan</span>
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
