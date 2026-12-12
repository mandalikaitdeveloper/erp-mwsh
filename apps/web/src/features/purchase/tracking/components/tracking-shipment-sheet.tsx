import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useTrackingDetail, useTrackingShipment, type TrackingShipmentAttemptSlot, type TrackingShipmentCommand, type TrackingShipmentTarget } from "../use.tracking";
import { TRACKING_DENIED_MESSAGE, isTerminalTrackingError } from "../tracking-errors";
import { TrackingShipmentFormBody, type Loaded } from "./tracking-shipment-form-body";
import { TrackingShipmentLoadError, TrackingShipmentLoadErrorWithRejection, TrackingShipmentLoading } from "./tracking-shipment-load-state";

const IGNORE_REFRESH_RESULT = () => {};

export type TrackingShipmentSheetProps = {
    poSlug: string;
    shipmentSlug?: string;
    /** BR38: the item `Kirim` was pressed on (a new shipment only). */
    prefillItemSlug?: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The attempt slot of the page. A sheet that stands alone keeps a slot of its own. */
    slot?: TrackingShipmentAttemptSlot;
    onRefreshResult?: (fresh: boolean) => void;
    /** Another shipment of this PO holds the pending save: this sheet is read-only. */
    otherAttemptPending?: boolean;
};

/** Shipment sheet: new when `shipmentSlug` is missing, otherwise edit, correction or read-only from PO capabilities. */
export function TrackingShipmentSheet(props: TrackingShipmentSheetProps) {
    const { poSlug, shipmentSlug, open, onOpenChange } = props;
    const ownSlot = useCommandAttemptSlot<TrackingShipmentCommand, string, TrackingShipmentTarget>();
    const slot = props.slot ?? ownSlot;
    const onRefreshResult = props.onRefreshResult ?? IGNORE_REFRESH_RESULT;
    const detail = useTrackingDetail(poSlug);
    const shipment = useTrackingShipment(poSlug, shipmentSlug);

    // A 401, 403 or 404 ends access: the form, its draft and every write control leave the screen, whatever the cache
    // still holds. A temporary failure keeps the cached records and the open form; the error screen replaces the form
    // only when there is nothing to show.
    // A confirmed rejection of this shipment's first send waits in the slot until a form shows it. While a load error
    // stands in for the form, that error shows the rejection too and frees the slot, so the page is never left locked.
    const held = slot.attempt;
    const failedAttempt = held?.phase === "failed" && held.payload.variables.poSlug === poSlug && held.target.shipmentSlug === shipmentSlug ? held : null;
    const loadError = (message: string, retrying: boolean, onRetry?: () => void) =>
        failedAttempt === null
            ? <TrackingShipmentLoadError message={message} retrying={retrying} onRetry={onRetry} />
            : <TrackingShipmentLoadErrorWithRejection message={message} retrying={retrying} onRetry={onRetry} onClose={() => { slot.release(failedAttempt.key); onOpenChange(false); }} />;

    const detailTerminal = detail.isError && isTerminalTrackingError(detail.error);
    if (detailTerminal || (detail.data === undefined && detail.isError)) {
        return loadError(detailTerminal ? TRACKING_DENIED_MESSAGE : "Detail PO gagal dimuat", detail.isFetching, detailTerminal ? undefined : () => { void detail.refetch({ cancelRefetch: false }); });
    }
    const shipmentTerminal = shipmentSlug !== undefined && shipment.isError && isTerminalTrackingError(shipment.error);
    if (shipmentTerminal || (shipmentSlug !== undefined && shipment.data === undefined && shipment.isError)) {
        return loadError(shipmentTerminal ? "Pengiriman tidak ditemukan atau akses dicabut" : "Pengiriman gagal dimuat", shipment.isFetching, shipmentTerminal ? undefined : () => { void shipment.refetch({ cancelRefetch: false }); });
    }
    if (detail.data === undefined || (shipmentSlug !== undefined && shipment.data === undefined)) return <TrackingShipmentLoading />;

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
            shipmentSlug={shipmentSlug}
            prefillItemSlug={props.prefillItemSlug}
            slot={slot}
            otherAttemptPending={props.otherAttemptPending ?? false}
            onRefreshResult={onRefreshResult}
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
