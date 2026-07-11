import { useState, useMemo } from "react";
import { Search, Plus, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { useAdjustmentTableState, useAdjustmentQuery, useActionAdjustment } from "../use.adjustment";
import { buildAdjustmentColumns } from "./table/columns";
import { AdjustmentCreateDialog } from "./adjustment-create-dialog";
import { ReasonDialog } from "./reason-dialog";
import type { ResponseAdjustmentListItemDTO, AdjustmentStatusDTO } from "../adjustment.schema";
import { EntityTabBar, ADJUSTMENT_TABS } from "../../../_shared/entity-tab-bar";

const STATUS_OPTIONS: { value: AdjustmentStatusDTO | ""; label: string }[] = [
    { value: "", label: "Semua Status" },
    { value: "DRAFT", label: "Draft" },
    { value: "PENDING", label: "Menunggu" },
    { value: "APPROVED", label: "Disetujui" },
    { value: "REJECTED", label: "Ditolak" },
    { value: "CANCELLED", label: "Dibatalkan" },
];

type Props = { onView?: (row: ResponseAdjustmentListItemDTO) => void };

export function AdjustmentList({ onView: onViewProp }: Props) {
    usePageTitle("Penyesuaian Outlet");
    const table = useAdjustmentTableState();
    const { data, meta, isLoading, isFetching } = useAdjustmentQuery(table.queryParams);
    const { cancel } = useActionAdjustment();
    const setError = useSetAtom(errorAtom);

    const [createOpen, setCreateOpen] = useState(false);
    const [cancelTarget, setCancelTarget] = useState<ResponseAdjustmentListItemDTO | null>(null);

    const onView = onViewProp ?? ((row) => table.patch({ id: row.id }));

    const columns = useMemo(
        () => buildAdjustmentColumns({ onView, onCancel: (row) => setCancelTarget(row) }),
        [onView],
    );

    const total = meta?.len ?? 0;
    const page = table.queryParams.page ?? 1;
    const pageSize = table.queryParams.take ?? 25;

    return (
        <>
            <EntityTabBar tabs={ADJUSTMENT_TABS} activeKey="OUTLET" className="mb-4" />
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">Penyesuaian Outlet</h2>
                        <p className="text-xs text-muted-foreground">
                            {total.toLocaleString("id-ID")} sesi ditemukan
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
                            size="sm"
                            className="h-7 gap-1 bg-primary text-primary-foreground text-xs"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-3 w-3" />
                            Adjustment Baru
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
                                placeholder="Cari no. dokumen / alasan..."
                                value={table.search}
                                onChange={(e) => table.setSearch(e.target.value)}
                                className="h-7 text-xs"
                            />
                        </InputGroup>
                        <select
                            className="h-7 rounded border border-border bg-background px-2 text-xs text-foreground"
                            value={table.queryParams.status ?? ""}
                            onChange={(e) =>
                                table.setStatus((e.target.value as AdjustmentStatusDTO) || undefined)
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
                        <DataTable<ResponseAdjustmentListItemDTO, unknown>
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

            <AdjustmentCreateDialog open={createOpen} onClose={() => setCreateOpen(false)} />

            <ReasonDialog
                open={!!cancelTarget}
                title="Batalkan Adjustment"
                label="Alasan Pembatalan"
                confirmLabel="Batalkan"
                pendingLabel="Memproses..."
                isPending={cancel.isPending}
                onClose={() => setCancelTarget(null)}
                onConfirm={(reason) => {
                    if (!cancelTarget) return;
                    cancel.mutate(
                        { id: cancelTarget.id, body: { reason } },
                        {
                            onSuccess: () => setCancelTarget(null),
                            onError: (err) =>
                                setError({ message: err.message || "Gagal membatalkan" }),
                        },
                    );
                }}
            />
        </>
    );
}
