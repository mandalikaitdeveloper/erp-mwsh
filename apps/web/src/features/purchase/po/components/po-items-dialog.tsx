import { useState, type ReactNode } from "react";
import { ChevronRight, List, Loader2 } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { usePurchaseOrderDetail } from "../use.po";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderItemsSummary } from "./po-detail-items";
import { PurchaseOrderItemsTotals } from "./po-items-totals";
import { PurchaseOrderLinesTable } from "./po-lines-table";

const NO_CORRECTIONS = { lineSlugs: [], chargeIndexes: [] };

const itemsButtonLabel = (po: ResponsePurchaseOrderDTO) =>
    `Lihat ${po.item_count} item PO ${formatPoNumberLabel(po)}${po.single_item_name ? `: ${po.single_item_name}` : ""}`;

/** The name of the only item, or the count. An older server sends no name. */
const itemsButtonText = (po: ResponsePurchaseOrderDTO) => po.single_item_name || `${po.item_count} item`;

/** A long item name wraps inside the button instead of stretching the column. */
const ITEM_NAME_BUTTON_CLASS = "h-auto w-max max-w-40 whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] sm:max-w-52";

/** Opens and closes the items below the row, like the button "Materials" of the recipe list. */
export function PurchaseOrderItemsToggle({ po, expanded, onToggle }: { po: ResponsePurchaseOrderDTO; expanded: boolean; onToggle: () => void }) {
    return (
        <Button
            type="button" variant="outline" size="sm" className={cn("gap-1.5 text-xs font-bold", po.single_item_name && ITEM_NAME_BUTTON_CLASS)}
            aria-expanded={expanded} aria-label={itemsButtonLabel(po)} onClick={onToggle}
        >
            {itemsButtonText(po)}
            <ChevronRight aria-hidden className={cn("size-3 transition-transform", expanded && "rotate-90")} />
        </Button>
    );
}

/** The open row of the PO list. It loads the items when it mounts, so a closed row sends no request. */
export function PurchaseOrderItemsRow({ po }: { po: ResponsePurchaseOrderDTO }) {
    return (
        // The table can be wider than its scroll box: size the panel by the visible width (`@container` of the list) and keep it in view.
        <div className="sticky left-2 max-w-[calc(100cqw-1.25rem)] overflow-hidden rounded-md border border-border bg-card contain-inline-size">
            <PurchaseOrderItemsContent slug={po.slug} className="px-4">
                {(detail) => (
                    <>
                        <PurchaseOrderItemsSummary po={detail} corrected={NO_CORRECTIONS} canEdit={false} compact label={`Item PO ${formatPoNumberLabel(po)}`} />
                        <PurchaseOrderItemsTotals po={detail} label={`Total PO ${formatPoNumberLabel(po)}`} />
                    </>
                )}
            </PurchaseOrderItemsContent>
        </div>
    );
}

export function PurchaseOrderItemsDialog({ po }: { po: ResponsePurchaseOrderDTO }) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="outline" size="sm"
                    aria-label={itemsButtonLabel(po)}
                    className={cn("h-7 gap-1.5 border-info/25 px-2 text-xs text-info hover:bg-info/10", po.single_item_name && ITEM_NAME_BUTTON_CLASS)}
                >
                    <List className="size-3.5" aria-hidden />
                    {itemsButtonText(po)}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-6xl">
                <DialogHeader>
                    <DialogTitle>Item PO {formatPoNumberLabel(po)}</DialogTitle>
                    <DialogDescription>{po.supplier.name} · {po.item_count} item</DialogDescription>
                </DialogHeader>
                {open && (
                    <PurchaseOrderItemsContent slug={po.slug}>
                        {(detail) => <PurchaseOrderLinesTable items={detail.items} currency={detail.currency} totals={detail} charges={detail.charges} />}
                    </PurchaseOrderItemsContent>
                )}
            </DialogContent>
        </Dialog>
    );
}

function PurchaseOrderItemsContent({ slug, className, children }: {
    slug: string;
    /** Spacing of the loading and empty texts. */
    className?: string;
    children: (detail: ResponsePurchaseOrderDTO) => ReactNode;
}) {
    const detail = usePurchaseOrderDetail(slug);
    return (
        <>
            {detail.isPending && (
                <p role="status" className={cn("flex items-center gap-2 py-6 text-sm text-muted-foreground", className)}>
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Memuat item PO…
                </p>
            )}
            {detail.isError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/25 p-4">
                    <p className="text-sm text-destructive">Gagal memuat item PO.</p>
                    <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>Coba lagi</Button>
                </div>
            )}
            {!detail.isError && detail.data && (
                (detail.data.items ?? []).length > 0
                    ? children(detail.data)
                    : <p className={cn("py-6 text-sm text-muted-foreground", className)}>Belum ada item pada PO ini.</p>
            )}
        </>
    );
}
