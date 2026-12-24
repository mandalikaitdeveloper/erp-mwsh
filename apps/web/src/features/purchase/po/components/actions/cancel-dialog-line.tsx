import type { Control } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import { formatQuantityWithUnit } from "@/lib/utils";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    canCancelRemainder,
    cancelBuckets,
    cancelLineLimit,
    lineCancelRoom,
    quantityMessage,
    rowHasValidQuantities,
    toCents,
    type CancelBucket,
    type CancelFormValues,
} from "./cancel-dialog.schema";

type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type CancelFormRow = CancelFormValues["cancellations"][number];

// ui.md → Cancel dialog of a PO line: the texts of the "Batalkan sisa" reason (BR13, DC6).
const ROOM_KNOWN_TEXT = "Tidak bisa batalkan semua sisa: sebagian sisa masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.";
const ROOM_UNKNOWN_TEXT = "Sisa yang bisa dibatalkan belum tersedia. Muat ulang halaman, atau isi pembatalan sebagian.";

/** The field message of a total above its bound, or null. The room bound is known; the Open bound is for an old API. */
export function cancelLimitMessage(po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine, total: number): string | null {
    const limit = cancelLineLimit(po, line);
    if (toCents(total) <= toCents(limit.qty)) return null;
    const bound = formatQuantityWithUnit(limit.qty, line.unit.name);
    return limit.kind === "room" ? `Qty pembatalan melebihi sisa yang bisa dibatalkan (${bound})` : `Qty pembatalan melebihi Open (${bound})`;
}

/** A row whose total is the whole open quantity is a close: it sends the empty split (BR9, RA3). */
const isClose = (line: PurchaseOrderLine, row: CancelFormRow): boolean => toCents(row.cancel_qty) === toCents(line.open_qty);

/**
 * The field message of one allocation bucket: a value the form quantity schema refuses (below 0, over two decimals), or above
 * the room of its WO. The WO room bounds a partial cancel only (BR7); a close does not send the bucket (BR9, RA3).
 */
export function cancelBucketMessage(bucket: CancelBucket, value: number, unit: string, close: boolean): string | null {
    const invalid = quantityMessage(value);
    if (invalid) return invalid;
    if (close) return null;
    return toCents(value) > toCents(bucket.room) ? `Qty alokasi melebihi sisa WO #${bucket.work_order_id} (${formatQuantityWithUnit(bucket.room, unit)})` : null;
}

/** True when the row has a value that the dialog blocks: a total, a bucket, or the Manual value out of its bound. */
export function cancelRowBlocked(po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine, row: CancelFormRow): boolean {
    const unit = line.unit.name;
    const close = isClose(line, row);
    return cancelLimitMessage(po, line, row.cancel_qty) !== null
        || quantityMessage(row.manual_cancel_qty) !== null
        || cancelBuckets(po, line).some((bucket, index) => cancelBucketMessage(bucket, row.allocation_cancellations[index]?.cancel_qty ?? 0, unit, close) !== null);
}

/** What the server saved for a line: its cancelled quantity, and per allocation the item-unit quantity and the room (AC23). */
function CancelledSummary({ po, line }: { po: ResponsePurchaseOrderDTO; line: PurchaseOrderLine }) {
    const rooms = po.cancel_capacity?.[line.slug]?.allocations;
    // Every allocation shows its result from the newest detail, also a quantity that rounded to 0 (AC7 (2), BR4).
    return (
        <div className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
            <p>Dibatalkan {formatQuantityWithUnit(line.cancelled_qty, line.unit.name)}</p>
            {line.allocations.map((allocation) => {
                const room = rooms?.[String(allocation.work_order_id)];
                return (
                    <p key={allocation.work_order_id}>
                        {`WO #${allocation.work_order_id} (${allocation.month}/${allocation.year}) · dibatalkan ${formatQuantityWithUnit(allocation.cancelled_qty, line.item_unit.name)} · sisa ${room === undefined ? "—" : formatQuantityWithUnit(room, line.unit.name)}`}
                    </p>
                );
            })}
        </div>
    );
}

export type CancelDialogLineProps = {
    po: ResponsePurchaseOrderDTO;
    line: PurchaseOrderLine;
    index: number;
    row: CancelFormRow;
    control: Control<CancelFormValues>;
    /** The line was sent and the PO was read again after the send: show what the server saved. */
    saved: boolean;
    onRemainder: (checked: boolean) => void;
    onBucket: (bucketIndex: number, value: number) => void;
    onManual: (value: number) => void;
};

/** One PO line of the cancel dialog. Every quantity is in the line unit (BR5); a line with open 0 is read-only (AC23). */
export function CancelDialogLine({ po, line, index, row, control, saved, onRemainder, onBucket, onManual }: CancelDialogLineProps) {
    const unit = line.unit.name;
    const room = lineCancelRoom(po, line);
    const remainder = canCancelRemainder(po, line);
    const buckets = cancelBuckets(po, line);
    const totalMessage = cancelLimitMessage(po, line, row.cancel_qty);
    const manualMessage = quantityMessage(row.manual_cancel_qty);
    const close = isClose(line, row);
    return (
        <div data-cancel-line={line.slug} className="rounded-md border border-border p-3">
            <p className="text-sm font-semibold">{[lineSku(line), lineItemName(line)].join(" · ")}</p>
            {line.open_qty > 0 ? (
                <>
                    {saved && <CancelledSummary po={po} line={line} />}
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span>Open {formatQuantityWithUnit(line.open_qty, unit)}</span>
                        <span>Bisa dibatalkan {room === null ? "—" : formatQuantityWithUnit(room, unit)}</span>
                    </div>
                    {room !== null && (
                        <Label className="mt-2 flex items-center gap-2 text-xs">
                            <Checkbox
                                checked={remainder && close && rowHasValidQuantities(row)}
                                disabled={!remainder}
                                onCheckedChange={(checked) => onRemainder(checked === true)}
                            />
                            <span>Batalkan sisa</span>
                        </Label>
                    )}
                    {room !== null && !remainder && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            <span>{ROOM_KNOWN_TEXT}</span>
                            {room > 0 && <> <span>{`Anda bisa membatalkan sebagian sampai ${formatQuantityWithUnit(room, unit)}.`}</span></>}
                        </p>
                    )}
                    {room === null && <p className="mt-1 text-xs text-muted-foreground">{ROOM_UNKNOWN_TEXT}</p>}

                    <div className="mt-2 flex flex-col gap-3">
                        {buckets.length > 0 && (
                            <p className="text-[10px] font-semibold uppercase text-muted-foreground">Alokasi Work Order (dibatalkan lebih dulu)</p>
                        )}
                        {buckets.map((bucket, bucketIndex) => {
                            const message = cancelBucketMessage(bucket, row.allocation_cancellations[bucketIndex]?.cancel_qty ?? 0, unit, close);
                            return (
                                <div key={bucket.work_order_id} className="max-w-56">
                                    <InputForm
                                        name={`cancellations.${index}.allocation_cancellations.${bucketIndex}.cancel_qty`}
                                        control={control}
                                        label={`WO #${bucket.work_order_id} (${bucket.month}/${bucket.year}) · sisa ${formatQuantityWithUnit(bucket.room, unit)}`}
                                        aria-label={`Batal alokasi WO ${bucket.work_order_id}`}
                                        type="number" min="0" step="0.01"
                                        error={message ? { message } : undefined}
                                        onChange={(event) => onBucket(bucketIndex, Number(event.target.value) || 0)}
                                    />
                                </div>
                            );
                        })}
                        <div className="max-w-56">
                            <InputForm
                                name={`cancellations.${index}.manual_cancel_qty`}
                                control={control}
                                label="Manual"
                                type="number" min="0" step="0.01"
                                error={manualMessage ? { message: manualMessage } : undefined}
                                onChange={(event) => onManual(Number(event.target.value) || 0)}
                            />
                        </div>
                        <div className="max-w-56">
                            <InputForm
                                name={`cancellations.${index}.cancel_qty`}
                                control={control}
                                label="Jumlah dibatalkan"
                                readOnly tabIndex={-1}
                                suffix={<span className="text-xs text-muted-foreground">{unit}</span>}
                                className="bg-muted pr-16"
                                error={totalMessage ? { message: totalMessage } : undefined}
                            />
                        </div>
                    </div>
                </>
            ) : <CancelledSummary po={po} line={line} />}
        </div>
    );
}
