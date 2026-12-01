import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import type { ItemStockType } from "../stock.service";

export type StockEmptyKind = "none" | "filtered";

interface StockEmptyStateProps {
    type: ItemStockType;
    kind: StockEmptyKind;
}

interface StockLoadErrorProps {
    /** The headline of the screen: "Stok gagal dimuat. Coba lagi." for a list, "Kartu stok gagal dimuat. Coba lagi." for the Kartu Stok. */
    title: string;
    error: unknown;
    disabled: boolean;
    onRetry: () => void;
}

/** The two empty cases of the list (ui.md → States). An item with no stock is not an empty case: it shows 0. */
export function StockEmptyState({ type, kind }: StockEmptyStateProps) {
    if (kind === "filtered") {
        return (
            <div className="flex flex-col items-center gap-1 py-10 text-center">
                <p className="text-sm font-semibold text-foreground">Tidak ada item yang cocok. Ubah pencarian atau filter.</p>
            </div>
        );
    }
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">{type === "fg" ? "Belum ada item FG." : "Belum ada item RM."}</p>
            <p className="text-sm text-muted-foreground">
                {type === "fg" ? "Tambah item di menu Finish Goods." : "Tambah item di menu Raw Material."}
            </p>
        </div>
    );
}

/** The load failure of a list or of the Kartu Stok: an `Alert` with a retry action. A rate limit has its own text (ui.md → States). */
export function StockLoadError({ title, error, disabled, onRetry }: StockLoadErrorProps) {
    const rateLimited = error instanceof ApiClientError && error.status === 429;
    return (
        <Alert variant="destructive" className="rounded-md">
            <AlertTitle>{title}</AlertTitle>
            <AlertDescription>
                <p>{rateLimited ? "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." : "Periksa koneksi, lalu coba lagi."}</p>
                <Button variant="outline" size="sm" disabled={disabled} onClick={onRetry}>Coba Lagi</Button>
            </AlertDescription>
        </Alert>
    );
}
