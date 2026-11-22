import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RouteError } from "@/components/route-error";
import { ApiClientError } from "@/lib/api";
import { warehouseTransferKeys } from "../transfer.queries";

export function TransferRouteError({ error, reset }: { error: unknown; reset: () => void }) {
    const queryClient = useQueryClient();
    const router = useRouter();
    const retry = async () => {
        await queryClient.resetQueries({
            queryKey: warehouseTransferKeys.all,
            type: "all",
            predicate: (query) => query.state.status === "error",
        });
        await router.invalidate();
        reset();
    };

    if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) {
        return <RouteError error={error} reset={() => void retry()} />;
    }

    return (
        <Alert variant="destructive" className="flex flex-col items-start gap-3">
            <AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
            <Button type="button" variant="outline" size="sm" onClick={() => { void retry(); }}>Coba Lagi</Button>
        </Alert>
    );
}
