import { useState } from "react";
import { List, Loader2 } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { usePurchaseOrderDetail } from "../use.po";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderLinesTable } from "./po-lines-table";

export function PurchaseOrderItemsDialog({ po }: { po: ResponsePurchaseOrderDTO }) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="outline" size="sm"
                    aria-label={`Lihat ${po.item_count} item PO ${formatPoNumberLabel(po)}`}
                    className="h-7 gap-1.5 border-info/25 px-2 text-xs text-info hover:bg-info/10"
                >
                    <List className="size-3.5" aria-hidden />
                    {po.item_count} item
                </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-6xl">
                <DialogHeader>
                    <DialogTitle>Item PO {formatPoNumberLabel(po)}</DialogTitle>
                    <DialogDescription>{po.supplier.name} · {po.item_count} item</DialogDescription>
                </DialogHeader>
                {open && <PurchaseOrderItemsContent slug={po.slug} />}
            </DialogContent>
        </Dialog>
    );
}

function PurchaseOrderItemsContent({ slug }: { slug: string }) {
    const detail = usePurchaseOrderDetail(slug);
    return (
        <>
            {detail.isPending && (
                <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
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
                    ? <PurchaseOrderLinesTable items={detail.data.items} currency={detail.data.currency} totals={detail.data} charges={detail.data.charges} />
                    : <p className="py-6 text-sm text-muted-foreground">Belum ada item pada PO ini.</p>
            )}
        </>
    );
}
