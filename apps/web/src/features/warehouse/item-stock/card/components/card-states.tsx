import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** One empty case of the Kartu Stok: a headline in sentence case with its own text (DS-G06). */
export function CardEmptyText({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">{children}</p>
        </div>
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
