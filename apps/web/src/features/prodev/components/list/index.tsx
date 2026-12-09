import { useMemo } from "react";
import { Plus, Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { useProdevProjectionQuery, useProdevTableState } from "@/features/prodev/use.projection";
import { ProdevProjectionColumns } from "./columns";

const STATUS_FILTERS = [
    { value: undefined, label: "Semua" },
    { value: "OPEN", label: "Open" },
    { value: "FINISHED", label: "Selesai" },
] as const;

interface Props {
    /** Opens the Projection modal. The create button shows only when this is set and the user may manage. */
    onCreate?: () => void;
}

function CreateButton({ onCreate }: { onCreate: () => void }) {
    return (
        <Can perm={PERMISSIONS.prodev.manage}>
            <Button size="sm" className="font-bold shadow-none" onClick={onCreate}>
                <Plus className="mr-2 size-4" /> Tambah Proyeksi
            </Button>
        </Can>
    );
}

export function ProdevProjectionList({ onCreate }: Props) {
    usePageTitle("Proyeksi New Launching");
    const table = useProdevTableState();
    const { data, meta, isLoading, isFetching, isError, refetch } = useProdevProjectionQuery(table.queryParams);

    const columns = useMemo(
        () => ProdevProjectionColumns({ sortBy: table.sortBy, sortOrder: table.sortOrder, onSort: table.onSort }),
        [table.sortBy, table.sortOrder, table.onSort],
    );

    const isEmpty = !isLoading && !isFetching && !isError && data.length === 0;
    const hasFilter = table.status !== undefined || table.search !== "";

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Proyeksi New Launching</h1>
                    <p className="text-sm text-muted-foreground">
                        Proyeksi kebutuhan RM untuk FG baru, dihitung dari penjualan grup referensi.
                    </p>
                </div>
                {onCreate && <CreateButton onCreate={onCreate} />}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon>
                            <Search className="size-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari nama grup..."
                            value={table.search}
                            className="h-9 text-xs font-medium"
                            onChange={(event) => table.setSearch(event.target.value)}
                            aria-label="Cari grup"
                        />
                    </InputGroup>
                    <div className="flex gap-2" role="group" aria-label="Filter status">
                        {STATUS_FILTERS.map((filter) => (
                            <Button
                                key={filter.label}
                                size="sm"
                                variant={table.status === filter.value ? "default" : "outline"}
                                aria-pressed={table.status === filter.value}
                                className="h-9 text-xs"
                                onClick={() => table.setStatus(filter.value)}
                            >
                                {filter.label}
                            </Button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isError ? (
                        <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                            <p className="text-sm font-bold text-foreground">Proyeksi gagal dimuat</p>
                            <Button size="sm" variant="outline" onClick={() => void refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : isLoading || isFetching ? (
                        <TableSkeleton />
                    ) : isEmpty ? (
                        <div className="flex flex-col items-center gap-3 py-10 text-center">
                            <p className="text-sm font-bold text-foreground">
                                {hasFilter ? "Tidak ada Proyeksi yang cocok" : "Belum ada Proyeksi"}
                            </p>
                            {!hasFilter && onCreate && <CreateButton onCreate={onCreate} />}
                        </div>
                    ) : (
                        <DataTable
                            tableId="prodev-projection-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page}
                            pageSize={table.queryParams.take}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseProdevProjectionDTO) => row.id}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
