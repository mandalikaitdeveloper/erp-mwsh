import { archivedFgForecastActive } from "../history-context";
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ForecastHistoryStoredRowDTO, ResponseForecastHistoryRowsDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastHistoryCompleteContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { DataTable } from "@/components/ui/table/data";
import { Button } from "@/components/ui/button";
import { getForecastColumns } from "../../components/columns";
import { getForecastOthersColumns } from "../../others/components/columns";
import { getForecastRmColumns } from "../../rm/components/columns";
import { getRmRecommendationColumns } from "../../rm/components/recommendation-columns";
import { deriveOpenPoPeriods } from "../../rm/open-po-periods";
import { getLegacyHistoryColumns } from "./legacy-columns";

const noop = () => {};
export function capturedPeriods(context: ForecastHistoryCompleteContextDTO) {
    return Array.from({ length: context.horizon }, (_, offset) => {
        const index = context.year * 12 + context.month - 1 + offset;
        return { month: index % 12 + 1, year: Math.floor(index / 12) };
    });
}

type TableProps = {
    response: ResponseForecastHistoryRowsDTO;
    group?: "FFO" | "FP_IMPORT" | "FP_LOCAL";
    onPage: (page: number) => void;
    onTake: (take: number) => void;
    onDetail: (row: ForecastHistoryStoredRowDTO) => void;
    onColumns: (columns: string[]) => void;
};

export function ArchiveTable(props: TableProps) {
    const { response, onPage, onTake } = props;
    const expectedKind = response.context.state === "LEGACY_INCOMPLETE" ? response.context.scope === "RM" ? "LEGACY_RM" : "LEGACY_FG" : response.context.scope === "RM" ? "RM" : "FG";
    if (response.items.some((row) => row.payload.kind !== expectedKind)) return <p className="text-destructive">Payload arsip tidak sesuai kelengkapan periode. Data historis tidak tersedia.</p>;
    if (response.context.state === "LEGACY_INCOMPLETE") return <DataTable tableId="forecast-history-legacy" columns={getLegacyHistoryColumns()} data={response.items} page={response.page} pageSize={response.take} total={response.total} onPageChange={onPage} onPageSizeChange={onTake} getRowId={(row) => row.entity_key} />;
    if (response.context.state !== "COMPLETE") return <p className="text-destructive">Periode ini bukan arsip.</p>;
    return response.context.scope === "RM" ? <RmArchiveTable {...props} context={response.context} /> : <FgArchiveTable {...props} context={response.context} />;
}

function FgArchiveTable({ response, context, onPage, onTake, onColumns }: TableProps & { context: ForecastHistoryCompleteContextDTO }) {
    const rows = response.items.flatMap((row) => row.payload.kind === "FG" ? [row.payload.forecast] : []);
    const periods = capturedPeriods(context);
    const { captured_settings: settings } = context;
    const columns = useMemo(() => {
        const options = { periods, readOnly: true, onRunRow: noop, onResetRow: noop, onEditSafetyRatio: noop, salesHistoryMonths: settings.sales_history_months ?? undefined, safetyWindowMonths: settings.safety_window_months ?? undefined, fgForecastActive: archivedFgForecastActive(context), showGrowth: settings.forecast_method === "PERCENTAGE", showPercentages: settings.forecast_method === "PERCENTAGE", growthByPeriod: new Map(context.growth.map((item) => [`${item.year}-${item.month}`, item.value])) };
        const base = context.scope === "FG_OTHERS" ? getForecastOthersColumns({ ...options, onEditBase: noop, salesHistoryMonths: settings.sales_history_months, safetyWindowMonths: settings.safety_window_months }) : getForecastColumns(options);
        return settings.sales_history_months === null ? base.filter((column) => column.id !== "sales-history") : base;
    }, [context, settings, periods]);
    return <DataTable tableId={`forecast-history-${context.scope}`} columns={columns} data={rows} page={response.page} pageSize={response.take} total={response.total} onPageChange={onPage} onPageSizeChange={onTake} onVisibleColumnIdsChange={onColumns} getRowId={(row: ResponseForecastDTO) => row.fg_slug} />;
}

function RmArchiveTable({ response, context, group, onPage, onTake, onDetail, onColumns }: TableProps & { context: ForecastHistoryCompleteContextDTO }) {
    const rows = response.items.flatMap((row) => row.payload.kind === "RM" ? [row.payload.forecast] : []);
    const periods = capturedPeriods(context);
    const findStored = (row: ResponseForecastRmDTO) => response.items.find((item) => item.payload.kind === "RM" && item.payload.forecast.rm_slug === row.rm_slug);
    const detail = (row: ResponseForecastRmDTO) => { const stored = findStored(row); if (stored) onDetail(stored); };
    const options = { periods, readOnly: true, planningMode: Boolean(group) || context.source === "FG_BOM", fgForecastActive: context.source === "FG_BOM", onRunRow: noop, onResetRow: noop, onEditSafetyRatio: noop, onWorkOrder: detail, onOpenPoCell: detail, onEditHorizon: noop, salesHistoryMonths: context.captured_settings.sales_history_months ?? undefined, safetyWindowMonths: context.captured_settings.safety_window_months ?? undefined, openPoPeriods: context.po_months === null ? [] : deriveOpenPoPeriods(rows.map((row) => row.open_po_monthly), context, context.po_months) };
    const base = group ? getRmRecommendationColumns(options) : getForecastRmColumns(options);
    const detailColumn: ColumnDef<ResponseForecastRmDTO> = { id: "captured-details", header: "Rincian arsip", cell: ({ row }) => <Button size="sm" variant="outline" onClick={() => detail(row.original)}>PO / WO tersimpan</Button> };
    const columns = [...base.filter((column) => !(context.captured_settings.sales_history_months === null && column.id === "sales-history") && !(context.captured_settings.safety_window_months === null && column.id === "recipe_safety_stock_avg")), detailColumn];
    return <DataTable tableId={`forecast-history-rm-${group ?? "master"}`} columns={columns} data={rows} page={response.page} pageSize={response.take} total={response.total} onPageChange={onPage} onPageSizeChange={onTake} onVisibleColumnIdsChange={onColumns} getRowId={(row: ResponseForecastRmDTO) => row.rm_slug} />;
}
