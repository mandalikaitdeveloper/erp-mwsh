import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";

/** One empty case of the Kartu Stok: a headline in sentence case with its own text (DS-G06). */
export function CardEmptyText({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">{children}</p>
        </div>
    );
}

interface CardLoadErrorProps {
    error: unknown;
    disabled: boolean;
    onRetry: () => void;
}

/** The load failure of the Kartu Stok: an `Alert` with a retry action. A rate limit has its own hint (ui.md → States). */
export function CardLoadError({ error, disabled, onRetry }: CardLoadErrorProps) {
    const rateLimited = error instanceof ApiClientError && error.status === 429;
    return (
        <Alert variant="destructive" className="rounded-md">
            <AlertTitle>Kartu stok gagal dimuat. Coba lagi.</AlertTitle>
            <AlertDescription>
                <p>{rateLimited ? "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." : "Periksa koneksi, lalu coba lagi."}</p>
                <Button variant="outline" size="sm" disabled={disabled} onClick={onRetry}>Coba Lagi</Button>
            </AlertDescription>
        </Alert>
    );
}

/** The status of a Warehouse that holds no balance row of the item (404 `STOCK_LOCATION_NOT_FOUND`). The choice sits below it. */
export function CardLocationNotFound() {
    return (
        <Alert variant="destructive" className="rounded-md">
            <AlertTitle>Gudang tidak ditemukan.</AlertTitle>
            <AlertDescription>Pilih gudang yang punya stok item ini.</AlertDescription>
        </Alert>
    );
}
