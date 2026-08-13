import { useParams } from "@tanstack/react-router";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderDetail } from "./po-detail";

export function PurchaseOrderDetailPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/" });
    const { data, isLoading, isError, refetch } = usePurchaseOrderDetail(slug);

    if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
    if (isError || !data) {
        return (
            <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-destructive">Gagal memuat PO.</p>
                <button onClick={() => refetch()}>Coba lagi</button>
            </div>
        );
    }
    return (
        <div className="flex w-full flex-col gap-5">
            <PurchaseOrderDetail po={data} />
        </div>
    );
}