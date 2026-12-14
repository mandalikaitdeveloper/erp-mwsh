import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { PURCHASE_TRACKING_ERROR_CODE, type ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { finishProductionRequest } from "../tracking-form.schema";
import { useFormTrackingProduction } from "../use.tracking";

/** A message above the item table: `reload` adds the action `Muat ulang` (an answer that is not certain, DS-M07). */
export type TrackingStatusNotice = { message: string; reload: boolean };

export const TRACKING_STATUS_STALE_MESSAGE = "Data item berubah. Periksa baris lalu ulangi.";
export const TRACKING_STATUS_UNCERTAIN_MESSAGE = "Hasil belum pasti. Periksa baris item.";

export type TrackingStatusButtonProps = {
    poSlug: string;
    item: ResponsePurchaseTrackingItemDTO;
    /** `Atur Produksi`: opens the production dialog for the item. `opener` takes the focus back when the dialog closes. */
    onAdjust: (item: ResponsePurchaseTrackingItemDTO, opener: HTMLElement) => void;
    onNotice: (notice: TrackingStatusNotice | null) => void;
    /** Reads the detail again. A rejection is ignored: the notice already tells the user to check the row. */
    onReload?: () => Promise<unknown>;
    /** An uncertain answer is open: no new request until the user reads the row again (`Muat ulang`, IP-BR7). */
    blocked?: boolean;
};

/**
 * The first button of the `Aksi` column on PO Tracking (IP-BR1 to IP-BR3, IP-BR7). The caller renders it only in EDIT mode for a
 * writer. It is `Atur Produksi` until the production has a start, then `Tandai Selesai`, then `Batalkan Selesai`.
 * The save is the one of the production dialog, so the key stays per payload and a retry sends the same key.
 */
export function TrackingStatusButton({ poSlug, item, onAdjust, onNotice, onReload, blocked = false }: TrackingStatusButtonProps) {
    const save = useFormTrackingProduction();
    const notify = useSetAtom(setNotificationAtom);
    // The guard is a ref, set before the request: two quick clicks in one render cannot both pass.
    const submitting = useRef(false);
    const [confirming, setConfirming] = useState(false);
    const production = item.production;
    const started = production !== null && production.planned_start_date !== null;
    const isFinished = production !== null && production.actual_finish_date !== null;
    const locked = save.isPending || blocked;

    const failureNotice = async (error: unknown): Promise<TrackingStatusNotice> => {
        if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            try {
                await onReload?.();
            } catch {
                // The row stays as it is; the notice below still asks the user to check it.
            }
            return { message: TRACKING_STATUS_STALE_MESSAGE, reload: false };
        }
        // A refusal the server answered (a 4xx with its body, for example 422) is certain. A lost answer, a server error, or an
        // answer without a body is not.
        if (error instanceof ApiClientError && error.status >= 400 && error.status < 500 && error.body !== undefined) return { message: error.message, reload: false };
        return { message: TRACKING_STATUS_UNCERTAIN_MESSAGE, reload: true };
    };

    const send = (finished: boolean): Promise<void> => {
        if (production === null || submitting.current || locked) return Promise.resolve();
        submitting.current = true;
        onNotice(null);
        return new Promise<void>((resolve) => {
            save.mutate(
                { poSlug, poItemSlug: item.slug, body: finishProductionRequest(production, finished) },
                {
                    onSuccess: () => {
                        notify({
                            title: "PO Tracking",
                            message: finished ? `Produksi ${item.rm.name} ditandai selesai.` : `Status selesai ${item.rm.name} dibatalkan.`,
                        });
                    },
                    onError: (error) => {
                        void failureNotice(error).then(onNotice);
                    },
                    onSettled: () => {
                        submitting.current = false;
                        resolve();
                    },
                },
            );
        });
    };

    if (!started) {
        return (
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Atur Produksi ${item.rm.name}`} onClick={(event) => onAdjust(item, event.currentTarget)}>
                Atur Produksi
            </Button>
        );
    }
    if (!isFinished) {
        return (
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Tandai Selesai ${item.rm.name}`} disabled={locked} onClick={() => void send(true)}>
                {save.isPending ? "Menyimpan..." : "Tandai Selesai"}
            </Button>
        );
    }
    return (
        <>
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Batalkan Selesai ${item.rm.name}`} disabled={locked} onClick={() => setConfirming(true)}>
                {save.isPending ? "Menyimpan..." : "Batalkan Selesai"}
            </Button>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Batalkan status selesai ${item.rm.name}?`}
                description="Item tidak bisa dikirim sampai ditandai selesai lagi."
                confirmLabel="Konfirmasi"
                isPending={locked}
                onConfirm={() => send(false)}
            />
        </>
    );
}
