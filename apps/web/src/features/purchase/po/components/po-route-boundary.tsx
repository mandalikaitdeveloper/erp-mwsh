import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { purchasePoKeys } from "../po.queries";

export function PurchaseOrderRoutePending() {
    return <div role="status" className="py-16 text-center text-sm text-muted-foreground">Memuat Pesanan Pembelian (PO)...</div>;
}

export function PurchaseOrderRouteError({ error }: ErrorComponentProps) {
    const queryClient = useQueryClient();
    const router = useRouter();
    const retry = async () => {
        await queryClient.resetQueries({ queryKey: purchasePoKeys.all });
        await router.invalidate();
    };
    return <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm font-semibold">{error instanceof ApiClientError && error.status === 403 ? "Akses Pesanan Pembelian (PO) tidak tersedia" : "Gagal memuat Pesanan Pembelian (PO)"}</p>
        <p className="text-xs text-muted-foreground">
            {error instanceof ApiClientError && error.status === 403
                ? error.message
                : "Silakan coba lagi. Jika masalah berlanjut, hubungi administrator."}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void retry()}>Coba lagi</Button>
    </div>;
}
