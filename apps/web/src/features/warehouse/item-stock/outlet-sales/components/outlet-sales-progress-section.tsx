import type { ResponseItemStockSalesImportStatusDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Progress } from "@/components/ui/progress";
import { OUTLET_SALES_STATE_LABEL } from "../outlet-sales.labels";

interface Props {
    status: ResponseItemStockSalesImportStatusDTO;
}

/**
 * Step 3 of the wizard: the job runs as one unit, so the status has no row count (BR91: the whole file posts or nothing does).
 * The bar is full and pulses; the state text says if the job waits or runs.
 */
export function OutletSalesProgressSection({ status }: Props) {
    return (
        <section className="grid gap-3 rounded-lg border border-border bg-card p-4" aria-live="polite">
            <h2 className="text-sm font-semibold text-foreground">3. Jalankan</h2>
            <Progress value={100} className="animate-pulse" aria-label="Progres impor" />
            <p>{OUTLET_SALES_STATE_LABEL[status.state]}</p>
        </section>
    );
}
