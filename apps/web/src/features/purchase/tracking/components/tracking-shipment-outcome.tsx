import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { SheetFooter } from "@/components/ui/sheet";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { TRACKING_WRITE } from "../tracking-access";
import { TRACKING_DENIED_MESSAGE } from "../tracking-errors";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";

/** The toast after a save. The save that creates the incoming names it (shipment-arrival ui.md → Toast after save). */
export function trackingShipmentSavedMessage(response: ResponsePurchaseTrackingShipmentDTO): string {
    const code = response.incoming_created === true ? (response.qc_incoming?.incoming_number ?? response.qc_incoming?.code) : undefined;
    return code ? `Pengiriman disimpan. Dokumen QC ${code} dibuat.` : "Pengiriman disimpan.";
}

export function trackingShipmentOutcomeDescription(reloadError: unknown, error: unknown): string {
    if (reloadError instanceof Error) return reloadError.message;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    if (error instanceof ApiClientError && [403, 404].includes(error.status)) return TRACKING_DENIED_MESSAGE;
    if (error instanceof ApiClientError && error.status === 401) return error.message;
    if (classifyMutationOutcome(error) === "uncertain") {
        return "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
    }
    if (error instanceof ApiClientError) return error.message;
    return "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
}

/** The message of a failed write that has no server answer to show: the session changed, or an unexpected error. */
export function trackingShipmentFailureMessage(error: unknown): string | null {
    if (error === null || error instanceof ApiClientError) return null;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    return "Permintaan pengiriman gagal. Coba lagi.";
}

export type TrackingShipmentUncertainNoticeProps = {
    description: string;
    checking: boolean;
    onCheckData: () => void;
};

export function TrackingShipmentUncertainNotice({ description, checking, onCheckData }: TrackingShipmentUncertainNoticeProps) {
    return (
        <MutationOutcomeNotice
            title="Status penyimpanan belum pasti"
            description={description}
            actionLabel="Periksa Data"
            onAction={onCheckData}
            disabled={checking}
        />
    );
}

export type TrackingShipmentUncertainFooterProps = {
    saving: boolean;
    canResend: boolean;
    onCancel: () => void;
    onResend: () => void;
};

export function TrackingShipmentUncertainFooter({ saving, canResend, onCancel, onResend }: TrackingShipmentUncertainFooterProps) {
    return (
        <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>{canResend ? "Batal" : "Tutup"}</Button>
            {canResend && <Can perm={TRACKING_WRITE}><Button type="button" variant="success" disabled={saving} onClick={onResend}>{saving ? "Menyimpan..." : "Kirim Ulang"}</Button></Can>}
        </SheetFooter>
    );
}
