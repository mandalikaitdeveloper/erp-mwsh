import { useState } from "react";
import { CircleAlert } from "lucide-react";
import type { ResponsePurchaseTrackingBatchDTO, ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TrackingItemCard } from "./tracking-item-card";
import type { TrackingStatusNotice } from "./tracking-status-notice";

export type TrackingItemListProps = {
    detail: ResponsePurchaseTrackingDetailDTO;
    /** `production` is the PO Tracking page (status and progress buttons, `PO Delivery` link); `delivery` is the PO Delivery page (`Kirim`). */
    view: "production" | "delivery";
    /** Tracking write grant and a writable PO state (`useTrackingWriteAccess`). */
    writable: boolean;
    /** Opens the batch dialog for a batch, or for a new batch (null). `opener` is the button used: the dialog returns focus to it. Only the `production` view uses it. */
    onEditBatch?: (item: ResponsePurchaseTrackingItemDTO, batch: ResponsePurchaseTrackingBatchDTO | null, opener: HTMLElement) => void;
    /** BR38: opens the shipment sheet for one item. Missing while a shipment save is pending: no `Kirim` shows. Only the `delivery` view uses it. */
    onShip?: (item: ResponsePurchaseTrackingItemDTO) => void;
    /** The user may send a shipment (write grant and document keys): the `PO Delivery` link then opens the form of that item. */
    canShip?: boolean;
    /** Reads the detail again (`Muat ulang` of the status notice, and after a stale status save). Only the `production` view uses it. */
    onReload?: () => Promise<unknown>;
};

/**
 * PO items as one card per item (IP-BR8). PO Tracking changes the supplier production in the card footer and leads each item
 * to PO Delivery; PO Delivery sends the shipment. A status message that needs the user to read the row again sits above the cards.
 */
export function TrackingItemList({ detail, view, writable, onEditBatch, onShip, canShip = false, onReload }: TrackingItemListProps) {
    const [notice, setNotice] = useState<TrackingStatusNotice | null>(null);
    const [reloading, setReloading] = useState(false);
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader><h2 className="text-sm font-bold text-foreground">Item PO</h2></CardHeader>
            <CardContent className="space-y-3">
                {notice !== null && (
                    <div role="alert" className="flex items-start gap-3 rounded-md border border-warning/25 bg-warning/10 p-3 text-warning">
                        <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-sm font-bold">{notice.message}</p>
                            {notice.reload && onReload && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={reloading}
                                    onClick={() => {
                                        setReloading(true);
                                        void onReload().then(() => setNotice(null), () => undefined).finally(() => setReloading(false));
                                    }}
                                >
                                    Muat ulang
                                </Button>
                            )}
                        </div>
                    </div>
                )}
                <ul aria-label="Item PO" className="m-0 flex list-none flex-col gap-3 p-0">
                    {detail.items.map((item) => (
                        <TrackingItemCard
                            key={item.slug}
                            detail={detail}
                            item={item}
                            view={view}
                            writable={writable}
                            canShip={canShip}
                            onEditBatch={onEditBatch}
                            onShip={onShip}
                            onNotice={setNotice}
                            onReload={onReload}
                            blocked={notice?.reload === true}
                        />
                    ))}
                </ul>
            </CardContent>
        </Card>
    );
}
