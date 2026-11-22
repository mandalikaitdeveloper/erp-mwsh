import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RouteError } from "@/components/route-error";
import { ApiClientError } from "@/lib/api";

export function TransferRouteError({ error, reset }: { error: unknown; reset: () => void }) {
    if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) {
        return <RouteError error={error} reset={reset} />;
    }

    return (
        <Alert variant="destructive" className="flex flex-col items-start gap-3">
            <AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
            <Button type="button" variant="outline" size="sm" onClick={reset}>Coba Lagi</Button>
        </Alert>
    );
}
