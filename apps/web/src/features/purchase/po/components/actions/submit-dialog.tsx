import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder, useDecisionIdempotencyKey } from "../../use.po";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function SubmitDialog({
    open,
    onOpenChange,
    slug,
    version,
    destinationWarehouseSlug,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    version: number;
    destinationWarehouseSlug?: string | null;
}) {
    const { submit: submitPurchaseOrder, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug, version, refreshAfterConflict });
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    useEffect(() => {
        if (open) setErrorMessage(null);
    }, [open, slug, version]);

    const decisionKey = useDecisionIdempotencyKey(open);

    const submit = () => {
        submitPurchaseOrder.mutate(
            { slug, body: { expected_version: currentVersion, idempotency_key: decisionKey.keyFor(`${slug}:${currentVersion}`) } },
            {
                onSuccess: () => {
                    decisionKey.reset();
                    onOpenChange(false);
                },
                onError: (error) => {
                    if (error.status === 409) markStale();
                    else setErrorMessage(error.message);
                },
            },
        );
    };

    const hasWarehouse = Boolean(destinationWarehouseSlug);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Send className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Ajukan Approval
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Ajukan draft PO ini ke Kepala Purchasing. Nomor PO terbit setelah approval.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                {!hasWarehouse && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" />
                        <AlertDescription className="text-xs">
                            Pilih gudang tujuan sebelum mengajukan approval.
                        </AlertDescription>
                    </Alert>
                )}
                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button size="sm" disabled={submitPurchaseOrder.isPending || isReloading || !hasWarehouse} onClick={submit}>
                        {submitPurchaseOrder.isPending ? "Memproses..." : "Ajukan approval"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
