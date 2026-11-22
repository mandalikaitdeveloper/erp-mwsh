import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api";
import { purchaseTrackingKeys } from "../tracking.queries";

/** Pending view of the list route: the list region as a skeleton, so a slow loader never looks like an empty list. */
export function TrackingListPending() {
    return (
        <div role="status" aria-label="Memuat daftar PO" className="flex w-full flex-col gap-4">
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-9 w-48" />
            <div className="flex flex-col gap-2">
                {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
            </div>
        </div>
    );
}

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
