import { useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import type { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { formatRmQuantity } from "../recommendation-state";
import { WorkOrderReviewCell } from "./recommendation-columns";
import { DirectPriority, PriorityCell } from "./priority-controls";

function subscribe(listener: () => void) {
    window.addEventListener("resize", listener);
    return () => window.removeEventListener("resize", listener);
}

export function useCardLayout() {
    return useSyncExternalStore(subscribe, () => window.innerWidth < 1024, () => false);
}

type CardSelection = {
    rows: ResponseForecastRmDTO[];
    selection: ReturnType<typeof useTableReportSelection>;
};

function select({ rows, selection }: CardSelection, value: boolean) {
    selection.onRowSelectionChange(previous => {
        const next = {...previous};
        for (const row of rows) next[row.item_id] = value;
        return next;
    });
}

export function SelectPage({ rows, selection }: CardSelection) {
    const all = rows.every(row => selection.rowSelection[row.item_id]);
    return <Button variant="ghost" size="sm" aria-label={all ? "Batalkan pilihan halaman ini" : undefined} aria-description="Hanya RM di halaman ini"
        className="ml-auto h-11 px-1 text-xs text-primary" onClick={() => select({ rows, selection }, !all)}>
        {all ? "Batalkan" : "Pilih Semua"}
    </Button>;
}

export function RmRecommendationCards({rows, selection, onDetail, onWorkOrder, compact, failures}: CardSelection & {
    failures?: ReadonlyMap<number, string>;
    compact: boolean;
    onDetail: (id:string) => void;
    onWorkOrder: (row: ResponseForecastRmDTO) => void;
}) {
    return <div>
        <div className={cn("grid gap-3",!compact && "md:grid-cols-2")}>
            {rows.map(row => {
                const checked = !!selection.rowSelection[row.item_id];
                const failure = row.work_order_id == null ? undefined : failures?.get(row.work_order_id);
                const qty = row.work_order_quantity == null ? "Buat WO" : formatRmQuantity(row.work_order_quantity);
                const target = row.work_order_id != null && row.work_order_version != null
                    ? {work_order_id:row.work_order_id,expected_version:row.work_order_version} : undefined;
                return <article key={row.item_id} className={cn("relative min-w-0 rounded-lg border bg-card text-xs",
                    compact ? "px-2 py-1" : "px-3 py-2", checked && "border-primary bg-muted/60 ring-1 ring-primary")}>
                    <div className="flex items-start gap-2">
                        <label className="relative z-10 -ml-2 grid size-11 shrink-0 cursor-pointer place-items-center">
                            <Checkbox aria-label={`Pilih ${row.sku}`} checked={checked} onCheckedChange={value => select({ rows: [row], selection }, value === true)}/>
                        </label>
                        <div className="min-w-0 flex-1 py-1 [overflow-wrap:anywhere]">
                            <strong className="text-sm">{row.name}</strong>
                            <p className="text-[10px] font-medium text-muted-foreground">{[row.sku,row.item_type,row.uom].filter(Boolean).join(" · ")}</p>
                        </div>
                        <div className="pt-1"><WorkOrderReviewCell responsive row={row} readOnly/></div>
                    </div>
                    {row.planning && !row.planning.supplier_priority_valid && <p className="text-destructive">Supplier prioritas tidak valid</p>}
                    {failure && <p role="alert" className="text-destructive [overflow-wrap:anywhere]">{failure}</p>}
                    <dl className={cn("grid grid-cols-3 divide-x text-right tabular-nums [&_dt]:text-[9px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:text-muted-foreground [&_dd]:font-bold [&_dd]:[overflow-wrap:anywhere]",
                        compact ? "text-sm" : "my-3 text-base")}>
                        <div className="pr-2"><dt>Net Stock</dt><dd className={cn(row.net_stock < 0 && "text-destructive")}>{formatRmQuantity(row.net_stock)}</dd></div>
                        <div className="pr-2"><dt>Rekomendasi</dt><dd>{row.planning ? formatRmQuantity(row.planning.recommendation_quantity) : "—"}</dd></div>
                        <div><dt>Qty WO</dt><dd><Can perm={PERMISSIONS.forecastRm.workOrderWrite} fallback={row.work_order_quantity == null ? "—" : qty}>
                            <Button variant="link" className="relative z-10 h-auto min-h-6 max-w-full whitespace-normal p-0 text-[inherit] font-bold after:absolute after:-inset-y-2" onClick={() => onWorkOrder(row)}>{qty}</Button>
                        </Can></dd></div>
                    </dl>
                    <div className="flex items-center justify-between gap-1 border-t pt-1">
                        <Button variant="link" size="sm" aria-label={`Lihat rincian ${row.sku}`} data-rm-detail={row.item_id}
                            className="static h-11 gap-0 px-0 text-xs after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
                            onClick={() => onDetail(row.item_id)}>Lihat Rincian<ChevronRight/></Button>
                        <div className="relative z-10">{target
                            ? <DirectPriority subject={row.sku} priority={row.work_order_priority} targets={[target]}/>
                            : row.work_order_id == null ? "Tanpa WO" : <PriorityCell responsive priority={row.work_order_priority}/>}</div>
                    </div>
                </article>;
            })}
        </div>
    </div>;
}
