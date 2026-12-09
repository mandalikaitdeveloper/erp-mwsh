import { Skeleton } from "@/components/ui/skeleton";
import type { ResponseItemStockCardDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { stockQtyText } from "@/features/warehouse/stock/stock/components/stock-columns";
import type { ItemStockCardType } from "../card.service";

/**
 * The summary line above the table (BR16, ui.md → Kartu Stok summary). It covers the whole range, so it stays the same
 * on every page. Saldo awal + Masuk − Keluar = Saldo akhir.
 */
export function CardSummary({ type, summary }: { type: ItemStockCardType; summary: ResponseItemStockCardDTO["summary"] }) {
    const fmt = (value: number) => stockQtyText(value, type);
    return (
        <p data-testid="card-summary" className="text-sm font-semibold tabular-nums text-foreground">
            {`Saldo awal ${fmt(summary.opening_qty)} · Masuk ${fmt(summary.in_qty)} · Keluar ${fmt(summary.out_qty)} · Saldo akhir ${fmt(summary.closing_qty)}`}
        </p>
    );
}

/** The summary line while the first read waits. The busy state covers this region only (DS-M04). */
export function CardSummarySkeleton() {
    return (
        <div role="status" aria-label="Memuat ringkasan saldo">
            <Skeleton className="h-5 w-full max-w-md" />
        </div>
    );
}
