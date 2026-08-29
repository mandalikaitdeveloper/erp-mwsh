import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder } from "../../use.po";

export function OrderDialog({
    open,
    onOpenChange,
    slug,
    version,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    version: number;
}) {
    const { order, refreshAfterConflict } = useActionPurchaseOrder();
    const [currentVersion, setCurrentVersion] = useState(version);
    const [isStale, setIsStale] = useState(false);
    const [isReloading, setIsReloading] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const reloadRequest = useRef(0);

    useEffect(() => {
        if (open) {
            setCurrentVersion(version);
            setIsStale(false);
            setIsReloading(false);
            setErrorMessage(null);
        }
        reloadRequest.current += 1;
    }, [open, slug, version]);

    useEffect(() => () => {
        reloadRequest.current += 1;
    }, []);

    const submit = () => {
        order.mutate(
            { slug, body: { expected_version: currentVersion } },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    if (error.status === 409) setIsStale(true);
                    else setErrorMessage(error.message);
                },
            },
        );
    };

    const reload = async () => {
        const request = ++reloadRequest.current;
        setIsReloading(true);
        try {
            const latest = await refreshAfterConflict(slug);
            if (request === reloadRequest.current) {
                setCurrentVersion(latest.version);
                setIsStale(false);
            }
        } catch {
            if (request === reloadRequest.current) setIsStale(true);
        } finally {
            if (request === reloadRequest.current) setIsReloading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Send className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Terbitkan PO
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Terbitkan draft PO ini dan beri nomor resmi. Aksi ini membutuhkan izin{" "}
                            <code className="font-mono">purchase:po:order</code>.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && (
                    <div role="alert" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">
                        Data PO sudah berubah. Muat ulang data sebelum mencoba lagi.
                        <Button type="button" variant="outline" size="sm" className="ml-3" disabled={isReloading} onClick={() => void reload()}>
                            Muat Ulang Data
                        </Button>
                    </div>
                )}
                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button size="sm" disabled={order.isPending || isReloading} onClick={submit}>
                        {order.isPending ? "Memproses..." : "Terbitkan"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
