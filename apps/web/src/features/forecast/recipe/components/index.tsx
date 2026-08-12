import { useState } from "react";
import { Trash2, FlaskConical, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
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
                        className="size-8 rounded-md border border-info/25 text-info hover:bg-info/10"
                        aria-label="Kelola resep"
                        onClick={() => setSelected(row.original)}
                    >
                        <FlaskConical className="size-4" />
                    </Button>
                    <Can perm={PERMISSIONS.forecastRecipe.write}>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label="Hapus resep"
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
            <div className="flex flex-col gap-1">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Resep (BOM)</h1>
                <p className="text-sm text-muted-foreground">
                    Kelola formula bahan baku per Finish Good untuk kebutuhan forecast dan produksi.
                </p>
            </div>

            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <InputGroup className="bg-card md:max-w-sm">
                    <InputGroupAddon>
                        <Search className="size-4" aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                        placeholder="Cari kode atau nama FG..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Cari Resep BOM"
                    />
                </InputGroup>
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    Data Finish Good aktif tanpa item others
                </p>
            </div>

            {isLoading ? (
                <TableSkeleton />
            ) : isError ? (
                <p className="p-6 text-sm text-destructive">Gagal memuat data resep.</p>
            ) : (
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-0">
                        <DataTable
                            tableId="forecast-recipe"
                            columns={columns}
                            data={data}
                            page={meta?.page ?? 1}
                            pageSize={meta?.take ?? 25}
                            total={meta?.total ?? 0}
                            onPageChange={setPage}
                            onPageSizeChange={setPageSize}
                        />
                    </CardContent>
                </Card>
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
