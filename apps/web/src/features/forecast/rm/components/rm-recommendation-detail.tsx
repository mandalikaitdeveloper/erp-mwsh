import { useMemo, useState } from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { RmNoteDialog } from "../note/components/rm-note-dialog";
import { RmNoteHistoryDialog } from "../note/components/rm-note-history-dialog";
import { ForecastModelSummary } from "@/features/forecast/components/forecast-model-summary";
import { formatRmQuantity, planningNeedCells } from "../recommendation-state";
import { workOrderWriteReason } from "./priority-controls";
import { findWorkOrderPoGap, workOrderPoGapLabel } from "./work-order-po-gap";

type Period = {month:number; year:number};
type Material = ResponseForecastRmDTO;

export function useRmNoteHost(period: Period, rows: readonly Material[] | undefined) {
    const [target, setTarget] = useState<{row:Material; history:boolean}>();
    const dialogs = target && (() => {
        const row = rows?.find(item => item.item_id === target.row.item_id) ?? target.row;
        const props = {open:true, onOpenChange:(open:boolean) => { if (!open) setTarget(undefined); },
            itemId:row.item_id, name:row.name, sku:row.sku, period};
        return target.history ? <RmNoteHistoryDialog {...props}/> : <RmNoteDialog {...props} note={row.note ?? null}/>;
    })();
    return {dialogs, setTarget};
}

export function RmRecommendationDetail({row, columns, periods, openPoPeriods, unit, onClose, onReset, onNeed, showModel}: {
    row: Material; columns: ColumnDef<Material>[]; periods: Period[]; openPoPeriods: Period[];
    onNeed: (target:{row: Material; period: Period}) => void; showModel: boolean;
    unit?: ResponseRecommendationUnitDTO; onClose: () => void; onReset: (row:Material) => void;
}) {
    // Reuse the same cell renderers and permission checks, including columns hidden in the grid.
    const data = useMemo(() => [row],[row]);
    const table = useReactTable({data, columns, getCoreRowModel:getCoreRowModel()});
    const cells = table.getRowModel().rows[0]!.getAllCells();
    const field = (id: string) => {
        const cell = cells.find(item => item.column.id === id);
        if (!cell) return null;
        const column = cell.column.columnDef;
        const label = column.meta?.label ?? (typeof column.header === "string" ? column.header : "");
        return <div key={id} className="min-w-0">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</div>
            {flexRender(column.cell,cell.getContext())}
        </div>;
    };
    const planning = row.planning;
    const needs = planning && planningNeedCells(planning.monthly,periods,planning.effective_horizon,row.net_stock);
    const reason = workOrderWriteReason(unit,row.has_allocation);
    return <Sheet open onOpenChange={value => { if (!value) onClose(); }}>
        <SheetContent className="w-full gap-0 sm:max-w-xl" onCloseAutoFocus={event => {
            event.preventDefault();
            Array.from(document.querySelectorAll<HTMLElement>("[data-rm-detail]")).find(el => el.dataset.rmDetail === row.item_id)?.focus();
        }}>
            <SheetHeader className="border-b pr-12">
                <SheetTitle className="[overflow-wrap:anywhere]">Rincian RM · {row.name}</SheetTitle>
                <SheetDescription>{[row.sku,row.item_type,row.uom].filter(Boolean).join(" · ")}</SheetDescription>
                {planning && !planning.supplier_priority_valid && <p className="text-xs text-destructive">Supplier prioritas tidak valid</p>}
            </SheetHeader>
            <div className="space-y-4 p-4 text-xs [&_button]:min-h-11">
                <div className="grid grid-cols-2 gap-3">
                    {["net_stock","recommendation","workorder","work_order_priority","work_order_review","recommendation_correction"].map(field)}
                </div>
                {row.work_order_id != null && row.work_order_version != null && <Can perm={PERMISSIONS.forecastRm.workOrderWrite}>
                    <Button variant="outline" disabled={!!reason} onClick={() => onReset(row)}>Reset WO</Button>
                    {reason && <p>{reason}</p>}
                </Can>}
                <div className="border-t pt-3">{field("note")}</div>
                <section className="space-y-2 border-t pt-3">
                    <h3 className="text-sm font-bold">Needs Buy</h3>
                    <ForecastModelSummary showModel={showModel && planning?.source === "RM_ENGINE"} months={row.monthly_data}>
                    <div className="grid gap-2">
                    {!needs && <p>Planning tidak tersedia</p>}
                    {needs?.map(cell => <div key={cell.year+"-"+cell.month} className="rounded border p-2">
                        <div className="flex items-center justify-between">
                            <strong>{formatForecastPeriod(cell.month,cell.year)} · {cell.amount == null ? "—" : formatRmQuantity(cell.amount)}</strong>
                            <Can perm={PERMISSIONS.forecastRm.adjust}>
                                <Button size="sm" variant="outline" disabled={cell.locked || cell.amount == null}
                                    aria-label={`Ubah kebutuhan ${row.name} ${formatForecastPeriod(cell.month,cell.year)}`}
                                    onClick={() => onNeed({row,period:{month:cell.month,year:cell.year}})}>Ubah</Button>
                            </Can>
                        </div>
                        <p>Kebutuhan sumber {cell.source == null ? "tidak tersedia" : formatRmQuantity(cell.source)} · {cell.overridden ? "Override manual" : "Mengikuti sumber"}</p>
                        <p>{cell.inHorizon ? "Termasuk dalam horizon" : "Di luar horizon"}{cell.locked ? " · Periode terkunci" : ""}</p>
                        {cell.insufficient && <p className="text-destructive">Kebutuhan kumulatif melebihi Net Stock.</p>}
                    </div>)}
                    </div></ForecastModelSummary>
                    {field("total_need")}
                    {planning && <p>Pembanding 2 bulan pertama · {formatRmQuantity(planning.total_need_two_months)}</p>}
                </section>
                <section className="grid grid-cols-2 gap-3 border-t pt-3">
                    {["moq","lead_time","recipe_safety_stock_avg","current_stock_open_po","prodev_reservation","total_po"].map(field)}
                </section>
                <p>Net Stock = Stok − Safety Stock. Rekomendasi = Total Need − Net Stock − Total Open PO, minimal nol.</p>
                {["sales-history","open_po_monthly"].map(id => {
                    const cell = cells.find(c => c.column.id === id);
                    const header = table.getFlatHeaders().find(h => h.column.id === id);
                    return cell && header && <section key={id} className="overflow-x-auto border-t py-3">
                        <div className="mb-2 w-max">{flexRender(header.column.columnDef.header,header.getContext())}</div>
                        {flexRender(cell.column.columnDef.cell,cell.getContext())}
                    </section>;
                })}
                {openPoPeriods.map(period => {
                    const gap = findWorkOrderPoGap(row,period);
                    return gap && <p key={period.year+"-"+period.month} className="text-warning">{formatForecastPeriod(period.month,period.year)} · {workOrderPoGapLabel(gap)}</p>;
                })}
            </div>
        </SheetContent>
    </Sheet>;
}

export function useForecastRmDialogs() {
    const [runOpen, setRunOpen] = useState(false);
    const [runRow, setRunRow] = useState<ResponseForecastRmDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [unfinalizeOpen, setUnfinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastRmDTO | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastRmDTO | null>(null);
    const [bulkResetOpen, setBulkResetOpen] = useState(false);
    const [workOrderRow, setWorkOrderRow] = useState<ResponseForecastRmDTO | null>(null);
    const [historyRow, setHistoryRow] = useState<ResponseForecastRmDTO | null>(null);
    const [modelHistoryRow, setModelHistoryRow] = useState<ResponseForecastRmDTO | null>(null);

    return {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
        historyRow, setHistoryRow,
        modelHistoryRow, setModelHistoryRow,
    };
}
