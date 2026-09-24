import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder } from "../../use.po";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatIdr } from "@/lib/utils";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";

export function ApproveDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { approve, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const notify = useSetAtom(notificationAtom);
    
    useEffect(() => {
        if (open) setErrorMessage(null);
    }, [open, po.slug, po.version]);

    const submit = () => {
        approve.mutate(
            { slug: po.slug, body: { expected_version: currentVersion } },
            {
                onSuccess: (data) => {
                    onOpenChange(false);
                    notify({
                        title: "PO Disetujui",
                        message: `Nomor PO ${data.po_number} berhasil diterbitkan.`,
                    });
                },
                onError: (error) => {
                    if (error.status === 409) markStale();
                    else setErrorMessage(error.message);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-success/10 p-2.5">
                        <CheckCircle2 className="size-5 text-success" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Setujui PO
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Setujui draft PO ini. Nomor PO resmi akan diterbitkan.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                
                <div className="rounded-md border border-border p-3 text-sm">
                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-muted-foreground">Supplier:</span>
                        <span className="font-medium">{po.supplier.name}</span>
                        <span className="text-muted-foreground">Total:</span>
                        <span className="font-medium">{formatIdr(po.total_amount_idr)}</span>
                        <span className="text-muted-foreground">Item:</span>
                        <span className="font-medium">{po.item_count} baris</span>
                    </div>
                </div>

                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button size="sm" variant="default" disabled={approve.isPending || isReloading} onClick={submit}>
                        {approve.isPending ? "Memproses..." : "Setujui"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
