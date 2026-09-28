import { useParams } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderDetail } from "./po-detail";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";

export function PurchaseOrderDetailPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/" });
    const { data, isLoading, isError, refetch } = usePurchaseOrderDetail(slug);

    if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
    if (isError || !data) {
        return (
            <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-destructive">Gagal memuat PO.</p>
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                    Coba lagi
                </Button>
            </div>
        );
    }
    return (
        <PurchaseOrderCapabilityGuard category={data.category} capability="read">
            <div className="flex w-full flex-col gap-5">
                <PurchaseOrderDetail po={data} />
            </div>
        </PurchaseOrderCapabilityGuard>
    );
}
