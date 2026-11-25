import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { SheetFooter } from "@/components/ui/sheet";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { TRACKING_DENIED_MESSAGE } from "../tracking-errors";

export function trackingShipmentOutcomeDescription(reloadError: unknown, error: unknown): string {
    if (reloadError instanceof Error) return reloadError.message;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    if (error instanceof ApiClientError && [401, 403, 404].includes(error.status)) {
        return error.status === 403 || error.status === 404 ? TRACKING_DENIED_MESSAGE : error.message;
    }
    if (error instanceof ApiClientError) return error.message;
    return "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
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
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
            {canResend && <Button type="button" variant="default" disabled={saving} onClick={onResend}>{saving ? "Menyimpan..." : "Kirim Ulang"}</Button>}
        </SheetFooter>
    );
}
