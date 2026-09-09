import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { purchasePoKeys } from "../po.queries";

export function PurchaseOrderRoutePending() {
    return <div role="status" className="py-16 text-center text-sm text-muted-foreground">Memuat daftar Purchase Order...</div>;
}

export function PurchaseOrderRouteError(_props: ErrorComponentProps) {
    const queryClient = useQueryClient();
    const router = useRouter();
    const retry = async () => {
        await queryClient.resetQueries({ queryKey: purchasePoKeys.all });
        await router.invalidate();
    };
    return <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm font-semibold">Gagal memuat daftar PO</p>
        <p className="text-xs text-muted-foreground">Silakan coba lagi. Jika masalah berlanjut, hubungi administrator.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void retry()}>Coba lagi</Button>
    </div>;
}
