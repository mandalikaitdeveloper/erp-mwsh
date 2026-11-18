import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { purchaseTrackingKeys } from "../tracking.queries";

export function TrackingRoutePending() {
    return <div role="status" className="py-16 text-center text-sm text-muted-foreground">Memuat Pelacakan PO...</div>;
}

export function TrackingRouteError({ error }: ErrorComponentProps) {
    const queryClient = useQueryClient();
    const router = useRouter();
    const denied = error instanceof ApiClientError && error.status === 403;
    const retry = async () => {
        await queryClient.resetQueries({ queryKey: purchaseTrackingKeys.all });
        await router.invalidate();
    };
    return (
        <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm font-semibold">{denied ? "Akses Pelacakan PO tidak tersedia" : "Gagal memuat Pelacakan PO"}</p>
            <p className="text-xs text-muted-foreground">
                {denied ? error.message : "Silakan coba lagi. Jika masalah berlanjut, hubungi administrator."}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void retry()}>Coba lagi</Button>
        </div>
    );
}
