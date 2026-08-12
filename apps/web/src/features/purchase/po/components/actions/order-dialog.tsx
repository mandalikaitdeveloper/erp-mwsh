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
    const { order } = useActionPurchaseOrder();

    const submit = () => {
        order.mutate(
            { slug, body: { expected_version: version } },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Order PO</DialogTitle>
                    <DialogDescription>
                        Terbitkan draft PO ini dan beri nomor resmi. Aksi ini membutuhkan izin{" "}
                        <code className="font-mono">purchase:po:order</code>.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button size="sm" disabled={order.isPending} onClick={submit}>
                        {order.isPending ? "Memproses..." : "Order"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}