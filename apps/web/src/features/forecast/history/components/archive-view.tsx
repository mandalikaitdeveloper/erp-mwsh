import { archivedFgForecastActive } from "../history-context";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Download, Printer } from "lucide-react";
import type { QueryForecastHistoryDTO, ForecastHistoryStoredRowDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastHistoryContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import { isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { useHistoryRows } from "../use.history";
import * as historyService from "../history.service";
import { downloadCsv, printForecast, printForecastOthers } from "../../components/forecast-print";
import { renderRmPlanningReport, visibleRmPlanningColumns } from "../../rm/planning-report";
import { HistoryBanner } from "./history-banner";
import { ArchiveTable, capturedPeriods } from "./archive-table";
import { CapturedDetails } from "./captured-details";
import { archiveReportQuery, renderLegacyHistoryReport } from "./history-report";

export function ArchiveView({ context, filters = {}, onFilters }: {
    context: ForecastHistoryContextDTO;
    filters?: QueryForecastHistoryDTO;
    onFilters: (patch: QueryForecastHistoryDTO) => void;
}) {
    const permission = usePermissions();
    const allowed = permission.has(context.scope === "RM" ? PERMISSIONS.forecastRm.read : PERMISSIONS.forecast.read);
    const archiveId = context.state === "LIVE" ? undefined : context.archive_id;
    const { data, isLoading, isError } = useHistoryRows(archiveId, filters, allowed);
    const [detail, setDetail] = useState<ForecastHistoryStoredRowDTO | null>(null);
    const [columnIds, setColumnIds] = useState<string[]>([]);
    const setError = useSetAtom(errorAtom);
    const csv = useMutation<Blob, ApiClientError, QueryForecastHistoryDTO>({ mutationFn: (query) => historyService.exportCsv(archiveId ?? "", query) });
    if (!allowed) return <p className="text-destructive">Anda tidak memiliki akses untuk scope arsip ini.</p>;
    if (context.state === "LIVE") return <p>Periode ini belum diarsipkan.</p>;
    const exportCsv = async () => {
        try {
            const { page: _page, take: _take, ...exportFilters } = filters;
            const blob = await csv.mutateAsync({ ...exportFilters, export_columns: context.state === "COMPLETE" ? columnIds.filter(context.scope === "RM" ? (id) => visibleRmPlanningColumns([id]).length > 0 : isForecastReportColumnId).join(",") || undefined : undefined });
            downloadCsv(blob, `forecast-archive-${context.scope}-${context.year}-${context.month}.csv`);
        } catch (error) { setError({ message: error instanceof Error ? error.message : "Gagal mengekspor arsip" }); }
    };
    const print = () => {
        if (!data) return;
        if (context.state === "COMPLETE" && context.scope !== "RM") {
            const rows = data.items.flatMap((row) => row.payload.kind === "FG" ? [row.payload.forecast] : []);
            const options = { history: context, periods: capturedPeriods(context), fgForecastActive: archivedFgForecastActive(context), safetyWindowMonths: context.captured_settings.safety_window_months ?? undefined, columnIds: columnIds.filter(isForecastReportColumnId) };
            const opened = context.scope === "FG_OTHERS" ? printForecastOthers(rows, options) : printForecast(rows, options);
            if (!opened) setError({ message: "Izinkan pop-up untuk mencetak arsip" });
            return;
        }
        const html = context.state === "LEGACY_INCOMPLETE" ? renderLegacyHistoryReport(data.items)
            : renderRmPlanningReport(data.items.flatMap((row) => row.payload.kind === "RM" ? [row.payload.forecast] : []), archiveReportQuery(context, filters), columnIds, undefined, context);
        const popup = window.open("", "_blank");
        if (!popup) { setError({ message: "Izinkan pop-up untuk mencetak arsip" }); return; }
        popup.opener = null;
        popup.document.write(html); popup.document.close(); popup.focus();
    };
    return <div className="flex min-w-0 w-full flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold tracking-tight">Arsip Periode</h1><Button variant="outline" asChild><Link to="/forecast/history" search={{}}>Daftar arsip</Link></Button></div>
        <HistoryBanner context={context} />
        <Card className="min-w-0 border-border shadow-none"><CardContent className="space-y-4 p-4 md:p-6">
            <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1"><label htmlFor="archive-search" className="mb-1 block text-[10px] font-extrabold uppercase text-muted-foreground">Cari dalam arsip</label><Input id="archive-search" value={filters.search ?? ""} placeholder="Kode atau nama tersimpan" onChange={(event) => onFilters({ search: event.target.value || undefined, page: 1 })} /></div>
                {context.scope === "RM" && <><Select value={filters.group ?? "ALL"} onValueChange={(value) => onFilters({ group: value === "ALL" ? undefined : value === "FFO" || value === "FP_IMPORT" || value === "FP_LOCAL" ? value : undefined, page: 1 })}><SelectTrigger aria-label="Grup arsip" className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">Master RM / Semua</SelectItem><SelectItem value="FFO">FFO</SelectItem><SelectItem value="FP_IMPORT">FP Import</SelectItem><SelectItem value="FP_LOCAL">FP Local</SelectItem></SelectContent></Select><Select value={filters.visibility ?? "ALL"} onValueChange={(value) => onFilters({ visibility: value === "VISIBLE" || value === "HIDDEN" ? value : "ALL", page: 1 })}><SelectTrigger aria-label="Visibilitas saat capture" className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">Semua baris</SelectItem><SelectItem value="VISIBLE">Terlihat saat capture</SelectItem><SelectItem value="HIDDEN">Tersembunyi saat capture</SelectItem></SelectContent></Select></>}
                <Select value={filters.sortBy ?? "code"} onValueChange={(value) => onFilters({ sortBy: value === "need_produce" ? value : "code", page: 1 })}><SelectTrigger aria-label="Urutan arsip" className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="code">Kode</SelectItem><SelectItem value="need_produce">Kebutuhan</SelectItem></SelectContent></Select><Select value={filters.sortOrder ?? "asc"} onValueChange={(value) => onFilters({ sortOrder: value === "desc" ? value : "asc", page: 1 })}><SelectTrigger aria-label="Arah urutan" className="w-28"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="asc">Naik</SelectItem><SelectItem value="desc">Turun</SelectItem></SelectContent></Select>
                <Button variant="outline" disabled={csv.isPending || isLoading || isError} onClick={() => void exportCsv()}><Download className="size-4" /> CSV</Button><Button variant="outline" disabled={!data?.items.length || (context.state === "COMPLETE" && columnIds.length === 0)} onClick={print}><Printer className="size-4" /> PDF halaman ini</Button>
            </div>
            {isLoading ? <p className="text-sm text-muted-foreground">Memuat arsip…</p> : isError ? <p className="text-sm text-destructive">Arsip tidak dapat dimuat. Data historis tidak diganti dengan nilai sekarang.</p> : data ? <ArchiveTable response={data} group={filters.group} onPage={(page) => onFilters({ page })} onTake={(take) => onFilters({ take, page: 1 })} onDetail={setDetail} onColumns={setColumnIds} /> : null}
        </CardContent></Card>
        <CapturedDetails row={detail} context={context} onClose={() => setDetail(null)} />
    </div>;
}
