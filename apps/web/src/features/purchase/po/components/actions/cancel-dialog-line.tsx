import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatQuantityWithUnit } from "@/lib/utils";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { canCancelRemainder, cancelBuckets, cancelLineLimit, lineCancelRoom, toCents, type CancelFormValues } from "./cancel-dialog.schema";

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

function ReadOnlyCancelLine({ po, line }: { po: ResponsePurchaseOrderDTO; line: PurchaseOrderLine }) {
    const rooms = po.cancel_capacity?.[line.slug]?.allocations;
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
    error?: string;
    onRemainder: (checked: boolean) => void;
    onBucket: (bucketIndex: number, value: number) => void;
    onManual: (value: number) => void;
};

/** One PO line of the cancel dialog. Every quantity is in the line unit (BR5); a line with open 0 is read-only (AC23). */
export function CancelDialogLine({ po, line, index, row, error, onRemainder, onBucket, onManual }: CancelDialogLineProps) {
    const unit = line.unit.name;
    const room = lineCancelRoom(po, line);
    const remainder = canCancelRemainder(po, line);
    const buckets = cancelBuckets(po, line);
    const message = cancelLimitMessage(po, line, row.cancel_qty) ?? error;
    return (
        <div data-cancel-line={line.slug} className="rounded-md border border-border p-3">
            <p className="text-sm font-semibold">{[lineSku(line), lineItemName(line)].join(" · ")}</p>
            {line.open_qty > 0 ? (
                <>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span>Open {formatQuantityWithUnit(line.open_qty, unit)}</span>
                        <span>Bisa dibatalkan {room === null ? "—" : formatQuantityWithUnit(room, unit)}</span>
                    </div>
                    {room !== null && (
                        <Label className="mt-2 flex items-center gap-2 text-xs">
                            <Checkbox
                                checked={remainder && toCents(row.cancel_qty) === toCents(line.open_qty)}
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

                    {buckets.length > 0 && (
                        <div className="mt-2 flex flex-col gap-2">
                            <p className="text-[10px] font-semibold uppercase text-muted-foreground">Alokasi Work Order (dibatalkan lebih dulu)</p>
                            {buckets.map((bucket, bucketIndex) => (
                                <div key={bucket.work_order_id} className="flex items-center gap-2">
                                    <span className="w-40 shrink-0 text-xs text-muted-foreground">
                                        {`WO #${bucket.work_order_id} (${bucket.month}/${bucket.year}) · sisa ${formatQuantityWithUnit(bucket.room, unit)}`}
                                    </span>
                                    <Input
                                        type="number" min="0" max={bucket.room} step="0.01" className="w-28"
                                        aria-label={`Batal alokasi WO ${bucket.work_order_id}`}
                                        value={row.allocation_cancellations[bucketIndex]?.cancel_qty ?? 0}
                                        onChange={(event) => onBucket(bucketIndex, Number(event.target.value) || 0)}
                                    />
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="mt-2 flex items-center gap-3">
                        <Label className="w-40 shrink-0 text-xs text-muted-foreground" htmlFor={`cancel-manual-${index}`}>Manual</Label>
                        <Input
                            id={`cancel-manual-${index}`} type="number" min="0" step="0.01" className="w-28"
                            value={row.manual_cancel_qty}
                            onChange={(event) => onManual(Number(event.target.value) || 0)}
                        />
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                        <Label className="w-40 shrink-0 text-xs font-semibold" htmlFor={`cancel-total-${index}`}>Jumlah dibatalkan</Label>
                        <Input id={`cancel-total-${index}`} readOnly tabIndex={-1} className="w-28 bg-muted" value={String(row.cancel_qty)} />
                        <span className="text-xs text-muted-foreground">{unit}</span>
                    </div>
                    {message && <p className="mt-1 text-xs text-destructive">{message}</p>}
                </>
            ) : <ReadOnlyCancelLine po={po} line={line} />}
        </div>
    );
}
