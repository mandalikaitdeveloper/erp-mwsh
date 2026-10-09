import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

export function SafetyStockPending() {
    return (
        <Card className="rounded-md border-border p-4 shadow-none md:p-6" role="status">
            <span className="sr-only">Memuat data Safety Stock…</span>
            <TableSkeleton />
        </Card>
    );
}

export function SafetyStockRouteError({ error, reset }: { error: unknown; reset: () => void }) {
    const message = error instanceof Error ? error.message : "Gagal memuat data Safety Stock.";
    return (
        <Card role="alert" className="rounded-md border-destructive/25 bg-destructive/5 p-6 shadow-none">
            <div className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                    <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden />
                    <div>
                        <h3 className="text-sm font-semibold text-destructive">Safety Stock Gagal Dimuat</h3>
                        <p className="text-xs text-muted-foreground">{message}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        className="border-border text-xs font-medium shadow-none"
                        onClick={reset}
                    >
                        Coba lagi
                    </Button>
                </div>
            </div>
        </Card>
    );
}
