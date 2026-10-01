import { useEffect, useMemo, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { RecipeTableScope } from "../recipe-search.schema";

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
        { id: "actions", header: "", enableSorting: false, cell: ({ row }) => <div className="flex flex-wrap gap-1">
            {!missing && <Can perm={PERMISSIONS.forecastRecipe.read}><Button type="button" variant="ghost" size="sm" disabled={exports.pending} onClick={() => { void exports.printSingle(row.original.fg_slug); }}>Cetak Resep</Button></Can>}
            <Can perm={PERMISSIONS.forecastRecipe.write}>
            <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(row.original)}>{missing ? "Buat Resep" : "Kelola resep"}</Button>
                {!missing && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => onDelete(row.original)}>Hapus resep</Button>}
            </div>
        </Can></div> },
    ], [missing, state.sortBy, state.sortOrder, state.onSort, exports.pending, exports.printSingle, onEdit, onDelete]);
    return <Card className="rounded-md border-border shadow-none">
        <CardHeader className="space-y-4 p-4 md:p-6"><CardTitle>{title}</CardTitle><RecipeToolbar title={title} search={state.search} onSearch={state.setSearch} actions={<>{actions}<RecipeExportActions query={state.queryParams} actions={exports} empty={!meta || meta.total === 0 || isError} /></>} /></CardHeader>
        <CardContent className="border-t border-border p-4 md:p-6">
            {isLoading ? <TableSkeleton /> : isError ? <p role="alert" className="rounded-md border border-destructive/25 p-4 text-destructive">Gagal memuat {title.toLowerCase()}.</p> : <DataTable
                tableId={missing ? "forecast-recipe-without" : "forecast-recipe-with"}
                getRowId={row => row.fg_slug} columns={columns} data={data}
                page={meta?.page ?? 1} pageSize={meta?.take ?? 25} total={meta?.total ?? 0}
                onPageChange={state.setPage} onPageSizeChange={state.setPageSize}
                renderSubComponent={missing ? undefined : recipe => <RecipeMaterialDetails recipe={recipe} />}
            />}
        </CardContent>
    </Card>;
}
