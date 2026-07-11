import { useState, useMemo } from "react";
import { Search, Plus, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useOutletCountTableState, useOutletCountQuery } from "../use.outlet-count";
import { buildOutletCountColumns } from "./table/columns";
import { OutletCountCreateDialog } from "./outlet-count-create-dialog";
import type { ResponseOutletCountListItemDTO, OutletCountStatusDTO } from "../outlet-count.schema";
import { EntityTabBar, OPNAME_TABS } from "../../../_shared/entity-tab-bar";

const STATUS_OPTIONS: { value: OutletCountStatusDTO | ""; label: string }[] = [
    { value: "", label: "Semua Status" },
    { value: "DRAFT", label: "Draft" },
    { value: "COUNTING", label: "Counting" },
    { value: "RECONCILING", label: "Rekonsiliasi" },
    { value: "REVIEW", label: "Review" },
    { value: "APPROVED", label: "Disetujui" },
    { value: "CANCELLED", label: "Dibatalkan" },
];

type Props = { onView?: (row: ResponseOutletCountListItemDTO) => void };

export function OutletCountList({ onView: onViewProp }: Props) {
    usePageTitle("Opname Outlet");
    const table = useOutletCountTableState();
    const { data, meta, isLoading, isFetching } = useOutletCountQuery(table.queryParams);

    const [createOpen, setCreateOpen] = useState(false);

    const onView = onViewProp ?? ((row) => table.patch({ id: row.id }));

    const columns = useMemo(
        () => buildOutletCountColumns({ onView, onCancel: () => {} }),
        [onView],
    );

    const total = meta?.len ?? 0;
    const page = table.queryParams.page ?? 1;
    const pageSize = table.queryParams.take ?? 25;

    return (
        <>
            <EntityTabBar tabs={OPNAME_TABS} activeKey="OUTLET" className="mb-4" />
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">Opname Outlet</h2>
                        <p className="text-xs text-muted-foreground">
                            {total.toLocaleString("id-ID")} session ditemukan
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => table.resetFilters()}
                            title="Reset filter"
                        >
                            <RefreshCw
                                className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                            />
                        </Button>
                        <Button
                            size="sm"
                            className="h-7 gap-1 bg-primary text-primary-foreground text-xs"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-3 w-3" />
                            Opname Baru
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="px-4 pb-4 pt-0">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                        <InputGroup className="h-7 w-56">
                            <InputGroupAddon>
                                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari no. dokumen..."
                                value={table.search}
                                onChange={(e) => table.setSearch(e.target.value)}
                                className="h-7 text-xs"
                            />
                        </InputGroup>
                        <select
                            className="h-7 rounded border border-border bg-background px-2 text-xs text-foreground"
                            value={table.queryParams.status ?? ""}
                            onChange={(e) =>
                                table.setStatus(
                                    (e.target.value as OutletCountStatusDTO) || undefined,
                                )
                            }
                        >
                            {STATUS_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {isLoading ? (
                        <TableSkeleton />
                    ) : (
                        <DataTable<ResponseOutletCountListItemDTO, unknown>
                            columns={columns}
                            data={data}
                            page={page}
                            pageSize={pageSize}
                            total={total}
                            onPageChange={(p) => table.setPage(p)}
                            onPageSizeChange={(size) => table.setPageSize(size)}
                        />
                    )}
                </CardContent>
            </Card>

            <OutletCountCreateDialog open={createOpen} onClose={() => setCreateOpen(false)} />
        </>
    );
}
