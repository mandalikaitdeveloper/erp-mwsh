import { useMemo, useState } from "react";
import { Search, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useAuthQuery } from "@/features/auth/use.auth";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { getFgRecommendationColumns } from "./fg-recommendation-columns";
import { useFgRecommendationState } from "../use.fg-recommendation";
import { FgRecommendationCorrectionDialog } from "./fg-recommendation-correction-dialog";
import type { ResponseFgRecommendationRowDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";
import { FORECAST_MONTH_NAMES } from "@/features/forecast/components/period-label";
import { buildFgRecommendationReportRequest, useActionFgRecommendationReport } from "../use.fg-recommendation-report";

export function FgRecommendationPage() {
  usePageTitle("Rekomendasi FG");
  const state = useFgRecommendationState();
  const { user } = useAuthQuery();
  const [correctionRow, setCorrectionRow] = useState<ResponseFgRecommendationRowDTO | null>(null);
  const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "forecast.fg-recommendation", query: { ...state.query, page: undefined, take: undefined } });
  const report = useActionFgRecommendationReport();
  const reportRequest = (scope: "ALL" | "SELECTED", ids: readonly string[]) => buildFgRecommendationReportRequest(scope, state.query, ids);
  const years = Array.from({ length: 9 }, (_, index) => (state.query.start_year ?? 2026) - 3 + index);
  const { data, isLoading, isError, refetch } = state.data;
  const changePage = (page: number) => state.setPage(page);
  if (isLoading && !data) return <TableSkeleton />;
  const rows = data?.items ?? [];
  const columns = useMemo(() => getFgRecommendationColumns(setCorrectionRow, rows), [rows]);
  const fgGroups = [...new Set(rows.map((row) => row.fg_slug))];
  const pagedSelection = { ...selection.rowSelection };
  const groupSelection = pagedSelection;
  const setGroupSelection = (updater: import("@tanstack/react-table").Updater<import("@tanstack/react-table").RowSelectionState>) => selection.onRowSelectionChange((previous) => {
    const next = typeof updater === "function" ? updater(previous) : updater;
    const selectedIds = new Set<string>();
    for (const slug of fgGroups) {
      const group = rows.filter((row) => row.fg_slug === slug);
      if (group.some((row) => next[row.row_id])) group.forEach((row) => selectedIds.add(row.row_id));
    }
    const pageIds = new Set(rows.map((row) => row.row_id));
    return Object.fromEntries([...new Set([...Object.keys(previous), ...pageIds])].flatMap((id) => selectedIds.has(id) ? [[id, true]] : !pageIds.has(id) && previous[id] ? [[id, true]] : []));
  });
  return <div className="w-full space-y-4 p-3 md:p-6"><Card><CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6"><div><h1 className="text-lg font-bold">Rekomendasi FG</h1><p className="text-xs text-muted-foreground">Kebutuhan RM per FG untuk periode terpilih.</p></div><div className="flex flex-wrap items-center gap-2"><InputGroup className="w-full sm:w-64"><InputGroupAddon><Search className="size-4" aria-hidden /></InputGroupAddon><InputGroupInput aria-label="Cari kode atau nama FG dan RM" placeholder="Cari kode atau nama FG/RM" value={state.search} onChange={(event) => state.setSearch(event.target.value)} /></InputGroup><Select value={String(state.query.start_month)} onValueChange={(value) => state.setPeriod(Number(value), state.query.start_year ?? years[3]!)}><SelectTrigger className="w-28" aria-label="Bulan mulai"><SelectValue /></SelectTrigger><SelectContent>{FORECAST_MONTH_NAMES.map((month, index) => <SelectItem key={month} value={String(index + 1)}>{month}</SelectItem>)}</SelectContent></Select><Select value={String(state.query.start_year)} onValueChange={(value) => state.setPeriod(state.query.start_month ?? 1, Number(value))}><SelectTrigger className="w-24" aria-label="Tahun mulai"><SelectValue /></SelectTrigger><SelectContent>{years.map((year) => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectContent></Select><Select value={String(state.query.horizon)} onValueChange={(value) => state.setHorizon(Number(value))}><SelectTrigger className="w-24" aria-label="Horizon forecast"><SelectValue /></SelectTrigger><SelectContent>{[1, 2, 3, 4, 6, 9, 12].map((value) => <SelectItem key={value} value={String(value)}>{value} bulan</SelectItem>)}</SelectContent></Select><Select value={String(state.query.po_months)} onValueChange={(value) => state.setPoMonths(Number(value))}><SelectTrigger className="w-24" aria-label="Periode Open PO"><SelectValue /></SelectTrigger><SelectContent>{[1, 2, 3, 4, 6, 9, 12].map((value) => <SelectItem key={value} value={String(value)}>{value} bulan</SelectItem>)}</SelectContent></Select><Can perm={PERMISSIONS.forecast.fgRecommendationRead}><GenericReportActions scope="ALL" isPending={report.isPending} onCsv={() => void report.exportCsv(reportRequest("ALL", []))} onPrint={() => void report.printPdf(reportRequest("ALL", []))} /></Can></div></CardHeader><CardContent className="space-y-3 p-4 pt-0 md:p-6 md:pt-0">
    <p className="text-xs text-muted-foreground">Cari berdasarkan kode/nama FG atau RM. Stok, Open PO, dan rekomendasi adalah konteks RM.</p>
    {isError ? <div role="alert" className="flex items-center justify-between rounded-md border border-destructive/30 p-4 text-sm text-destructive">Gagal memuat rekomendasi FG.<Button variant="link" size="sm" onClick={() => void refetch()}>Coba lagi</Button></div> : rows.length === 0 ? <div className="rounded-md border border-dashed p-10 text-center"><p className="font-semibold">{state.query.search ? "FG atau RM tidak ditemukan" : "Belum ada FG yang dapat ditampilkan"}</p><p className="text-sm text-muted-foreground">{state.query.search ? "Ubah kata pencarian." : "Pastikan ada FG aktif dengan status yang dapat dihitung."}</p></div> : <DataTable tableId="fg-recommendation-v1" columns={columns} data={rows} page={state.query.page ?? 1} pageSize={state.query.take ?? 20} total={data?.total ?? 0} onPageChange={changePage} onPageSizeChange={state.setTake} getRowId={(row) => row.row_id} enableMultiSelect rowSelection={groupSelection} onRowSelectionChange={setGroupSelection} selectedCount={selection.selectedCount} stickyFirstColumn renderSelectedActions={() => <GenericReportActions scope="SELECTED" selectedCount={selection.selectedCount} isPending={report.isPending} onCsv={() => void report.exportCsv(reportRequest("SELECTED", selection.selectedIds))} onPrint={() => void report.printPdf(reportRequest("SELECTED", selection.selectedIds))} onClear={selection.clearSelection} />} />}
    <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{data?.total ?? 0} FG · baris RM ditampilkan rata per FG.</span><Button variant="link" size="sm" className="gap-1" onClick={() => void refetch()}><RefreshCw className="size-3" aria-hidden /> Muat ulang</Button></div>
    </CardContent></Card><FgRecommendationCorrectionDialog row={correctionRow} month={state.query.start_month ?? 1} year={state.query.start_year ?? 2026} onOpenChange={(open) => !open && setCorrectionRow(null)} /></div>;
}
