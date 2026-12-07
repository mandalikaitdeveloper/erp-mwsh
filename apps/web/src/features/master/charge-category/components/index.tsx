import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import type { ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";
import { useActionChargeCategory, useChargeCategoryQuery, useChargeCategoryTableState } from "../use.charge-category";
import { ChargeCategoryColumns } from "./table/columns";
import { ChargeCategoryFormDialog } from "./charge-category-form-dialog";

export function ChargeCategoryList() {
    usePageTitle("Jenis Biaya PO");
    const table = useChargeCategoryTableState();
    const [formOpen, setFormOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const { data, meta, isLoading, isFetching, isError, refetch } = useChargeCategoryQuery(table.queryParams);
    const { remove } = useActionChargeCategory();

    const columns = useMemo(
        () => ChargeCategoryColumns({
            sortBy: table.sortBy, sortOrder: table.sortOrder, onSort: table.onSort,
            onEdit: (id) => { setEditId(id); setFormOpen(true); },
            onDelete: (id) => remove.mutate(id),
        }),
        [table.sortBy, table.sortOrder, table.onSort, remove],
    );

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Jenis Biaya PO</h1>
                    <p className="text-sm text-muted-foreground">Perlakuan akuntansi dan pihak penagih untuk biaya tambahan Purchase Order.</p>
                </div>
                <Can perm={PERMISSIONS.master.chargeCategoryCreate}>
                    <Button size="sm" className="font-bold shadow-none" onClick={() => { setEditId(null); setFormOpen(true); }}>
                        <Plus className="mr-2 size-4" /> Tambah Jenis Biaya
                    </Button>
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari nama jenis biaya..." value={table.search} className="h-9 text-xs font-medium"
                            onChange={(event) => table.setSearch(event.target.value)} aria-label="Cari jenis biaya" />
                    </InputGroup>
                    <div className="flex gap-2" role="group" aria-label="Filter status">
                        <Button size="sm" variant={table.activeOnly ? "outline" : "default"} className="h-9 text-xs" onClick={() => table.setActiveOnly(false)}>Semua</Button>
                        <Button size="sm" variant={table.activeOnly ? "default" : "outline"} className="h-9 text-xs" onClick={() => table.setActiveOnly(true)}>Aktif</Button>
                    </div>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isError ? (
                        <TableLoadError object="jenis biaya PO" onRetry={() => void refetch()} />
                    ) : isLoading || isFetching ? (
                        <TableSkeleton />
                    ) : (
                        <DataTable
                            tableId="charge-category-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseChargeCategoryDTO) => String(row.id)}
                        />
                    )}
                </CardContent>
            </Card>

            <ChargeCategoryFormDialog id={editId} open={formOpen} onOpenChange={(open) => { setFormOpen(open); if (!open) setEditId(null); }} />
        </div>
    );
}
