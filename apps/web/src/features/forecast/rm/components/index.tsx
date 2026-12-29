import { canShowForecastModel } from "@erp/shared/forecast/model-label";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ArrowUp, Download, Printer } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionUnfinalizeForecastRm, useForecastRmQuery, useForecastRmTableState } from "../use.rm";
import { UnfinalizeForecastDialog } from "@/features/forecast/components/unfinalize-dialog";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { BufferChip } from "./buffer-chip";
import { recommendationPrintColumns } from "../recommendation-state";
import { RunForecastRmDialog } from "./run-dialog";
import { FinalizeForecastRmDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { BulkResetConfirmDialog } from "./bulk-reset-confirm-dialog";
import { ResetConfirmDialog } from "./reset-confirm-dialog";
import { WorkOrderDialog } from "./work-order-dialog";
import { RecommendationWorkOrderDialog } from "./recommendation-work-order-dialog";
import { ModelHistoryDialog } from "./model-history-dialog";
import { WorkOrderHistoryDialog } from "./work-order-history-dialog";
import { OpenPoDialog, type OpenPoTarget } from "./open-po-dialog";
import { deriveOpenPoPeriods } from "./open-po-columns";
import { getForecastRmColumns } from "./columns";
import { RM_DISPLAY_ORDER, RM_FIXED_PINS, RM_DEFAULT_PINNING, groupWorkOrderColumns, getRmRecommendationColumns, hasProdevReservation } from "./recommendation-columns";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useAuthQuery } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionRmPlanningHorizon, useActionRmPlanningReset, useActionRmPlanningVisibility, useFormRmPlanningOverride } from "../use.planning";
import { isRecommendationGroup, planningSelectionKey, selectPlanningRows } from "../planning-state";
import { useActionRmPlanningReport } from "../use.planning-report";
import { RmSignOff } from "./rm-sign-off";
import { isLegacyApprovalOpen, isUnitLocked } from "@/components/signature/unit-stage";
import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { RecommendationSignedDialogs } from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { useRecommendationUnit } from "@/features/forecast/recommendation/use.recommendation";
import { useSalesHistoryView } from "@/features/forecast/use.sales-history-view";
import { visibleRmPlanningColumns } from "../planning-report";
import { RecommendationStagePill } from "@/features/forecast/recommendation/components/recommendation-stage-pill";
import { SelectPage, RmRecommendationCards, useCardLayout } from "./rm-recommendation-cards";
import { RmRecommendationDetail, useForecastRmDialogs, useRmNoteHost } from "./rm-recommendation-detail";
import { RmSelectionReview } from "./rm-selection-review";
import { RecommendationActions, RecommendationDownloads, RmPeriodActions, rmCommands, PlanningToolbar } from "./planning-toolbar";
import { RmFilterRow, RmListEmpty, RmPeriodToolbar, RmSearch, RmSettings } from "./rm-filter-row";
import { PriorityContext, useRmPriority } from "./priority-controls";
import { useRecommendationBulkApprove } from "../use.recommendation-bulk";
import { BulkApproveDialog } from "@/features/purchase/po/candidates/components/bulk-approve-dialog";
import { BulkMaterialDialog, type RmBulkAction } from "./bulk-material-dialog";
import { NeedOverrideDialog } from "./need-override-dialog";
import { BulkHorizonDialog } from "./bulk-horizon-dialog";
import { BulkHorizonMaterialDialog } from "./bulk-horizon-material-dialog";

export function ForecastRmList() {
    usePageTitle("Forecast RM");
    const table = useForecastRmTableState();
    const { user } = useAuthQuery();
    const canAdjust = usePermissions().has(PERMISSIONS.forecastRm.adjust);
    const horizonMutation = useActionRmPlanningHorizon();
    const overrideMutation = useFormRmPlanningOverride();
    const resetMutation = useActionRmPlanningReset();
    const visibilityMutation = useActionRmPlanningVisibility();
    const report = useActionRmPlanningReport();
    const unfinalize = useActionUnfinalizeForecastRm();
    const [horizonOpen, setHorizonOpen] = useState(false);
    const [horizonRow, setHorizonRow] = useState<ResponseForecastRmDTO | null>(null);
    const [needTarget, setNeedTarget] = useState<{ row: ResponseForecastRmDTO; period: { month: number; year: number } } | null>(null);
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const [reviewItemId, setReviewItemId] = useState<string | null>(null);
    const { data: forecasts, meta, isLoading, isFetching, isError, refetch } = useForecastRmQuery(table.queryParams);
    const { data: settings } = useGlobalSettings();
    const fgForecastActive = settings?.fg_forecast_active ?? true;
    const showModel = !table.queryParams.is_others && canShowForecastModel(settings);
    const safetyWindowMonths = settings?.safety_window_months ?? 4;
    // The shown Sales History months follow the display filter of Forecast FG (one per-browser
    // preference, changed on the Forecast FG page), not the calculation months of Forecast Settings.
    const [salesHistoryMonths] = useSalesHistoryView();
    const {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
        historyRow, setHistoryRow,
        modelHistoryRow, setModelHistoryRow,
    } = useForecastRmDialogs();
    const reportSelection = useTableReportSelection({ actor: user?.id ?? null, dataset: `forecast.rm.${table.group ?? "ALL"}`, query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => !["selected_item_ids", "export_columns", "export_mode"].includes(key))) });
    const { rowSelection, onRowSelectionChange: setRowSelection } = reportSelection;
    const [bulkAction, setBulkAction] = useState<RmBulkAction | null>(null);
    const [bulkRows, setBulkRows] = useState<ResponseForecastRmDTO[] | null>(null);
    const [openPoTarget, setOpenPoTarget] = useState<OpenPoTarget | null>(null);
    const selectedIds = reportSelection.selectedIds;
    const narrow = useCardLayout();
    const {dialogs: noteDialogs, setTarget: setNote} = useRmNoteHost({month:table.start_month,year:table.start_year}, forecasts);
    const [detailId, setDetailId] = useState<string>();
    const detail = forecasts?.find(row => row.item_id === detailId);
    const [compact, setCompact] = useState(false);
    const responsive = isRecommendationGroup(table.group);
    const unavailable = responsive && (isLoading || isFetching || isError);
    const selectedRows = unavailable ? [] : (forecasts ?? []).filter(row => rowSelection[row.item_id]);
    const filtered = responsive && (table.search || table.status || table.priority || table.workOrderReview ||
        table.visibility === "HIDDEN" || table.categorySlugs.length > 0);
    const unit = table.group ? { kind: "RM_GROUP" as const, key: table.group, month: table.start_month, year: table.start_year } : null;
    const unitQuery = useRecommendationUnit(unit);
    const unitRead = unitQuery.data;
    const priority = useRmPriority(responsive ? unit : null, unavailable || unitQuery.isError ? undefined : unitRead, JSON.stringify([user?.id, unit]), async () => {
        const results = await Promise.all([refetch(), unitQuery.refetch()]);
        return results.every(result => result?.isSuccess);
    });
    // The old approval and correction controls open only for a legacy unit that has not finished (BR21, BR27, AC59).
    const legacyApprovalOpen = isLegacyApprovalOpen(unitRead);

    const selection = selectPlanningRows(unavailable ? [] : forecasts ?? [], rowSelection);
    const selectionKey = JSON.stringify([user?.id,table.priority,planningSelectionKey(table.queryParams, fgForecastActive)]);
    useEffect(() => {
        setNote(undefined); setDetailId(undefined); setBulkAction(null); setBulkRows(null);
        setNeedTarget(null); setHorizonOpen(false); setHorizonRow(null);
        setOpenPoTarget(null); setWorkOrderRow(null); setSafetyRatioRow(null);
        setResetRow(null); setBulkResetOpen(false); setRunOpen(false); setRunRow(null); setFinalizeOpen(false); setUnfinalizeOpen(false);
        setHistoryRow(null); setReviewItemId(null);
    }, [selectionKey]);
    // Bulk WO approval of the selected rows of this page (wo-single-approval AC24); the key drops results of an old view.
    const approvalViewKey = JSON.stringify([user?.id, selectionKey]);
    const bulkApprove = useRecommendationBulkApprove(table.group ? selectedRows : [], approvalViewKey, { month: table.start_month, year: table.start_year });
    const priorityTargets = selectedRows.flatMap((row) =>
        row.work_order_id != null && row.work_order_version != null ? [{ work_order_id: row.work_order_id, expected_version: row.work_order_version }] : []);
    const changeVisibility = (hidden: boolean) => {
        const itemIds = hidden ? selection.hideItemIds : selection.unhideItemIds;
        if (!canAdjust || !itemIds.length || itemIds.length > 500 || visibilityMutation.isPending) return;
        visibilityMutation.mutate({ item_ids: itemIds, month: table.start_month, year: table.start_year, hidden }, { onSuccess: () => reportSelection.clearSelectionIfCurrent(rowSelection) });
    };
    const chooseBulkMaterials = (rows: ResponseForecastRmDTO[], action: RmBulkAction) => {
        if (!canAdjust || !rows.length || rows.length > 500) return;
        setBulkAction(null);
        if (action === "horizon") { setBulkRows(rows); setHorizonRow(null); setHorizonOpen(true); }
        else if (action === "reset") { setBulkRows(rows); setBulkResetOpen(true); }
        else {
            setBulkRows(null);
            if (!visibilityMutation.isPending) visibilityMutation.mutate({ item_ids: rows.map(row => row.item_id), month: table.start_month, year: table.start_year, hidden: action === "hide" });
        }
    };

    const periods = useMemo(
        () => Array.from({ length: table.horizon }, (_, i) => {
            const d = new Date(table.start_year, table.start_month - 1 + i, 1);
            return { month: d.getMonth() + 1, year: d.getFullYear() };
        }),
        [table.horizon, table.start_month, table.start_year],
    );
    const openPoPeriods = useMemo(
        () => deriveOpenPoPeriods(
            (forecasts ?? []).map((row) => row.open_po_monthly),
            { month: table.start_month, year: table.start_year },
            table.po_months,
        ),
        [forecasts, table.start_month, table.start_year, table.po_months],
    );

    const showProdevReservation = hasProdevReservation(forecasts);
    const columns = useMemo(
        () => {
          const options: Parameters<typeof getForecastRmColumns>[0] = {
            periods,
            planningMode: Boolean(table.group),
            onEditNeed: (row, period) => setNeedTarget({ row, period }),
            onEditSafetyRatio: setSafetyRatioRow,
            onRunRow: (row) => { setRunRow(row); setRunOpen(true); },
            onResetRow: setResetRow,
            onModelHistory: fgForecastActive ? undefined : setModelHistoryRow,
            onWorkOrder: setWorkOrderRow,
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            fgForecastActive,
            showModel,
            safetyWindowMonths,
            salesHistoryMonths,
            openPoPeriods,
            onOpenPoCell: (row, period) => setOpenPoTarget({ item_id: row.item_id, sku: row.sku, name: row.name, month: period.month, year: period.year }),
          };
          return table.group ? getRmRecommendationColumns({ ...options, responsive, onDetail: setDetailId, onNote:responsive ? setNote : undefined, group: table.group, onEditHorizon: (row) => { setHorizonRow(row); setHorizonOpen(true); }, onReviewWorkOrder: legacyApprovalOpen ? (row) => setReviewItemId(row.item_id) : undefined, showProdevReservation, approvalFailures: bulkApprove.failures, period: { month: table.start_month, year: table.start_year }, onResetWorkOrder: setWorkOrderRow }) : getForecastRmColumns(options);
        },
        [periods, openPoPeriods, table.start_month, table.start_year, table.group, table.sortBy, table.sortOrder, table.onSort, fgForecastActive, showModel, safetyWindowMonths, salesHistoryMonths, showProdevReservation, bulkApprove.failures, legacyApprovalOpen, responsive],
    );

    const gridColumns = useMemo(() => responsive ? groupWorkOrderColumns(columns) : columns, [responsive, columns]);
    const reportColumnIds = visibleRmPlanningColumns(visibleColumnIds ?? columns.flatMap((column) => column.id ? [column.id] : []));
    const reportOptions = {
        // CSV and print show the Sales History months that the screen shows (the Forecast FG display filter).
        query: { ...table.queryParams, sales_history_view: salesHistoryMonths }, columnIds: reportColumnIds, selectedItemIds: [],
        preparedBy: user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined,
    };
    const printColumns = recommendationPrintColumns(reportColumnIds);
    const unitStage = unitRead?.stage;
    const unitLocked = isUnitLocked(unitStage);
    // A unit in the stage Kosong Terkonfirmasi has no rows, and its print still shows the three boxes and the note (BR14, BR23).
    const printable = Boolean(forecasts?.length) || (unitRead?.flow === "RECOMMENDATION" && unitRead.stage === "CONFIRMED_EMPTY");
    const printReportOptions = {
        ...reportOptions,
        columnIds: table.group ? printColumns : reportColumnIds,
        // The Recommendation print reads a fresh sign-off of the group and the read month (BR17).
        signOffUnit: table.group ? { group: table.group, month: table.start_month, year: table.start_year } : null,
    };
    const periodActions = <RmPeriodActions responsive={responsive} dialogOpen={finalizeOpen || unfinalizeOpen}
        onFinalize={() => setFinalizeOpen(true)} onUnfinalize={() => setUnfinalizeOpen(true)}/>;
    const commands = (close?: () => void) => rmCommands({
        table, fgForecastActive, responsive, unitLocked, unitStage, setBulkAction,
        onRun: () => { setRunRow(null); setRunOpen(true); },
        pending: visibilityMutation.isPending, unavailable: isLoading || isError, empty: !forecasts?.length,
    }, close);
    const view = unitRead?.flow === "RECOMMENDATION" ? unitRead : undefined;
    const scope = selectedIds.length ? {scope:"SELECTED" as const, selectedItemIds:selectedIds} : {};
    const ready = !isLoading && !isError && Boolean(visibleColumnIds);
    const downloads = <RecommendationDownloads count={selectedIds.length} busy={report.isPending}
        csv={ready && (forecasts?.length || selectedIds.length) ? () => void report.exportCsv({...reportOptions,...scope}) : undefined}
        print={!isError && !isLoading && ((ready && selectedIds.length) || (printable && (!forecasts?.length || ready))) ? () => void report.printPdf({...printReportOptions,...scope}) : undefined}/>;
    const toolbar = (columnSettings: ReactNode, resetColumns: () => void) => <div className={`sticky -top-4 md:-top-6 z-40 flex flex-wrap items-center gap-1 py-1 lg:gap-2 lg:px-3 lg:py-2 ${selectedIds.length ? "bg-muted" : "bg-card"}`}>
        <div className="mr-auto flex w-full flex-wrap items-center gap-2 text-xs max-lg:order-last max-lg:gap-y-0 lg:w-auto">
            <h2 className="text-sm font-bold">{table.visibility === "HIDDEN" ? "RM tersembunyi" : "Bahan Baku"} <span className="font-medium text-muted-foreground">({meta?.total ?? "—"})</span></h2>
            {table.visibility === "HIDDEN" && <Button size="sm" variant="link" className="px-1 text-xs" onClick={() => table.setVisibility("VISIBLE")}>
                Kembali ke rekomendasi
            </Button>}
            {narrow && !unavailable && !!forecasts?.length && <SelectPage rows={forecasts} selection={reportSelection}/>}
            {view && <div className="flex flex-wrap items-center gap-2 text-xs max-lg:w-full">
                <strong>{view.totals.work_order_count} WO</strong>
                <span className="font-semibold text-warning">{view.totals.priority_count} Prioritas</span>
                <span className="text-muted-foreground">{view.totals.non_priority_count} Nonprioritas</span>
            </div>}
        </div>
        {selectedIds.length ? <>
            <RmSelectionReview selection={reportSelection} rows={unavailable ? undefined : forecasts} invalidated={!!isFetching && !isLoading} page={table.queryParams.page ?? 1}
                order={JSON.stringify([table.sortBy,table.sortOrder,table.queryParams.take])} jump={table.setPage}/>
            {downloads}
            <RecommendationActions key={JSON.stringify([selectionKey,selectedIds,priorityTargets,selection,legacyApprovalOpen,priority.reason])}
                priority={priority} targets={priorityTargets} count={selectedRows.length} elsewhere={selectedIds.length-selectedRows.length}
                hideCount={selection.hideItemIds.length} unhideCount={selection.unhideItemIds.length}
                onSuccess={() => reportSelection.clearSelectionIfCurrent(rowSelection)}
                onHorizon={() => setHorizonOpen(true)} onVisibility={changeVisibility}
                onReset={!fgForecastActive ? () => setBulkResetOpen(true) : undefined} resetLocked={unitLocked}
                isPending={visibilityMutation.isPending || horizonMutation.isPending} canAdjust={canAdjust}
                approvalAction={table.group && legacyApprovalOpen ? <BulkApproveDialog key={approvalViewKey} eligible={bulkApprove.eligible} skipped={bulkApprove.skipped} offPageCount={selectedIds.length - selectedRows.length} isPending={bulkApprove.isPending} onApprove={bulkApprove.approve} /> : undefined} picker={close => {
                    const {horizonAction, materialActions} = commands(close);
                    return <>{horizonAction}{materialActions}</>;
                }}/>
            {!selectedRows.length && <span className="w-full text-xs">Aksi hanya untuk RM di halaman ini. Buka halaman pilihan.</span>}
            {!canAdjust && !priority.allowed && !legacyApprovalOpen && <span className="w-full text-xs">Tidak ada akses aksi.</span>}
        </> : <div className="flex min-w-0 flex-1 items-center gap-1 lg:min-w-[min(32rem,100%)] lg:justify-end lg:gap-2">
            <RmSearch table={table}/>
            {downloads}
            <RmSettings table={table} compact={compact} setCompact={setCompact} reload={() => void refetch()}
                columnSettings={columnSettings} resetColumns={resetColumns} commands={commands}/>
        </div>}
    </div>;
    const listState = isLoading ? (
            <div className="p-6"><TableSkeleton /></div>
        ) : isError ? (
            <TableLoadError object="forecast RM" onRetry={() => void refetch()} />
        ) : !forecasts || forecasts.length === 0 ? (
            <RmListEmpty table={table} filtered={!!filtered}/>
        ) : null;
    return (
        <PriorityContext.Provider value={responsive ? priority : undefined}>
        <div id={responsive ? "forecast-rm-list" : undefined} data-compact={responsive ? compact : undefined} data-rm-group={responsive ? table.group : undefined} className="flex min-w-0 w-full flex-col gap-5">
            {responsive ? <div className="flex flex-wrap items-center justify-between gap-x-3 max-lg:-mb-3">
                <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-bold tracking-tight text-primary lg:text-2xl">{table.group ? `Rekomendasi ${table.group === "FP_IMPORT" ? "FP Import" : table.group === "FP_LOCAL" ? "FP Local" : table.group === "TESTER" ? "Kertas Tester" : "FFO"}` : "Master RM"}</h1>
                    {view && <RecommendationStagePill responsive stage={view.stage}/>}
                    {!fgForecastActive && <BufferChip/>}
                </div>
                <RmPeriodToolbar table={table}>{periodActions}</RmPeriodToolbar>
            </div> : (
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">{table.group ? `Rekomendasi ${table.group === "FP_IMPORT" ? "FP Import" : table.group === "FP_LOCAL" ? "FP Local" : table.group === "TESTER" ? "Kertas Tester" : "FFO"}` : "Master RM"}</h1>
                        {!fgForecastActive && <BufferChip />}
                    </div>
                    <p className="text-sm text-muted-foreground">{table.group ? (fgForecastActive ? "Kebutuhan bahan dari Forecast FG dan resep, Safety Stock, stok, serta Open PO." : "Forecast bahan baku dari Sales, Safety Stock, stok, serta Open PO.") : "Forecast bahan baku dari Sales, Safety Stock, dan stok."}</p>
                </div>
                        <div aria-label="Aksi Forecast RM" className="flex w-full shrink-0 flex-wrap items-center gap-2 md:w-auto md:justify-end">
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !forecasts?.length || !visibleColumnIds} onClick={() => void report.exportCsv(reportOptions)}>
                                <Download className="h-4 w-4 mr-2" /> CSV
                            </Button>
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !printable || (Boolean(forecasts?.length) && !visibleColumnIds)} onClick={() => void report.printPdf(printReportOptions)}>
                                <Printer className="h-4 w-4 mr-2" /> Print PDF
                            </Button>
                            {periodActions}
                            {commands().runAction}
                        </div>
            </div>)}

            {responsive && priority.retry && <Button variant="outline" disabled={priority.pending} onClick={priority.retry}>Muat ulang data WO</Button>}
            <Card className={responsive ? "min-w-0 gap-0 border-none bg-transparent py-0 shadow-none" : "min-w-0 rounded-md border-border shadow-none"}>
                {!responsive && <CardHeader className="gap-4 p-4 pb-0 md:p-6 md:pb-0">
                    <div role="group" aria-label="Filter Forecast RM" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4">
                        <RmFilterRow table={table} />
                        {commands().materialActions}
                    </div>
                </CardHeader>}
                <CardContent className={responsive ? "min-w-0 space-y-4 p-0 [&_td]:px-2 [&_td]:py-2 [&_th]:px-2 [[data-compact=true]_&_td]:py-1 [&_th_button[aria-label^='Atur_pin']]:size-6 [&_th_button[aria-label^='Atur_pin']]:text-muted-foreground [&_th_button[aria-label^='Lihat_formula']]:size-6 [&_tr:has([aria-checked=true])]:bg-muted" : "min-w-0 space-y-4 px-4 md:px-6"}>
                    {!responsive && <PlanningToolbar planningActions={Boolean(table.group)} selectedCount={reportSelection.selectedCount} actionCount={selection.itemIds.length} hideCount={selection.hideItemIds.length} unhideCount={selection.unhideItemIds.length} onHorizon={() => setHorizonOpen(true)} onVisibility={changeVisibility} onClear={reportSelection.clearSelection} onReset={!fgForecastActive ? () => setBulkResetOpen(true) : undefined} resetLocked={unitLocked} isPending={visibilityMutation.isPending || horizonMutation.isPending}
                        reportActions={<GenericReportActions scope="SELECTED" selectedCount={reportSelection.selectedCount} isPending={report.isPending} onCsv={() => void report.exportCsv({ ...reportOptions, scope: "SELECTED", selectedItemIds: reportSelection.selectedIds })} onPrint={() => void report.printPdf({ ...printReportOptions, scope: "SELECTED", selectedItemIds: reportSelection.selectedIds })} />}
                    />}
                    {!responsive && listState ? listState : (
                            <DataTable
                                key={table.group ? "recommendation" : "master"}
                                tableId={table.group ? "rm-recommendation-table-v1" : "forecast-rm-table-v2"}
                                showPagination={!listState}
                                alternateBody={listState ?? (responsive && narrow ? <RmRecommendationCards rows={forecasts ?? []} failures={bulkApprove.failures} selection={reportSelection}
                                    compact={compact} onDetail={setDetailId} onWorkOrder={setWorkOrderRow}/> : undefined)}
                                centerPins={responsive ? RM_FIXED_PINS : undefined}
                                defaultPinning={responsive ? RM_DEFAULT_PINNING : undefined}
                                renderToolbar={responsive ? toolbar : undefined}
                                defaultDisplayOrder={responsive ? RM_DISPLAY_ORDER : undefined}
                                columns={gridColumns}
                                onVisibleColumnIdsChange={setVisibleColumnIds}
                                data={forecasts ?? []}
                                page={table.queryParams.page ?? 1}
                                pageSize={table.queryParams.take ?? 25}
                                pageSizeLabel={responsive ? "Baris per Halaman" : undefined}
                                total={meta?.total ?? 0}
                                onPageChange={table.setPage}
                                onPageSizeChange={table.setPageSize}
                                getRowId={(row: ResponseForecastRmDTO) => row.item_id}
                                enableMultiSelect
                                rowSelection={rowSelection}
                                onRowSelectionChange={setRowSelection}
                                selectedCount={reportSelection.selectedCount}
                            />
                    )}
                    {responsive && !!forecasts?.length && <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        {!narrow && <span className="text-muted-foreground">Angka merah pada Needs Buy berarti kebutuhan kumulatif melebihi Net Stock. * Kebutuhan diubah manual.</span>}
                        <Button variant="ghost" className="ml-auto h-11 text-xs text-primary" onClick={() => document.getElementById("forecast-rm-list")?.scrollIntoView({block:"start"})}>
                            <ArrowUp/>Kembali ke atas
                        </Button>
                    </div>}
                    {table.group && (
                        <RecommendationUnitPanel responsive={responsive}
                            unit={{ kind: "RM_GROUP", key: table.group, month: table.start_month, year: table.start_year }}
                            renderLegacy={(legacyFinished) => <RmSignOff group={table.group!} month={table.start_month} year={table.start_year} legacyFinished={legacyFinished} />}
                            renderDialog={(context) => <RecommendationSignedDialogs {...context} />}
                        />
                    )}
                </CardContent>
            </Card>

            {responsive && detail && <RmRecommendationDetail row={detail} columns={columns} periods={periods} openPoPeriods={openPoPeriods}
                unit={unitRead} onNeed={setNeedTarget} showModel={showModel} onClose={() => setDetailId(undefined)} onReset={setWorkOrderRow}/>}
            {responsive && noteDialogs}
            {!fgForecastActive && <RunForecastRmDialog open={runOpen} onOpenChange={setRunOpen} item_id={runRow?.item_id} sku={runRow?.sku} name={runRow?.name} />}
            <FinalizeForecastRmDialog responsive={responsive} open={finalizeOpen} onOpenChange={setFinalizeOpen} defaultMonth={table.start_month} defaultYear={table.start_year} />
            <UnfinalizeForecastDialog responsive={responsive}
                open={unfinalizeOpen} onOpenChange={setUnfinalizeOpen}
                scopeLabel="Forecast RM" month={table.start_month} year={table.start_year}
                isPending={unfinalize.isPending}
                onConfirm={() => unfinalize.mutate({ month: table.start_month, year: table.start_year }, { onSuccess: () => setUnfinalizeOpen(false) })}
            />
            <SafetyRatioDialog open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)} row={safetyRatioRow} month={table.start_month} year={table.start_year} />
            <ResetConfirmDialog open={!!resetRow} onOpenChange={(o) => !o && setResetRow(null)} item_id={resetRow?.item_id ?? ""} sku={resetRow?.sku ?? ""} name={resetRow?.name ?? ""} month={table.start_month} year={table.start_year} />
            {bulkAction && bulkAction !== "reset"
                ? <BulkHorizonMaterialDialog action={bulkAction} query={table.queryParams} onClose={() => setBulkAction(null)} onChoose={chooseBulkMaterials} />
                : <BulkMaterialDialog responsive={responsive} action={bulkAction} rows={forecasts ?? []} onClose={() => setBulkAction(null)} onChoose={chooseBulkMaterials} />}
            {!fgForecastActive && <BulkResetConfirmDialog responsive={responsive} open={bulkResetOpen} onOpenChange={open => { setBulkResetOpen(open); if (!open) setBulkRows(null); }} rows={(bulkRows ?? selectedRows).map((r) => ({ item_id: r.item_id, sku: r.sku }))} month={table.start_month} year={table.start_year} onSuccess={() => { if (!bulkRows) reportSelection.clearSelectionIfCurrent(rowSelection); setBulkRows(null); }} />}
            <WorkOrderDialog
                row={workOrderRow}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setWorkOrderRow(null)}
                onOpenHistory={() => setHistoryRow(workOrderRow)}
                locked={unitLocked}
                lockStage={unitStage}
            />
            <RecommendationWorkOrderDialog
                row={legacyApprovalOpen ? (forecasts?.find((row) => row.item_id === reviewItemId) ?? null) : null}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setReviewItemId(null)}
            />
            {!fgForecastActive && !table.group && <ModelHistoryDialog row={modelHistoryRow} onOpenChange={(open) => !open && setModelHistoryRow(null)} />}
            <WorkOrderHistoryDialog
                row={historyRow}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setHistoryRow(null)}
            />
            <BulkHorizonDialog itemIds={horizonRow ? [horizonRow.item_id] : bulkRows ? bulkRows.map(row => row.item_id) : selection.itemIds} materialName={horizonRow?.name} startPeriod={{ month: table.start_month, year: table.start_year }} initialHorizon={horizonRow?.planning?.effective_horizon ?? table.horizon} open={horizonOpen} onOpenChange={(open) => { setHorizonOpen(open); if (!open) { setHorizonRow(null); setBulkRows(null); } }} onSubmit={async (horizon) => { await horizonMutation.mutateAsync({ item_ids: horizonRow ? [horizonRow.item_id] : bulkRows ? bulkRows.map(row => row.item_id) : selection.itemIds, total_need_horizon: horizon }); }} />
            {needTarget && <NeedOverrideDialog row={needTarget.row} period={needTarget.period} open onOpenChange={(open) => { if (!open) setNeedTarget(null); }} onSubmit={async (quantity) => { await overrideMutation.mutateAsync({ item_id: needTarget.row.item_id, ...needTarget.period, quantity }); }} onReset={async () => { await resetMutation.mutateAsync({ item_id: needTarget.row.item_id, ...needTarget.period }); }} />}
            <OpenPoDialog target={openPoTarget} onOpenChange={(open) => !open && setOpenPoTarget(null)} />
        </div>
        </PriorityContext.Provider>
    );
}
