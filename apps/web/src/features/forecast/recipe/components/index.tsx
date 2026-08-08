import { useState } from "react";
import { Trash2, FlaskConical } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { recipeColumns } from "./table/columns";
import { RecipeDialog } from "./recipe-dialog";
import { DeleteRecipeDialog } from "./delete-recipe-dialog";
import { useRecipeQuery, useRecipeTableState } from "../use.recipe";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export function RecipeList() {
    const { search, setSearch, queryParams, setPage, setPageSize } = useRecipeTableState();
    const { data, meta, isLoading, isError } = useRecipeQuery(queryParams);
    const [selected, setSelected] = useState<ResponseFGRecipeDTO | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<ResponseFGRecipeDTO | null>(null);

    const columns = [
        ...recipeColumns,
        {
            id: "actions",
            header: "",
            size: 80,
            cell: ({ row }: { row: { original: ResponseFGRecipeDTO } }) => (
                <div className="flex items-center gap-1">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 rounded-md text-muted-foreground hover:text-foreground"
                        onClick={() => setSelected(row.original)}
                    >
                        <FlaskConical className="size-4" />
                    </Button>
                    <Can perm={PERMISSIONS.forecastRecipe.write}>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 rounded-md text-muted-foreground hover:text-destructive"
                            disabled={row.original.item_count === 0}
                            onClick={() => setDeleteTarget(row.original)}
                        >
                            <Trash2 className="size-4" />
                        </Button>
                    </Can>
                </div>
            ),
        },
    ];

    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight">Resep (BOM)</h1>

            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <Input
                    className="h-9 max-w-xs bg-card text-xs"
                    placeholder="Cari kode atau nama FG..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            {isLoading ? (
                <TableSkeleton />
            ) : isError ? (
                <p className="p-6 text-sm text-destructive">Gagal memuat data resep.</p>
            ) : (
                <DataTable
                    columns={columns}
                    data={data}
                    page={meta?.page ?? 1}
                    pageSize={meta?.take ?? 25}
                    total={meta?.total ?? 0}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                />
            )}

            {selected && (
                <RecipeDialog
                    fgSlug={selected.fg_slug}
                    fgName={selected.fg_name}
                    open={!!selected}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                />
            )}

            {deleteTarget && (
                <DeleteRecipeDialog
                    fgSlug={deleteTarget.fg_slug}
                    fgName={deleteTarget.fg_name}
                    open={!!deleteTarget}
                    onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
                />
            )}
        </div>
    );
}
