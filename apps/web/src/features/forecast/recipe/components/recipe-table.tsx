import { useEffect, useMemo, type ReactNode } from "react";
import { FlaskConical, Printer, Trash2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { SortableHeader } from "@/components/ui/table/sortable";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { recipeColumns, recipeExpandColumn } from "./table/columns";
import { RecipeMaterialDetails } from "./recipe-material-details";
import { RecipeToolbar } from "./recipe-toolbar";
import { useActionRecipeExport, type useRecipeQuery, type useRecipeTableState } from "../use.recipe";
import { RecipeExportActions } from "./recipe-export-actions";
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
    const exports = useActionRecipeExport();
    const { data, meta, isLoading, isError, isFetching } = query;
    useEffect(() => {
        if (meta && !isFetching && !isError && meta.page === state.queryParams.page && meta.take === state.queryParams.take) state.correctPage(meta.total);
    }, [meta, isFetching, isError, state.correctPage, state.queryParams.page, state.queryParams.take]);
    const missing = scope === "missing";
    const title = missing ? "FG Tanpa Resep" : "Resep";
    const columns = useMemo<ColumnDef<ResponseFGRecipeDTO>[]>(() => [
        ...(missing ? [] : [recipeExpandColumn]),
        ...recipeColumns.map(column => {
            if (!("accessorKey" in column)) return column;
            const key = column.accessorKey;
            if (key !== "fg_code" && key !== "fg_name" && key !== "updated_at") return column;
            const sortKey = key === "fg_code" ? "fg_code" : key === "fg_name" ? "fg_name" : "updated_at";
            return { ...column, header: () => <SortableHeader label={sortKey === "fg_code" ? "Kode FG" : sortKey === "fg_name" ? "Nama FG" : "Terakhir Update"} sortKey={sortKey} activeSortBy={state.sortBy} activeSortOrder={state.sortOrder} onSort={() => state.onSort(sortKey)} /> };
        }),
        ...(missing || state.pageSearch.start_month === undefined || state.pageSearch.start_year === undefined || state.pageSearch.horizon === undefined ? [] : recipeBomColumns(recipePeriod(state.pageSearch))),
        { id: "actions", header: "Aksi", enableSorting: false, cell: ({ row }) => <div className="flex items-center justify-end gap-1">
            {!missing && <Can perm={PERMISSIONS.forecastRecipe.read}><Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-info" disabled={exports.pending} onClick={() => { void exports.printSingle(row.original.fg_slug); }} title="Cetak resep" aria-label={`Cetak resep ${row.original.fg_name}`}><Printer className="size-4" aria-hidden /></Button></Can>}
            <Can perm={PERMISSIONS.forecastRecipe.write}>
            <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-info" onClick={() => onEdit(row.original)} title={missing ? "Buat resep" : "Kelola resep"} aria-label={`${missing ? "Buat resep" : "Kelola resep"} ${row.original.fg_name}`}><FlaskConical className="size-4" aria-hidden /></Button>
                {!missing && <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => onDelete(row.original)} title="Hapus resep" aria-label={`Hapus resep ${row.original.fg_name}`}><Trash2 className="size-4" aria-hidden /></Button>}
            </div>
        </Can></div> },
    ], [missing, state.pageSearch, state.sortBy, state.sortOrder, state.onSort, exports.pending, exports.printSingle, onEdit, onDelete]);
    return <Card className="min-w-0 overflow-hidden rounded-md border-border shadow-none">
        <CardHeader className="p-4 md:p-6"><RecipeToolbar title={title} search={state.search} onSearch={state.setSearch} actions={<>{actions}<RecipeExportActions query={state.queryParams} actions={exports} empty={!meta || meta.total === 0 || isError} /></>} /></CardHeader>
        <CardContent className="border-t border-border p-4 md:p-6">
            {isLoading ? <TableSkeleton /> : isError ? <p role="alert" className="rounded-md border border-destructive/25 p-4 text-destructive">Gagal memuat {title.toLowerCase()}.</p> : <DataTable
                tableId={missing ? "forecast-recipe-without" : "forecast-recipe-with"}
                getRowId={row => row.fg_slug} columns={columns} data={data}
                page={meta?.page ?? 1} pageSize={meta?.take ?? 25} total={meta?.total ?? 0}
                onPageChange={state.setPage} onPageSizeChange={state.setPageSize}
                renderSubComponent={missing ? undefined : recipe => <RecipeMaterialDetails recipe={recipe} search={state.pageSearch} />}
            />}
        </CardContent>
    </Card>;
}
