import { useCallback, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import {
    useInventoryUnitQuery,
    useInventoryUnitTableState,
    useActionInventoryUnit,
} from "../use.unit";
import { UnitColumns } from "./table/columns";
import { UnitFormDialog } from "./unit-form-dialog";
import type { ResponseUnitDTO } from "@erp/shared/master/unit/unit.schema";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UnitConversionSheet } from "@/features/master/unit-conversion/components/unit-conversion-sheet";
import { UnitConversionList } from "@/features/master/unit-conversion/components/unit-conversion-list";
import { useDebouncedUrlInput } from "@/shared/hooks";

export function UnitList() {
    usePageTitle("Satuan UOM");
    const table = useInventoryUnitTableState();
    const [formOpen, setFormOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    // A confirmed save whose list refresh failed: the list may be stale (DS-M07, AC12).
    const [savedStale, setSavedStale] = useState(false);
    const reloadList = async () => {
        if (await refetch()) setSavedStale(false);
    };
    const navigate = useNavigate({ from: "/master/unit/" });
    const url = useSearch({ from: "/(application)/master/unit/" });
    const commitConversionSearch = useCallback((value: string) => {
        void navigate({ search: (prev) => ({ ...prev, conversion_search: value || undefined }) });
    }, [navigate]);
    const conversionSearch = useDebouncedUrlInput(url.conversion_search ?? "", commitConversionSearch);
    const tab = url.tab ?? "unit";
    const openConversion = useCallback((id?: number) => {
        void navigate({ search: (prev) => ({ ...prev, tab: "conversion", panel: id ? "edit" : "create", id }) });
    }, [navigate]);

    const { data, meta, isLoading, isFetching, isError, refetch } = useInventoryUnitQuery(table.queryParams);
    const { deleteUnit } = useActionInventoryUnit();

    const columns = useMemo(
        () =>
            UnitColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                onEdit: (id) => {
                    setEditId(id);
                    setFormOpen(true);
                },
                onDelete: (id) => deleteUnit.mutate(id),
            }),
        [table.sortBy, table.sortOrder, table.onSort, deleteUnit],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Satuan UOM
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Master satuan ukur shared antara FG dan RM.
                    </p>
                </div>
                <Can perm={PERMISSIONS.master.unitCreate}>
                <Button
                    size="sm"
                    className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                    onClick={() => {
                        if (tab === "conversion") {
                            openConversion();
                            return;
                        }
                        setEditId(null);
                        setFormOpen(true);
                    }}
                >
                    <Plus className="h-4 w-4 mr-2" /> {tab === "unit" ? "Tambah Satuan" : "Tambah Konversi"}
                </Button>
                </Can>
            </div>

            {savedStale && (
                <MutationOutcomeNotice
                    title="Unit tersimpan. Data terbaru gagal dimuat."
                    actionLabel="Muat Ulang"
                    disabled={isFetching}
                    onAction={() => void reloadList()}
                />
            )}

            <Tabs
                value={tab}
                onValueChange={(value) => void navigate({
                    search: (prev) => ({ ...prev, tab: value === "conversion" ? "conversion" : "unit", panel: undefined, id: undefined }),
                })}
            >
            <TabsList><TabsTrigger value="unit">Satuan</TabsTrigger><TabsTrigger value="conversion">Konversi</TabsTrigger></TabsList>
            <TabsContent value="unit"><Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-card">
                        <InputGroupAddon>
                            <Search className="h-4 w-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari nama atau slug..."
                            value={table.search}
                            className="h-9 text-xs font-medium"
                            onChange={(e) => table.setSearch(e.target.value)}
                        />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {/* After a confirmed save with a failed refresh, the notice above is the one channel while the table keeps rows
                        from an earlier load (DS-M07, DS-M01). With no earlier rows, the load error still shows. */}
                    {isError && !(savedStale && data.length > 0) ? (
                        <TableLoadError object="satuan" onRetry={() => void refetch()} />
                    ) : isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            tableId="unit-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseUnitDTO) => String(row.id)}
                        />
                    )}
                </CardContent>
            </Card></TabsContent>
            <TabsContent value="conversion">
                <UnitConversionList
                    search={url.conversion_search ?? ""}
                    searchInput={conversionSearch.value}
                    onSearch={conversionSearch.setValue}
                    onOpen={openConversion}
                />
            </TabsContent>
            </Tabs>

            <UnitConversionSheet open={tab === "conversion" && (url.panel === "create" || (url.panel === "edit" && !!url.id))} id={url.panel === "edit" ? url.id ?? null : null} onOpenChange={(open) => { if (!open) void navigate({ search: (prev) => ({ ...prev, panel: undefined, id: undefined }) }); }} />
            <UnitFormDialog
                id={editId}
                open={formOpen}
                onOpenChange={(open) => {
                    setFormOpen(open);
                    if (!open) setEditId(null);
                }}
                onCheckData={table.setSearch}
                onRefreshResult={(fresh) => setSavedStale(!fresh)}
            />
        </div>
    );
}
