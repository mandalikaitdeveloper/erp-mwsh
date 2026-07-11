import { useState, useMemo } from "react";
import { Search, Plus, RefreshCw, Download } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import {
    useWarehouseCountTableState,
    useWarehouseCountQuery,
    useActionWarehouseCount,
} from "../use.warehouse-count";
import { WAREHOUSE_COUNT_CONFIG } from "../warehouse-count.config";
import { buildWarehouseCountColumns } from "./table/columns";
import { WarehouseCountCreateDialog } from "./warehouse-count-create-dialog";
import type {
    ResponseWarehouseCountListItemDTO,
    WarehouseCountStatusDTO,
    WarehouseCountEntityTypeDTO,
} from "../warehouse-count.schema";
import { EntityTabBar, OPNAME_TABS } from "../../../_shared/entity-tab-bar";

const STATUS_OPTIONS: { value: WarehouseCountStatusDTO | ""; label: string }[] = [
    { value: "", label: "Semua Status" },
    { value: "DRAFT", label: "Draft" },
    { value: "COUNTING", label: "Counting" },
    { value: "REVIEW", label: "Review" },
    { value: "APPROVED", label: "Disetujui" },
    { value: "CANCELLED", label: "Dibatalkan" },
];

type Props = {
    entityType: WarehouseCountEntityTypeDTO;
    onView?: (row: ResponseWarehouseCountListItemDTO) => void;
};

export function WarehouseCountList({ entityType, onView: onViewProp }: Props) {
    const cfg = WAREHOUSE_COUNT_CONFIG[entityType];
    usePageTitle(cfg.pageTitle);
    const table = useWarehouseCountTableState(entityType);
    const { data, meta, isLoading, isFetching } = useWarehouseCountQuery(entityType, table.queryParams);
    const { exportCsv } = useActionWarehouseCount(entityType);
    const setError = useSetAtom(errorAtom);

    const [createOpen, setCreateOpen] = useState(false);

    const onView = onViewProp ?? ((row) => table.patch({ id: row.id }));

    const columns = useMemo(
        () => buildWarehouseCountColumns({ onView, onCancel: () => {} }),
        [onView],
    );

    const total = meta?.len ?? 0;
    const page = table.queryParams.page ?? 1;
    const pageSize = table.queryParams.take ?? 25;

    return (
        <>
            <EntityTabBar tabs={OPNAME_TABS} activeKey={entityType} className="mb-4" />
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">{cfg.pageTitle}</h2>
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
                            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 text-xs"
                            onClick={() =>
                                exportCsv.mutate(table.queryParams, {
                                    onError: (err) => setError({ message: err.message || "Gagal export" }),
                                })
                            }
                            disabled={exportCsv.isPending}
                            title="Export CSV (sesuai filter)"
                        >
                            <Download className="h-3 w-3" />
                            Export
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
                                table.setStatus((e.target.value as WarehouseCountStatusDTO) || undefined)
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
                        <DataTable<ResponseWarehouseCountListItemDTO, unknown>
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

            <WarehouseCountCreateDialog
                entityType={entityType}
                open={createOpen}
                onClose={() => setCreateOpen(false)}
            />
        </>
    );
}
