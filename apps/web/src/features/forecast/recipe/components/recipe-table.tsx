import { useRecipeReport } from "../use.recipe-report";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useEffect, useMemo, type ReactNode } from "react";
import { ChevronRight, FlaskConical, Printer, Trash2 } from "lucide-react";
import type { ColumnDef, Row } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { SortableHeader } from "@/components/ui/table/sortable";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { Can } from "@/components/auth/can";
import { FgDiscontinueBadge } from "./table/fg-status-badge";
import { PERMISSIONS } from "@/shared/permissions";
import { recipeColumns, recipeExpandColumn } from "./table/columns";
import { RecipeMaterialDetails } from "./recipe-material-details";
import { RecipeToolbar } from "./recipe-toolbar";
import { RecipeFilterDialog } from "./recipe-filter-dialog";
import { type useRecipeQuery, type useRecipeTableState } from "../use.recipe";
import { recipePeriod, type RecipeTableScope } from "../recipe-search";
import { recipeBomColumns } from "./recipe-bom-columns";

type Props = {
    scope: RecipeTableScope;
    state: ReturnType<typeof useRecipeTableState>;
    query: ReturnType<typeof useRecipeQuery>;
    onEdit: (recipe: ResponseFGRecipeDTO) => void;
    onDelete: (recipe: ResponseFGRecipeDTO) => void;
    actions?: ReactNode;
};

export function RecipeTable({ scope, state, query, onEdit, onDelete, actions }: Props) {
    const report = useRecipeReport(state.queryParams, scope);
    const { data, meta, isLoading, isError, isFetching, refetch } = query;
    useEffect(() => {
        if (meta && !isFetching && !isError && meta.page === state.queryParams.page && meta.take === state.queryParams.take) state.correctPage(meta.total);
    }, [meta, isFetching, isError, state.correctPage, state.queryParams.page, state.queryParams.take]);
    const missing = scope === "missing";
    const title = missing ? "FG Tanpa Resep" : "Resep";
    const columns = useMemo<ColumnDef<ResponseFGRecipeDTO>[]>(() => [
        ...recipeColumns.filter(column => missing || ("accessorKey" in column && column.accessorKey === "fg_name")).map(column => {
            if (!("accessorKey" in column)) return column;
            const key = column.accessorKey;
            if (key !== "fg_code" && key !== "fg_name" && key !== "updated_at") return column;
            const sortKey = key === "fg_code" ? "fg_code" : key === "fg_name" ? "fg_name" : "updated_at";
            const label = !missing ? "Produk" : sortKey === "fg_code" ? "Kode FG" : sortKey === "fg_name" ? "Nama FG" : "Terakhir Update";
            return { ...column, ...(!missing && key === "fg_name" ? { cell: ({ row }: { row: Row<ResponseFGRecipeDTO> }) => <div className="min-w-44 space-y-2 py-2"><p className="text-sm font-bold uppercase text-foreground">{row.original.fg_name}</p><div className="flex flex-wrap gap-1"><span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-bold">{row.original.fg_code}</span><FgDiscontinueBadge status={row.original.fg_status} />{row.original.fg_unit && <span className="rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-bold text-info">{row.original.fg_unit}</span>}</div></div> } : {}), meta: { ...column.meta, label }, header: () => <SortableHeader label={label} sortKey={sortKey} activeSortBy={state.sortBy} activeSortOrder={state.sortOrder} onSort={() => state.onSort(sortKey)} /> };
        }),
        ...(missing ? [] : [{ ...recipeExpandColumn, header: "Materials", cell: ({ row }) => <Button type="button" variant="outline" size="sm" className="gap-1.5 border-primary/25 bg-primary/10 text-xs font-bold text-primary" aria-label={row.getIsExpanded() ? "Tutup detail bahan" : "Lihat detail bahan"} aria-expanded={row.getIsExpanded()} onClick={row.getToggleExpandedHandler()}><ChevronRight className={`size-3 transition-transform ${row.getIsExpanded() ? "rotate-90" : ""}`} aria-hidden />{row.original.items.length} material</Button> } satisfies ColumnDef<ResponseFGRecipeDTO>]),
        ...(missing || state.pageSearch.start_month === undefined || state.pageSearch.start_year === undefined || state.pageSearch.horizon === undefined ? [] : recipeBomColumns(recipePeriod(state.pageSearch))),
        { id: "actions", header: "Aksi", enableSorting: false, cell: ({ row }) => <div className="flex items-center justify-end gap-1">
            {!missing && <Can perm={PERMISSIONS.forecastRecipe.read}><Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-info" disabled={report.isPending} onClick={() => { void report.printSingle(row.original.fg_slug); }} title="Cetak resep" aria-label={`Cetak resep ${row.original.fg_name}`}><Printer className="size-4" aria-hidden /></Button></Can>}
            <Can perm={PERMISSIONS.forecastRecipe.write}>
            <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-info" onClick={() => onEdit(row.original)} title={missing ? "Buat resep" : "Kelola resep"} aria-label={`${missing ? "Buat resep" : "Kelola resep"} ${row.original.fg_name}`}><FlaskConical className="size-4" aria-hidden /></Button>
                {!missing && <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => onDelete(row.original)} title="Hapus resep" aria-label={`Hapus resep ${row.original.fg_name}`}><Trash2 className="size-4" aria-hidden /></Button>}
            </div>
        </Can></div> },
    ], [missing, state.pageSearch, state.sortBy, state.sortOrder, state.onSort, report.printSingle, report.isPending, onEdit, onDelete]);
    return <Card className="min-w-0 overflow-hidden rounded-md border-border shadow-none">
        <CardHeader className="p-4 md:p-6"><RecipeToolbar title={title} search={state.search} onSearch={state.setSearch} filters={<RecipeFilterDialog title={title} values={state.filters} onApply={filters => { void state.applyFilters(filters); }} onReset={() => { void state.resetFilters(); }} />} actions={<>{actions}<Can perm={PERMISSIONS.forecastRecipe.read}><GenericReportActions scope="ALL" isPending={report.isPending} onCsv={() => void report.exportCsv("ALL")} onPrint={() => void report.printPdf("ALL")} />{missing && <p className="text-xs text-muted-foreground">CSV ini daftar tindak lanjut FG, bukan template import resep.</p>}</Can></>} /></CardHeader>
        <CardContent className="border-t border-border p-4 md:p-6">
            {isLoading ? <TableSkeleton /> : isError ? <TableLoadError object={title.toLowerCase()} onRetry={() => void refetch()} /> : <DataTable
                tableId={missing ? "forecast-recipe-without" : "forecast-recipe-with"}
                enableMultiSelect rowSelection={report.rowSelection} onRowSelectionChange={report.onRowSelectionChange} selectedCount={report.selectedCount}
                renderSelectedActions={() => <GenericReportActions scope="SELECTED" selectedCount={report.selectedCount} isPending={report.isPending} onCsv={() => void report.exportCsv("SELECTED")} onPrint={() => void report.printPdf("SELECTED")} onClear={report.clearSelection} />}
                getRowId={row => row.fg_slug} columns={columns} data={data}
                page={meta?.page ?? 1} pageSize={meta?.take ?? 25} total={meta?.total ?? 0}
                onPageChange={state.setPage} onPageSizeChange={state.setPageSize}
                renderSubComponent={missing ? undefined : recipe => <RecipeMaterialDetails recipe={recipe} search={state.pageSearch} />}
            />}
        </CardContent>
    </Card>;
}
