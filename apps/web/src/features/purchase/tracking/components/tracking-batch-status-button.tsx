import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseTrackingBatchDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { setNotificationAtom } from "@/shared/store";
import { finishBatchRequest } from "../tracking-form.schema";
import { useFormTrackingBatchUpdate } from "../use.tracking";
import { trackingStatusFailureNotice, type TrackingStatusNotice } from "./tracking-status-notice";
import { trackingItemName } from "../tracking-item-display";

export type TrackingBatchStatusButtonProps = {
    poSlug: string;
    item: Pick<ResponsePurchaseTrackingItemDTO, "slug" | "item">;
    batch: ResponsePurchaseTrackingBatchDTO;
    onNotice: (notice: TrackingStatusNotice | null) => void;
    /** Reads the detail again. A rejection is ignored: the notice already tells the user to check the row. */
    onReload?: () => Promise<unknown>;
    /** An uncertain answer is open: no new request until the user reads the row again (`Muat ulang`, IP-BR7). */
    blocked?: boolean;
};

/**
 * The status button of one batch row (PB-BR11, IP-BR2, IP-BR3, IP-BR7): `Tandai Selesai` for a started, unfinished batch and
 * `Batalkan Selesai` (with a confirm) for a finished one. A batch without a start has no status button: its days come first,
 * through `Ubah Progres`. The save is the batch update of the dialog, so the key stays per payload and a retry sends the same key.
 */
export function TrackingBatchStatusButton({ poSlug, item, batch, onNotice, onReload, blocked = false }: TrackingBatchStatusButtonProps) {
    const save = useFormTrackingBatchUpdate();
    const notify = useSetAtom(setNotificationAtom);
    // The guard is a ref, set before the request: two quick clicks in one render cannot both pass.
    const submitting = useRef(false);
    const [confirming, setConfirming] = useState(false);
    const started = batch.planned_start_date !== null;
    const isFinished = batch.actual_finish_date !== null;
    const locked = save.isPending || blocked;
    const label = `batch ${batch.batch_no} ${trackingItemName(item)}`;

    const send = (finished: boolean): Promise<void> => {
        if (submitting.current || locked) return Promise.resolve();
        submitting.current = true;
        onNotice(null);
        return new Promise<void>((resolve) => {
            save.mutate(
                { poSlug, poItemSlug: item.slug, batchSlug: batch.slug, body: finishBatchRequest(batch, finished) },
                {
                    onSuccess: () => {
                        notify({
                            title: "PO Tracking",
                            message: finished ? `Produksi ${label} ditandai selesai.` : `Status selesai ${label} dibatalkan.`,
                        });
                    },
                    onError: (error) => {
                        void trackingStatusFailureNotice(error, onReload).then(onNotice);
                    },
                    onSettled: () => {
                        submitting.current = false;
                        resolve();
                    },
                },
            );
        });
    };

    if (!started) return null;
    if (!isFinished) {
        return (
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Tandai Selesai ${label}`} disabled={locked} onClick={() => void send(true)}>
                {save.isPending ? "Menyimpan..." : "Tandai Selesai"}
            </Button>
        );
    }
    return (
        <>
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" aria-label={`Batalkan Selesai ${label}`} disabled={locked} onClick={() => setConfirming(true)}>
                {save.isPending ? "Menyimpan..." : "Batalkan Selesai"}
            </Button>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Batalkan status selesai ${label}?`}
                description="Kuantitas batch tidak bisa dikirim sampai ditandai selesai lagi."
                confirmLabel="Konfirmasi"
                isPending={locked}
                onConfirm={() => send(false)}
            />
        </>
    );
}
