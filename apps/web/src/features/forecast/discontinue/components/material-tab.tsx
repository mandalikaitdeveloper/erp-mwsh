import { useMemo, useState } from "react";
import { Download, FilterX, Printer, Search } from "lucide-react";
import type { ResponseDiscontinueMaterialDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Can } from "@/components/auth/can";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";
import { isUnitLocked } from "@/components/signature/unit-stage";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { formatQuantity } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { useAuthQuery } from "@/features/auth/use.auth";
import { PriorityFilter, PriorityMenu } from "@/features/forecast/rm/components/priority-controls";
import { toReportColumnIds } from "../discontinue-state";
import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { RecommendationSignedDialogs } from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { RecommendationMonthSheet } from "@/features/forecast/recommendation/components/recommendation-sheet";
import { useRecommendationUnit } from "@/features/forecast/recommendation/use.recommendation";
import type { useDiscontinueTableState } from "../use.discontinue";
import { useActionDiscontinueMaterialPrint, useActionDiscontinueMaterialReport, useDiscontinueMaterials, type WorkOrderSaveSlot } from "../use.discontinue-material";
import { getDiscontinueMaterialColumns } from "./material-columns";
import { MaterialSignOff } from "./material-sign-off";
import { WorkOrderSaveDialog } from "./work-order-save-dialog";

interface Props {
    table: ReturnType<typeof useDiscontinueTableState>;
    /** The Work Order save attempt, owned by the page so it outlives this tab and the dialog (FS12). */
    saveSlot: WorkOrderSaveSlot;
}

function Breakdown({ row }: { row: ResponseDiscontinueMaterialDTO }) {
    return (
        <div className="px-4 py-3">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>FG</TableHead>
                        <TableHead className="text-right">Kebutuhan {row.uom ?? ""}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {row.breakdown.map((item) => (
                        <TableRow key={item.item_id}>
                            <TableCell className="text-sm">{`${item.sku} · ${item.name}`}</TableCell>
                            <TableCell className="text-right text-sm tabular-nums">{formatQuantity(item.need, 4)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

/** Material tab: the need of every Discontinue FG item summed per material item, the recommendation, and the Work Order save (BR8, BR9). Paged (D5). */
export function MaterialTab({ table, saveSlot }: Props) {
    const { user } = useAuthQuery();
    const { materialQuery, period } = table;
    const materials = useDiscontinueMaterials(materialQuery);
    const report = useActionDiscontinueMaterialReport();
    const print = useActionDiscontinueMaterialPrint();
    // The same query as the unit panel: one request. A submitted or approved unit refuses the WO save (BR22).
    const unit = { kind: "DISCONTINUE", key: "DISCONTINUE", month: period.month, year: period.year } as const;
    const unitStage = useRecommendationUnit(unit).data?.stage;
    const locked = isUnitLocked(unitStage);
    const [saveOpen, setSaveOpen] = useState(false);
    // The dialog is open whenever the page-owned slot holds an attempt, on mount or later: the next open shows the same
    // attempt, never a new command (FS12). The send handlers set `saveOpen` too, so the result stays on screen after a
    // commit clears the slot. Derived in render, never copied by an effect (FT05).
    const holdsAttempt = saveSlot.attempt !== null;
    const dialogOpen = saveOpen || holdsAttempt;
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const selection = useTableReportSelection({
        actor: user?.id ?? null,
        dataset: "forecast.discontinue.material",
        // The sort order and the page do not change what a selection means.
        query: { month: period.month, year: period.year, search: materialQuery?.search, priority: materialQuery?.priority },
    });

    const columns = useMemo(
        () => getDiscontinueMaterialColumns({ sortBy: table.sortBy, order: table.order, onSort: table.onSort, period }),
        [table.sortBy, table.order, table.onSort, period],
    );
    const rows = materials.data?.items ?? [];
    // "Atur Priority" of the selection menu: the selected rows of this page that have a WO, at most 500 (ui.md:142).
    // The selection survives a page change, but the targets are the WOs of the page on screen: the menu names the rest (R1-R1-F8).
    const selectedOnPage = rows.filter((row) => selection.selectedIds.includes(row.item_id)).length;
    const priorityTargets = rows.flatMap((row) =>
        selection.selectedIds.includes(row.item_id) && row.work_order ? [{ work_order_id: row.work_order.id, expected_version: row.work_order.version }] : []);

    const exportCsv = (scope: "ALL" | "SELECTED") => {
        if (!materialQuery) return;
        void report.exportCsv({ scope, query: materialQuery, columnIds: toReportColumnIds(visibleColumnIds), selectedIds: selection.selectedIds });
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <InputGroup className="w-full bg-card md:w-72">
                    <InputGroupAddon>
                        <Search className="size-4 text-muted-foreground" />
                    </InputGroupAddon>
                    <InputGroupInput
                        placeholder="Cari SKU atau nama material..."
                        value={table.search}
                        className="h-9 text-xs font-medium"
                        aria-label="Cari material Discontinue"
                        onChange={(event) => table.setSearch(event.target.value)}
                    />
                </InputGroup>
                <div className="w-full md:w-44">
                    <PriorityFilter value={table.priority} onChange={table.setPriority} />
                </div>
                {(table.priority || table.search) && (
                    <Button variant="ghost" size="sm" className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground md:self-end" onClick={table.resetFilters}>
                        <FilterX className="mr-2 size-4" aria-hidden /> Reset
                    </Button>
                )}
                <div className="flex flex-wrap items-center gap-2 md:ml-auto">
                    <RecommendationMonthSheet readMonth={period} />
                    <Can perm={PERMISSIONS.forecastRm.read}>
                        <Button size="sm" variant="outline" disabled={report.isPending || materials.isLoading} onClick={() => exportCsv("ALL")}>
                            <Download className="mr-2 size-4" aria-hidden />CSV
                        </Button>
                        <Button size="sm" variant="outline" disabled={print.isPending || materials.isLoading || !materialQuery} onClick={() => materialQuery && void print.printPdf(materialQuery)}>
                            <Printer className="mr-2 size-4" aria-hidden />Cetak / PDF
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.forecastRm.workOrderWrite}>
                        <Button size="sm" variant="success" disabled={materials.isLoading || locked} onClick={() => setSaveOpen(true)}>
                            Simpan Work Order
                        </Button>
                    </Can>
                </div>
            </div>
            <UnitLockHint locked={locked} stage={unitStage} />
            {materials.isError ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    <span>{materials.error.message || "Gagal memuat kebutuhan material"}</span>
                    <Button size="sm" variant="outline" onClick={() => void materials.refetch()}>Muat ulang</Button>
                </div>
            ) : materials.isLoading ? (
                <TableSkeleton />
            ) : rows.length === 0 ? (
                <p className="rounded border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                    Belum ada kebutuhan material. Atur anchor di tab FG Discontinue lebih dulu.
                </p>
            ) : (
                <DataTable
                    tableId="forecast-discontinue-material"
                    columns={columns}
                    data={rows}
                    page={materialQuery?.page ?? 1}
                    pageSize={materialQuery?.take ?? 20}
                    total={materials.data?.total ?? 0}
                    onPageChange={table.setPage}
                    onPageSizeChange={table.setPageSize}
                    getRowId={(row: ResponseDiscontinueMaterialDTO) => row.item_id}
                    enableMultiSelect
                    rowSelection={selection.rowSelection}
                    onRowSelectionChange={selection.onRowSelectionChange}
                    selectedCount={selection.selectedCount}
                    onVisibleColumnIdsChange={setVisibleColumnIds}
                    renderSubComponent={(row) => <Breakdown row={row} />}
                    renderSelectedActions={() => (
                        <Can perm={PERMISSIONS.forecastRm.read}>
                            <div className="flex flex-wrap items-center gap-2" aria-label="Laporan terpilih">
                                <PriorityMenu variant="bulk" unit={{ kind: "DISCONTINUE", key: "DISCONTINUE", ...period }} targets={priorityTargets} offPageCount={selection.selectedIds.length - selectedOnPage} noWorkOrderCount={selectedOnPage - priorityTargets.length} onDone={selection.clearSelection} />
                                <Button size="sm" variant="outline" disabled={report.isPending || selection.selectedCount === 0} onClick={() => exportCsv("SELECTED")}>
                                    <Download className="mr-2 size-4" aria-hidden />CSV Terpilih
                                </Button>
                                <Button size="sm" variant="ghost" disabled={report.isPending} onClick={selection.clearSelection}>Batal pilih</Button>
                            </div>
                        </Can>
                    )}
                />
            )}
            <RecommendationUnitPanel
                unit={unit}
                renderLegacy={(legacyFinished) => <MaterialSignOff period={period} legacyFinished={legacyFinished} />}
                renderDialog={(context) => <RecommendationSignedDialogs {...context} />}
            />
            {dialogOpen && <WorkOrderSaveDialog period={period} slot={saveSlot} onSendStart={() => setSaveOpen(true)} onClose={() => setSaveOpen(false)} />}
        </div>
    );
}
